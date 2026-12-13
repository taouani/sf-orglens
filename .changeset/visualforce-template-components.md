---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The body of a Visualforce email template is read as markup (decision record 0163): a tag `<c:Name>`, in any case, refers
to the Visualforce component `Name`, and an answer about the component holds the template. So a pair the Dependency API
reports from such a template to a component its markup holds as such a tag is no longer the error `REFERENCE_MISSED`. A
tag of a namespace of Salesforce gives nothing. A tag of another namespace, a tag `<c:...>` whose name is not built like
the name of a component, and a comment, a tag or a section of CDATA that is not closed, after which no tag is read, are
the warning `NAME_NOT_READ`, and a pair to a component such a tag names stays `REFERENCE_MISSED`. The merge fields of
the body are read as before. A Visualforce component itself is still not read, so an answer about a snapshot that holds
one lists `ApexComponent` among the types not analysed. An answer about the delete of a Visualforce component gives a
template that holds it the verdict `unknown`, as nothing measured what Salesforce does then. The fixture project holds a
Visualforce component and a Visualforce email template that holds it.
