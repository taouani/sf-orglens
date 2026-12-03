---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens compare` is faster on large snapshots: the place of each file in a snapshot and the parent of each component
are worked out once. Two synthetic orgs of about 100,000 components each are compared in about 11 seconds, where they
took about 13.
