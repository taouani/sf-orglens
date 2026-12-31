---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex follows records that the code declares for any object. Where a method takes a `SObject`, a list or a
map of them, a token, a describe or an id, each call now refers to the fields that the method reads and writes of the record
it is given, and to the object that its DML writes. A `List<SObject>` that code fills holds records of what the code puts in
it, the scope of a batch those of the query that starts it, and the records of `Database.query` with the name of the object
from elsewhere are of that object. Of a record that a call gives a method, code after `record instanceof Invoice__c` and
the like is read for that object alone. The alias of a query with an aggregate function is no field, whatever holds its
rows. Where nothing says the object, the method leaves one warning, and its calls only where they give the name of the field
or of the object. A new list without an item, or one that only a test can fill, stands for no record beside a query
(decision record 0257).
