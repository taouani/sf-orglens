/**
 * The analysis of a snapshot: the components its files make up and the references between them (decision
 * record 0043).
 *
 * A snapshot is analysed from the files it holds, never from the source: the files of a snapshot do not change,
 * so the same snapshot can be analysed again by a later version of the engine, and a snapshot that was just
 * taken is analysed in the same way as one that was taken long ago.
 *
 * The analysis belongs to the snapshot and is not part of its reading. Whether a snapshot is `complete` or
 * `partial` says what was read. Whether its analysis is complete is said by the analysis.
 */
import { EngineError, type JsonValue } from '../core/errors.ts';
import { buildKey } from '../core/keys.ts';
import { engineVersion } from '../core/version.ts';
import { crossCheck, crossCheckIssues, relationshipsNotFollowed, type CrossCheck } from '../engines/cross-check.ts';
import type { AnalysisIssue } from '../extraction/analysed.ts';
import { loadApexReader } from '../extraction/apex-reader.ts';
import { textOf } from '../extraction/values.ts';
import { childOf, readXml } from '../extraction/xml.ts';
import type { ObjectDescription } from '../sources/describe.ts';
import type { ProjectLayout } from '../sources/project.ts';
import { resolveComponents, type ResolvedComponent } from '../sources/resolve.ts';
import { pathDetails, type SourceTree } from '../sources/tree.ts';
import { readAnalysis, readOriginCoverage, writeAnalysis, type DefinitionsFrom } from '../store/analysis.ts';
import {
  readDependencyReading,
  readDependencyRows,
  readFlowVersionIds,
  readListedIds,
  type ListedId,
} from '../store/dependencies.ts';
import { objectsWithFiles, readDescriptions, readObjectList } from '../store/descriptions.ts';
import type { Store } from '../store/open.ts';
import { readIssuesOf, snapshotTree, type StoredIssue } from '../store/snapshots.ts';
import { asEngineError } from './boundary.ts';
import { readOrgDefinitions, type DefinitionsWanted } from './org-definitions.ts';
import { shippedStandardModel, standardObjectsFor } from './standard-model.ts';

/** What the analyser of one origin of references looked at and found in a snapshot. */
export interface OriginReport {
  /** Where its references come from, such as `parser:xml` or `parser:formula`. */
  readonly origin: string;
  /** Components the analyser looked at. For `parser:formula`: the components that hold a formula. */
  readonly components: number;
  /**
   * Files the analyser tried to read and could not. For `parser:formula`: the files with a formula that was
   * not read as a whole. The names of such a formula are recorded all the same, as `probable`.
   */
  readonly failedFiles: number;
  /** References it found. */
  readonly references: number;
  /** How many of them name a target that was not found. */
  readonly unresolved: number;
  /** Paths of names it could not walk to their end. What stands behind the point where it stopped has no reference. */
  readonly pathsNotFollowed: number;
  /**
   * What its names in texts came to, for `parser:apex` (decision record 0093). `null` for an origin that reads no
   * names in texts, and for an analysis that a version before this one wrote.
   */
  readonly texts: TextsReport | null;
}

/** The names that an analyser read in texts, by the step of decision record 0012 that found them. */
export interface TextsReport {
  /** References to names in a text that is one literal of the code, as the code writes it (step 1). */
  readonly written: number;
  /** References to names that metadata holds: a field of a record of custom metadata, or a field set (step 2). */
  readonly metadata: number;
  /** References to names in a text that the code builds, or that a method gives back or is handed (step 3). */
  readonly built: number;
  /** `possible` references to an object, where a part of a text is not known. */
  readonly possible: number;
  /** Paths not followed that a text leads to, where what a text names is not known. */
  readonly pathsNotFollowed: number;
}

/** The analysis a snapshot has. */
export interface AnalysisReport {
  /** The version of the engine that analysed the snapshot. */
  readonly engineVersion: string;
  readonly analysedAt: string;
  /** The components of the snapshot, with the parts the analysis found inside files and the objects it only names. */
  readonly components: number;
  readonly references: number;
  /**
   * False if an issue of the analysis is an error: a file of the snapshot could not be read or placed, or a
   * component could not be analysed. An answer that rests on the analysis can then miss something.
   */
  readonly complete: boolean;
  /**
   * The snapshot of the org or the sandbox that a repository tracks, where what no file of the repository defines was
   * looked up in it (`org_definitions`, decision record 0254). It can have been deleted since. `null` for a snapshot of
   * an org, for a repository whose source does not ask for it, and where the org had no snapshot.
   */
  readonly definitionsFrom: DefinitionsFrom | null;
  /** In the order of the reference vocabulary. */
  readonly origins: readonly OriginReport[];
}

const now = (): string => new Date().toISOString();

/** A snapshot as the analysis needs it: its number, the kind of its source, and the layout its files were read with. */
interface Analysable {
  readonly id: number;
  /** A snapshot of an org or a sandbox, or of a Git repository (`git`). */
  readonly kind: 'org' | 'sandbox' | 'git';
  /** `null` for the standard layout, which a snapshot of an org always has. */
  readonly layout: ProjectLayout | null;
  /** Where what the files of a repository do not define is looked up (decision record 0254). */
  readonly definitions?: DefinitionsWanted | undefined;
}

/**
 * Analyses a finished snapshot and stores the result. An analysis the snapshot had before is replaced.
 *
 * A file that cannot be read or understood costs that file, and an issue says so. What this throws is a failure
 * of the analysis as a whole: the database, or a fault of the engine. The snapshot is not changed by either.
 */
async function analyseSnapshot(store: Store, snapshot: Analysable): Promise<void> {
  // The readers are most of the code of the engine. Only an analysis loads them, so that a command that analyses nothing
  // starts without them (decision record 0134).
  const { analyseSource, readsApex } = await import('../extraction/analyse.ts');
  const tree = snapshotTree(store, snapshot.id);
  // The files are placed with the layout the snapshot keeps: the one its source had when it was read. Neither
  // the folder the command runs in nor the source as it is today plays a part.
  const resolution = await resolveComponents(tree, [''], snapshot.layout);
  // The grammar of Apex is loaded only for a snapshot that holds Apex (decision record 0083).
  const apex = readsApex(resolution.components) ? await loadApexReader() : undefined;
  // A snapshot of an org can hold the descriptions of its objects, which the resolver of Apex checks names against
  // and every reader walks a relationship by (decision records 0080, 0087 and 0141). They are read from the store, so
  // the analysis needs no org.
  const descriptions = readDescriptions(store, snapshot.id);
  // And the list of the objects of the org, which makes an object of Salesforce known that the snapshot holds no file
  // of (decision record 0168).
  const listed = readObjectList(store, snapshot.id);
  const objects = listed?.state === 'whole' ? listed.objects : undefined;
  // The model of the standard objects that the engine ships: every object of it for a snapshot of a repository, and
  // for a snapshot of an org only those the org did not describe, of which the snapshot holds no file and which the
  // org lists (decision records 0187 and 0207).
  const standard = standardObjectsFor(
    shippedStandardModel(),
    snapshot.kind === 'git'
      ? undefined
      : { described: descriptions, withFiles: objectsWithFiles(store, snapshot.id), listed: objects },
  );
  // What no file of a repository defines is looked up in a snapshot of the org it tracks, where its source says so
  // (decision record 0254).
  const wanted = snapshot.kind === 'git' ? snapshot.definitions : undefined;
  const org = wanted === undefined ? null : await readOrgDefinitions(store, wanted);
  // The components the org listed, with their ids: a class that Salesforce names by its id is found by it (decision
  // record 0202), and the cross-check matches the rows of the Dependency API by them.
  const listedIds = readListedIds(store, snapshot.id);
  const classIds = classIdsOf(listedIds);
  const analysis = analyseSource(tree, resolution.components, {
    ...(apex === undefined ? {} : { apex }),
    ...(descriptions.length === 0 ? {} : { descriptions }),
    ...(objects === undefined ? {} : { objects }),
    ...(standard.length === 0 ? {} : { standard }),
    ...(classIds.size === 0 ? {} : { classIds }),
    ...(org === null ? {} : { org: org.definitions }),
    ...(resolution.duplicates.length === 0 ? {} : { duplicates: resolution.duplicates }),
  });

  const issues: AnalysisIssue[] = [];
  for (const problem of resolution.problems) {
    issues.push({
      severity: 'error',
      code: 'RESOLVE_FAILED',
      message: `${problem.at} could not be read as metadata: ${problem.message}`,
      componentKey: null,
      details: { at: problem.at },
    });
  }
  // Every file of a snapshot was stored as a file of a component. One that belongs to none now would be left
  // out without a word. It is a file whose component lost another file while the source was read, such as a
  // class whose -meta.xml file went away, or a file that another version of the library places differently.
  if (resolution.unresolved.length > 0) {
    const count = resolution.unresolved.length;
    issues.push({
      severity: 'error',
      code: 'FILES_NOT_PLACED',
      message: `${String(count)} ${count === 1 ? 'file of the snapshot belongs' : 'files of the snapshot belong'} to no metadata component, and ${count === 1 ? 'was' : 'were'} not analysed. A file of ${count === 1 ? 'its' : 'their'} component is missing from the snapshot, or this version of OrgLens places ${count === 1 ? 'it' : 'them'} differently. The first: ${resolution.unresolved[0] ?? ''}`,
      componentKey: null,
      details: pathDetails(resolution.unresolved),
    });
  }
  if (wanted !== undefined && org === null) {
    issues.push({
      severity: 'info',
      code: 'ORG_DEFINITIONS_NOT_FOUND',
      message: `org_definitions of the source is true, and there was no snapshot of "${wanted.source}" to take definitions from. The repository was analysed from its own files alone. Take a snapshot of "${wanted.source}" if there is none yet, and then analyse the repository again.`,
      componentKey: null,
      details: { source: wanted.source },
    });
  }
  for (const issue of analysis.issues) issues.push(issue);

  // A snapshot of an org can hold what the Dependency API of Salesforce said about the org. It is held against
  // what this analysis found, every time the snapshot is analysed: a later version that finds more is measured
  // against the same rows, without the org.
  let compared: CrossCheck | null = null;
  const reading = readDependencyReading(store, snapshot.id);
  if (reading !== undefined && reading.state !== 'none') {
    compared = crossCheck({
      rows: readDependencyRows(store, snapshot.id),
      listed: listedIds,
      components: analysis.components,
      // The types an answer reads, and those it reads in part (decision records 0100 and 0101).
      analysedTypes: [...analysis.types, ...analysis.readInPart],
      // For which types the rows of a component the org did not list may be missing (decision record 0226).
      scope: reading.scope,
      readingWhole: reading.state === 'whole',
      // A row from a flow carries the id of a version, and only the rows of the version the snapshot holds are
      // compared (decision record 0067). Where a newer version is noted, the snapshot holds the active one.
      flowVersions: readFlowVersionIds(store, snapshot.id),
      newerVersions: readIssuesOf(store, snapshot.id, 'FLOW_NEWER_VERSION').flatMap((note) =>
        note.componentKey === null ? [] : [note.componentKey],
      ),
      // A class or a trigger that did not follow a relationship can lack a pair to the object at its end (decision
      // record 0183). A row names the class, not a member.
      notFollowed: relationshipsNotFollowed(analysis.issues),
      // A flow can lack a pair to one of the objects a lookup of several objects leads to, and a knowledge article type
      // one to its record page, where no file names them (decision record 0193). The files are read only for such a pair.
      several: severalOf(descriptions),
      ...filesForTheCrossCheck(tree, resolution.components),
    });
    for (const issue of crossCheckIssues(compared, analysis.types)) issues.push(issue);
  }

  writeAnalysis(store, snapshot.id, {
    engineVersion: engineVersion(),
    analysedAt: now(),
    types: analysis.types,
    readInPart: analysis.readInPart,
    components: analysis.components,
    work: analysis.work,
    issues,
    crossCheck: compared === null ? null : (compared as unknown as Readonly<Record<string, JsonValue>>),
    // A comparison of the snapshot reads the components from here instead of resolving the files again (decision
    // record 0151).
    resolution,
    definitionsFrom: org?.from ?? null,
  });
}

/**
 * The classes an org listed, by the first 15 characters of the id it listed each with, which is the id Salesforce writes
 * where it names a class by its id, with the name each came back with (decision record 0202). Two classes of one such
 * id, which no org lists, name neither.
 */
export function classIdsOf(listed: readonly ListedId[]): Map<string, string> {
  const byId = new Map<string, string | null>();
  for (const { type, fullName, id } of listed) {
    if (type !== 'ApexClass' || id === null || id.length < 15) continue;
    const short = id.slice(0, 15);
    byId.set(short, byId.has(short) && byId.get(short) !== fullName ? null : fullName);
  }
  return new Map([...byId].flatMap(([id, name]) => (name === null ? [] : [[id, name] as const])));
}

/**
 * For each lookup field that an org described with more than one object, such as `WhatId` of `Task`, by its key, the
 * keys of the objects it can lead to (decision record 0193).
 */
export function severalOf(descriptions: readonly ObjectDescription[]): Map<string, Set<string>> {
  const several = new Map<string, Set<string>>();
  for (const description of descriptions) {
    for (const field of description.fields) {
      if (field.referenceTo.length < 2) continue;
      const lookup = keyOrNull('CustomField', `${description.name}.${field.name}`);
      if (lookup === null) continue;
      for (const to of field.referenceTo) {
        const target = keyOrNull('CustomObject', to);
        if (target !== null) several.set(lookup, (several.get(lookup) ?? new Set<string>()).add(target));
      }
    }
  }
  return several;
}

const keyOrNull = (type: string, fullName: string): string | null => {
  try {
    return buildKey({ type, fullName });
  } catch {
    return null;
  }
};

/**
 * The list of the objects that a field a process sets can lead to, which Process Builder writes into the file of a
 * flow beside the field and its label, separated by `;`, as `Account;Case;...` for the field `WhatId` of a task: it
 * refers to none of them. A value of one object, or of none, is kept (decision record 0206).
 */
const PROCESS_BUILDER_TARGETS =
  /<processMetadataValues>\s*<name>leftHandSideReferenceTo<\/name>\s*<value>\s*<stringValue>[^<;]*;[^<]*<\/stringValue>\s*<\/value>\s*<\/processMetadataValues>/gu;

/**
 * What the cross-check reads of the files of a component, for the two reasons of decision record 0193: whether a file
 * of a component holds a name as a word, and which object a Lightning page is the record page of. A file is read when
 * a pair asks for it, once. A file that cannot be read as text holds every name and is the record page of nothing, and so
 * is a component of which no file is known. Of the files of a flow, the lists of objects that Process Builder writes
 * for a field a process sets hold no word (decision record 0206).
 */
export function filesForTheCrossCheck(
  tree: SourceTree,
  components: readonly ResolvedComponent[],
): { names: (key: string, name: string) => boolean; recordPageOf: (key: string) => string | null } {
  let byKey: Map<string, readonly string[]> | null = null;
  /** The files of the flows, in which the lists of Process Builder hold no word (decision record 0206). */
  const ofFlows = new Set<string>();
  const filesOf = (key: string): readonly string[] | undefined => {
    if (byKey === null) {
      byKey = new Map();
      // Two components whose names differ only in case have one key (decision record 0145): the files of both count.
      for (const component of components) {
        const own = keyOrNull(component.type, component.fullName);
        if (own !== null) byKey.set(own, [...(byKey.get(own) ?? []), ...component.files]);
        if (component.type === 'Flow') for (const path of component.files) ofFlows.add(path);
      }
    }
    return byKey.get(key);
  };
  const texts = new Map<string, string | null>();
  /** The text of a file in which a name is looked for as a word. */
  const textOfFile = (path: string): string | null => {
    if (!texts.has(path)) {
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(tree.read(path));
        texts.set(path, ofFlows.has(path) ? text.replace(PROCESS_BUILDER_TARGETS, '') : text);
      } catch {
        texts.set(path, null);
      }
    }
    return texts.get(path) ?? null;
  };
  return {
    names: (key, name) => {
      // Only the characters of the syntax of a pattern are escaped: in a pattern of Unicode, any other escape is an
      // error.
      const word = new RegExp(`(?<![A-Za-z0-9_])${name.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&')}(?![A-Za-z0-9_])`, 'iu');
      const files = filesOf(key);
      // A component of which no file is known holds every name, as one whose file cannot be read does.
      if (files === undefined || files.length === 0) return true;
      return files.some((path) => {
        const text = textOfFile(path);
        return text === null || word.test(text);
      });
    },
    recordPageOf: (key) => {
      const file = filesOf(key)?.find((path) => path.endsWith('.flexipage-meta.xml'));
      if (file === undefined) return null;
      let bytes: Uint8Array;
      try {
        bytes = tree.read(file);
      } catch {
        return null;
      }
      const { document } = readXml(bytes);
      if (document?.root.local !== 'FlexiPage') return null;
      if (textOf(childOf(document.root, 'type'))?.trim() !== 'RecordPage') return null;
      const object = textOf(childOf(document.root, 'sobjectType'))?.trim();
      return object === undefined || object === '' ? null : keyOrNull('CustomObject', object);
    },
  };
}

/** The errors that say that the analysis of a stored snapshot failed as a whole. */
const analysisFailures = new WeakSet<EngineError>();

/** Whether an error says that a snapshot is stored and that its analysis failed as a whole. */
export const isAnalysisFailure = (error: unknown): error is EngineError =>
  error instanceof EngineError && analysisFailures.has(error);

/**
 * Analyses a snapshot that is stored. If the analysis fails as a whole, the error says that the snapshot is
 * there and how the analysis is tried again.
 */
export async function analyseStored(store: Store, source: string, snapshot: Analysable): Promise<void> {
  try {
    await analyseSnapshot(store, snapshot);
  } catch (error) {
    // The same error as the one that would leave the engine for it: with its code, and with a message of
    // another program redacted.
    const known = asEngineError(error);
    const again = `Analyse it with: orglens analyse ${source} --snapshot ${String(snapshot.id)}`;
    const failure = new EngineError(
      known.code,
      `Snapshot #${String(snapshot.id)} of the source "${source}" is stored, and its analysis failed. ${known.message}`,
      {
        hint: known.hint === undefined ? again : `${known.hint} ${again}`,
        details: { ...known.details, source, snapshot: snapshot.id },
        cause: error,
      },
    );
    analysisFailures.add(failure);
    throw failure;
  }
}

/**
 * The cross-check of a snapshot of an org: how the Dependency API of Salesforce was read for it, and what the
 * comparison with the analysis found (decision record 0045).
 */
export interface CrossCheckReport {
  /**
   * - `whole`: no answer shows that a row is missing (decision record 0069).
   * - `partial`: rows are missing, or may be, because a query was cut off or failed, or because rows were asked
   *   for per component and nothing shows that the org listed every component. A pair without a row says less
   *   then.
   * - `none`: the org answered no query. Nothing was compared.
   */
  readonly state: 'whole' | 'partial' | 'none';
  readonly readAt: string;
  /** Requests that were sent to the org for it. */
  readonly requests: number;
  /** The rows the snapshot holds. */
  readonly rows: number;
  /**
   * Queries that were cut off: near the limit of rows with no smaller part to ask for, or shown to be cut off by
   * the other queries (decision record 0069).
   */
  readonly queriesCutOff: number;
  /** Queries that failed and whose rows no other query gave. */
  readonly queriesFailed: number;
  /**
   * Queries near the limit, or that failed, whose rows were asked for per component, for more components than one
   * query can name. Every row of a component the org listed was read. A row of a component it did not list would be
   * missing.
   */
  readonly queriesNotProven: number;
  /** The code of the first failure, or `null`. */
  readonly code: string | null;
  /**
   * What the comparison found. `null`: nothing was compared, because the API gave nothing or the snapshot is
   * not analysed.
   */
  readonly comparison: CrossCheck | null;
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isPairs = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.every((one: unknown) => {
    const { from, to } = (one ?? {}) as { from?: unknown; to?: unknown };
    return typeof from === 'string' && typeof to === 'string';
  });

/** The fields of a comparison that are counts. */
const COUNTS = [
  'rows',
  'rowsNotAnalysed',
  'rowsNotMatched',
  'rowsNotHeld',
  'rowsOtherVersion',
  'rowsCompared',
  'pairs',
  'agreed',
  'coveredByPart',
] as const;

/**
 * A comparison as it was stored, or `null` if what is stored is not one this version can show. Another version
 * may have stored it. What is handed out has the fields of this version and no other, so that the output keeps
 * its form.
 */
export function storedComparison(stored: Readonly<Record<string, JsonValue>> | null): CrossCheck | null {
  if (stored === null) return null;
  if (!COUNTS.every((name) => isCount(stored[name]))) return null;
  const {
    missed,
    notRead,
    throughComponent,
    throughBundle,
    noMetadata,
    throughLookup,
    byApplication,
    ofAggregate,
    polymorphic,
    recordPage,
    notFollowed,
    onlyOrgLens,
    notAnalysed,
    notReported,
    notListed,
    fromNotListed,
  } = stored;
  // A comparison stored before a version that compares classes, components and pages has no `notRead`, and did not
  // compare their rows (decision record 0100).
  if (!isPairs(missed) || !isPairs(notRead) || !isPairs(onlyOrgLens)) return null;
  // One stored before the pairs to an object without metadata were counted apart has no `noMetadata`, and counted
  // them in `missed`, as it is shown (decision record 0110).
  if (noMetadata !== undefined && !isPairs(noMetadata)) return null;
  // One stored before the pairs from a flow to the object a lookup field it names leads to were counted apart has no
  // `throughLookup`, and counted them in `missed`, as it is shown (decision record 0159).
  if (throughLookup !== undefined && !isPairs(throughLookup)) return null;
  // One stored before the pages that an application assigns to an object were counted apart has no `byApplication`,
  // and counted them in `missed`, as it is shown (decision record 0160).
  if (byApplication !== undefined && !isPairs(byApplication)) return null;
  // One stored before the fields of the object of a query with an aggregate function were counted apart has no
  // `ofAggregate`, and counted them in `missed`, as it is shown (decision record 0172).
  if (ofAggregate !== undefined && !isPairs(ofAggregate)) return null;
  // One stored before the objects behind a relationship that was not followed were counted apart has no `notFollowed`,
  // and counted them in `missed`, as it is shown (decision record 0183).
  if (notFollowed !== undefined && !isPairs(notFollowed)) return null;
  // One stored before the pairs of a flow to an object of a lookup of several objects, and of a knowledge article type
  // to its record page, were counted apart has neither, and counted them in `missed`, as it is shown (decision record
  // 0193).
  if (polymorphic !== undefined && !isPairs(polymorphic)) return null;
  if (recordPage !== undefined && !isPairs(recordPage)) return null;
  // One stored before the pairs of an email template through a Visualforce component it holds were counted apart has no
  // `throughComponent`, and counted them in `missed`, as it is shown (decision record 0198).
  if (throughComponent !== undefined && !isPairs(throughComponent)) return null;
  // One stored before the pairs of an Aura component through the components it holds, extends or names were counted
  // apart has no `throughBundle`, and counted them in `missed`, as it is shown (decision record 0199).
  if (throughBundle !== undefined && !isPairs(throughBundle)) return null;
  const isTally = (value: unknown, name: 'type' | 'reason', count: 'rows' | 'pairs'): boolean =>
    Array.isArray(value) &&
    value.every((one: unknown) => {
      const entry = (one ?? {}) as Record<string, unknown>;
      const number = entry[count];
      return typeof entry[name] === 'string' && isCount(number) && number > 0;
    });
  if (!isTally(notAnalysed, 'type', 'rows') || !isTally(notReported, 'reason', 'pairs')) return null;
  // One stored before the components the org did not list were told apart has neither list, and counted their rows
  // in `rowsNotMatched` alone, as it is shown (decision record 0226).
  const isNotListed = (value: unknown): boolean =>
    isTally(value, 'type', 'rows') &&
    (value as unknown[]).every((one) => {
      const { components, whole } = one as Record<string, unknown>;
      return isCount(components) && components > 0 && typeof whole === 'boolean';
    });
  const isFromNotListed = (value: unknown): boolean =>
    Array.isArray(value) &&
    value.every((one: unknown) => {
      const { type, name, to } = (one ?? {}) as Record<string, unknown>;
      return typeof type === 'string' && typeof name === 'string' && typeof to === 'string';
    });
  if (notListed !== undefined && !isNotListed(notListed)) return null;
  if (fromNotListed !== undefined && !isFromNotListed(fromNotListed)) return null;
  const pairs = (value: unknown): CrossCheck['missed'] =>
    (value as CrossCheck['missed']).map(({ from, to }) => ({ from, to }));
  const count = (name: (typeof COUNTS)[number]): number => stored[name] as number;
  return {
    rows: count('rows'),
    rowsNotAnalysed: count('rowsNotAnalysed'),
    notAnalysed: (notAnalysed as unknown as CrossCheck['notAnalysed']).map(({ type, rows }) => ({ type, rows })),
    rowsNotMatched: count('rowsNotMatched'),
    notListed:
      notListed === undefined
        ? []
        : (notListed as unknown as CrossCheck['notListed']).map(({ type, components, rows, whole }) => ({
            type,
            components,
            rows,
            whole,
          })),
    fromNotListed:
      fromNotListed === undefined
        ? []
        : (fromNotListed as unknown as CrossCheck['fromNotListed']).map(({ type, name, to }) => ({ type, name, to })),
    rowsNotHeld: count('rowsNotHeld'),
    rowsOtherVersion: count('rowsOtherVersion'),
    rowsCompared: count('rowsCompared'),
    pairs: count('pairs'),
    agreed: count('agreed'),
    coveredByPart: count('coveredByPart'),
    missed: pairs(missed),
    notRead: pairs(notRead),
    throughComponent: throughComponent === undefined ? [] : pairs(throughComponent),
    throughBundle: throughBundle === undefined ? [] : pairs(throughBundle),
    noMetadata: noMetadata === undefined ? [] : pairs(noMetadata),
    throughLookup: throughLookup === undefined ? [] : pairs(throughLookup),
    byApplication: byApplication === undefined ? [] : pairs(byApplication),
    ofAggregate: ofAggregate === undefined ? [] : pairs(ofAggregate),
    polymorphic: polymorphic === undefined ? [] : pairs(polymorphic),
    recordPage: recordPage === undefined ? [] : pairs(recordPage),
    notFollowed: notFollowed === undefined ? [] : pairs(notFollowed),
    onlyOrgLens: pairs(onlyOrgLens),
    notReported: (notReported as unknown as CrossCheck['notReported']).map(({ reason, pairs: n }) => ({
      reason,
      pairs: n,
    })),
  };
}

/** The cross-check of a snapshot, or `null` for a snapshot for which the Dependency API was not asked. */
export function crossCheckReport(store: Store, snapshotId: number): CrossCheckReport | null {
  const reading = readDependencyReading(store, snapshotId);
  if (reading === undefined) return null;
  return {
    state: reading.state,
    readAt: reading.readAt,
    requests: reading.requests,
    rows: reading.rows,
    queriesCutOff: reading.cutOff,
    queriesFailed: reading.failed,
    queriesNotProven: reading.unproven,
    code: reading.code,
    comparison: storedComparison(readAnalysis(store, snapshotId)?.crossCheck ?? null),
  };
}

/** The analysis of a snapshot, or `null` for a snapshot that was not analysed. `issues` are those of the snapshot. */
export function analysisReport(
  store: Store,
  snapshotId: number,
  issues: readonly StoredIssue[],
): AnalysisReport | null {
  const analysis = readAnalysis(store, snapshotId);
  if (analysis === undefined) return null;
  const ofAnalysis = issues.filter((issue) => issue.stage === 'analysis');
  const notFollowed = new Map<string, number>();
  for (const issue of ofAnalysis) {
    const origin = issue.details?.['origin'];
    if (issue.code === 'PATH_NOT_FOLLOWED' && typeof origin === 'string') {
      notFollowed.set(origin, (notFollowed.get(origin) ?? 0) + 1);
    }
  }
  return {
    engineVersion: analysis.engineVersion,
    analysedAt: analysis.analysedAt,
    components: analysis.components,
    references: analysis.references,
    complete: !ofAnalysis.some((issue) => issue.severity === 'error'),
    definitionsFrom: analysis.definitionsFrom,
    origins: readOriginCoverage(store, snapshotId).map((one) => ({
      origin: one.origin,
      components: one.components,
      failedFiles: one.failedFiles,
      references: one.references,
      unresolved: one.unresolved,
      pathsNotFollowed: notFollowed.get(one.origin) ?? 0,
      texts: one.texts ?? null,
    })),
  };
}
