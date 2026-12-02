import type { Migration } from './migration.ts';

/**
 * The org each snapshot was read from (decision records 0109 and 0116).
 *
 * A source of the kind `sandbox` takes the new org of its sandbox after a refresh, once `org_id` in `orglens.toml`
 * names it, and keeps the snapshots of the old org. So the org of a snapshot is no longer the org of its source:
 * each snapshot keeps its own. The source keeps the org it stands for now, which the next snapshot is checked
 * against.
 */
export const migration0016: Migration = {
  version: 16,
  name: 'snapshot-org',
  sql: `
-- The Salesforce org id of the org or the sandbox the snapshot was read from. NULL for a Git source.
ALTER TABLE snapshot ADD COLUMN org_id TEXT;

-- Until this version a source stood for one org, so every snapshot was read from the org of its source.
UPDATE snapshot SET org_id = (SELECT s.org_id FROM source s WHERE s.id = snapshot.source_id);
`,
};
