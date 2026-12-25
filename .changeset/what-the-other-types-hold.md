---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens show` has a view of its own for the other types that OrgLens analyses. A profile, a permission set and a muting
permission set are shown with what they give access to, list by list as their file says it, and a permission set group
with the sets it holds. A page layout is shown with its sections, the items in their columns, its related lists and its
actions. An email template, a report type, a quick action, an application, a named and an external credential, the
custom labels, a value set and a custom permission are shown with their settings and what they list. A Lightning web
component, an Aura component, a Visualforce page and a Visualforce component are shown from their markup and code too:
what they declare, the components in their markup, and the modules a Lightning web component imports, each with its file
and line. A name is shown as the file writes it, and no expression and no code is read.

A component of any other type is still shown by the elements of its file. They now hold what the tag of an element says
by an attribute, and the text of such an element under the name `(text)`. What an element with the name of a secret
holds is masked whole (decision record 0243).
