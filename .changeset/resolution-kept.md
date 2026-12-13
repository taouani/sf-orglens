---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An analysis keeps the components it resolved the files of a snapshot into, and `orglens compare` reads them instead of
resolving the files of each side again, where this version of OrgLens analysed the side. A snapshot analysed by another
version is resolved as before. The database of a workspace is migrated to schema version 19 when a command writes to it
(decision record 0151).
