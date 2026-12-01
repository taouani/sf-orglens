---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

`SObjectType.Invoice__c.fields.Amount__c`, without `Schema` in front, refers to the object and the field as
`Schema.SObjectType.Invoice__c.fields.Amount__c` does. Apex reads it so, and the resolver read nothing of it before.
A snapshot must be analysed again (`orglens analyse`) to get these references.
