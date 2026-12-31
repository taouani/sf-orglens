/**
 * Writing and reading snapshots: the files of one reading of a source, how
 * much of each metadata type it holds, and what went wrong.
 *
 * A snapshot is never changed after it is finished. Its files are blobs
 * shared with every other snapshot that holds the same content.
 */
import { EngineError, type JsonValue } from '../core/errors.ts';
import type { EndsAt } from '../extraction/raw-references.ts';
import type { ProjectLayout } from '../sources/project.ts';
import { sameOrg } from '../sources/logins.ts';
import { byCodeUnit, type SourceTree } from '../sources/tree.ts';
import { getBlob, putBlob } from './blobs.ts';
import type { SqlRow } from './driver.ts';
import type { Store } from './open.ts';

type SourceKind = 'org' | 'sandbox' | 'git';
export type SnapshotStatus = 'running' | 'complete' | 'partial' | 'failed';
type IssueSeverity = 'error' | 'warning' | 'info';

interface DeclaredSource {
  readonly name: string;
  readonly kind: SourceKind;
  /** The id of the org, as the org states it. Not set for a Git source. */
  readonly orgId?: string | undefined;
  /**
   * The org `orglens.toml` names for the source (`org_id`), if it names one. A source of the kind `sandbox` takes the
   * org it reads where that is the org named here and the database knows the source with another (decision record
   * 0109).
   */
  readonly declaredOrgId?: string | null | undefined;
}

/**
 * Refuses a source whose name the database knows as something else, and
 * returns its row if it has one. Nothing is written.
 *
 * The name is what ties snapshots together. A name that was used for a
 * source of another kind is refused: its snapshots would be compared with
 * the new ones as if they were readings of the same thing. For the same
 * reason, a name that stands for one org is refused for another org, but
 * for a sandbox whose `org_id` names the other org: a sandbox gets a new
 * org id when it is refreshed, and its source takes the new org once the
 * configuration names it (decision record 0109). `orgId` is the org the
 * name stands for until then.
 */
export function checkSource(store: Store, source: DeclaredSource): { id: number; orgId: string | null } | undefined {
  const row = store.get('SELECT id, kind, org_id FROM source WHERE name = ?', source.name);
  if (row === undefined) return undefined;
  if (row['kind'] !== source.kind) {
    throw new EngineError(
      'SOURCE_INVALID',
      `The database holds snapshots of a source "${source.name}" of the kind "${String(row['kind'])}".`,
      {
        hint: `Give the ${source.kind} source another name in orglens.toml.`,
        details: { source: source.name, problems: [] },
      },
    );
  }
  const orgId = typeof row['org_id'] === 'string' ? row['org_id'] : null;
  const found = source.orgId;
  const takesNewOrg =
    source.kind === 'sandbox' &&
    found !== undefined &&
    source.declaredOrgId != null &&
    sameOrg(source.declaredOrgId, found);
  if (found !== undefined && orgId !== null && !sameOrg(orgId, found) && !takesNewOrg) {
    throw new EngineError(
      'ORG_MISMATCH',
      `The database holds snapshots of the source "${source.name}" from the org ${orgId}, and the login belongs to the org ${found}.`,
      {
        hint:
          source.kind === 'sandbox'
            ? `A sandbox gets a new org id when it is refreshed. If this is the sandbox after its refresh, set org_id = "${found}" for the source in orglens.toml: it then takes the new org and keeps the snapshots of the old one. Otherwise give the other org a source of its own.`
            : 'Snapshots of two orgs under one name would be compared as if they were one org. Give the other org a source of its own in orglens.toml.',
        details: { source: source.name, declared: orgId, found },
      },
    );
  }
  return { id: Number(row['id']), orgId };
}

/**
 * The row of a declared source, created if this is its first snapshot. The
 * first snapshot of an org sets which org the name stands for, and the
 * first snapshot of a sandbox after its refresh sets it again.
 */
export function ensureSource(store: Store, source: DeclaredSource & { readonly createdAt: string }): number {
  const row = checkSource(store, source);
  if (row === undefined) {
    return store.run(
      'INSERT INTO source (name, kind, org_id, created_at) VALUES (?, ?, ?, ?)',
      source.name,
      source.kind,
      source.orgId ?? null,
      source.createdAt,
    ).lastInsertRowid;
  }
  // A source that names no org yet, or a sandbox that takes its new org: `checkSource` refused any other.
  if (source.orgId !== undefined && (row.orgId === null || !sameOrg(row.orgId, source.orgId))) {
    store.run('UPDATE source SET org_id = ? WHERE id = ?', source.orgId, row.id);
  }
  return row.id;
}

export interface NewSnapshot {
  readonly sourceId: number;
  readonly status: SnapshotStatus;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly engineVersion: string;
  /** The Salesforce API version an org is read with. */
  readonly apiVersion?: string | undefined;
  /** The id of the org that is read. `null` for a Git source. */
  readonly orgId: string | null;
  readonly gitCommit: string | null;
  /** How the project of a repository lays out its files. Not set, or `null`: as Salesforce hands them out. */
  readonly layout?: ProjectLayout | null | undefined;
  /** The snapshot of the same source whose files a refresh of an org takes over. Not set, or `null`: none. */
  readonly refreshedFrom?: number | null | undefined;
}

export function insertSnapshot(store: Store, snapshot: NewSnapshot): number {
  return store.run(
    `INSERT INTO snapshot
       (source_id, status, started_at, finished_at, engine_version, api_version, org_id, git_commit, layout, refreshed_from)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    snapshot.sourceId,
    snapshot.status,
    snapshot.startedAt,
    snapshot.finishedAt,
    snapshot.engineVersion,
    snapshot.apiVersion ?? null,
    snapshot.orgId,
    snapshot.gitCommit,
    snapshot.layout == null ? null : JSON.stringify(snapshot.layout),
    snapshot.refreshedFrom ?? null,
  ).lastInsertRowid;
}

/**
 * Sets how a snapshot ended, and the commit it holds. Whether it holds
 * exactly one commit is known only once its files are stored.
 */
export function finishSnapshot(
  store: Store,
  id: number,
  end: { readonly status: SnapshotStatus; readonly finishedAt: string; readonly gitCommit: string | null },
): void {
  store.run(
    'UPDATE snapshot SET status = ?, finished_at = ?, git_commit = ? WHERE id = ?',
    end.status,
    end.finishedAt,
    end.gitCommit,
    id,
  );
}

/** Adds one file to a snapshot. The path is the one inside the source, with forward slashes. */
export function addSnapshotFile(store: Store, snapshotId: number, path: string, content: Uint8Array): void {
  const blob = putBlob(store, content);
  store.run('INSERT INTO snapshot_file (snapshot_id, path, blob_id) VALUES (?, ?, ?)', snapshotId, path, blob.id);
}

/**
 * Adds one file to a snapshot that is still being taken, or replaces it.
 * Returns true if the snapshot held a file at the path already.
 */
export function putSnapshotFile(store: Store, snapshotId: number, path: string, content: Uint8Array): boolean {
  const blob = putBlob(store, content);
  const held = store.get('SELECT 1 FROM snapshot_file WHERE snapshot_id = ? AND path = ?', snapshotId, path);
  store.run(
    `INSERT INTO snapshot_file (snapshot_id, path, blob_id) VALUES (?, ?, ?)
     ON CONFLICT (snapshot_id, path) DO UPDATE SET blob_id = excluded.blob_id`,
    snapshotId,
    path,
    blob.id,
  );
  return held !== undefined;
}

/**
 * Puts the files at these paths of another snapshot into a snapshot that is still being taken, with the same contents,
 * which are stored once (decision record 0133). A path the other snapshot does not hold is passed over. Returns how
 * many files were put in.
 */
export function takeOverFiles(store: Store, snapshotId: number, fromId: number, paths: readonly string[]): number {
  return store.run(
    `INSERT INTO snapshot_file (snapshot_id, path, blob_id)
     SELECT ?, f.path, f.blob_id FROM snapshot_file f
      WHERE f.snapshot_id = ? AND f.path IN (SELECT value FROM json_each(?))`,
    snapshotId,
    fromId,
    JSON.stringify(paths),
  ).changes;
}

/**
 * The SHA-256 of the content of each file of a snapshot, in hexadecimal, by path: what a snapshot of a Git source is
 * held against before another is taken (decision record 0215).
 */
export function snapshotFileDigests(store: Store, snapshotId: number): Map<string, string> {
  const digests = new Map<string, string>();
  for (const row of store.all(
    'SELECT f.path, b.sha256 FROM snapshot_file f JOIN blob b ON b.id = f.blob_id WHERE f.snapshot_id = ?',
    snapshotId,
  )) {
    const digest = row['sha256'];
    if (!(digest instanceof Uint8Array)) throw new EngineError('INTERNAL', 'A content of the store has no digest.');
    digests.set(String(row['path']), Buffer.from(digest).toString('hex'));
  }
  return digests;
}

/**
 * Takes a file out of a snapshot that is still being taken. Its content stays in the store of contents, where
 * another file can share it. Returns true if the snapshot held a file at the path.
 */
export function removeSnapshotFile(store: Store, snapshotId: number, path: string): boolean {
  const held = store.get('SELECT 1 FROM snapshot_file WHERE snapshot_id = ? AND path = ?', snapshotId, path);
  store.run('DELETE FROM snapshot_file WHERE snapshot_id = ? AND path = ?', snapshotId, path);
  return held !== undefined;
}

/**
 * The paths of the files a snapshot that is still being taken holds below a folder, such as the folder of the
 * translation of an object, which holds a file of each field it translates (decision record 0161). Sorted.
 */
export function snapshotFilesBelow(store: Store, snapshotId: number, folder: string): string[] {
  const name = folder.endsWith('/') ? folder.slice(0, -1) : folder;
  // Every path below the folder starts with its name and a slash, and sorts before its name and the character after
  // the slash, `0`: so the key of the table finds them.
  return store
    .all(
      'SELECT path FROM snapshot_file WHERE snapshot_id = ? AND path >= ? AND path < ?',
      snapshotId,
      `${name}/`,
      `${name}0`,
    )
    .map((row) => String(row['path']))
    .sort(byCodeUnit);
}

export interface TypeCoverage {
  readonly type: string;
  /** How many components of the type the source says it has. */
  readonly listed: number;
  /** How many of them are in the snapshot with all their files. */
  readonly retrieved: number;
  /** How many of them were analysed. */
  readonly analysed: number;
  /**
   * - `ok`: the source said which components of the type it has.
   * - `failed`: it refused to. `listed` counts what it had said before, and the true number is not known.
   * - `unlistable`: it never lists components of this type.
   * - `excluded`: the configuration of the source leaves the type out, and the source was not asked.
   */
  readonly listing: 'ok' | 'failed' | 'unlistable' | 'excluded';
  readonly note: string | null;
}

/** Stores the coverage of a type, or replaces it while the snapshot is still being taken. */
export function addCoverage(store: Store, snapshotId: number, coverage: TypeCoverage): void {
  store.run(
    `INSERT INTO snapshot_type_coverage (snapshot_id, type, listed, retrieved, analysed, listing, note)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (snapshot_id, type) DO UPDATE SET listed = excluded.listed, retrieved = excluded.retrieved,
       analysed = excluded.analysed, listing = excluded.listing, note = excluded.note`,
    snapshotId,
    coverage.type,
    coverage.listed,
    coverage.retrieved,
    coverage.analysed,
    coverage.listing,
    coverage.note,
  );
}

export interface SnapshotIssue {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly message: string;
  readonly componentKey: string | null;
  readonly details: Readonly<Record<string, JsonValue>> | null;
}

/** Removes the issues of the reading of a snapshot that have one of these codes. Inside a write of the caller. */
export function removeIssues(store: Store, snapshotId: number, codes: readonly string[]): void {
  for (const code of codes) {
    store.run("DELETE FROM snapshot_issue WHERE snapshot_id = ? AND stage = 'read' AND code = ?", snapshotId, code);
  }
}

/**
 * Gives the issues of the reading of a snapshot that have this code another message and other details, where they
 * keep their place among the others. Inside a write of the caller.
 */
export function rewriteIssues(
  store: Store,
  snapshotId: number,
  code: string,
  message: string,
  details: Readonly<Record<string, JsonValue>> | null,
): void {
  store.run(
    "UPDATE snapshot_issue SET message = ?, details = ? WHERE snapshot_id = ? AND stage = 'read' AND code = ?",
    message,
    details === null ? null : JSON.stringify(details),
    snapshotId,
    code,
  );
}

/** Removes the issues of the reading with this code that `drop` picks, and keeps the others. */
export function removeIssuesWhere(
  store: Store,
  snapshotId: number,
  code: string,
  drop: (issue: StoredIssue) => boolean,
): void {
  for (const row of store.all(`${ISSUE_WITH_ID} AND stage = 'read' AND code = ?`, snapshotId, code)) {
    if (drop(issueOf(row))) store.run('DELETE FROM snapshot_issue WHERE id = ?', Number(row['id']));
  }
}

export function addIssue(store: Store, snapshotId: number, issue: SnapshotIssue): void {
  store.run(
    'INSERT INTO snapshot_issue (snapshot_id, severity, code, component_key, message, details) VALUES (?, ?, ?, ?, ?, ?)',
    snapshotId,
    issue.severity,
    issue.code,
    issue.componentKey,
    issue.message,
    issue.details === null ? null : JSON.stringify(issue.details),
  );
}

export interface SnapshotRecord {
  readonly id: number;
  readonly source: string;
  readonly kind: SourceKind;
  readonly status: SnapshotStatus;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly engineVersion: string;
  readonly apiVersion: string | null;
  /**
   * The id of the org the snapshot was read from. `null` for a Git source. A source of the kind `sandbox` can hold
   * snapshots of more than one org: one for each refresh of the sandbox (decision record 0109).
   */
  readonly orgId: string | null;
  readonly gitCommit: string | null;
  /** The layout the files were read with, which an analysis reads them with again. `null`: the standard one. */
  readonly layout: ProjectLayout | null;
  /** The number of files, and the sum of their sizes in bytes. */
  readonly files: number;
  readonly bytes: number;
  /**
   * The snapshot of the same source that this snapshot of an org refreshes, or `null` where it refreshes none
   * (decision record 0133). A refresh that took nothing over names it all the same.
   */
  readonly refreshedFrom: number | null;
  /** How many components the org listed whose files were taken over from that snapshot. */
  readonly takenOver: number;
}

/** The value of a text column that may be empty. */
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const SELECT_SNAPSHOT = `SELECT n.id AS id, s.name AS source, s.kind AS kind, n.status AS status,
            n.started_at AS started_at, n.finished_at AS finished_at, n.engine_version AS engine_version,
            n.api_version AS api_version, n.org_id AS org_id, n.git_commit AS git_commit, n.layout AS layout,
            n.refreshed_from AS refreshed_from,
            (SELECT COUNT(*) FROM inventory_item i WHERE i.snapshot_id = n.id AND i.taken_over = 1) AS taken_over,
            (SELECT COUNT(*) FROM snapshot_file f WHERE f.snapshot_id = n.id) AS files,
            (SELECT COALESCE(SUM(b.raw_size), 0) FROM snapshot_file f JOIN blob b ON b.id = f.blob_id
              WHERE f.snapshot_id = n.id) AS bytes
       FROM snapshot n JOIN source s ON s.id = n.source_id
      WHERE s.name = ?`;

function record(row: Readonly<Record<string, unknown>>): SnapshotRecord {
  return {
    id: Number(row['id']),
    source: String(row['source']),
    kind: String(row['kind']) as SourceKind,
    status: String(row['status']) as SnapshotStatus,
    startedAt: String(row['started_at']),
    finishedAt: text(row['finished_at']),
    engineVersion: String(row['engine_version']),
    apiVersion: text(row['api_version']),
    orgId: text(row['org_id']),
    gitCommit: text(row['git_commit']),
    layout: typeof row['layout'] === 'string' ? (JSON.parse(row['layout']) as ProjectLayout) : null,
    files: Number(row['files']),
    bytes: Number(row['bytes']),
    refreshedFrom: row['refreshed_from'] === null ? null : Number(row['refreshed_from']),
    takenOver: Number(row['taken_over']),
  };
}

/**
 * A snapshot of a source: the one with the given id, or the latest one
 * that was finished. One that is still being taken, or that was given up,
 * is not the latest: it is found by its id only. Returns `undefined` if
 * the source has no such snapshot.
 */
export function readSnapshot(store: Store, source: string, id?: number): SnapshotRecord | undefined {
  const row =
    id === undefined
      ? store.get(`${SELECT_SNAPSHOT} AND n.status IN ('complete', 'partial') ORDER BY n.id DESC LIMIT 1`, source)
      : store.get(`${SELECT_SNAPSHOT} AND n.id = ?`, source, id);
  return row === undefined ? undefined : record(row);
}

/** The snapshot of a source that is being taken, or that was interrupted. There is at most one. */
export function readRunningSnapshot(store: Store, source: string): SnapshotRecord | undefined {
  const row = store.get(`${SELECT_SNAPSHOT} AND n.status = 'running'`, source);
  return row === undefined ? undefined : record(row);
}

/** A snapshot as the list of every snapshot shows it (decision record 0135). */
export interface ListedSnapshotRecord {
  readonly id: number;
  readonly source: string;
  readonly kind: SourceKind;
  readonly status: SnapshotStatus;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly engineVersion: string;
  readonly apiVersion: string | null;
  readonly orgId: string | null;
  readonly gitCommit: string | null;
  readonly refreshedFrom: number | null;
  /** True for the latest snapshot of its source that ended complete or partial, as `readSnapshot` finds it. */
  readonly latest: boolean;
  /** The analysis the snapshot has, or `null`. */
  readonly analysis: {
    readonly engineVersion: string;
    readonly analysedAt: string;
    readonly components: number;
    readonly references: number;
  } | null;
}

/**
 * Every snapshot the database holds, of every source or of the source with the given name, in the order they were
 * begun, which is the order of their numbers. It reads only columns of the snapshot, of its source and of its
 * analysis: it counts no file, so that a database of many large snapshots is listed at once.
 */
export function listSnapshots(store: Store, source?: string): ListedSnapshotRecord[] {
  const rows = store.all(
    `SELECT n.id AS id, s.name AS source, s.kind AS kind, n.status AS status,
            n.started_at AS started_at, n.finished_at AS finished_at, n.engine_version AS engine_version,
            n.api_version AS api_version, n.org_id AS org_id, n.git_commit AS git_commit,
            n.refreshed_from AS refreshed_from,
            n.id = (SELECT MAX(m.id) FROM snapshot m
                     WHERE m.source_id = n.source_id AND m.status IN ('complete', 'partial')) AS latest,
            a.engine_version AS analysed_by, a.analysed_at AS analysed_at, a.components AS components,
            a.refs AS refs
       FROM snapshot n JOIN source s ON s.id = n.source_id
       LEFT JOIN snapshot_analysis a ON a.snapshot_id = n.id
      ${source === undefined ? '' : 'WHERE s.name = ?'}
      ORDER BY n.id`,
    ...(source === undefined ? [] : [source]),
  );
  return rows.map((row) => ({
    id: Number(row['id']),
    source: String(row['source']),
    kind: String(row['kind']) as SourceKind,
    status: String(row['status']) as SnapshotStatus,
    startedAt: String(row['started_at']),
    finishedAt: text(row['finished_at']),
    engineVersion: String(row['engine_version']),
    apiVersion: text(row['api_version']),
    orgId: text(row['org_id']),
    gitCommit: text(row['git_commit']),
    refreshedFrom: row['refreshed_from'] === null ? null : Number(row['refreshed_from']),
    latest: Number(row['latest']) === 1,
    analysis:
      row['analysed_at'] === null
        ? null
        : {
            engineVersion: String(row['analysed_by']),
            analysedAt: String(row['analysed_at']),
            components: Number(row['components']),
            references: Number(row['refs']),
          },
  }));
}

/** The coverage of a snapshot, sorted by type. */
export function readCoverage(store: Store, snapshotId: number): TypeCoverage[] {
  return store
    .all(
      'SELECT type, listed, retrieved, analysed, listing, note FROM snapshot_type_coverage WHERE snapshot_id = ? ORDER BY type',
      snapshotId,
    )
    .map((row) => ({
      type: String(row['type']),
      listed: Number(row['listed']),
      retrieved: Number(row['retrieved']),
      analysed: Number(row['analysed']),
      listing: String(row['listing']) as TypeCoverage['listing'],
      note: text(row['note']),
    }));
}

/** An issue as the database holds it: with the step of the snapshot it belongs to. */
export interface StoredIssue extends SnapshotIssue {
  /** `read`: found while the source was read. `analysis`: found by the analysis, and replaced with it. */
  readonly stage: 'read' | 'analysis';
}

const ISSUE = 'SELECT severity, code, component_key, message, details, stage FROM snapshot_issue WHERE snapshot_id = ?';
const ISSUE_WITH_ID =
  'SELECT id, severity, code, component_key, message, details, stage FROM snapshot_issue WHERE snapshot_id = ?';

const issueOf = (row: SqlRow): StoredIssue => ({
  severity: String(row['severity']) as IssueSeverity,
  code: String(row['code']),
  message: String(row['message']),
  componentKey: text(row['component_key']),
  details: typeof row['details'] === 'string' ? (JSON.parse(row['details']) as Record<string, JsonValue>) : null,
  stage: row['stage'] === 'analysis' ? 'analysis' : 'read',
});

/** The issues of a snapshot, in the order they were recorded. */
export function readIssues(store: Store, snapshotId: number): StoredIssue[] {
  return store.all(`${ISSUE} ORDER BY id`, snapshotId).map(issueOf);
}

/** The errors and the warnings of the reading of a snapshot, in the order they were recorded. */
export function readReadingIssues(store: Store, snapshotId: number): StoredIssue[] {
  return store
    .all(`${ISSUE} AND stage <> 'analysis' AND severity IN ('error', 'warning') ORDER BY id`, snapshotId)
    .map(issueOf);
}

/** How many errors the analysis of a snapshot has, but for those of the codes `except`. */
export function countAnalysisErrors(store: Store, snapshotId: number, except: readonly string[]): number {
  const row = store.get(
    `SELECT COUNT(*) AS n FROM snapshot_issue
      WHERE snapshot_id = ? AND stage = 'analysis' AND severity = 'error'
        AND code NOT IN (SELECT value FROM json_each(?))`,
    snapshotId,
    JSON.stringify(except),
  );
  return Number(row?.['n'] ?? 0);
}

/** The errors of the analysis of a snapshot in the order they were found, but for those of the codes `except`. */
export function readAnalysisErrors(store: Store, snapshotId: number, except: readonly string[]): StoredIssue[] {
  return store
    .all(
      `${ISSUE} AND stage = 'analysis' AND severity = 'error' AND code NOT IN (SELECT value FROM json_each(?)) ORDER BY id`,
      snapshotId,
      JSON.stringify(except),
    )
    .map(issueOf);
}

/** The issues of a snapshot with one code, in the order they were recorded. */
export function readIssuesOf(store: Store, snapshotId: number, code: string): StoredIssue[] {
  return store.all(`${ISSUE} AND code = ? ORDER BY id`, snapshotId, code).map(issueOf);
}

/**
 * How many issues of a snapshot bear on what an answer covers, without reading them.
 *
 * `read`: the errors of the reading, but for the two that the coverage of their type tells: a type that could
 * not be listed, and components of a type that were not retrieved. Any other error counts, also one that names
 * a type. A snapshot of an org writes what is missing outside the logic tier as a warning (decision record
 * 0046). Such a warning counts too if it says, in `details.types`, that what is missing can be of one of the
 * types `covered`: the types an answer claims to cover. Every type this version analyses is of the tier (decision
 * record 0068), and no snapshot is known to hold such a warning: the rule is there for later. `analysis`: the
 * errors of the analysis.
 * `readWarnings`: the warnings of the reading that count with those of the analysis, which `readAnalysisWarnings`
 * gives. Such a warning says that a component was read in a form that may not be the one that runs, and counts
 * when its `details.types` names a type `covered`: a flow analysed as a version of which it is not known whether
 * it is the active one (`FLOW_VERSION_UNKNOWN`, decision record 0062), and profiles and permission sets that hold
 * only the access of their chunk (`ACCESS_INCOMPLETE`, decision record 0125). `bearing`: the types such a warning
 * counts for, which are those `covered` unless the answer says which of them its walk went through (decision record
 * 0125). Profiles that may lack their access to flows whose definitions the retrieve of the access components did not
 * hold (`FLOW_ACCESS_UNKNOWN`, decision record 0129) count in the same way, and only where `flows` is true: what
 * refers to a component can miss such a profile only where the answer holds a flow.
 */
/**
 * The errors of the analysis of a snapshot that are of a component of one of the types, or of no component: what an
 * answer that reads only those types can miss by them.
 */
export function countAnalysisErrorsOf(store: Store, snapshotId: number, types: readonly string[]): number {
  const row = store.get(
    `SELECT COUNT(*) AS n
       FROM snapshot_issue
      WHERE snapshot_id = ? AND severity = 'error' AND stage = 'analysis'
        AND (component_key IS NULL
             OR substr(component_key, 1, instr(component_key, ':') - 1) IN (SELECT value FROM json_each(?)))`,
    snapshotId,
    JSON.stringify(types),
  );
  return Number(row?.['n'] ?? 0);
}

export function countIssues(
  store: Store,
  snapshotId: number,
  covered: readonly string[],
  bearing: readonly string[] = covered,
  flows = true,
): { readonly read: number; readonly analysis: number; readonly readWarnings: number } {
  const row = store.get(
    `SELECT COALESCE(SUM(severity = 'error' AND stage = 'analysis'), 0) AS analysis,
            COALESCE(SUM(severity = 'error' AND stage <> 'analysis' AND NOT (
              code IN ('NOT_RETRIEVED', 'LISTING_FAILED')
              AND json_type(COALESCE(details, '{}'), '$.type') IS 'text')), 0) AS read
       FROM snapshot_issue WHERE snapshot_id = ?`,
    snapshotId,
  );
  const unsure = store.get(
    `SELECT COUNT(*) AS n
       FROM snapshot_issue AS i
      WHERE i.snapshot_id = ? AND i.severity = 'warning' AND i.stage <> 'analysis'
        AND (i.code IN ('FLOW_VERSION_UNKNOWN', 'ACCESS_INCOMPLETE') OR (i.code = 'FLOW_ACCESS_UNKNOWN' AND ?))
        AND json_type(i.details, '$.types') IS 'array'
        AND EXISTS (SELECT 1 FROM json_each(i.details, '$.types') AS t
                     WHERE t.value IN (SELECT c.value FROM json_each(?) AS c))`,
    snapshotId,
    flows ? 1 : 0,
    JSON.stringify(bearing),
  );
  const outside = store.get(
    `SELECT COUNT(*) AS n
       FROM snapshot_issue AS i
      WHERE i.snapshot_id = ? AND i.severity = 'warning' AND i.stage <> 'analysis'
        AND i.code NOT IN ('NOT_RETRIEVED', 'LISTING_FAILED')
        AND json_extract(COALESCE(i.details, '{}'), '$.tier') = 'other'
        AND json_type(i.details, '$.types') IS 'array'
        AND EXISTS (SELECT 1 FROM json_each(i.details, '$.types') AS t
                     WHERE t.value IN (SELECT c.value FROM json_each(?) AS c))`,
    snapshotId,
    JSON.stringify(covered),
  );
  return {
    read: Number(row?.['read'] ?? 0) + Number(outside?.['n'] ?? 0),
    analysis: Number(row?.['analysis'] ?? 0),
    readWarnings: Number(unsure?.['n'] ?? 0),
  };
}

/** A warning of the analysis of a snapshot, with what says whether it can bear on an impact answer. */
export interface AnalysisWarning {
  readonly code: string;
  /** The component whose names the warning is about, or `null` for one about a file as a whole. */
  readonly componentKey: string | null;
  /**
   * The names a `PATH_NOT_FOLLOWED` did not follow, as the issue keeps them: at most the first twenty. `null` for
   * any other warning, and for one whose details hold no list of texts.
   */
  readonly notFollowed: readonly string[] | null;
  /**
   * What the path of a `PATH_NOT_FOLLOWED` ends at: a field, the object of the record an element writes or
   * deletes as a whole, or the named credential that the address of a request of Apex can name (decision record
   * 0097). `null` for any other warning, and for one an analysis made before decision record 0074 wrote, which may
   * have left a path of an element without a warning.
   */
  readonly endsAt: EndsAt | null;
  /**
   * For a `REFERENCE_MISSED`, the component that Salesforce reports the reference to, which the analysis lacks
   * (decision record 0100), and for a `NOT_LISTED` the component that Salesforce reports a component the org did not
   * list to refer to (decision record 0226). Absent for any other warning.
   */
  readonly missedTo?: string;
  /**
   * For a `NOT_LISTED`, the component the org did not list, as the Dependency API names it: the snapshot does not
   * hold it (decision record 0226). `name` is `null` for the warning of a type, which says that Salesforce may report
   * more components of the type that the org did not list than the reading holds. Absent for any other warning.
   */
  readonly notListed?: { readonly type: string; readonly name: string | null };
  /** True where the warning says that Salesforce hides the code of its component (`hidesCode`). Absent otherwise. */
  readonly hidesCode?: true;
}

/**
 * Whether an issue of the analysis says that Salesforce does not show the code of a component of a managed package, by
 * its code and the file it names (decision record 0253). A class or a trigger without a file of code has the code
 * `APEX_NO_CODE` as well, and names its file of metadata: that is a file its source lacks, and hides nothing.
 */
export const hidesCode = (code: string, path: unknown): boolean =>
  code === 'CODE_HIDDEN' ||
  code === 'FLOW_NO_CONTENT' ||
  (code === 'APEX_NO_CODE' && typeof path === 'string' && !path.endsWith('-meta.xml'));

/** The warnings of the analysis of a snapshot, in the order they were recorded (decision record 0074). */
export function readAnalysisWarnings(store: Store, snapshotId: number): AnalysisWarning[] {
  return store
    .all(
      `SELECT code, component_key,
              CASE WHEN code = 'PATH_NOT_FOLLOWED'
                   AND json_type(COALESCE(details, '{}'), '$.notFollowed') IS 'array'
                   THEN json_extract(details, '$.notFollowed') END AS names,
              CASE WHEN code = 'PATH_NOT_FOLLOWED'
                   AND json_type(COALESCE(details, '{}'), '$.endsAt') IS 'text'
                   THEN json_extract(details, '$.endsAt') END AS ends,
              CASE WHEN code IN ('REFERENCE_MISSED', 'NOT_LISTED')
                   AND json_type(COALESCE(details, '{}'), '$.to') IS 'text'
                   THEN json_extract(details, '$.to') END AS missed_to,
              CASE WHEN code = 'NOT_LISTED'
                   AND json_type(COALESCE(details, '{}'), '$.type') IS 'text'
                   THEN json_extract(details, '$.type') END AS unlisted_type,
              CASE WHEN code = 'NOT_LISTED'
                   AND json_type(COALESCE(details, '{}'), '$.name') IS 'text'
                   THEN json_extract(details, '$.name') END AS unlisted_name,
              CASE WHEN code = 'NOT_LISTED'
                   AND json_type(COALESCE(details, '{}'), '$.cutOff') IS 'true'
                   THEN 1 ELSE 0 END AS unlisted_cut_off,
              CASE WHEN code = 'APEX_NO_CODE'
                   AND json_type(COALESCE(details, '{}'), '$.path') IS 'text'
                   THEN json_extract(details, '$.path') END AS path
         FROM snapshot_issue
        WHERE snapshot_id = ? AND severity = 'warning' AND stage = 'analysis'
        ORDER BY id`,
      snapshotId,
    )
    .map((row) => {
      const names: unknown = typeof row['names'] === 'string' ? JSON.parse(row['names']) : null;
      const texts = Array.isArray(names) && names.every((name) => typeof name === 'string') ? names : null;
      const ends = row['ends'];
      const missedTo = row['missed_to'];
      const unlistedType = row['unlisted_type'];
      const unlistedName = row['unlisted_name'];
      return {
        code: String(row['code']),
        componentKey: text(row['component_key']),
        notFollowed: texts,
        endsAt: ends === 'field' || ends === 'object' || ends === 'credential' ? ends : null,
        ...(typeof missedTo === 'string' ? { missedTo } : {}),
        // The warning of a type names no component and no target. One that names a target without a component, or a
        // component of no type, is read without what it names.
        ...(typeof unlistedType === 'string' && typeof unlistedName === 'string'
          ? { notListed: { type: unlistedType, name: unlistedName } }
          : typeof unlistedType === 'string' && row['unlisted_cut_off'] === 1 && typeof missedTo !== 'string'
            ? { notListed: { type: unlistedType, name: null } }
            : {}),
        ...(row['component_key'] !== null && hidesCode(String(row['code']), row['path'])
          ? { hidesCode: true as const }
          : {}),
      };
    });
}

/**
 * The files of a snapshot below a folder as a tree, such as those of the folder `flows` (decision record 0207), found
 * by the key of the table as `snapshotFilesBelow` finds them, and read as `snapshotTree` reads them.
 */
export function snapshotTreeBelow(store: Store, snapshotId: number, folder: string): SourceTree {
  const name = folder.endsWith('/') ? folder.slice(0, -1) : folder;
  const blobs = new Map<string, number>();
  const rows = store.all(
    'SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ? AND path >= ? AND path < ?',
    snapshotId,
    `${name}/`,
    `${name}0`,
  );
  for (const row of rows) blobs.set(String(row['path']), Number(row['blob_id']));
  return treeOf(store, blobs);
}

/**
 * The files of a snapshot as a tree: sorted by code unit, each read from its blob and checked against its hash
 * when it is asked for.
 */
export function snapshotTree(store: Store, snapshotId: number): SourceTree {
  const blobs = new Map<string, number>();
  for (const row of store.all('SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ?', snapshotId)) {
    blobs.set(String(row['path']), Number(row['blob_id']));
  }
  return treeOf(store, blobs);
}

/** The tree of the files of `blobs`, by their paths. */
function treeOf(store: Store, blobs: ReadonlyMap<string, number>): SourceTree {
  return {
    files: [...blobs.keys()].sort(byCodeUnit),
    read: (path) => {
      const blob = blobs.get(path);
      if (blob === undefined) throw new Error(`"${path}" is not a file of this snapshot.`);
      return getBlob(store, blob);
    },
  };
}
