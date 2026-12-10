---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

DML on records whose object only a text names, such as `update rows` after
`List<SObject> rows = Database.query('SELECT Id FROM Invoice__c')`, writes the object `probable`, as the text reads it.
Before, it wrote the object `confirmed`. Where the code declares the type of the records, as
`List<Invoice__c> rows = Database.query(...)`, the write stays `confirmed` (decision record 0157).
