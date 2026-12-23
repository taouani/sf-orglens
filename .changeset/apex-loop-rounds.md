---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads the body of a loop again with what an earlier round left, so a name that a statement further
down gives a variable, or adds to a list or a map, is found where the next round reads it. A `break` or a `continue`
leaves what the variables hold there, which was lost. What the rounds of a loop add to a text or a list is put together,
so a query that a loop builds holds every name, however many it adds. A name in a text that is no query, and in none
that is one, gives the warning `PATH_NOT_FOLLOWED` (decision record 0232).
