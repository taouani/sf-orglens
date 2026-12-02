---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

A sandbox gets a new org id when it is refreshed. A source of the kind `sandbox` now takes the new org once `org_id`
in `orglens.toml` names it, and keeps the snapshots of the old org: before, every snapshot after a refresh was
refused with `ORG_MISMATCH`. Until `org_id` names the new org, the snapshot is still refused, and the hint says that
a refreshed sandbox has a new org id. A source of the kind `org` keeps its org. Each snapshot now keeps the org it was
read from (schema version 16: a database is migrated when a command writes to it, such as `orglens snapshot` or
`orglens analyse`), and `orglens compare` shows it as `orgId` of each side, with a line where two snapshots of one
source are of two orgs.
