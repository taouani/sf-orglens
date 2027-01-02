---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex follows up to 4,096 different texts that the records of a custom metadata type hold in a field,
where it followed 1,024 (decision record 0266). A query that the code puts together of the records of a type with more
than that lost the names of its fields.
