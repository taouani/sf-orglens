/**
 * The answer about who is given access to a component in one snapshot (decision record 0131).
 *
 * The engine finds the grants and the code (`engines/access.ts`). This module finds the snapshot and the component,
 * refuses a component that nothing grants, and puts next to the answer what it does not cover.
 */
import { EngineError } from '../core/errors.ts';
import type { ComponentKey } from '../core/keys.ts';
import {
  ACCESS_TYPES,
  APEX_TYPES,
  CODE_TYPES,
  findAccess,
  GRANTED_TYPES,
  NOT_TOLD,
  whoRuns,
  type AccessCode,
  type AccessGrant,
  type AccessMuted,
  type AccessWithoutGrant,
  type FlowRun,
} from '../engines/access.ts';
import {
  coversEverything,
  findComponent,
  impactComponent,
  impactGaps,
  mayMissSomething,
  type ImpactGaps,
} from '../engines/impact.ts';
import { hiddenCodeOf, warningsThatBear } from '../engines/warnings.ts';
import { sqlGraph } from '../store/graph.ts';
import { countInventory } from '../store/journal.ts';
import type { Store } from '../store/open.ts';
import { readPackages } from '../store/packages.ts';
import {
  countAnalysisErrorsOf,
  countIssues,
  readAnalysisWarnings,
  readCoverage,
  readIssuesOf,
} from '../store/snapshots.ts';
import { analysedSnapshot, flowsWithoutAccess, type ImpactReport, type ImpactReportComponent } from './impact.ts';
import { filesOfSnapshot } from './show.ts';

export interface AccessQuery {
  /** The snapshot to ask. Default: the latest finished snapshot of the source. */
  readonly snapshot?: number | undefined;
}

/** Of a profile, a permission set or a muting permission set: the managed package it is of (decision record 0076). */
interface OfPackage {
  /** The prefix of the managed package installed in the org that it is of, or `null`. */
  readonly package: string | null;
}

/** Who is given access to a component in one snapshot, and the code that reads or writes it. */
export interface AccessReport {
  readonly snapshot: ImpactReport['snapshot'];
  /** The component that was asked about. */
  readonly component: ImpactReportComponent;
  /**
   * The keys of the other components of the same name, sorted, where the component was named by its name alone and
   * the name fits an object and more: the answer is about the object (decision record 0064).
   */
  readonly sameName: readonly ComponentKey[];
  /**
   * For a flow: what its file says of who runs it. Where the flow is active, does not restrict who runs it and is not
   * started by Salesforce, the user permissions `RunFlow` and `ManageInteraction` each let a user run it without a grant
   * (decision records 0247 and 0248).
   * `null` for a component of another type.
   */
  readonly flow: FlowRun | null;
  /** The profiles and the permission sets that grant it, profiles first, each with the groups that hold a set. */
  readonly grants: readonly (AccessGrant & OfPackage)[];
  /** The muting permission sets that take something of it away from the permission sets of their groups. */
  readonly muted: readonly (AccessMuted & OfPackage)[];
  /**
   * For an object, a field, and a flow that a user can run without a grant: the user permissions and what a grant of
   * the object of a field gives that can give access without a grant on it, which the answer looked for. Empty lists for
   * any other.
   */
  readonly withoutGrantLookedFor: { readonly user: readonly string[]; readonly ofObject: readonly string[] };
  /**
   * The profiles and the permission sets that hold one of them. Of an object or a field, the answer does not decide what
   * they give.
   */
  readonly withoutGrant: readonly (AccessWithoutGrant & OfPackage)[];
  /** For an object or a field: each read and write of it in Apex, by member and place. Empty for any other. */
  readonly code: readonly AccessCode[];
  /**
   * True if nothing is known that the answer could miss: `notCovered` holds nothing, and of a flow that a user can run
   * the snapshot tells whether it is restricted.
   */
  readonly complete: boolean;
  /**
   * What the answer does not cover, of the types it reads: the four types that give access, and for an object or a
   * field the classes and the triggers.
   */
  readonly notCovered: ImpactGaps;
  /** True if something of those types was not read, or the reading or the analysis had an error. */
  readonly mayMiss: boolean;
}

/**
 * Answers who is given access to a component from the database. Reads only. The component is of a type that a
 * profile or a permission set can grant, and is no part of another, such as a method of a class.
 */
export function accessOf(store: Store, source: string, component: string, query: AccessQuery = {}): AccessReport {
  const { snapshot, analysis } = analysedSnapshot(store, source, query.snapshot);
  const types = readCoverage(store, snapshot.id);
  const graph = sqlGraph(store, snapshot.id);
  const { component: found, sameName } = findComponent(
    graph,
    component,
    types.map((one) => one.type),
  );
  const asked = impactComponent(found);
  if (!(GRANTED_TYPES as readonly string[]).includes(asked.type) || found.key.includes('#')) {
    throw notGranted(asked.key, asked.type);
  }
  const flow = asked.type === 'Flow' ? runOfFlow(store, snapshot.id, found.key, found.version?.path ?? null) : null;
  const access = findAccess(graph, found, flow);
  const packages = readPackages(store, snapshot.id);
  const withPackage = <T extends { readonly key: ComponentKey }>(one: T): T & OfPackage => ({
    ...one,
    package: packages.of(one.key),
  });

  // What the answer covers: the four types that give access, and for an object or a field the code that reads or
  // writes it. A warning of the reading about a profile or a permission set counts, and one about the access of
  // profiles to flows only where it names the flow asked about (decision record 0129).
  const considered: string[] = [...ACCESS_TYPES, ...(CODE_TYPES.has(asked.type) ? APEX_TYPES : [])];
  const unlisted = new Set(
    [...countInventory(store, snapshot.id)].filter(([, count]) => count.unlisted > 0).map(([type]) => type),
  );
  const viaFlow = asked.type === 'Flow' && flowsWithoutAccess(store, snapshot.id, [found.key]);
  const { read, readWarnings } = countIssues(store, snapshot.id, considered, considered, viaFlow);
  // An error of the analysis counts where it is of a component of those types, or of none.
  const analysisErrors = countAnalysisErrorsOf(store, snapshot.id, considered);
  // A warning of the analysis of a component of those types counts where it can hide a grant or a read or write of
  // the component, as for what refers to it (decision record 0074).
  const ofConsidered = readAnalysisWarnings(store, snapshot.id).filter(
    (warning) => warning.componentKey !== null && considered.includes(typeOfKey(warning.componentKey)),
  );
  const holders = [...access.grants, ...access.muted, ...access.withoutGrant].map((one) => ({ key: one.key }));
  const bearing = warningsThatBear(
    ofConsidered,
    { start: [found.key], through: [], results: [...holders, ...access.codeFrom.map((key) => ({ key }))] },
    'incoming',
  );
  // The code that Salesforce hides is counted apart (decision record 0253).
  const hidden = bearing.filter((warning) => warning.hidesCode === true);
  const gaps = impactGaps(
    types,
    {
      read,
      analysis: analysisErrors,
      analysisWarnings: readWarnings + bearing.length - hidden.length,
      hiddenCode: hiddenCodeOf(hidden.map((warning) => warning.componentKey)),
    },
    analysis.types,
    unlisted,
    // The answer keeps the sets of packages, so one the org listed and did not hand out counts, as for what refers to
    // a component with `--packages` (decision record 0076).
    new Map<string, number>(),
    analysis.readInPart,
  );
  const notCovered: ImpactGaps = {
    ...gaps,
    notAnalysed: gaps.notAnalysed.filter((gap) => considered.includes(gap.type)),
    partial: gaps.partial.filter((gap) => considered.includes(gap.type)),
  };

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
    component: { ...asked, package: packages.of(asked.key) },
    sameName,
    flow,
    grants: access.grants.map(withPackage),
    muted: access.muted.map(withPackage),
    withoutGrantLookedFor: access.withoutGrantLookedFor,
    withoutGrant: access.withoutGrant.map(withPackage),
    code: access.code,
    complete: coversEverything(notCovered) && (flow?.restricted !== null || flow.trigger !== null),
    notCovered,
    mayMiss: mayMissSomething(notCovered),
  };
}

/**
 * What the file of a flow says of who runs it. Of a flow of which the snapshot holds a version that may not be the
 * active one (`FLOW_VERSION_UNKNOWN`, decision record 0062), the file tells nothing of the version a user runs.
 */
function runOfFlow(store: Store, snapshotId: number, key: ComponentKey, file: string | null): FlowRun {
  const notActive = readIssuesOf(store, snapshotId, 'FLOW_VERSION_UNKNOWN').some((one) => one.componentKey === key);
  return file === null || notActive ? NOT_TOLD : whoRuns(filesOfSnapshot(store, snapshotId).read(file));
}

const typeOfKey = (key: string): string => key.slice(0, key.indexOf(':'));

/** The error for a component that no profile or permission set grants, with what to ask about instead. */
function notGranted(key: ComponentKey, type: string): EngineError {
  const granted = (GRANTED_TYPES as readonly string[]).includes(type);
  const whole = granted && key.includes('#') ? key.slice(0, key.indexOf('#')) : null;
  return new EngineError(
    'ACCESS_NOT_GRANTED',
    whole === null
      ? `No profile or permission set grants a component of the type ${type}, such as ${key}.`
      : `Access is given to a whole ${type === 'Flow' ? 'flow' : 'class'}, not to ${key}.`,
    {
      hint:
        whole === null
          ? `Ask about an object, a field, a record type, a class, a page, a custom permission, a flow, a tab or an application.`
          : `Ask about ${whole}.`,
      details: { component: key, type },
    },
  );
}
