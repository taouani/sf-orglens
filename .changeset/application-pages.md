---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An application is read (decision record 0160): it refers to the page or component each override of an action
assigns, and to the object, the record type and the profile the override is for, to its utility bar, to the asset of
its logo and to the tabs it shows. `CustomApplication` is now analysed and of the logic tier, so an answer no longer
lists it as not analysed. A pair the Dependency API reports from an object to a page that an application of the
snapshot assigns to it is counted in the new field `byApplication` of the cross-check and is not the error
`REFERENCE_MISSED`, and a pair from an application to a tab is counted with the new reason `application-tab`. The
fixture project holds a Lightning page of the records of an invoice, `Invoice_Record_Page`, which its application
assigns.
