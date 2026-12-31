---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex follows what a class keeps in its variables: the text of a query, the name of an object or a field,
a record, a token or a describe of any object, a list or a map of these, and records of custom metadata. A method that
reads such a variable refers to the fields and objects of every value that the code gives it, and what one call of a
constructor gives several variables goes together. A map that a class fills with `Schema.getGlobalDescribe()` gives the
object of the name it is asked for, so the warning with `details.keptIn` is written no more. Maps of texts are followed
by their keys, the methods that give a part of a text, such as `substringBefore` and `split`, are run, and a type that
`Type.forName` makes is of the object it names. A lookup of a record of custom metadata leads to the object, the field
or the record it names, and a field that the file of a record leaves empty meets no condition that asks for a text. An
analysis of a large project can take two to three times as long as before, and one of a project that puts most of its
queries together in one class eight times as long (decision record 0259).
