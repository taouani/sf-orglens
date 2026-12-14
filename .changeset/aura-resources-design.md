---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis reads more of an Aura component (decision record 0195). `$Resource.Name` in an expression of its markup
refers to the static resource, `confirmed`, with the `via` `merge-field`, and in a string of its JavaScript, `probable`,
with the `via` `text`. Of its design, `datasource="apex://Name"` refers to the Apex class, with the `via` `datasource`,
and each `sfdc:object` to the object, with the `via` `target`. A label that a comment of its JavaScript names refers to
the label, `probable`, with the new `via` `comment`. A form of these that is not known is the warning `NAME_NOT_READ`,
but in a comment, where it gives nothing.
