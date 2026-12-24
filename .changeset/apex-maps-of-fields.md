---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex says of a field that the code takes by its name from a map of fields, as
`fieldsOf(objectName).get('Status__c')`, that it was not followed where nothing says which object the map is of. Before,
such a name was passed over without a word of it. So is a name in a `clone()` of the map that `getMap()` gives, into
which the code can put other fields (decision record 0240).
