---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens compare` names the members of a class or a trigger whose own lines differ, and the elements of a flow whose
entries differ in what they mean, in `parts`, and says in the new field `itself` whether a component also differs
outside its parts. Migration 17 of the workspace keeps the hash of what each version of a component holds of its own.
Decision record 0119 has the details. A standard object that neither side defines, of which only one side holds
fields, is no longer added or removed: its fields are.
