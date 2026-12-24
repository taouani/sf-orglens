---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex no longer loses names beside a `null`. A list of texts that has `null` among its items, as
`new List<String>{ 'Status__c', null }`, keeps its other names, and a call that gives a method `null` for one part of a
query reports the names it gives for the others. A test of the method such as `if (condition != null)` or
`String.isEmpty(condition)` now chooses which way a call takes, so a call no longer reports what the other way reads
(decision record 0242).
