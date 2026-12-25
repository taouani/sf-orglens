---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens access` for a flow no longer says that nobody is given access where no profile and no permission set names the
flow. It now says whether the flow restricts who runs it (`restricted` in the JSON). Where it does not, it names the
profiles and the permission sets that hold the user permission "Run Flows" (`RunFlow`), which lets a user run every such
flow, with what muting permission sets take away of it. The checkbox "Flow User" of a user is no metadata, and the answer
says that it is not read. No new snapshot and no new analysis is needed (decision record 0247).
