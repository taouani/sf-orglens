---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex finds a field of a describe whose object a call names, as
`mask('Invoice__c', 'Status__c')` of a method that reads
`Schema.describeSObjects(new String[]{ objectName })[0].fields.getMap().get(fieldName)`. Before, it said that nothing
says which object the field is of. A list called `fields` is now followed beside `describe.fields.getMap()` too (decision
record 0238).
