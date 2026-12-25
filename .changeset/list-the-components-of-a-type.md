---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens list <type>` lists the components of a metadata type that a snapshot holds, sorted, each with the file that
defines it, so that one can be named for `show`, `impact` and `access`. `--match <text>` keeps the components whose
names hold a text, in any case of letters. The type is named as Salesforce names it, in any case, and `coverage` shows
the types a source lists components of. The last line names a command of `show`, written so that it can be run as it is
printed in bash, zsh and PowerShell.

A field, a validation rule, a record type, a field set, a workflow rule, a custom label and a record of a custom
metadata type are listed under their own types, also where they stand in the file of another component. A part of a
component, such as a method of a class or an element of a flow, is not listed: `show` lists what is inside a component.

A name that is no type the snapshot knows is the new error `TYPE_UNKNOWN`, with the exit code `2`, and no empty list.
The command ends with `5` where the snapshot may hold fewer components of the type than the source has, and says why:
by the counts of the listing, where the snapshot has the files of more components than it holds, where an error of
the reading or of the analysis can have cost a component of the type, and where Salesforce reports components of the
type that the org did not list (decision record 0243).
