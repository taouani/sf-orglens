import type { Migration } from './migration.ts';

/**
 * The size each component came back with in the chunk of its retrieve (decision record 0165).
 *
 * A snapshot of an org plans its chunks by the sizes the components had in the latest snapshot of its source, where
 * that was read from the same org, so that fewer and fuller retrieves ask for them. The size is that of the files a
 * chunk handed out: a later retrieve of the same snapshot, such as that of the profiles, writes none. A component a
 * refresh took over keeps the size it had in the snapshot it was taken over from.
 */
export const migration0020: Migration = {
  version: 20,
  name: 'sizes',
  sql: `
-- How many files the component came back with in its chunk, and how many bytes they hold unpacked. NULL where no chunk
-- handed it out, and for every component of a snapshot taken before this version.
ALTER TABLE inventory_item ADD COLUMN files INTEGER CHECK (files IS NULL OR files >= 0);
ALTER TABLE inventory_item ADD COLUMN bytes INTEGER CHECK (bytes IS NULL OR bytes >= 0);
`,
};
