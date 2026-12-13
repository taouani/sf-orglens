---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org asks the org once for the list of its objects, `GET /services/data/v<version>/sobjects`, after
the descriptions, and keeps their names with the snapshot in a new table, `snapshot_object_list` (decision records 0168
and 0169, schema version 21). Every reader of the analysis takes a name on the list for an object the org has, also
where the snapshot holds no file of it: in Apex a type, a token or a `new` of such an object now refers to it,
`external`. A share object that no file defines keeps the tier of its syntax. A name without a suffix that only the
list knows is `probable`, since Salesforce has classes of some such names, such as `Site`, and a call of a method on
it gives nothing. A name the list lacks is as it was. An org that gives no list leaves the new warning `OBJECT_LIST_NOT_READ`, and the snapshot goes on. The report
of a snapshot says how the org listed its objects, in the new field `descriptions.list` of the JSON output and in a
line of text after the one about the descriptions.
