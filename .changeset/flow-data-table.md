---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The first row a user selected in a data table of a screen of a flow, and all the rows a user selected, are records of
the object its type stands for (decision record 0197). A field named after them, in a condition, an assignment, a
formula, a text, a loop, a step that filters or sorts them or a record an element writes, is read from that object,
where the reader of flows said before that it did not follow the path.
