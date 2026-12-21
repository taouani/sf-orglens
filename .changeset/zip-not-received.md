---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A retrieve whose zip file does not arrive, because the limit of time ends or the connection breaks, is tried again in
two halves, with the note `CHUNK_SPLIT` and the code `ZIP_NOT_RECEIVED`. Salesforce hands the zip file of a retrieve
out once, so the request that is made again is refused with `INVALID_LOCATOR`. Before, that was taken for a lost job:
the chunk was started again three times, each time with the same download, and then its components were recorded as
not handed out, without its halves being tried. A single component whose zip file does not arrive is named as one that
OrgLens did not receive, and the retrieve of the profiles and permission sets is given up after three zip files in a
row that it could not take (decision record 0221).
