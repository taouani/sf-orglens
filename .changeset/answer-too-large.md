---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A retrieve whose zip file is too large for Node.js to read as one text, about 400 MB, is tried again in two halves, as
one that Salesforce fails for its size, with the note `CHUNK_SPLIT` and the code `ANSWER_TOO_LARGE`. Before, it was
taken for a lost job and started again three times, each time with the whole answer downloaded, and then its components
were recorded as not handed out. An answer is read only up to that size and then given up, also where the org packs it
or does not give its length. The retrieve of the profiles and permission sets is given up after three such zip files
in a row, and a single component whose zip file is too large is named as one that OrgLens could not read (decision
record 0137).
