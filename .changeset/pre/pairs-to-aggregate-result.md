---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

A pair the Dependency API reports to `AggregateResult`, the type of the rows of a query with an aggregate function, is
listed apart in the new field `noMetadata` of the cross-check and is no issue. The log of the test org shows such a pair
as one to a standard object, which is read as this type. It holds no metadata, and the analysis gives nothing for it on
purpose. Such a pair was the error
`REFERENCE_MISSED` before, which made the analysis incomplete. `pairs` counts the new field, and the text of `snapshot`,
`analyse` and `coverage` lists such pairs with a sentence that says why they are no error. A comparison an earlier
version stored is read with the field empty and such a pair still in `missed`, until `orglens analyse` compares again.
Decision record 0110 has the details.
