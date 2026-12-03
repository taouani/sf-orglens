import type { Migration } from './migration.ts';

/**
 * The snapshot a snapshot of an org refreshed, and the components it took over from it (decision records 0106 and
 * 0133).
 *
 * A snapshot of an org whose snapshot before was read from the same org, by the same version of OrgLens and with the
 * same version of the Metadata API takes over the files of each class and Lightning web component that the org lists
 * with the id and the date of change it had then, and retrieves everything else. The snapshot keeps which one it
 * refreshed, and each row of what the org listed keeps whether its files were taken over, so that a report can say how
 * much of a snapshot was read from the org at an earlier time.
 */
export const migration0018: Migration = {
  version: 18,
  name: 'refresh',
  sql: `
-- The snapshot of the same source whose files a refresh took over, for the components the org lists as unchanged.
-- NULL for a snapshot that refreshes none: the first of its source, one taken with --full, one of another org, of
-- another version of OrgLens or of the Metadata API than the snapshot before, one of a Git source, and every snapshot
-- taken before this version.
ALTER TABLE snapshot ADD COLUMN refreshed_from INTEGER REFERENCES snapshot (id) ON DELETE SET NULL;

-- 1: the files of the component were taken over from the snapshot that was refreshed, and not retrieved.
ALTER TABLE inventory_item ADD COLUMN taken_over INTEGER NOT NULL DEFAULT 0 CHECK (taken_over IN (0, 1));
`,
};
