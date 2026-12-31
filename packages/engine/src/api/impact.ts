/**
 * The answer to an impact question about one snapshot (decision record 0044).
 *
 * The engine walks the references. This module finds the snapshot and the component, refuses a snapshot that
 * has no analysis, and puts next to the answer what the answer does not cover.
 */
import { EngineError } from '../core/errors.ts';
import { buildKey, parentKey, type ComponentKey } from '../core/keys.ts';
import { compareConfidence, isConfidenceTier, type ConfidenceTier, type Reference } from '../core/references.ts';
import { namingTypes } from '../engines/can-name.ts';
import {
  FIELD_TYPES,
  judgeResults,
  VERDICTS,
  type SecondCommit,
  type ImpactChange,
  type Verdict,
} from '../engines/rules.ts';
import { hiddenCodeOf, warningsThatBear } from '../engines/warnings.ts';
import {
  coversEverything,
  findComponent,
  impactComponent,
  impactGaps,
  mayMissSomething,
  walkImpact,
  type ImpactComponent,
  type ImpactGaps,
  type ImpactResult,
  type ImpactUnresolved,
} from '../engines/impact.ts';
import { readAnalysis, type AnalysisRecord, type DefinitionsFrom } from '../store/analysis.ts';
import { sqlGraph } from '../store/graph.ts';
import { countInventory } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { countMissingOfPackagesNothingNames, readPackages } from '../store/packages.ts';
import {
  countIssues,
  readAnalysisWarnings,
  readCoverage,
  readIssuesOf,
  readSnapshot,
  type SnapshotRecord,
} from '../store/snapshots.ts';
import { byCodeUnit } from '../sources/tree.ts';
import { noSnapshot } from './snapshot.ts';

export interface ImpactQuery {
  /** The snapshot to ask. Default: the latest finished snapshot of the source. */
  readonly snapshot?: number | undefined;
  /** How many references away from the component the answer goes at most. Default: as far as references lead. */
  readonly depth?: number | undefined;
  /** References less certain than this are not followed. Default: `possible`, which follows all of them. */
  readonly minConfidence?: ConfidenceTier | undefined;
  /** True to ask what the component refers to, in place of what refers to it. */
  readonly outgoing?: boolean | undefined;
  /**
   * True to keep the components of managed packages among what refers to the component, which an answer leaves
   * out otherwise (decision record 0076). It changes nothing for what the component refers to.
   */
  readonly packages?: boolean | undefined;
  /**
   * How many results the answer holds: the first by depth and then by key, after the components of packages are left
   * out, and the member, the element or the initialiser whose reference a class, a flow or a constructor among them
   * holds, where it comes later. It says how many it left out (decision record 0111). Default: no limit.
   */
  readonly limit?: number | undefined;
  /**
   * A change of the component to judge each result on: a delete, or a change of the data type of a field (decision
   * record 0122). Only for what refers to a component. Default: none, and no result has a verdict.
   */
  readonly change?: ImpactChange | undefined;
}

/** A component of an answer, with the managed package it is of (decision record 0076). */
export interface ImpactReportComponent extends ImpactComponent {
  /**
   * The prefix of the managed package installed in the org that the component is of, as the org lists it. `null`
   * for a component of the org's own, also of the org's own namespace, and for every component of a snapshot of a
   * repository.
   */
  readonly package: string | null;
}

/** A result of an answer, with the managed package it is of (decision record 0076). */
export interface ImpactReportResult extends ImpactResult {
  /** As `ImpactReportComponent.package` says. */
  readonly package: string | null;
  /** What the change of the question does to it (decision record 0122). `null` for a question without a change. */
  readonly verdict: Verdict | null;
  /** Why, in a sentence. `null` for a question without a change. */
  readonly why: string | null;
}

/** What refers to a component, or what it refers to, in one snapshot. */
export interface ImpactReport {
  readonly snapshot: {
    readonly id: number;
    /** The name of the source. */
    readonly source: string;
    readonly kind: 'org' | 'sandbox' | 'git';
    /** `partial`: something of the source is missing in the snapshot. `notCovered` says whether that matters here. */
    readonly status: 'complete' | 'partial';
    /** When the snapshot was read, and the version of the engine that analysed it. */
    readonly finishedAt: string | null;
    readonly analysedBy: string;
    /**
     * Of a repository: the snapshot of the org it tracks that what no file of the repository defines was looked up in
     * (decision record 0254). `null` where there was none.
     */
    readonly definitionsFrom: DefinitionsFrom | null;
  };
  /** The component that was asked about. */
  readonly component: ImpactReportComponent;
  /**
   * The keys of the other components of the same name, sorted, where the component was named by its name alone
   * and the name fits an object and more: the answer is about the object (decision record 0064). Also where it
   * fits a flow and its definition and nothing else: the answer is about the flow (decision record 0082). Empty for
   * a name that fits one component, and for a key or a type with a name.
   */
  readonly sameName: readonly ComponentKey[];
  /**
   * The keys of the other methods of the same name of the class, or of its other constructors, sorted, where a method
   * or a constructor was named without its parameters: the answer is about all of them, and `component` is the first
   * by its key (decision record 0098). Empty for any other name.
   */
  readonly overloads: readonly ComponentKey[];
  /** How many components of the snapshot it contains. The answer is about them too. */
  readonly parts: number;
  /**
   * For an element of a flow, the flow. A flow runs its elements, so an answer about what refers to the element
   * holds what refers to the flow (decision record 0066). `null` for any other component.
   */
  readonly elementOf: ComponentKey | null;
  /** `incoming`: `results` holds what refers to the component. `outgoing`: what the component refers to. */
  readonly direction: 'incoming' | 'outgoing';
  /** The depth that was asked for. `null`: no limit. */
  readonly depth: number | null;
  /**
   * True if the answer stops at `depth` and references lead further, also where Salesforce reports that a component
   * the org did not list refers to a result of that depth and to nothing nearer (decision record 0226).
   */
  readonly beyondDepth: boolean;
  readonly minConfidence: ConfidenceTier;
  /** The limit the question asked for, which `beyondLimit` says how `results` keeps to. `null`: no limit. */
  readonly limit: number | null;
  /** The change each result is judged on, with the type it has before a change of type. `null`: none. */
  readonly change: (ImpactChange & { readonly from?: string | null }) | null;
  /**
   * How many results have each verdict, also those `limit` leaves out, and not those of packages that the answer
   * leaves out. `null` for a question without a change.
   */
  readonly verdicts: Readonly<Record<Verdict, number>> | null;
  /**
   * Sorted by depth, then by key. What the component contains is never among them. Each holds the reference it
   * is found by, whose other end is a result of the depth before, or the component and what it contains. A flow
   * is found beside its element, by the reference of the element: `ImpactResult.reference` says what that does to
   * the two ends (decision record 0066).
   *
   * For `incoming`, a component of a managed package is left out unless the question keeps it (decision records
   * 0056 and 0076). The walk goes on through it all the same, so the nearer end of a reference can be such a
   * component, which is no result then. For `outgoing`, a component of a package is a target and is never left out.
   */
  readonly results: readonly ImpactReportResult[];
  /**
   * How many test classes `results` holds, each once, whether a result is the class, a member of it or both. A test
   * method of a class that is no test class marks no class (decision records 0081 and 0099).
   */
  readonly testClasses: number;
  /** How many components of managed packages the answer found and left out of `results`. `0` when it keeps them. */
  readonly packagesLeftOut: number;
  /**
   * How many results the answer found beyond `limit` and left out: those that come after the first `limit` by depth
   * and then by key, but for the member, the element or the initialiser whose reference a class, a flow or a
   * constructor among the first holds, which the answer lists after them, so that `results` can hold more than
   * `limit`. `0` without a limit. A result that is listed keeps the whole of its chain: the nearer end of its reference
   * is listed too, unless it is of a package that the answer leaves out, or for `outgoing` a member of a class or an
   * element of a flow that is listed (decision record 0111).
   */
  readonly beyondLimit: number;
  /**
   * For `outgoing`: the references to a name that has no key, so that no component stands for it. Of the whole walk,
   * also where a limit leaves out the component they are from, as `notCovered` (decision record 0111).
   */
  readonly unresolved: readonly ImpactUnresolved[];
  /**
   * The flows of the answer whose active version, which the snapshot holds, has a newer version beside it, such
   * as a draft, sorted by flow: the flow that was asked about or the flow of the element that was, and the flows
   * among the results. The newer version is not analysed, and the answer does not hold what it would change
   * (decision record 0060). Only a snapshot of an org can know of one.
   */
  readonly newerVersions: readonly NewerVersion[];
  /**
   * True if nothing is known that the answer could miss: every type of the snapshot that could be in it was
   * analysed, the snapshot holds every component of them, the reading and the analysis had neither an error nor,
   * for the analysis, a warning, and no result was left out beyond `limit`. False says that the answer is what was
   * found, and that `notCovered` and `beyondLimit` name what is not in it.
   */
  readonly complete: boolean;
  /**
   * For `incoming`, `notAnalysed` leaves out a type whose components can name no type of the answer, as the
   * table of `engines/can-name.ts` says (decision record 0073). For `outgoing`, it holds only the types of the
   * component, of what it contains and of the results: what a component refers to does not depend on the other
   * types. `notHeld` counts the component and the results that the snapshot does not hold.
   */
  readonly notCovered: ImpactGaps;
  /**
   * True if something of the source was not read that the answer claims to cover: `notCovered.partial` is not
   * empty, or one of the two counts of errors is not zero. A type that is not analysed yet does not make it
   * true, and neither does a warning of the analysis.
   */
  readonly mayMiss: boolean;
}

/** A flow whose active version the snapshot holds, and which has a newer version that is not analysed. */
export interface NewerVersion {
  readonly flow: ComponentKey;
  /** The number of the active version. */
  readonly active: number;
  /** The state of the newer version, as its file names it, such as `Draft`. */
  readonly newer: string;
}

/**
 * True where a warning `FLOW_ACCESS_UNKNOWN` of the snapshot names a flow these keys are of, or names only a part of
 * its flows and one of these keys is of a flow (decision record 0129).
 */
export function flowsWithoutAccess(store: Store, snapshotId: number, keys: readonly ComponentKey[]): boolean {
  const flows = new Set(keys.map(flowOf).filter((flow) => flow !== null));
  if (flows.size === 0) return false;
  return readIssuesOf(store, snapshotId, 'FLOW_ACCESS_UNKNOWN').some((warning) => {
    const named = warning.details?.['flows'];
    const count = warning.details?.['flowCount'];
    if (!Array.isArray(named) || typeof count !== 'number' || count > named.length) return true;
    return named.some((name) => typeof name !== 'string' || flows.has(flowKey(name)));
  });
}

/** The whole component of a key, as a row of the Dependency API names it: a class, not a method of it. */
const wholeOf = (key: string): string => (key.includes('#') ? key.slice(0, key.indexOf('#')) : key);

/** The key of a flow by its name, or the name itself where it is no name of a component. */
function flowKey(name: string): ComponentKey {
  try {
    return buildKey({ type: 'Flow', fullName: name });
  } catch {
    return name as ComponentKey;
  }
}

/** The flow a key is of: the flow itself, or the flow of an element. `null` for a key of another type. */
function flowOf(key: ComponentKey): ComponentKey | null {
  if (!key.startsWith('Flow:')) return null;
  return key.includes('#') ? (parentKey(key) ?? null) : key;
}

/**
 * The flows among these that have a newer version than the active one the snapshot holds, from the notes the
 * snapshot keeps of them (decision record 0062).
 */
function newerVersionsOf(store: Store, snapshotId: number, flows: ReadonlySet<ComponentKey>): NewerVersion[] {
  const found = new Map<ComponentKey, NewerVersion>();
  for (const note of readIssuesOf(store, snapshotId, 'FLOW_NEWER_VERSION')) {
    const flow = note.componentKey as ComponentKey | null;
    const active = note.details?.['version'];
    const newer = note.details?.['newer'];
    if (flow === null || !flows.has(flow) || typeof active !== 'number' || typeof newer !== 'string') continue;
    found.set(flow, { flow, active, newer });
  }
  return [...found.values()].sort((a, b) => (a.flow < b.flow ? -1 : a.flow > b.flow ? 1 : 0));
}

/**
 * The references of the snapshot to what a change takes away, by the component they start from, at least as certain as
 * the walk follows: to the components asked about and what they contain. A reference from one of those components to
 * another is left out.
 */
function referencesToStart(
  graph: ReturnType<typeof sqlGraph>,
  start: readonly ComponentKey[],
  minConfidence: ConfidenceTier,
): Map<ComponentKey, Reference[]> {
  const within = new Set(start);
  const by = new Map<ComponentKey, Reference[]>();
  for (const key of start) {
    const component = graph.find(key);
    if (component === undefined) continue;
    for (const reference of graph.referencesTo(component.id)) {
      if (within.has(reference.from) || compareConfidence(reference.confidence, minConfidence) > 0) continue;
      by.set(reference.from, [...(by.get(reference.from) ?? []), reference]);
    }
  }
  return by;
}

/**
 * The finished snapshot of a source that a question is about. One that has not ended, or that was given up,
 * holds a part of the source at most and answers nothing.
 */
export function finishedSnapshot(
  store: Store,
  source: string,
  id: number | undefined,
  purpose: 'analysed' | 'asked',
): SnapshotRecord & { readonly status: 'complete' | 'partial' } {
  const snapshot = readSnapshot(store, source, id);
  if (snapshot === undefined) throw noSnapshot(source, id);
  const { status } = snapshot;
  if (status === 'complete' || status === 'partial') return { ...snapshot, status };
  // Only reached with the number of a snapshot: the latest one is always one that has ended.
  const running = status === 'running';
  const then = purpose === 'analysed' ? 'it cannot be analysed' : 'nothing can be asked of it';
  throw new EngineError(
    'SNAPSHOT_NOT_FOUND',
    running
      ? `Snapshot ${String(snapshot.id)} of the source "${source}" has not ended, so ${then}.`
      : `Snapshot ${String(snapshot.id)} of the source "${source}" was given up. It holds a part of the source at most and is not analysed.`,
    {
      hint: running
        ? `It is continued and then analysed by: orglens snapshot ${source}`
        : `Every snapshot of the source is listed by: orglens snapshots list ${source}`,
      details: { source, snapshot: snapshot.id, status },
    },
  );
}

/** Refuses a depth, a limit or a least confidence that is none. The command line checks them before. */
export function checkImpactQuery(
  query: Pick<ImpactQuery, 'depth' | 'limit' | 'minConfidence' | 'change' | 'outgoing'>,
): void {
  const { depth } = query;
  if (depth !== undefined && (!Number.isSafeInteger(depth) || depth < 1)) {
    throw new EngineError('INTERNAL', 'The depth of an impact question is a whole number from 1.');
  }
  const { limit } = query;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw new EngineError('INTERNAL', 'The limit of an impact question is a whole number from 1.');
  }
  if (query.minConfidence !== undefined && !isConfidenceTier(query.minConfidence)) {
    throw new EngineError('INTERNAL', 'The least confidence of an impact question is a confidence tier.');
  }
  if (query.change !== undefined && query.outgoing === true) {
    throw new EngineError('INTERNAL', 'A change is judged on what refers to a component, not on what it refers to.');
  }
}

/**
 * The change of a question, checked against the component it is about: a change of type is of a field, to a data type
 * of the Metadata API, written in any case, which is not the type the field has. Returns it with the type written as
 * the Metadata API writes it, and the type the field has, where its file says it.
 */
function checkedChange(
  change: ImpactChange,
  component: { readonly key: ComponentKey; readonly type: string; readonly fieldType: string | null },
): ImpactChange & { readonly from?: string | null } {
  if (change.kind === 'delete') return change;
  const to = FIELD_TYPES.find((type) => type.toLowerCase() === change.to.toLowerCase());
  if (component.type !== 'CustomField') {
    throw new EngineError(
      'CHANGE_INVALID',
      `A change of type is of a field, and ${component.key} is of the type ${component.type}.`,
      { hint: 'Ask about a field, or ask with --change delete.', details: { component: component.key } },
    );
  }
  if (to === undefined) {
    throw new EngineError('CHANGE_INVALID', `"${change.to}" is no data type of a field.`, {
      hint: `Name one of: ${FIELD_TYPES.join(', ')}.`,
      details: { component: component.key, to: change.to },
    });
  }
  if (to === component.fieldType) {
    throw new EngineError('CHANGE_INVALID', `The field ${component.key} is of the type ${to} already.`, {
      hint: 'Name the type the field is to be changed to.',
      details: { component: component.key, to },
    });
  }
  return { kind: 'type', to, from: component.fieldType };
}

/** The finished snapshot of a source that an impact question is asked of, with its analysis. One without is refused. */
export function analysedSnapshot(
  store: Store,
  source: string,
  id: number | undefined,
): {
  readonly snapshot: SnapshotRecord & { readonly status: 'complete' | 'partial' };
  readonly analysis: AnalysisRecord;
} {
  const snapshot = finishedSnapshot(store, source, id, 'asked');
  const analysis = readAnalysis(store, snapshot.id);
  if (analysis === undefined) {
    throw new EngineError(
      'SNAPSHOT_NOT_ANALYSED',
      `Snapshot ${String(snapshot.id)} of the source "${source}" was not analysed, so nothing is known about what refers to what in it.`,
      {
        hint: `Analyse it with: orglens analyse ${source} --snapshot ${String(snapshot.id)}`,
        details: { source, snapshot: snapshot.id },
      },
    );
  }
  return { snapshot, analysis };
}

/**
 * Answers an impact question from the database. Reads only. `between` is for the answers about the changes between two
 * commits (decision record 0123): `typeBefore` is the type a field had before a change of its type, where the snapshot
 * asked holds the field with the new type already, as the snapshot of the second commit does, and `second` says what
 * the second commit does to a result besides the change (`judgeResults`).
 */
export function impactOf(
  store: Store,
  source: string,
  component: string,
  query: ImpactQuery = {},
  between: { readonly typeBefore?: string; readonly second?: SecondCommit } = {},
): ImpactReport {
  checkImpactQuery(query);
  const { depth, limit } = query;
  const { snapshot, analysis } = analysedSnapshot(store, source, query.snapshot);

  const types = readCoverage(store, snapshot.id);
  const graph = sqlGraph(store, snapshot.id);
  const {
    component: start,
    sameName,
    overloads,
  } = findComponent(
    graph,
    component,
    types.map((one) => one.type),
  );
  const direction = query.outgoing === true ? 'outgoing' : 'incoming';
  const minConfidence = query.minConfidence ?? 'possible';
  const fieldType = start.version?.attrs?.['type'];
  const change =
    query.change === undefined
      ? null
      : checkedChange(query.change, {
          key: start.key,
          type: impactComponent(start).type,
          fieldType: between.typeBefore ?? (typeof fieldType === 'string' ? fieldType : null),
        });
  const walk = walkImpact(graph, [start, ...overloads], { direction, depth, minConfidence, ways: change !== null });
  // Each result is judged on the change by its references to what the change takes away, by every way its level found
  // it, and by what it holds (decision record 0122). What the walk starts from besides, such as the flow of an element,
  // takes nothing away: what refers to it is judged as behind a component that still works.
  const brought = new Set(walk.brought);
  const judged =
    change === null
      ? null
      : judgeResults(
          change,
          walk.results,
          referencesToStart(
            graph,
            walk.start.filter((key) => !brought.has(key)),
            minConfidence,
          ),
          {
            brought: walk.brought,
            ways: walk.ways,
            ...(between.second === undefined ? {} : { second: between.second }),
          },
        );
  // What refers to a component of the org leaves out a component of a package as the thing that refers, unless
  // the question keeps it. What the walk found through it stays. What a component refers to is a target, which a
  // component of a package stays (decision records 0056 and 0076).
  const packages = readPackages(store, snapshot.id);
  const found = walk.results.map((result) => {
    const judgement = judged?.get(result.key) ?? null;
    return {
      ...result,
      package: packages.of(result.key),
      verdict: judgement?.verdict ?? null,
      why: judgement?.why ?? null,
    };
  });
  const leaveOut = direction === 'incoming' && query.packages !== true;
  const kept = leaveOut ? found.filter((result) => result.package === null) : found;
  // A limit keeps the first results by depth and then by key, in the order the walk finds them. The nearer end of the
  // reference of a result is of the depth before, so a result that is kept keeps its whole chain. A class, a flow or a
  // constructor found beside a member, an element or an initialiser holds the reference of that part, a result of the
  // same depth that sorts after it: where the limit leaves the part out, the answer lists it all the same, so that
  // every reference of the answer starts at a result of it, and the answer can hold more results than the limit.
  // Leaving the class out instead would give no result at all to `--limit 1` where the first is a class. What the
  // answer says it does not cover is of every result the walk found (decision record 0111).
  const firsts = limit === undefined ? kept : kept.slice(0, limit);
  const partOf = (result: (typeof kept)[number]): ComponentKey =>
    direction === 'incoming' ? result.reference.from : result.reference.to;
  const parts = new Set(firsts.map(partOf).filter((key, at) => key !== firsts[at]?.key));
  const results =
    parts.size === 0 ? firsts : [...firsts, ...kept.slice(firsts.length).filter((result) => parts.has(result.key))];
  // What an answer claims to cover: the types the analysis read, or for an analysis that did not keep them, every
  // type of which it analysed a component (`impactGaps`), and what the analysis read of the types it read in part
  // (decision record 0101). A warning of the reading about one of them counts. Every type this version analyses is
  // of the logic tier (decision record 0068), and no snapshot is known to hold such a warning: the rule is there for
  // later.
  const covered = [
    ...(analysis.types ?? types.filter((one) => one.analysed > 0).map((one) => one.type)),
    ...analysis.readInPart,
  ];
  // A type of which the snapshot holds components that the source did not list counts, also where the source
  // listed none of it (decision record 0073).
  const unlisted = new Set(
    [...countInventory(store, snapshot.id)].filter(([, count]) => count.unlisted > 0).map(([type]) => type),
  );
  // A warning of the analysis counts where the reference it says may be missing could be one of the answer
  // (decision record 0074). A warning of the reading about a version of a flow or about the access a profile or a
  // permission set holds counts for what refers to a component where it names a type the answer covers, and for what
  // a component refers to only where the walk went through a component of such a type (decision record 0125). One
  // about the access of profiles to flows counts for what refers to a component only where the walk went through one
  // of the flows it names, which is where such a profile would be found (decision record 0129).
  const walked = new Set([...walk.startTypes, ...walk.results.map((result) => result.type)]);
  const bearing = direction === 'incoming' ? covered : covered.filter((type) => walked.has(type));
  const viaFlow =
    direction === 'outgoing' ||
    flowsWithoutAccess(store, snapshot.id, [...walk.start, ...walk.results.map((result) => result.key)]);
  const { read, analysis: analysisErrors, readWarnings } = countIssues(store, snapshot.id, covered, bearing, viaFlow);
  const thatBear = warningsThatBear(readAnalysisWarnings(store, snapshot.id), walk, direction);
  // A component the org did not list is named apart, and is none of the warnings the answer counts (decision record
  // 0226).
  const reported = thatBear.flatMap(({ notListed: from, missedTo }) =>
    from === undefined || from.name === null || missedTo === undefined
      ? []
      : [{ type: from.type, name: from.name, refersTo: missedTo as ComponentKey }],
  );
  // With a depth, a component that refers to a result of the last depth is beyond it, as one the snapshot holds would
  // be: it is not named, and the answer says that references lead further. One that the answer names all the same, for
  // a component nearer to the start, is found as such a component would be, and leads no further.
  const nearest = new Map<string, number>();
  for (const result of walk.results) {
    const key = wholeOf(result.key);
    nearest.set(key, Math.min(nearest.get(key) ?? result.depth, result.depth));
  }
  for (const key of walk.start) nearest.set(wholeOf(key), 0);
  const notListed = reported
    .filter((one) => depth === undefined || (nearest.get(one.refersTo) ?? 0) < depth)
    .sort((a, b) => byCodeUnit(a.type, b.type) || byCodeUnit(a.name, b.name) || byCodeUnit(a.refersTo, b.refersTo));
  const sameComponent = (one: { readonly type: string; readonly name: string }): string =>
    JSON.stringify([one.type, one.name]);
  const named = new Set(notListed.map(sameComponent));
  const furtherNotListed = reported.some((one) => !named.has(sameComponent(one)));
  // The types of which Salesforce may report more such components than the reading holds.
  const ofTypes = thatBear.flatMap(({ notListed: from }) => (from?.name === null ? [from.type] : []));
  const notListedCutOff = [...new Set(ofTypes)].sort(byCodeUnit);
  // What Salesforce hides is counted apart: nothing can be corrected for it (decision record 0253).
  const hidden = thatBear.filter((warning) => warning.hidesCode === true);
  const ofAnalysis = thatBear.length - reported.length - ofTypes.length - hidden.length;
  const issues = {
    read,
    analysis: analysisErrors,
    analysisWarnings: readWarnings + ofAnalysis,
    hiddenCode: hiddenCodeOf(hidden.map((warning) => warning.componentKey)),
  };
  // A component of a package that the org listed and did not hand out makes no type partial where no reference of
  // the snapshot names it: no chain of references goes through it. An answer that keeps the components of
  // packages as the thing that refers counts every one, as it can be a result (decision record 0076).
  const keepsPackages = direction === 'incoming' && query.packages === true;
  const ofPackages = keepsPackages ? new Map<string, number>() : countMissingOfPackagesNothingNames(store, snapshot.id);
  // A type that is read in part stays among those that are not analysed where what is not read of it can name
  // what the answer is about (decision record 0101).
  const gaps = impactGaps(types, issues, analysis.types, unlisted, ofPackages, analysis.readInPart);
  // What a component refers to is known once the component is analysed, whatever else the snapshot holds. For
  // that question, a type counts only if the component, something it contains or a result is of it. And what
  // a component refers to that the snapshot does not hold is not known at all. For what refers to a component,
  // a type counts unless what its components can name is known and none of it is of the answer. Once one counts,
  // what is analysed and no result can refer to the component through it (decision record 0073).
  const notCovered =
    direction === 'incoming'
      ? { ...gaps, notAnalysed: namingTypes(gaps.notAnalysed, walked, covered), notListed, notListedCutOff }
      : { ...gaps, notAnalysed: gaps.notAnalysed.filter((gap) => walked.has(gap.type)), notHeld: walk.notHeld };

  const flows = new Set(
    [start.key, ...results.map((result) => result.key)].map(flowOf).filter((flow) => flow !== null),
  );
  // A class counts once, whether the answer holds it, members of it or both (decision record 0081). A member of a
  // test class is a test with its class, so the class of a test is looked up where the answer does not hold it,
  // once. Apex allows `@isTest` on a top-level class only, so the top-level class is the one that counts.
  const listed = new Map(results.map((result) => [result.key, result]));
  const testClasses = new Map<ComponentKey, boolean>();
  for (const result of results) {
    if (!result.test || result.type !== 'ApexClass') continue;
    const hash = result.key.indexOf('#');
    const top = (hash === -1 ? result.key : result.key.slice(0, hash)) as ComponentKey;
    if (testClasses.has(top)) continue;
    const holder = listed.get(top) ?? graph.find(top);
    testClasses.set(top, holder === undefined ? false : 'test' in holder ? holder.test : impactComponent(holder).test);
  }
  const isElement = start.key.startsWith('Flow:') && start.key.includes('#element:');

  return {
    snapshot: {
      id: snapshot.id,
      source: snapshot.source,
      kind: snapshot.kind,
      status: snapshot.status,
      finishedAt: snapshot.finishedAt,
      analysedBy: analysis.engineVersion,
      definitionsFrom: analysis.definitionsFrom,
    },
    component: { ...impactComponent(start), package: packages.of(start.key) },
    sameName,
    overloads: overloads.map((overload) => overload.key),
    parts: walk.parts,
    elementOf: isElement ? (flowOf(start.key) ?? null) : null,
    direction,
    depth: depth ?? null,
    beyondDepth: walk.beyondDepth || furtherNotListed,
    minConfidence,
    limit: limit ?? null,
    change,
    verdicts:
      change === null
        ? null
        : (Object.fromEntries(
            VERDICTS.map((verdict) => [verdict, kept.filter((result) => result.verdict === verdict).length]),
          ) as Record<Verdict, number>),
    results,
    testClasses: [...testClasses.values()].filter(Boolean).length,
    packagesLeftOut: found.length - kept.length,
    beyondLimit: kept.length - results.length,
    unresolved: walk.unresolved,
    newerVersions: newerVersionsOf(store, snapshot.id, flows),
    complete: coversEverything(notCovered) && kept.length === results.length,
    notCovered,
    mayMiss: mayMissSomething(notCovered),
  };
}
