---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens snapshots delete` deletes snapshots and makes the file of the workspace database smaller (decision record 0250):
`orglens snapshots delete 3 5 7` those with these numbers, and `orglens snapshots delete --keep 2` all but the last two of
each source, or with `--source` of one. Nothing is deleted without `--yes`: the command shows what would go and what is
left. `orglens snapshots compact` makes the file smaller without deleting a snapshot. Both need free disk space for up to
twice the size the file has afterwards. The engine has them as `workspace.snapshots.delete` and
`workspace.snapshots.compact`.

New error codes are `SNAPSHOT_IN_USE`, for a snapshot that one which has not ended refreshes, and `STORE_NO_SPACE`. The
texts of `SNAPSHOT_RUNNING` and `STORE_BUSY` say that a command may be deleting snapshots. A disk that is full while the
database is written is `STORE_NO_SPACE` too, and no longer `STORE_FAILED`. A command that only reads answers from the
database as it was when the command opened it, whatever another one deletes or writes meanwhile. The size of a database of one
gibibyte or more is shown in GiB.
