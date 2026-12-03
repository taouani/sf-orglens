---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

The records that `getRecords()` of `Security.stripInaccessible` gives back are now of the object of the records the call
was handed, also where the code does not cast them. DML on them writes that object, as in
`update as user decision.getRecords()`, and a name that `get` or `put` of one of them is given is read as a field of
it. Before, both left the warning `PATH_NOT_FOLLOWED`. Handed to a method, the records are a `List<SObject>`, as Apex
declares them. Decision record 0130 is corrected in point 5.
