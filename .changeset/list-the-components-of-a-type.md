---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens list <type>` lists the components of a metadata type that a snapshot holds, sorted, each with the file that
defines it, so that one can be named for `show`, `impact` and `access`. `--match <text>` keeps the components whose
names hold a text, in any case of letters. The type is named as Salesforce names it, in any case, and `coverage` shows
the types of a snapshot.

A field, a validation rule, a record type, a field set, a workflow rule, a custom label and a record of a custom
metadata type are listed under their own types, also where they stand in the file of another component. A part of a
component, such as a method of a class or an element of a flow, is not listed: `show` lists what is inside a component.

A name that is no type the snapshot knows is the new error `TYPE_UNKNOWN`, with the exit code `2`, and no empty list.
The command ends with `5` where the snapshot may hold fewer components of the type than the source has, and says why
(decision record 0243).
