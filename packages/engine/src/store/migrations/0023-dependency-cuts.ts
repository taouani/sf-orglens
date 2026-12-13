import type { Migration } from './migration.ts';

/**
 * Why a reading of the Dependency API is partial (decision record 0184).
 *
 * A reading counts the queries it did not take as whole, and keeps which types and components that leaves in doubt
 * (migration 22), but not why: an answer near the limit, one that another answer showed to lack rows, or one that
 * failed. The reading keeps each such query, with why, the numbers of its answer and what its condition names, as one
 * JSON array, which nothing queries into. It names no id. A reading from before this migration has none.
 */
export const migration0023: Migration = {
  version: 23,
  name: 'dependency-cuts',
  sql: `
-- [{"why": ..., "query": {...}, "rows": n, "total": n, "lacking": n, "code": ...}, ...] in the order the reading met
-- them. NULL: read before this migration.
ALTER TABLE snapshot_dependency_reading ADD COLUMN cuts TEXT CHECK (cuts IS NULL OR (json_valid(cuts) AND json_type(cuts) = 'array'));
`,
};
