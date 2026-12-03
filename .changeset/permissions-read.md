---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

Profiles, permission sets, muting permission sets and permission set groups are analysed (decision record 0125). A
profile or a permission set `grants` each object, field, record type, application, tab, class, page, custom
permission, flow, custom metadata type and custom setting an entry of it gives access to, with what it gives in
`attrs.access`, and a muting permission set what it takes away, with `attrs.muted`. A group refers to what it holds,
and a profile to the page layouts it assigns, to what overrides an action for its users and to the flow or page of a
login flow. An entry that gives nothing is no reference. The user permissions are the attribute `userPermissions`, and
`mutedUserPermissions` of a muting permission set. An impact answer holds these components where they grant what it
is about, and no longer names their types among those that are not analysed. `MutingPermissionSet` joins the logic
tier, the cross-check counts these pairs with the reason `permission`, and an answer of a snapshot of an org whose
profiles hold only the access of their chunk (`ACCESS_INCOMPLETE`) is not complete, for `--outgoing` where it holds a
profile or a permission set. A tab or a page layout of a package is told apart from one of a custom object. A layout
name that is not built as the name of a layout, such as one that holds the token of a build tool, is the warning
`NAME_NOT_READ` (decision record 0127).
