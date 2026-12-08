---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex refers to a custom label the code names as `Label.Name`, `System.Label.Name` or `Label.ns.Name`,
and to a Visualforce page it names as `Page.Name`, so the cross-check of a snapshot of an org no longer reports such
pairs as `REFERENCE_MISSED`, and a delete of such a label or page is `refused`. A variable or a constant that code
reads or sets through a class whose code is not read, because it is hidden or does not parse, now reads or writes that
class. A field read through a standard lookup whose file does not name the object it points at, such as
`Account.PersonIndividualId`, is followed to the object the description of the org names. Where the description names
several objects, as for the owner of a case, which can be a queue, the path is not followed and a warning says so, as
it already was where the org handed out no file of the field (decision record 0136).
