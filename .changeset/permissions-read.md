---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

Profiles, permission sets, muting permission sets and permission set groups are analysed (decision record 0125). A
profile or a permission set `grants` each object, field, record type, application, tab, class, page, custom
permission, flow, custom metadata type and custom setting an entry of it gives access to, with what it gives in
`attrs.access`, and a muting permission set what it takes away, with `attrs.muted`. A group refers to what it holds,
and a profile to the page layouts it assigns. An entry that gives nothing is no reference. The user permissions are
the attribute `userPermissions`. An impact answer holds these components where they grant what it is about, and no
longer names their types among those that are not analysed. `MutingPermissionSet` joins the logic tier, the
cross-check counts these pairs with the reason `permission`, and an answer of a snapshot of an org whose profiles hold
only the access of their chunk (`ACCESS_INCOMPLETE`) is not complete.
