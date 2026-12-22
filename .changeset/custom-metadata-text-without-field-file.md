---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A value of a record of a custom metadata type is now read as a text where no file of the snapshot defines its field
and the file of the record gives the value the type `xsd:string`. A repository can hold the records of a type without
the files of its fields. Apex that reads such a field then follows the names its records hold, at `probable`, as in a
snapshot of an org. The record itself refers to the field that `Object.Field` names, or one name as a field of an
object that the record names or as an account shows it. A value of two names no longer gives the warning
`NAME_NOT_READ`. One name keeps it, since a relationship can hold it, unless it is a field as an account shows it that
the snapshot holds. Where one name was read as a field, the message of the warning ends with "It is read as a text."
(decision record 0224).
