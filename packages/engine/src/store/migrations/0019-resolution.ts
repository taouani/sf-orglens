import type { Migration } from './migration.ts';

/**
 * The components an analysis resolved the files of a snapshot into (decision record 0151).
 *
 * An analysis turns the files of a snapshot into components with the Salesforce library before it reads them, and a
 * comparison needs the same components. The analysis keeps them, so that a comparison of snapshots that this version
 * of OrgLens analysed does not resolve them again. They are kept with the analysis and go with it: an analysis that
 * replaces another replaces them, and one that kept none, such as every analysis written before this migration,
 * leaves the comparison to resolve the files itself. The text is kept as a blob, as the files are: compressed, and once
 * for snapshots whose files resolve alike.
 */
export const migration0019: Migration = {
  version: 19,
  name: 'resolution',
  sql: `
-- What the analysis of a snapshot resolved its files into: a blob that holds a JSON object of the components with their
-- files, the files that belong to none, what the library could not read, and the components defined in more than one
-- place. A blob is compressed, and two snapshots whose files resolve alike share one. The version of OrgLens that
-- resolved them is that of the analysis.
CREATE TABLE snapshot_resolution (
  snapshot_id INTEGER PRIMARY KEY REFERENCES snapshot_analysis (snapshot_id) ON DELETE CASCADE,
  blob_id     INTEGER NOT NULL REFERENCES blob (id)
) STRICT;
`,
};
