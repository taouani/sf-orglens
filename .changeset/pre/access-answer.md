---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens access <component>` says who is given access to an object, a field, a record type, a class, a page, a custom
permission, a flow, a tab or an application: each profile and permission set that grants it, with what it gives and
where, each permission set group that holds such a set, and what the muting permission sets of the group take away.
For an object or a field it names the profiles and the permission sets that hold `ViewAllData` or `ModifyAllData`, or
for a field View All Fields of its object, without deciding what they give, and lists each read and write of it in
Apex with the keyword of sharing of the class, the version of the API of its file and how the statement runs where the
code says so. No user is named. A component of another type, or a part of one, is the new error `ACCESS_NOT_GRANTED`.
The analysis keeps the version of the API of each class and trigger as `apiVersion`. Decision record 0131 has the
details.
