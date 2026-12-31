import type { Migration } from './migration.ts';

/**
 * The snapshot of an org that the analysis of a repository took missing definitions from (decision record 0254).
 *
 * It is one JSON object with the name of the source, the number of the snapshot and when that ended, which nothing
 * queries into. It is no reference to the snapshot: what the analysis took is in the analysis, so the snapshot of the
 * org can be deleted, and the analysis still says which one it was. A number is never given to a second snapshot.
 */
export const migration0025: Migration = {
  version: 25,
  name: 'definitions-from',
  sql: `
-- {"source": ..., "snapshot": n, "finishedAt": ...}. NULL: the analysis took definitions from no org.
ALTER TABLE snapshot_analysis ADD COLUMN definitions_from TEXT CHECK (definitions_from IS NULL OR (json_valid(definitions_from) AND json_type(definitions_from) = 'object'));
`,
};
