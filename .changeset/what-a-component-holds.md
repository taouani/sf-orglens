---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

New command `orglens show <component>`: what is inside a component of a snapshot, read from the files the snapshot holds,
without a new snapshot or analysis. Of an Apex class or a trigger it shows the variables, properties, constructors,
methods, initializers and inner types, each with its access, modifiers, type, parameters, annotations and line, and of a
component of any other type what its file of metadata says. A member of a class or an element of a flow can be shown
alone, `--only` shows one section, and `--json` has the same facts in one form for every type. A value that is named like
a password, a secret or a token is masked. The command ends with `5` where something of the component is not shown, such as
the code of a managed package, and a section that does not exist is the new error `SECTION_UNKNOWN`. The engine has the
same as `workspace.show` (decision record 0243).
