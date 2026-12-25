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
import { readCoverage, type TypeCoverage } from '../store/snapshots.ts';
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
   * What the source said of the type when the snapshot was taken, as `coverage` gives it: how many components it has,
   * how many of them are in the snapshot with all their files, and whether it said which it has. `null` where it said
   * nothing of the type: its components stand in the files of other components, as a list view stands in the file of
   * an object that holds its parts.
   */
  readonly coverage: Pick<TypeCoverage, 'listed' | 'retrieved' | 'listing'> | null;
  /**
   * False where the snapshot may hold less of the type than the source has: the source lists more components than are
   * in the snapshot with all their files, it refused to list them, Salesforce never lists them, or the configuration of
   * the source leaves the type out.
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
        : `The types of the snapshot are shown by: orglens coverage ${source} --snapshot ${String(graph.snapshotId)}`,
    details: { type: asked, snapshot: graph.snapshotId, types },
  });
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
    complete: said === undefined || (said.listing === 'ok' && said.retrieved >= said.listed),
    components: held
      .filter((one) => wanted === null || foldName(one.version?.name ?? '').includes(wanted))
      .map((one) => ({ ...impactComponent(one), package: packages.of(one.key) })),
  };
}
