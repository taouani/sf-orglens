---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A pair the Dependency API reports from a flow to an object, where the flow refers to a lookup or master-detail field
whose file says that it leads to the object, and the analysis has no reference to the object or a part of it, is counted in the new field
`throughLookup` of the cross-check and is no longer the error `REFERENCE_MISSED` (decision record 0159). An answer about
what refers to the object holds the flow behind the field. The fixture project holds a flow for the case,
`Invoice_Line_Orphan`.
