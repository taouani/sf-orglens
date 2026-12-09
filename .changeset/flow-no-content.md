---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A flow whose file holds no element and no status, only settings such as its label, as Salesforce hands out a flow of
a managed package that does not show its content, is no longer analysed as a flow that refers to nothing. The warning
`FLOW_NO_CONTENT` says that what it refers to is not known, and the cross-check no longer reports its rows as missed
(decision record 0144).
