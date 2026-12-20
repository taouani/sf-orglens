---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens snapshot` of a Git source takes no new snapshot where the source holds what its latest snapshot holds: the
same commit, or none, files of the same paths and contents, the same issues of the reading and as many components of
each type, read by the same version of OrgLens with the same layout. That snapshot is analysed again and is the
report, and the report of `snapshot` has the new field `unchanged`, `true` then and `false` otherwise. The text says
so in a line before the report. `--full` takes a new snapshot all the same (decision record 0215).
