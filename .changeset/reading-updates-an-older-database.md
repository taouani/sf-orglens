---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A command that only reads, such as `snapshots list`, `status`, `impact` or `compare`, brings a workspace database that
an older version of OrgLens wrote up to date and then answers, where it ended with `STORE_OUTDATED`. It says so in one
line on the standard error stream, and not with `--json`. `STORE_OUTDATED` is left for a database whose file
cannot be written. While another process takes a snapshot of an org, or deletes snapshots in a workspace that has one, a
command that would have to bring the database up to date ends with `SNAPSHOT_RUNNING`.

`snapshots delete` and `snapshots compact` no longer write the schema version of the database. Where another process had
brought the database up to date since they opened it, no later command could use it.

`status` no longer shows a database it could not read as one without snapshots: `snapshots` of each source is then
`null` in the JSON, and "not read" in the table. `init` says that it brought the database up to date, and its JSON has
`migrated`. `openWorkspace` of the engine takes `onStoreMigrated`.
