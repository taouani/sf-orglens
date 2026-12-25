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
by an attribute, also the type of a value (`xsi:type`), and the text of such an element under the name `(text)`. What an
element with the name of a secret holds is masked whole (decision record 0243).

Every view now reads a fact whole or not at all. An attribute that a file says in a form the view does not understand is
`null` or empty, and what the file writes follows as it is: among the elements of the component, or in the entry under
the same name. Before, the part that was understood was shown and the rest was dropped. A number is a number only where
the file writes it plainly. Where a file writes an element under a name that an answer uses for something of its own,
such as the column of an item of a layout, the answer keeps its own value and has what the file writes under
`(written)`. What an answer puts together of several facts is put together only of facts in the form that is understood:
a way out of an element of a flow whose target the file writes in another form is no longer shown as the end of the
flow. It has `to` null and `targetReference` as the file writes it, the text shows it as `-> ?`, and the order of the
elements does not follow it. An element that says it has no value (`xsi:nil`) and holds a text all the same keeps the
text. The text of an element or a resource of a flow that is shown alone leaves out nothing the JSON has: what a file
writes under a name that the text writes in a way of its own, such as `next`, is written as any other fact where the
answer says nothing of its own under it.

A file of metadata that holds only `(hidden)` is said to be hidden (`code-hidden`), for every type. Before, it was a
file that cannot be read. The views of very long files no longer fail or take a time that grows with the square of
their length, and the text names a file of a component with its folder below the folder of the component.
