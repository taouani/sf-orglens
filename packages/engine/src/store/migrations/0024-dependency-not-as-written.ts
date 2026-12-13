import type { Migration } from './migration.ts';

/**
 * The rows a reading of the Dependency API met that the org filters by another type of target than it writes
 * (decision record 0185).
 *
 * A reading does not hold a query that names a type of target against a row that the org gave to a query whose
 * condition left that type out. It keeps how many such rows it met of each type, as one JSON array, which nothing
 * queries into. It names no id. A reading from before this migration has none.
 */
export const migration0024: Migration = {
  version: 24,
  name: 'dependency-not-as-written',
  sql: `
-- [{"type": ..., "rows": n}, ...] sorted by type. NULL: read before this migration.
ALTER TABLE snapshot_dependency_reading ADD COLUMN not_as_written TEXT CHECK (not_as_written IS NULL OR (json_valid(not_as_written) AND json_type(not_as_written) = 'array'));
`,
};
