---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org that refreshes the one before now takes over the profiles, permission sets, permission set groups
and muting permission sets, and does not retrieve them again with what they give access to, where nothing that gives
access changed: the snapshot before retrieved them with every access setting, the org lists each of them with the id and
the date of change it had then, it lists the same components of every type they can give access to, with the same ids,
and the same installed packages with the same dates, and the refresh retrieved the same components they can give access
to as the snapshot before. Otherwise all four types are retrieved again, as before. The translations are retrieved
every time. The note `SNAPSHOT_REFRESHED` says which was done and, where they were retrieved, why, and
`ACCESS_RETRIEVED` says how many were taken over. Whether the date of a profile moves where access is given from the
other side, such as on the page of a field, was not measured: `--full` reads every access setting again (decision record
0177).
