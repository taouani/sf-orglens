---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Where Apex code hands a method more names than the analysis follows, such as a list of 20 fields that the method reads
one by one, the call now says that there are names that are not known. The first 15 were named, and the others were left
out without a word, so an answer could miss a reference and say that it was complete (decision record 0233).
