/**
 * The rows of the Dependency API of Salesforce that a snapshot of an org holds (decision record 0045).
 *
 * They are stored as Salesforce wrote them, beside the snapshot. They are no references: no version of a
 * component holds them, and the graph of a snapshot (`graph.ts`) does not read these tables.
 */
import type {
  DependencyCut,
  DependencyReading,
  DependencyRow,
  DependencyScope,
  FlowVersionIds,
  NotAsWritten,
} from '../sources/dependency-api.ts';
import type { Store } from './open.ts';

/** How the Dependency API was read for a snapshot. */
export interface StoredDependencyReading {
  readonly state: DependencyReading['state'];
  /** UTC, as `Date.prototype.toISOString` writes it. */
  readonly readAt: string;
  readonly requests: number;
  readonly cutOff: number;
  readonly failed: number;
  readonly unproven: number;
  readonly code: string | null;
  /** How many rows the snapshot holds. */
  readonly rows: number;
  /**
   * Of which components the rows were read whole (decision record 0179), or `null` for a reading stored before
   * migration 22, which kept nothing of it.
   */
  readonly scope: DependencyScope | null;
  /**
   * Each query the reading did not take as whole, with why (decision record 0184), or `null` for a reading stored before
   * migration 23, which kept nothing of it.
   */
  readonly cuts: readonly DependencyCut[] | null;
  /**
   * The rows the org filters by another type of target than it writes, per type (decision record 0185), or `null` for a
   * reading stored before migration 24, which kept nothing of it.
   */
  readonly notAsWritten: readonly NotAsWritten[] | null;
}

/**
 * Stores what was read of the Dependency API for a snapshot. What the snapshot held of it before is replaced.
 * It is called inside a write of the caller, as the other writers of a snapshot are. How many of the queries
 * that were cut off another answer showed to be (`disagreed`) is not stored: no column holds it.
 */
export function writeDependencies(
  store: Store,
  snapshotId: number,
  reading: Omit<DependencyReading, 'disagreed' | 'kept' | 'scope' | 'cuts' | 'notAsWritten'> & {
    readonly scope?: DependencyScope | undefined;
    readonly cuts?: readonly DependencyCut[] | undefined;
    readonly notAsWritten?: readonly NotAsWritten[] | undefined;
  },
  readAt: string,
): void {
  store.run('DELETE FROM snapshot_dependency_reading WHERE snapshot_id = ?', snapshotId);
  const scope = reading.scope ?? { wholeTypes: [], doubtful: [], unproven: [] };
  store.run(
    `INSERT INTO snapshot_dependency_reading
       (snapshot_id, state, read_at, requests, cut_off, failed, unproven, code, scope, cuts, not_as_written)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    snapshotId,
    reading.state,
    readAt,
    reading.requests,
    reading.cutOff,
    reading.failed,
    reading.unproven,
    reading.code,
    JSON.stringify({ wholeTypes: scope.wholeTypes, doubtful: scope.doubtful, unproven: scope.unproven }),
    // A caller that hands no account leaves none, rather than one that says that nothing was cut off.
    reading.cuts === undefined
      ? null
      : JSON.stringify(
          reading.cuts.map(({ why, query, rows, total, lacking, code }) => ({
            why,
            query: {
              from: query.from,
              notFrom: query.notFrom,
              to: query.to,
              notTo: query.notTo,
              components: query.components,
              notComponents: query.notComponents,
            },
            rows,
            total,
            lacking,
            code,
          })),
        ),
    reading.notAsWritten === undefined
      ? null
      : JSON.stringify(reading.notAsWritten.map(({ type, rows }) => ({ type, rows }))),
  );
  reading.rows.forEach(({ from, to }, seq) => {
    store.run(
      `INSERT INTO snapshot_dependency
         (snapshot_id, seq, from_type, from_id, from_name, from_namespace, to_type, to_id, to_name, to_namespace)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      snapshotId,
      seq,
      from.type,
      from.id,
      from.name,
      from.namespace,
      to.type,
      to.id,
      to.name,
      to.namespace,
    );
  });
}

/** How the Dependency API was read for a snapshot, or `undefined` for a snapshot it was not asked for. */
export function readDependencyReading(store: Store, snapshotId: number): StoredDependencyReading | undefined {
  const row = store.get(
    `SELECT state, read_at, requests, cut_off, failed, unproven, code, scope, cuts, not_as_written,
            (SELECT COUNT(*) FROM snapshot_dependency held WHERE held.snapshot_id = reading.snapshot_id) AS held
       FROM snapshot_dependency_reading reading WHERE snapshot_id = ?`,
    snapshotId,
  );
  if (row === undefined) return undefined;
  const state = String(row['state']);
  return {
    state: state === 'whole' || state === 'partial' ? state : 'none',
    readAt: String(row['read_at']),
    requests: Number(row['requests']),
    cutOff: Number(row['cut_off']),
    failed: Number(row['failed']),
    unproven: Number(row['unproven']),
    code: typeof row['code'] === 'string' ? row['code'] : null,
    rows: Number(row['held']),
    scope: scopeOf(row['scope']),
    cuts: cutsOf(row['cuts']),
    notAsWritten: notAsWrittenOf(row['not_as_written']),
  };
}

const WHY: readonly DependencyCut['why'][] = [
  'near-limit',
  'not-listed',
  'not-again',
  'lacking',
  'unproven',
  'failed',
  'stopped',
];

/** A type as a condition of the reading names it. A query stored with anything else is not read back. */
const TYPE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,79}$/;

/** The queries a reading stored with why, or `null` where it stored none or ones this version cannot read. */
function cutsOf(stored: unknown): DependencyCut[] | null {
  if (typeof stored !== 'string') return null;
  const parsed = JSON.parse(stored) as unknown;
  if (!Array.isArray(parsed)) return null;
  const cuts: DependencyCut[] = [];
  const count = (value: unknown): number | null =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
  const name = (value: unknown): string | null | undefined =>
    value === null ? null : typeof value === 'string' ? value : undefined;
  const type = (value: unknown): string | null | undefined =>
    value === null ? null : typeof value === 'string' && TYPE_NAME.test(value) ? value : undefined;
  for (const one of parsed as unknown[]) {
    if (typeof one !== 'object' || one === null) return null;
    const cut = one as Record<string, unknown>;
    const why = WHY.find((known) => known === cut['why']);
    const query = cut['query'];
    if (typeof query !== 'object' || query === null) return null;
    const of = query as Record<string, unknown>;
    const from = type(of['from']);
    const to = type(of['to']);
    const notFrom = count(of['notFrom']);
    const notTo = count(of['notTo']);
    const components = count(of['components']);
    const notComponents = count(of['notComponents']);
    const rows = count(cut['rows']);
    const total = count(cut['total']);
    const lacking = count(cut['lacking']);
    const code = name(cut['code']);
    if (
      why === undefined ||
      from === undefined ||
      to === undefined ||
      notFrom === null ||
      notTo === null ||
      components === null ||
      notComponents === null ||
      rows === null ||
      total === null ||
      lacking === null ||
      code === undefined
    ) {
      return null;
    }
    cuts.push({ why, query: { from, notFrom, to, notTo, components, notComponents }, rows, total, lacking, code });
  }
  return cuts;
}

/**
 * The rows of each type that a reading stored as filtered by another type, or `null` where it stored none or ones this
 * version cannot read.
 */
function notAsWrittenOf(stored: unknown): NotAsWritten[] | null {
  if (typeof stored !== 'string') return null;
  const parsed = JSON.parse(stored) as unknown;
  if (!Array.isArray(parsed)) return null;
  const read: NotAsWritten[] = [];
  for (const one of parsed as unknown[]) {
    if (typeof one !== 'object' || one === null) return null;
    const { type, rows } = one as Record<string, unknown>;
    if (typeof type !== 'string' || !TYPE_NAME.test(type)) return null;
    if (typeof rows !== 'number' || !Number.isSafeInteger(rows) || rows < 1) return null;
    read.push({ type, rows });
  }
  return read;
}

/** The scope a reading stored, or `null` where it stored none or one this version cannot read. */
function scopeOf(stored: unknown): DependencyScope | null {
  if (typeof stored !== 'string') return null;
  const parsed = JSON.parse(stored) as Record<string, unknown>;
  const texts = (value: unknown): string[] | null =>
    Array.isArray(value) && value.every((one) => typeof one === 'string') ? value : null;
  const wholeTypes = texts(parsed['wholeTypes']);
  const doubtful = texts(parsed['doubtful']);
  const unproven = texts(parsed['unproven']);
  if (wholeTypes === null || doubtful === null || unproven === null) return null;
  return { wholeTypes, doubtful, unproven };
}

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** The rows of the Dependency API a snapshot holds, in the order they were stored in. */
export function readDependencyRows(store: Store, snapshotId: number): DependencyRow[] {
  return store
    .all(
      `SELECT from_type, from_id, from_name, from_namespace, to_type, to_id, to_name, to_namespace
         FROM snapshot_dependency WHERE snapshot_id = ? ORDER BY seq`,
      snapshotId,
    )
    .map((row) => ({
      from: {
        type: String(row['from_type']),
        id: String(row['from_id']),
        name: String(row['from_name']),
        namespace: text(row['from_namespace']),
      },
      to: {
        type: String(row['to_type']),
        id: String(row['to_id']),
        name: String(row['to_name']),
        namespace: text(row['to_namespace']),
      },
    }));
}

/** A component the org listed, with the id the org gave it. */
export interface ListedId {
  readonly type: string;
  /**
   * The name the snapshot holds the component under: the name it came back with where that is another than the
   * listed one, such as the name of a component of a package without its prefix (decision record 0076), and else
   * the listed name.
   */
  readonly fullName: string;
  /** The name the org listed the component with, where the snapshot holds it under another. */
  readonly listedAs?: string;
  /** `null` for a component the org listed without an id, such as a standard object. */
  readonly id: string | null;
}

/** What the org listed for a snapshot: every component with its id. Empty for a snapshot of a repository. */
export function readListedIds(store: Store, snapshotId: number): ListedId[] {
  return store
    .all(
      `SELECT type, COALESCE(came_back_as, full_name) AS name, full_name, came_back_as, salesforce_id
         FROM inventory_item WHERE snapshot_id = ? AND listed = 1 ORDER BY type, name`,
      snapshotId,
    )
    .map((row) => ({
      type: String(row['type']),
      fullName: String(row['name']),
      ...(row['came_back_as'] === null ? {} : { listedAs: String(row['full_name']) }),
      id: text(row['salesforce_id']),
    }));
}

/** The components the org listed whose files a refresh took over, with their ids (decision record 0179). */
export function readTakenOverIds(store: Store, snapshotId: number): { readonly type: string; readonly id: string }[] {
  return store
    .all(
      `SELECT type, salesforce_id FROM inventory_item
        WHERE snapshot_id = ? AND taken_over = 1 AND salesforce_id IS NOT NULL ORDER BY type, salesforce_id`,
      snapshotId,
    )
    .map((row) => ({ type: String(row['type']), id: String(row['salesforce_id']) }));
}

/**
 * Stores the versions of the flows the org named when the Dependency API was read for a snapshot (decision records
 * 0067 and 0078). It is called inside a write of the caller, after `writeDependencies`, which takes away what the
 * snapshot held of them before.
 */
export function writeFlowVersions(store: Store, snapshotId: number, flows: readonly FlowVersionIds[]): void {
  for (const { flow, active, latest, others } of flows) {
    store.run(
      'INSERT INTO snapshot_flow_version (snapshot_id, flow, active_id, latest_id) VALUES (?, ?, ?, ?)',
      snapshotId,
      flow,
      active,
      latest,
    );
    for (const id of new Set(others)) {
      store.run(
        'INSERT INTO snapshot_flow_other_version (snapshot_id, flow, version_id) VALUES (?, ?, ?)',
        snapshotId,
        flow,
        id,
      );
    }
  }
}

/** The versions of the flows of a snapshot, sorted by flow. Empty where the org was not asked or did not answer. */
export function readFlowVersionIds(store: Store, snapshotId: number): FlowVersionIds[] {
  const others = new Map<string, string[]>();
  for (const row of store.all(
    'SELECT flow, version_id FROM snapshot_flow_other_version WHERE snapshot_id = ? ORDER BY flow, version_id',
    snapshotId,
  )) {
    const flow = String(row['flow']);
    const ofFlow = others.get(flow);
    if (ofFlow === undefined) others.set(flow, [String(row['version_id'])]);
    else ofFlow.push(String(row['version_id']));
  }
  return store
    .all('SELECT flow, active_id, latest_id FROM snapshot_flow_version WHERE snapshot_id = ? ORDER BY flow', snapshotId)
    .map((row) => ({
      flow: String(row['flow']),
      active: text(row['active_id']),
      latest: text(row['latest_id']),
      others: others.get(String(row['flow'])) ?? [],
    }));
}
