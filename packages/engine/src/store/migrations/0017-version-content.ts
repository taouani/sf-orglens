import type { Migration } from './migration.ts';

/**
 * What a version of a component holds of its own (decision record 0119).
 *
 * A comparison tells the members of a class and the elements of a flow that a change set touches. The digest of a
 * version covers the places of its references too, which move when a line above them comes or goes, so two versions
 * of a member that holds the same text can differ. The hash of the text is kept apart for that.
 */
export const migration0017: Migration = {
  version: 17,
  name: 'version-content',
  sql: `
-- SHA-256 of what defines the version in its file, as the analysis read it: the file, or the entry or the lines of a
-- part of it. For a class, a trigger and an inner class, without the lines of its members and inner classes, which are
-- components of their own. Of a class, a trigger and a member, each line end is written as one line feed first. NULL
-- for a component that no file defines, and for a version stored before this one, until an analysis that holds it
-- again writes it.
ALTER TABLE component_version ADD COLUMN content_hash BLOB CHECK (content_hash IS NULL OR length(content_hash) = 32);
`,
};
