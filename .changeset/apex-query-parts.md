---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex no longer reads a field on the object of another query. A query that the code puts together of many
parts it can leave out, as `if (name != null) query += ' AND Name = :name'` for each of several parameters, is read as a
whole. A condition of the code on a field of a record of custom metadata, as `if (rule.Object__c == 'Invoice__c')`, says
which records run the way it stands in, also of the records that the code sorts into lists of its own, and so does a
condition on the variable of a loop through texts. A name that a loop adds to a list of many ways is no longer left out
without a warning. An alias that a
query of a text gives, as `toLabel(Status__c) StatusLabel`, is no field where the code reads the row with `get`. A query
with a date such as `2026-10-12T16:25:11.000+0000`, with an empty list or with a value of which only the start is known is
read. A query whose text is known and cannot be read leaves the warning `PATH_NOT_FOLLOWED`, where only its object was
named before. Many warnings `FIELD_NOT_DESCRIBED` and `RELATIONSHIP_GUESSED` of a large org came from such wrong readings
(decision record 0255).
