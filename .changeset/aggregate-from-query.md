---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The cross-check counts a pair from a class or a trigger to a field of the object of an aggregate query in
`ofAggregate` also where Salesforce reports no pair from it to `AggregateResult`: a query in brackets of the object that
gives rows of `AggregateResult` stands for it, which the read of the object of such a query now says
(`attrs.aggregate`). The other conditions are as before (decision record 0201).
