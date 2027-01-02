---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex reads a query around an operator that is not known, and warns wherever names of a query are lost
(decision record 0266). It no longer reads what the code rules out: a name that it takes out of a set, a text of a way
that a constant `false` leaves out, and a record of custom metadata on a way whose condition the record does not meet,
also where a method hands it on. `Parent` of a history, a share or a feed leads to the record they are kept of. The
warning `FIELD_NOT_DESCRIBED` is gone where the code asks the object for the field first.
