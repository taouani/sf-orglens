---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex no longer reads `record.get('StatusLabel')` as a field of the object where `StatusLabel` is an
alias of a query that gives records of that object, such as `[SELECT toLabel(Status__c) StatusLabel FROM Invoice__c]`,
and nothing knows a field of the object by that name. Such a name gave a reference to nothing and the warning `FIELD_NOT_DESCRIBED` (decision record
0140).
