---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A retrieve whose zip file is too large for Node.js to read as one text, about 400 MB, is tried again in two halves, as
one that Salesforce fails for its size, with the note `CHUNK_SPLIT` and the code `ANSWER_TOO_LARGE`. Before, it was
taken for a lost job and started again three times, each time with the whole answer downloaded, and then its components
were recorded as not handed out. Where the org gives the length of the answer, nothing of it is downloaded (decision
record 0137).
