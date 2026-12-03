---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

DML on the records that `getRecords()` of `Security.stripInaccessible` gives back now writes the object of the records
the call was handed, also where the code does not cast them, as in `update as user decision.getRecords()`. Before, such
a statement wrote no object and left the warning `PATH_NOT_FOLLOWED`. Decision record 0130 is corrected in point 5.
