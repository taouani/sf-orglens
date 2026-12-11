---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org that refreshes the one before now takes over 15 types where the org lists a component with the id
and the date of change it had then: triggers, Visualforce pages and components, Aura components, applications, custom
permissions, email templates and their folders, external and named credentials, Lightning pages, quick actions and
report types, besides classes and Lightning web components. Those are the types whose date the test org showed to move
with a change and that a retrieve asks for on their own, not as a part of the file of another component. Objects with
their fields and rules, the labels, the workflow rules, global value sets, records of custom metadata and the profiles
and permission sets are still retrieved every time (decision record 0175).
