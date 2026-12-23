---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A query of a custom metadata type in Apex now gives the records that a value of the code chooses, as
`WHERE Kind__c = :kind` does, where it gave every record of the type: by `=`, `!=` or `<>` with a literal, a constant, a
local variable that holds one value, or a parameter, of which each call says the value. The records that a method gives
back are those its queries choose for the call, so a method that is handed the kind of rule no longer gives each call
the names that the rules of every kind hold. A local variable that is declared with a value and never assigned again
also chooses the ways of a method it is handed to. And `mark`, the place of a word such as `WITH USER_MODE`, is where
the word stands in a case where it was the place of a call (decision record 0230).
