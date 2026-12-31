---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

In a snapshot of an org, the analysis of Apex reads a name after a lookup to several objects on each of them that has it.
Of `Owner.Name` of a case, whose owner is a user or a queue, a class now refers to `User.Name` and `Group.Name`, both
`possible`, where it left the warning `PATH_NOT_FOLLOWED`, and of `Owner.Profile.Name` to the profile of a user, `probable`,
since only a user has one. A repository takes the owner for a user, as before, and reads other lookups, such as `Who` of a
task, by the model of the standard objects. The warning stays where no object has the name or one can have it unseen, and
where a lookup can lead to more than 10 objects, such as `What` of a task. `Owner.Type` is the name of the object of the
record, and no field any more (decision record 0260).
