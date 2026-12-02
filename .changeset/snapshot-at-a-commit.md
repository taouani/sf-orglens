---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens snapshot <source> --ref <commit>` reads a Git source at another branch, tag or commit than its `ref`, without
changing the repository, as a snapshot of the source like any other. `orglens compare` calls a file that holds parts,
such as the file of the labels or a file of workflow rules, changed where a part inside it is added, removed or
changed, and lists those parts in the new field `parts`. Decision record 0118 has the details.
