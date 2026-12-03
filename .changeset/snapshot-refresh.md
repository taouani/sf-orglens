---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org now refreshes the snapshot before it, where both were read from the same org, by the same version
of OrgLens and with the same version of the Metadata API. Each Apex class and Lightning web component that the org
lists with the id and the date of change it had then is taken over from the snapshot before and not retrieved again.
Everything else is retrieved, as before, in the chunks a whole snapshot asks for, less what is taken over, and the
analysis runs over the whole new snapshot. The note
`SNAPSHOT_REFRESHED` says what was taken over, and `SNAPSHOT_NOT_REFRESHED` why a snapshot did not refresh the one
before. `orglens snapshot --full` retrieves every component. The JSON of a snapshot has `refreshedFrom` and
`takenOver` in `coverage.snapshot` (schema version 18: a database is migrated when a command writes to it, such as
`orglens snapshot` or `orglens analyse`). Decision record 0133 has the details.
