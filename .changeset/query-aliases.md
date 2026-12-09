---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex no longer reads `record.get('ZoneLabel')` as a field of the object where `ZoneLabel` is an alias
of a query of that object, such as `[SELECT toLabel(Zone__c) ZoneLabel FROM Store__c]`, and the object has no field of
that name. Such a name gave a reference to nothing and the warning `FIELD_NOT_DESCRIBED` (decision record 0140).
