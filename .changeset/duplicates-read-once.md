---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A component that two folders of a Git source define, such as a flow or a class of one name in two package
directories, is read from the definition whose path sorts first, for every type: a flow or a profile no longer gives
the elements and the references of both definitions, nor `KEY_COLLISION` where they share names. The warning
`COMPONENT_DEFINED_TWICE` lists every such component in `details.components`, with all its paths and the one that is
read in `read`, and the text of `snapshot`, `coverage` and `source check` lists them after the table of the issues
(decision record 0214).
