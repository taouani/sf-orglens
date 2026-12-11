import type { Migration } from './migration.ts';

/**
 * The list of the objects of an org that a snapshot asked for (decision records 0168 and 0169).
 *
 * A snapshot of an org asks the org once for the list of its objects, so that every analysis of the snapshot knows an
 * object of Salesforce of which the snapshot holds no file, without the org. The list is kept as the names of the
 * objects, as one JSON array: the analysis reads it whole, and no query looks into it. A snapshot from before this
 * migration, and a snapshot of a repository, has none.
 */
export const migration0021: Migration = {
  version: 21,
  name: 'object-list',
  sql: `
-- How the list of the objects of the org was read for a snapshot. No row: it was not asked for.
CREATE TABLE snapshot_object_list (
  snapshot_id INTEGER PRIMARY KEY REFERENCES snapshot (id) ON DELETE CASCADE,
  -- whole: the org gave its list. none: it gave none, and code says why.
  state       TEXT NOT NULL CHECK (state IN ('whole', 'none')),
  -- When the request was sent and when the reading ended, so that its time is known.
  started_at  TEXT NOT NULL CHECK (started_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
  read_at     TEXT NOT NULL CHECK (read_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'
                                   AND read_at >= started_at),
  requests    INTEGER NOT NULL CHECK (requests >= 0),
  -- The code of the failure.
  code        TEXT,
  -- The names of the objects, as the org writes them, sorted: an empty array where the org gave no list.
  objects     TEXT NOT NULL CHECK (json_valid(objects) AND json_type(objects) = 'array'),
  CHECK (state = 'whole' OR objects = '[]')
) STRICT;
`,
};
