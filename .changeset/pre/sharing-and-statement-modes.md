---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex keeps the keyword of sharing each class declares, also an inner class, as `with`, `without`,
`inherited` or `none`, and for each field and object a query, a search or a DML statement reads or writes, how the
statement runs where the code says so: as the user (`WITH USER_MODE`, `WITH SECURITY_ENFORCED`, `as user`,
`AccessLevel.USER_MODE`, `Security.stripInaccessible`), after a check of `isAccessible()` and the like on its object in
the same member, or in system mode where the code asks for it. No answer shows them yet, and no answer changes. Decision
record 0130 has the details.
