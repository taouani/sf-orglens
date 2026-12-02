---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens impact --base <commit> --head <commit>` takes a snapshot of a repository at each commit, compares them, and
shows what refers to each component the second commit adds, removes or changes, and to each member of a class and
element of a flow whose own lines differ. A removed one is asked about in the first commit, any other in the second,
or with `--in <source>` in the latest snapshot of that source where it holds it. The engine has `impactOfChanges` for
it. Decision record 0120 has the details.
