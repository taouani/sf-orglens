---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex follows a loop through the keys of a map of lists, as `for (String name : fields.keySet())`, which
builds a query of each object with its own fields. Before, it said that the names are not known. A method that uses a
text it is handed more than once is read with one text at a time (decision record 0239).
