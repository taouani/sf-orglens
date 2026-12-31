---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A command starts faster: it loads the largest parts of the engine only where it uses them. `orglens status`, for one, no
longer loads what resolves Apex, the snapshot of an org or the comparison of two snapshots (decision record 0134).
