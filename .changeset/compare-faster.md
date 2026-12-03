---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens compare` is faster on large snapshots: the place of each file in a snapshot and the parent of each component
are worked out once. On one machine, two synthetic orgs of about 100,000 components each were compared in 10.5 to 11.9
seconds in nine runs, where one run before the change took 12.9 (`docs/research/phase-4/compare-benchmark.md`).
