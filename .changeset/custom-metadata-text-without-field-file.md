---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A value of a record of a custom metadata type is now read as a text where no file of the snapshot defines its field
and the file of the record says that the value is a text, by the type `xsd:string` or by none. A repository can hold
the records of a type without the files of its fields. Apex that reads such a field then follows the names its records
hold, at `probable`, as in a snapshot of an org. The record itself refers to the field that `Object.Field` or a field
as an account shows it names. A value of two names no longer gives the warning `NAME_NOT_READ`. One name that names
nothing as a text keeps it, since it can be what a relationship holds (decision record 0224).
