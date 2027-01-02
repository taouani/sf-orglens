---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads a class that puts a query together in its variables and runs it itself once for each use,
with what the object of that use holds: the object, the fields and the conditions are references of the member that uses
the class, and no longer references of the class, which named those of all uses together. The same holds for a class that
writes the records it is given or calls with the names it holds. A count that runs before a field is added reads no
field, a method that no code calls says nothing of the uses, an object that a class keeps in a static map is the one of
its key, and one that a method makes, as `Query.of('Account')` does, is another one for each call. The records that a
batch job chooses together with its query name fields of the object of that query. A part of a query that is added only
with the names of a list is left out where the list of the use is empty, where the whole query was lost before (decision
record 0263). `impact` names the members that use such a class with the reference that each of them makes.
