---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Three holes in the lock files are closed (issue 49). The lock of a snapshot tries each step on its file again for a
third of a second where Windows refuses it, as the lock of the configuration does, and writes such refusals to the log
of the workspace (`snapshot.lock.refused`), and a lock it could not remove at its end (`snapshot.lock.left`). A link that leads nowhere at the
place of the lock of the configuration no longer makes a command try again without an end: it counts as a lock by
its own time, and is taken over as one that was left behind after thirty seconds. A lock of the configuration whose
content cannot be written, on a full disk for example, is removed again at once.
