---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads again, at each call, what a method does with a list, a set or an array of texts it is handed
and only reads, with the list the call gives: a method that goes through the list and reads each field it names on a
record, or joins it into a query, now names those fields at the call. A loop through a list that the analysis follows
gives its variable each item (decision record 0219).
