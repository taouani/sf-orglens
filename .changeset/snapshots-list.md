---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens snapshots list [source]` lists every snapshot the workspace database holds, or every snapshot of one source, in
the order of their numbers: its source and kind, its status, when it ended, whether and by which version it was
analysed, and the commit or the org it was read from, with the snapshot a refresh started from. The latest snapshot of
each source, which a command reads where no number is given, is marked. A snapshot that has not ended, one that was
given up and one of a source that is no longer declared are listed too, and the name of such a source is taken. The
numbers are shared by every source, so the list says which number `--snapshot` and `source@number` take for which
source. A workspace without a database lists no snapshot. The JSON output is `data.snapshots`. The hint of
`SNAPSHOT_NOT_FOUND` for a number that is not one of the source now names this command, and so does the hint of
`orglens snapshot list` where no source is named `list`. Decision record 0135 has the details.
