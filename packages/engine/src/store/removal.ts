/**
 * Removes snapshots from the workspace database, and what no snapshot uses any more (decision record 0250).
 *
 * What belongs to one snapshot goes with its row: every table that names a snapshot is declared so. What snapshots
 * share stays behind and is removed here: a version of a component that no snapshot holds, with its references, and a
 * content that is no file of a snapshot and no resolution of an analysis. A key of a component and a path of a file
 * stay. They are small, a later snapshot of the source names most of them again, and to find those that nothing names
 * would walk every reference once for each.
 */
import type { Store } from './open.ts';

/**
 * Deletes snapshots with everything that belongs to them alone, and what no snapshot uses afterwards. A source whose
 * last snapshot goes is deleted too, so that its name is free for another org or for a source of another kind. It is
 * called inside a write.
 */
export function removeSnapshots(store: Store, ids: readonly number[]): void {
  for (const id of ids) store.run('DELETE FROM snapshot WHERE id = ?', id);
  store.run('DELETE FROM source WHERE NOT EXISTS (SELECT 1 FROM snapshot n WHERE n.source_id = source.id)');
  removeUnused(store);
}

/** Deletes the versions of components and the contents that no snapshot uses. It is called inside a write. */
export function removeUnused(store: Store): void {
  store.run(
    `DELETE FROM component_version WHERE NOT EXISTS
       (SELECT 1 FROM snapshot_component held WHERE held.version_id = component_version.id)`,
  );
  // The resolutions are few, one for each analysed snapshot, and have no index by their content.
  store.run(
    `DELETE FROM blob WHERE NOT EXISTS (SELECT 1 FROM snapshot_file file WHERE file.blob_id = blob.id)
        AND id NOT IN (SELECT blob_id FROM snapshot_resolution)`,
  );
}

/** How many bytes of the database file hold something: its pages without those that are free. */
export function usedBytes(store: Store): number {
  const number = (pragma: string): number => Number(store.get(`PRAGMA ${pragma}`)?.[pragma]);
  return (number('page_count') - number('freelist_count')) * number('page_size');
}

/** The names of the sources of the kinds `org` and `sandbox` of which the database holds a snapshot, sorted. */
export function orgSources(store: Store): string[] {
  return store.all("SELECT name FROM source WHERE kind <> 'git' ORDER BY name").map((row) => String(row['name']));
}
