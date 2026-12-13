---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A reading of the Dependency API no longer counts a query that names a type of target as cut off for a row the org
filters by another type than it writes (decision record 0185). Such a row is one that a query whose condition left
its type out gave all the same, as rows from Apex classes to `User` and other objects of the setup did. The reading
counts those rows per type in a new column of the store (`snapshot_dependency_reading.not_as_written`, schema version
24). No command shows it yet, and no answer changes.
