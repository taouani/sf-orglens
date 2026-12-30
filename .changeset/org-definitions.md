---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A repository can look up what its files do not define in its org (decision record 0253). With `org_definitions = true` in
a source of the kind `git` that has `tracks`, the analysis takes the definitions of objects and fields the repository
lacks from the latest snapshot of that org in the workspace, so that fewer names are guessed or left unread. The files
of the repository always come first, and a name the org does not know either stays as it is. Without the setting nothing
changes.

Every report and answer about such a snapshot names the snapshot of the org it used, as `definitionsFrom` in the JSON.
`orglens impact --base --head` uses one snapshot of the org for both commits, and `orglens compare` compares only the
files of two snapshots of one repository that were analysed with different ones (`analysis` is `otherOrgDefinitions`).
