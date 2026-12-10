---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The body of a Visualforce email template is read as markup (decision record 0162): a tag `<c:Name>` refers to the
Visualforce component `Name`, so a pair the Dependency API reports from such a template to a component it holds is no
longer the error `REFERENCE_MISSED`, and an answer about the component holds the template. A tag of a namespace of
Salesforce gives nothing, and a tag of another namespace, a tag that is not built as a name and a place where the
markup cannot be read on are the warning `NAME_NOT_READ`. A Visualforce component itself is still not read, so an
answer about a snapshot that holds one lists `ApexComponent` among the types not analysed. The fixture project holds a
Visualforce component and a Visualforce email template that holds it.
