---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A snapshot of an org plans its chunks by the sizes the components had in the latest snapshot of its source, where that
was read from the same org, also with `--full`: a component weighs the files it came back with there, a profile or a
report one file where it was estimated at more, a static resource at most what it was estimated at, and a chunk holds
at most about 200 MB of such files. So an org is asked for its components in fewer
and fuller retrieves where the estimates were too high. A refresh plans the chunks of only what it does not take over.
The note `CHUNKS_SIZED` says which snapshot the sizes are of. The database keeps the size of each component (schema
version 20), and the first snapshot of each org after the update plans by the estimates, as before (decision record
0165).
