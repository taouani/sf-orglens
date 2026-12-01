---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

The analysis reads Visualforce pages: the first element of a page, `apex:page`, refers to the Apex class that
`controller` names, to each class of the list in `extensions` and to the object that `standardController` names, with
the origin `parser:markup`, whose row in the table of origins now counts pages too. A page of a package, `ns__Page`,
names what is of its package without the prefix. A value that is not built like a name, and a page that does not start
with `apex:page`, are the warning `NAME_NOT_READ`. Nothing else of a page is read: no expression in braces and no other
element, and a Visualforce component is not read. `ApexPage` joins the logic tier: from this version, a page that an
org lists and Salesforce does not hand out makes a snapshot of that org partial, and a file `orglens.toml` that names
`ApexPage` in `exclude_types` is refused. Answers find a page by its controllers and its object, and still name
`ApexPage` among the types they do not cover. An analysis written by an older version has no reference of a page until
the snapshot is analysed again (`orglens analyse`). Decision record 0096 has the details.
