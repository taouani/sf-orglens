import type { Migration } from './migration.ts';

/**
 * The metadata types an analysis reads in part (decision record 0101).
 *
 * An answer keeps a type that is read in part among the types it does not cover where what is not read of it can
 * name what the answer is about. Which types those are is kept with the analysis, as the types it reads are
 * (migration 5), and not taken from the version that answers.
 */
export const migration0015: Migration = {
  version: 15,
  name: 'types-read-in-part',
  sql: `
-- The types the analysers of this analysis read in part, as a JSON list of their names.
-- NULL: the analysis was written before this column was there, and read no type in part that an answer counts.
ALTER TABLE snapshot_analysis ADD COLUMN read_in_part TEXT CHECK (read_in_part IS NULL OR (json_valid(read_in_part) AND json_type(read_in_part) = 'array'));
`,
};
