---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads the body of a loop again with what an earlier round left, so a name that a statement further
down gives a variable, or adds to a list or a map, is found where the next round reads it. A `break` or a `continue`
leaves what the variables hold there, which was lost. A query that a loop starts in one round and adds fields to in the
next is read. A path or a key that several rounds build, as `path += part + '.'` does, is said to be not known. A name
in a text that is no query, and in none of the texts of the same value that are one, gives the warning
`PATH_NOT_FOLLOWED` (decision record 0232).
