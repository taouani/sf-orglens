/**
 * Writing into a database of an older schema, the way the engine of that time did.
 */
import type { Store } from '../../src/store/open.ts';
import { insertSnapshot, type NewSnapshot } from '../../src/store/snapshots.ts';

/**
 * The row of a snapshot as the engine wrote it up to schema version 3, before a snapshot kept the layout of its
 * files. The statement of today names that column, which a database of an older schema does not have.
 */
export function insertSnapshotBeforeLayout(store: Store, snapshot: Omit<NewSnapshot, 'layout' | 'orgId'>): number {
  return store.run(
    `INSERT INTO snapshot (source_id, status, started_at, finished_at, engine_version, api_version, git_commit)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    snapshot.sourceId,
    snapshot.status,
    snapshot.startedAt,
    snapshot.finishedAt,
    snapshot.engineVersion,
    snapshot.apiVersion ?? null,
    snapshot.gitCommit,
  ).lastInsertRowid;
}

/**
 * The row of a snapshot as the engine wrote it from schema version 4 to 15, before a snapshot kept the org it was read
 * from (migration 16). The statement of today names that column, which a database of an older schema does not have.
 */
function insertSnapshotBeforeOrg(store: Store, snapshot: Omit<NewSnapshot, 'orgId'>): number {
  return store.run(
    `INSERT INTO snapshot (source_id, status, started_at, finished_at, engine_version, api_version, git_commit, layout)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    snapshot.sourceId,
    snapshot.status,
    snapshot.startedAt,
    snapshot.finishedAt,
    snapshot.engineVersion,
    snapshot.apiVersion ?? null,
    snapshot.gitCommit,
    snapshot.layout == null ? null : JSON.stringify(snapshot.layout),
  ).lastInsertRowid;
}

/**
 * The row of a snapshot as the engine of the schema of the database wrote it: for a test that writes the same rows
 * into a database of today and into one of an older schema, which it then migrates.
 */
export function insertSnapshotOfItsSchema(store: Store, snapshot: NewSnapshot): number {
  if (store.schemaVersion < 4) return insertSnapshotBeforeLayout(store, snapshot);
  if (store.schemaVersion < 16) return insertSnapshotBeforeOrg(store, snapshot);
  return insertSnapshot(store, snapshot);
}
