---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

An impact answer counts Apex classes and triggers as analysed: it no longer names them among the types it does not
cover, and a pair the cross-check misses from a class or a trigger is the error `REFERENCE_MISSED` again. Lightning
web components, Aura components and Visualforce pages are read in part: an answer names them in
`notCovered.notAnalysed`, with the new field `readInPart` set to `true`, only where what is not read of them, an
expression or a text, can name what the answer is about. The text has a column `ANALYSED` (`in part` or `no`) and a
line that says what is not read. A key takes every type of the logic tier in any case of letters, such as
`apexpage:InvoiceList`, and a name alone is looked up among them too, so a name that fits a class and a label that
code only names is now `COMPONENT_AMBIGUOUS`. The workspace database moves to schema version 15, and an analysis made
by an earlier version counts these types as before until `orglens analyse` runs again. Decision record 0101 has the
details.
