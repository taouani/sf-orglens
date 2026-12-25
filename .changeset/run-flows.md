---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens access` for a flow no longer says that nobody is given access where no profile and no permission set names the
flow. It now says whether the flow restricts who runs it, its status and what starts it where Salesforce does (`flow` in
the JSON). For a flow that a user starts and that is not restricted, it names the profiles and the permission sets that
hold the user permission "Run Flows" (`RunFlow`) or "Manage Flow" (`ManageInteraction`), each of which lets a user run
every such flow once it is active, with what muting permission sets take away of them. The checkbox "Flow User" of a user is no metadata, and the answer says that it is
not read. Where the snapshot does not tell whether the flow is restricted, the answer is not complete. Where the name
fits the flow and its definition, the text says that the answer is about the flow. No new snapshot and no new analysis is
needed (decision records 0247 and 0248).
