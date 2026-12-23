---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex follows a list of texts, and a map of lists of texts, through a method that adds to it: after
`collect(fields, 'warm')` as a statement of its own, the list of each key holds the names the method put there for that
call, and a query or a loop of the caller that uses the list names those fields. A method that is handed such a map and
reads a list of it is read again at each call. `addAll` of one list that a method is handed to another no longer lets
the first one go, a clause of a `try` and the block after `finally` are read from every place where the block can be
left, and a map that is given two names at its declaration is no longer followed (decision record 0231).
