---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An application is read (decision record 0160): it refers to the page or component each override of an action
assigns, and to the object and the record type the override is for, to its utility bar, to its logo, to the tabs it
shows and to the field by which a console opens a record under another. The profile of an override is kept in
`attrs.profile` of its references and is no reference, so that a walk does not go through it. `CustomApplication` is
now analysed and of the logic tier, so an answer no longer lists it as not analysed. A pair the Dependency API reports
from an object to a page that an application of the snapshot assigns to it is counted in the new field `byApplication`
of the cross-check and is not the error `REFERENCE_MISSED`, and a pair from an application to a tab is counted with
the new reason `application-tab`. The fixture project holds a Lightning page of the records of an invoice,
`Invoice_Record_Page`, which its application assigns.
