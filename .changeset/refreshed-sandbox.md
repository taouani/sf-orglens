---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

A sandbox gets a new org id when it is refreshed. A source of the kind `sandbox` now takes the new org once `org_id`
in `orglens.toml` names it, and keeps the snapshots of the old org: before, every snapshot after a refresh was
refused with `ORG_MISMATCH`. Without `org_id`, the snapshot is still refused, and the hint gives the line to write. A
source of the kind `org` keeps its org. Each snapshot now keeps the org it was read from (schema version 16; a
database is migrated when it is opened), and `orglens compare` shows it as `orgId` of each side, with a line where two
snapshots of one source are of two orgs.
