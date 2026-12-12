import type { Migration } from './migration.ts';

/**
 * Of which components a reading of the Dependency API read every row (decision record 0179).
 *
 * A refresh keeps the rows of the components it took over from the snapshot before, where that reading read them
 * whole, and asks the org only for the others. A reading is `whole` only where nothing at all was left in doubt, and a
 * reading of a large org rarely is, so the reading keeps what it left in doubt: the types it asked for to the end, the
 * components an answer for them alone left in doubt, and the types whose rows of a component the org did not list may be
 * missing. They are kept as one JSON object, which a refresh reads whole. A reading from before this migration has
 * none, and a refresh keeps rows from it only where it is `whole`.
 */
export const migration0022: Migration = {
  version: 22,
  name: 'dependency-scope',
  sql: `
-- {"wholeTypes": [...], "doubtful": [...], "unproven": [...]}, each sorted. NULL: read before this migration.
ALTER TABLE snapshot_dependency_reading ADD COLUMN scope TEXT CHECK (scope IS NULL OR (json_valid(scope) AND json_type(scope) = 'object'));
`,
};
