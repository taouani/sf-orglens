---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The cross-check of a snapshot of an org counts apart a pair that Salesforce reports from a class or a trigger to a
field of the object of a query with an aggregate function, where the code reads a field of the same name through a
lookup of that object and does not read the field itself (decision record 0172). Such a pair is no error of the analysis
any more: it is listed in the new field `ofAggregate` of the JSON of the cross-check, and in a line of its own in the
text. It is counted there only where Salesforce also reports a pair from the class or the trigger to `AggregateResult`,
and the analysis has from it references of a query to the object, to a lookup field of it that leads to another object,
and to a field of the same name of that other object. A comparison stored by an earlier version has the field empty.

The list of the objects of an org no longer makes `AggregateResult` or `Name` an object. The test org lists
`AggregateResult`, as what run 58 of "Live org" printed suggests, so with the previous version a class that names it referred to it in a snapshot of an org, and not in
a snapshot of a repository, and the pair Salesforce reports to it was agreed instead of being counted in `noMetadata`.
