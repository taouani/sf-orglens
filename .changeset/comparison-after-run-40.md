---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`orglens compare` holds an org against its repository more closely to what the files mean. The place of an element of
a flow laid out automatically, and the precision of a field with a formula, are what Salesforce works out itself and
no longer differ. A formula is compared by its tokens, without comments, white space and the case of names. An entry
of a profile, a permission set or a muting permission set that gives nothing means the same as no entry, and an entry
of an org for a component that the other side does not define is no difference: a profile from an org holds one for
every class, tab and layout of the org. The JSON says which kind of line explained a difference (`explained.kind`). The
recipients of an email alert are compared in any order. A reference that the analysis
found on one side only no longer makes a component changed: it is listed with the component, and the new count
`sameButForReferences` of each type counts the components that are the same and hold such references. Decision record
0117 has the details.
