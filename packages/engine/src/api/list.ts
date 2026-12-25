/**
 * The answer to which components of a type a snapshot holds (decision record 0243), so that one can be named for `show`,
 * `impact` and `access`.
 *
 * The components are those the analysis of the snapshot keeps under keys of the type: a class, a flow, an object, and
 * also what another component contains by its name, such as a field of an object or a rule of a file of workflow rules.
 * A part that a key names after `#`, such as a method of a class or an element of a flow, is of no type of its own and
 * is not listed: `show` lists the parts of a component.
 */
import { EngineError } from '../core/errors.ts';
import { foldName } from '../core/keys.ts';
import { impactComponent } from '../engines/impact.ts';
import { sqlGraph, typesOfKeys, type SnapshotGraph } from '../store/graph.ts';
import type { Store } from '../store/open.ts';
import { readPackages } from '../store/packages.ts';
import {
  countAnalysisErrorsThatCost,
  readCoverage,
  readIssuesOf,
  readReadingIssues,
  type TypeCoverage,
} from '../store/snapshots.ts';
import { typesAReadingErrorCosts } from './compare.ts';
import { analysedSnapshot, type ImpactReport, type ImpactReportComponent } from './impact.ts';

export interface ListQuery {
  /** The snapshot to ask. Default: the latest finished snapshot of the source. */
  readonly snapshot?: number | undefined;
  /** A text that the name of a component has to hold, in any case. Default: every component of the type is listed. */
  readonly match?: string | undefined;
}

/** The components of one type in one snapshot. */
export interface ListReport {
  readonly snapshot: ImpactReport['snapshot'];
  /** The type, as Salesforce names it. */
  readonly type: string;
  /** The text the names were asked to hold, as it was given. `null` where every component of the type was asked for. */
  readonly match: string | null;
  /**
   * How many components of the type the snapshot holds, whatever their names. An object of which the snapshot holds
   * only parts, such as a field of a standard object, counts.
   */
  readonly held: number;
  /**
   * The line of the type in the coverage of the snapshot, as `coverage` gives it: how many components the source
   * listed, how many of them are in the snapshot with all their files, and whether it said which it has. `null` where
   * the coverage has no line of the type: its components stand in the files of other components and nothing counted
   * them, as a list view in the file of an object that holds its parts.
   */
  readonly coverage: Pick<TypeCoverage, 'listed' | 'retrieved' | 'listing'> | null;
  /** What the issues of the snapshot say it may lack of the type. Every number is 0 where they say nothing. */
  readonly mayLack: {
    /**
     * The errors of the reading that name the type, or no type: a file or a folder that could not be read, of which
     * nothing says what it held. A snapshot of an org writes such an error as a warning for a type outside the logic
     * tier, and it is counted too. What the listing tells, a component it listed that did not come back, is in
     * `coverage` and not here.
     */
    readonly readErrors: number;
    /**
     * The errors of the analysis that can have cost a component of the type: a file that could not be read or placed,
     * a name of the type that could not be given a key, and two components of the type whose names give one key, of
     * which one is kept.
     */
    readonly analysisErrors: number;
    /**
     * How many components of the type Salesforce reports references of that the org did not list, so that the snapshot
     * does not hold them (decision record 0226). Always 0 for a snapshot of a repository.
     */
    readonly notListed: number;
  };
  /**
   * False where the snapshot may hold fewer components of the type than the source has: the source lists more than
   * are in the snapshot with all their files, it refused to list them, Salesforce never lists them, the configuration
   * of the source leaves the type out, more came back than the snapshot holds as components, or a number of `mayLack`
   * is not 0.
   */
  readonly complete: boolean;
  /** The components whose names hold the text, or all of the type, sorted by key. */
  readonly components: readonly ImpactReportComponent[];
}

/** The most types a hint names. */
const TYPES_IN_A_HINT = 8;

/**
 * The type a question names, in the spelling of the keys. It is written in any case, and is a type the source said
 * something of, or one the snapshot holds a component of. Any other name is refused: nothing tells a type the source
 * has no component of from a slip of the pen, and an empty list would say that it is the first.
 */
function typeNamed(
  asked: string,
  store: Store,
  graph: SnapshotGraph,
  coverage: readonly TypeCoverage[],
  source: string,
): string {
  const wanted = foldName(asked);
  const said = coverage.map((one) => one.type);
  const named = said.find((one) => foldName(one) === wanted);
  if (named !== undefined) return named;
  // A part that stands in the file of another component can be of a type the source said nothing of. The database
  // has keys of other snapshots too, so a type counts only where this snapshot holds a component of it.
  const unsaid = typesOfKeys(store).filter((one) => !said.includes(one));
  const held = (type: string): boolean => graph.ofType(type).length > 0;
  const other = unsaid.find((one) => foldName(one) === wanted);
  if (other !== undefined && held(other)) return other;
  const types = [...said, ...unsaid.filter(held)].sort();
  const near = wanted === '' ? [] : types.filter((one) => foldName(one).includes(wanted));
  throw new EngineError('TYPE_UNKNOWN', `The snapshot knows no type "${asked}".`, {
    hint:
      near.length > 0 && near.length <= TYPES_IN_A_HINT
        ? `The types with that text in their names: ${near.join(', ')}.`
        : `The types the source lists components of are shown by: orglens coverage ${source} --snapshot ${String(graph.snapshotId)}. With --json, this error names every type that can be asked for.`,
    details: { type: asked, snapshot: graph.snapshotId, types },
  });
}

/** What the issues of a snapshot say it may lack of a type. */
function lacksOf(store: Store, snapshotId: number, type: string): ListReport['mayLack'] {
  const readErrors = readReadingIssues(store, snapshotId).filter((issue) => {
    const types = typesAReadingErrorCosts(issue);
    return types !== null && (types.length === 0 || types.includes(type));
  }).length;
  // A warning names one such component with one component it refers to, so a component has as many as it has
  // references. Where the reading does not show that it read every row, one more says how many the org did not list.
  const names = new Set<string>();
  let counted = 0;
  for (const { details } of readIssuesOf(store, snapshotId, 'NOT_LISTED')) {
    if (details?.['type'] !== type) continue;
    if (typeof details['name'] === 'string') names.add(details['name']);
    if (typeof details['components'] === 'number') counted = Math.max(counted, details['components']);
  }
  return {
    readErrors,
    analysisErrors: countAnalysisErrorsThatCost(store, snapshotId, type),
    notListed: Math.max(names.size, counted),
  };
}

/** Lists the components of a type that a snapshot holds. Reads only. */
export function listOf(store: Store, source: string, type: string, query: ListQuery = {}): ListReport {
  const { match } = query;
  if (match === '') throw new EngineError('INTERNAL', 'The text that the names of a list hold is not empty.');
  const { snapshot, analysis } = analysedSnapshot(store, source, query.snapshot);
  const graph = sqlGraph(store, snapshot.id);
  const coverage = readCoverage(store, snapshot.id);
  const named = typeNamed(type.trim(), store, graph, coverage, source);
  const said = coverage.find((one) => one.type === named);
  const held = graph.ofType(named);
  const packages = readPackages(store, snapshot.id);
  const wanted = match === undefined ? null : foldName(match);
  const mayLack = lacksOf(store, snapshot.id, named);
  // More can have come back than the snapshot holds as components: the analysis keeps one of two whose names give one
  // key, and none of a name that no key can hold.
  const counts =
    said === undefined || (said.listing === 'ok' && said.retrieved >= said.listed && held.length >= said.retrieved);
  return {
    snapshot: {
      id: snapshot.id,
      source: snapshot.source,
      kind: snapshot.kind,
      status: snapshot.status,
      finishedAt: snapshot.finishedAt,
      analysedBy: analysis.engineVersion,
    },
    type: named,
    match: match ?? null,
    held: held.length,
    coverage: said === undefined ? null : { listed: said.listed, retrieved: said.retrieved, listing: said.listing },
    mayLack,
    complete: counts && mayLack.readErrors === 0 && mayLack.analysisErrors === 0 && mayLack.notListed === 0,
    components: held
      .filter((one) => wanted === null || foldName(one.version?.name ?? '').includes(wanted))
      .map((one) => ({ ...impactComponent(one), package: packages.of(one.key) })),
  };
}
