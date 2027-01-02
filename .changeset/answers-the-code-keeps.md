---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads what the code keeps, or asks for, in more ways than one (decision record 0264). A property
with `{ get; set; }`, or one whose getter fills it when it is first asked for, holds what the code gives it, as a
variable does. A `Boolean` that keeps the answer of a condition chooses the names as the condition itself does, in a
method, at a call and in a class. `record.get('Name__c')` of a custom metadata record gives the texts of that field,
also where the calls of a method give the name. `getSObjectType()` of a list of records is the object they are of, so
that the name of a share object made from it is known. And the columns of a query that the records of a custom
metadata type hold are followed through the helpers that ask for them, keep them in a map and put them into the text,
for the settings that each call asks for. A query for which the snapshot holds no setting that names a column is read
with a field that is not known, so that its object and its conditions are named. `impact` names the fields at the
members that use them, and the warnings that said that these names are not known are gone.
