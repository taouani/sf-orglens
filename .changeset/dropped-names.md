---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Two names the analysis dropped without a warning are read or warned (issue 86, decision record 0158). A text that a
condition of a flow compares `RecordType.DeveloperName` with names the record type also where a relationship of the
path says the kind of record it is taken as, such as `$Record.What:Account.RecordType.DeveloperName`. A value of a
record of a custom metadata type that can be a name, of a field that no file the snapshot read defines, is the warning
`NAME_NOT_READ`, with the field in `details.field`, and a value the file gives a type that is no text, such as
`xsd:boolean`, names nothing.
