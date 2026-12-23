---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads the body of a loop again with what an earlier round left, so a name that a statement further
down gives a variable, or adds to a list or a map, is found where the next round reads it. A `break` or a `continue`
leaves what the variables hold there, which was lost. The variable of a loop through a list that the loop around it
changes holds the names of the later rounds, and no longer also a text that is not known (decision record 0232).
