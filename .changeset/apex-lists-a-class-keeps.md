---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A list or a set of names that a variable of a class keeps, and a map of names to such lists, is followed in Apex where
only the code of the file of the class fills it. A query, or a `get` or `put` of a record, that takes its names from the
variable now refers to each field that the constructor, a block, the declaration or any method of the class puts in it.
Before, the field was not named, and a warning said that the text is not known. A text that a method changes with
`toLowerCase`, `trim`, `removeEnd` and the like is now read as the method makes it, also where a call hands it to the
method. A warning that says which name was not followed can therefore hold the name in small letters now, in its message
and in `details.notFollowed` (decision record 0235).
