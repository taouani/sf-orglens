---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads a name after a lookup to several objects on each of them that has it. Of `Owner.Name` of a case,
whose owner is a user or a queue, a class now refers to `User.Name` and `Group.Name`, both `possible`, where it left the
warning `PATH_NOT_FOLLOWED`, and of `Owner.Profile.Name` to the profile of a user, `probable`, since only a user has one. The
objects are those that the description of the org names, or the model of the standard objects. The warning stays where a
lookup can lead to more than 10 objects, such as `What` of a task, and where an object can have the name unseen. `Owner.Type`
is the name of the object of the record, and no field any more (decision record 0259).
