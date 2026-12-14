---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The cross-check counts a pair from a class or a trigger to a field of the object of an aggregate query in
`ofAggregate` where one query in brackets of it that gives rows of `AggregateResult` reads the object, a lookup field of
it and the field of the same name of the object the lookup leads to, whether or not Salesforce reports a pair from it
to `AggregateResult`. Each reference of such a query says so by the place of its object (`attrs.aggregate`). Where the
three references are of different queries, the pair stays in `missed` (decision record 0201).
