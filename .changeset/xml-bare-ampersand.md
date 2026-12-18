---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A file of metadata that holds an "&" that starts no reference of XML, such as `Q & A` in a label or `&nbsp;` in a
description, is no longer refused with `XML_MALFORMED`: the "&" is read as the character, as the Salesforce CLI reads
it, the component is analysed, and the note `XML_BARE_AMPERSAND` of the analysis says where the first such "&" stands
and how many the file holds (decision record 0213).
