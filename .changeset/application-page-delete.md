---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An answer about the delete of a Lightning page that an application assigns to the records of an object now gives the
application the verdict `refused`, as the test org refused such a delete, and an answer about the delete of a tab an
application shows gives it `reached`. Before, both gave the application `unknown` (decision record 0162).
