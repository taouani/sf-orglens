---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A query of a custom metadata type in Apex now gives the records of the snapshot that can meet the conditions of its
`WHERE`, where it gave every record of the type: the conditions that `AND` joins and that compare a text field, a
picklist, a checkbox or `DeveloperName` with a literal value, by `=`, `!=`, `<>`, `IN` or `NOT IN`. The names that the
other records hold in a field are no longer read as fields the code reads. Any other condition, also one with a bind,
a query that the code runs from a text, and a list of the records that the code changes or hands on, keep every
record, as before. A record that two folders of the source define stays whatever its fields hold (decision record
0223).
