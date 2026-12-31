---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis reads more of what report types write (decision record 0252). A join that names an object and its lookup
field, `Case$OwnerId`, refers to that field, and the columns behind it are read. The join `Activities` leads to the
object `Activity`, and a join with the name of an object that is no known child relationship leads to that object,
`probable`. A column that says what a lookup field leads to, `WorkItem-Case.Subject`, is read. These were the warnings
`NAME_NOT_READ` and `PATH_NOT_FOLLOWED` before, and an answer could miss the report type.

A column of the campaign history of a contact, a lead or an account was read as a field of the campaign member, also where only the
campaign has the field, such as `BudgetedCost`. It is now a field of the object that has it, and a field of both,
`possible`, where both have one of that name, such as `Status`.

`orglens analyse <source>` reads the snapshot that is there again. No new snapshot is needed.
