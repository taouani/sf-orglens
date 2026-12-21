---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex now follows every text that the records of a custom metadata type hold in a field, up to 1,024
for a field, where it followed the first 15: a type that maps fields, with a record for each, names each field where
code puts the names into a query or reads them with `get`. A value is followed as at most 16 forms of texts, as at
most 1,024 texts of one form, which differ only in what metadata holds, and as at most 1,048,576 pieces in all. Where
two such values make more than 1,024 pairs, each text is read beside a part that is not known, which is a `possible`
reference to the object of the query there (decision record 0220).
