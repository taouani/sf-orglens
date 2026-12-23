---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A list or a set of names that a variable of a class keeps, and a map of names to such lists, is followed in Apex where
only the code of the file of the class fills it. A query, or a `get` or `put` of a record, that takes its names from the
variable now refers to each field that the constructor, a block, the declaration or any method of the class puts in it.
Before, the field was not named, and a warning said that the text is not known (decision record 0235).
