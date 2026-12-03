---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens compare --access` lists the access the second snapshot gives and the first does not, and the other way
round: for each profile, permission set and muting permission set, the grants that differ by component and the user
permissions, and for each permission set group the sets it holds more or less. No user is named. A grant that only an
org holds, of a component that a repository on the other side does not define, is counted apart and is no difference.
`orglens impact --base --head` and its Markdown for a pull request say the same for the two commits, the Markdown
within the size of a comment. Decision record 0132 has the details.
