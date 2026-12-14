# 0197. The rows a data table of a screen gives back are records of the object of its type

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0061](0061-the-elements-of-a-flow.md), its points 7 and 8: what a component of a screen gives back is of
  no known object, but for the rows a user selected in a data table, which join the records of a known object

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left an error `REFERENCE_MISSED` from a flow to a
field, where a script of the maintainer showed that the flow names the field only after the first row a user selected
in a data table of a screen. The field of the screen shows the data table of Salesforce and gives its generic type an
object, and the flow stores what the table gives back by itself (the names here are made up):

```xml
<fields>
    <name>Lantern</name>
    <dataTypeMappings>
        <typeName>T</typeName>
        <typeValue>Wick__c</typeValue>
    </dataTypeMappings>
    <extensionName>flowruntime:datatable</extensionName>
    <fieldType>ComponentInstance</fieldType>
    <storeOutputAutomatically>true</storeOutputAutomatically>
</fields>
```

Another element names `Lantern.firstSelectedRow.Field__c`. Record 0061 says that a component of a screen gives values
back under names of its own, of no known object (point 8), so the path after `firstSelectedRow` was not followed and
had the warning `PATH_NOT_FOLLOWED`. Record 0082 reads the object of the type (`dataTypeMappings`), so the flow
referred to the object, and not to the field. Salesforce reports the pair.

## Decision

**The first row a user selected in a data table of a screen, and all the rows a user selected, are records of the
object of its type.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Two outputs of the data table.** A field of a screen whose component is `flowruntime:datatable` and whose
   `dataTypeMappings` gives the type `T` an object built like a name gives back records of that object under two names:
   `firstSelectedRow`, one record, and `selectedRows`, a list of them. That these two are of the type `T` is what the
   help of Salesforce says of the outputs of the data table, as far as the author knows it `[my reading]`; the help was
   not read for this record, since the network of the work does not reach it. The table is `GENERIC_OUTPUTS` of
   `extraction/flows.ts`, by the name of the component and of each output, without regard to case. The name of the
   type, `T`, is taken as written, and where the field gives it two objects, the first counts.
2. **They are read as a record variable is.** A name after one of them is a path from the object, with the
   relationships that say the kind of record they are taken as (`Owner:Queue`), in a condition, an assignment, a
   formula and a merge field of a text, and a text that a condition compares `RecordType.DeveloperName` with names the
   record type (record 0158). The record or the list an element writes or deletes as a whole (`inputReference`) is of
   the object, and the element sets fields of it. A loop that goes over `Table.selectedRows`, and a step that filters or
   sorts it, holds records of the object, and the field a step sorts by is a field of it. The references are
   `confirmed`, as for a record variable. A name after `selectedRows` itself is read as a path as well, though a flow
   cannot name a field of a list.
3. **Everything else stays as it was.** Another output of the data table, a data table that gives its type no object
   or one that is not built like a name, and every other component of a screen give back values of no known object: one
   name after them gives no reference, and more are `PATH_NOT_FOLLOWED`. A component of the project, such as a
   Lightning web component, declares its outputs and their types in a file of its own, which the reader of flows does
   not read (record 0061 reads a flow from its file alone).

## Consequences

- An answer about a field that a flow names only after the rows of a data table holds the element that names it, and
  behind it the flow. The warning `PATH_NOT_FOLLOWED` of such a path goes.
- No file of the fixture project and of the public codebases holds a data table, so no count, no key and no listing
  moves. Two tests of the reader of flows hold each form, also in a section of a screen and in other cases of the
  names, and what stays of no known object.
- In the next snapshot of the org of work package 5, the pair is found `[my reading]`.
- Not done: the columns of a data table, which its parameter `columns` names in a text of JSON (`apiName`); whether
  Salesforce reports a field that only a column names is not known. Other outputs of the data table, such as the rows a
  user edited, of which no snapshot showed a pair missing. The outputs of a component of the project whose type is
  generic.
