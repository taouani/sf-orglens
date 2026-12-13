---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A reading of the Dependency API keeps why it is partial (decision record 0184): each query it counts as cut off,
failed or not proven, with the reason, the types its condition names, how many components it names by id, and the
rows of its answer, in a new column of the store (`snapshot_dependency_reading.cuts`, schema version 23). It keeps no
id. No command shows it yet, and no answer changes.
