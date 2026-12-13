---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The resolver of Apex no longer pairs a text that one record of a custom metadata type holds with a text that another
record holds (decision record 0171). Where the code reads a field of a record on a local variable, a parameter or the
variable of a loop that it never assigns again and whose fields it does not set, each text the field gives remembers
the records that hold it, and two texts read on that variable are put together only where one record can hold both. So
a loop over the records of a type that runs a query of the object one field names, for the field another field names,
reads each field only with the object of its own record, where it read every field with every object before, as
references that were not resolved, `FIELD_NOT_DESCRIBED` or wrong `probable` references. What a method gives back, and
what a variable declared before a loop keeps from one round to the next, go with a text of any record.
