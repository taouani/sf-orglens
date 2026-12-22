# 0158. Two names the analysis dropped without a warning are read or warned

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (issue 86, which work package 2 of the plan of the correctness gate corrects, with the choices the
  author made in it, which the maintainer can strike)
- Changed by: [0224](0224-a-custom-metadata-value-is-a-text-where-no-file-defines-its-field.md), in point 2: a value of
  a field that no file defines is read as a text where the file of the record gives it the type `xsd:string`, and then
  two names give no warning, and neither does a field as an account shows it that the snapshot holds

## Context

The second review of pull request 85 (record [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)) found two
ways the analysis dropped a name that may be a reference, without a warning. With no warning, an impact answer that
misses such a reference can call itself complete. Issue 86 holds both.

1. Point 19 of record [0061](0061-the-elements-of-a-flow.md) reads a text that a condition of a flow compares
   `RecordType.DeveloperName` with as the name of a record type. Where a relationship of the path says the kind of
   record it is taken as, as `$Record.What:Account.RecordType.DeveloperName` of a flow on `Task` does, the part
   `What:Account` failed the test for a name, and the text was dropped. The path itself is read as any path of a merge
   field, which believes the kind of record.
2. Point 10 of record [0065](0065-record-types-field-sets-and-records-of-custom-metadata.md) reads the value of a field
   of a record of a custom metadata type by what the file of the field says. Where the snapshot holds no file of the
   field, nothing says whether the value names an object, a field, a record or nothing, and the value gave nothing.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A relationship of the path to a record type is read with the kind of record it says**, as a merge field reads it
   (`#recordType` of `extraction/flows.ts`, with `relationshipIn` of `extraction/formula-names.ts`): `What:Account` is
   the relationship `What`, which leads to `Account`, and `Owner:Queue` leads to `Group`, as a queue is a group. The
   walk believes the kind before the model, as `walkPath` does, and the text is a reference to the record type where
   the snapshot holds one of that name on that object, as point 19 of record 0061 says.
2. **A value of a record of a custom metadata type that can be a name, of a field that no file the snapshot read
   defines, is the warning `NAME_NOT_READ`**, at the value, with the field in `details.field`. A value can be a name
   where it is one name or two joined by a dot, as point 10 of record 0065 reads a text: words, a merge field and three
   names give nothing, as before. A warning of that code bears on every answer that does not start at the record
   (record 0074). A record of a type the snapshot holds no file of has such a warning for each value that can be a
   name.
3. **A value the file gives a type that is no text names nothing**, as `true` of the type `xsd:boolean` or a number of
   `xsd:double`, whether or not the snapshot holds its field. A value of the type `xsd:string`, or of none, is read as
   before.

## Consequences

- `extraction-flows.test.ts` holds a flow on `Task` that compares the record type behind `What:Invoice__c` and
  `What:Account`, also behind `Owner:Queue`, which leads to a group. `extraction-configuration.test.ts` holds the
  warning for two fields without a file of a type that has one, for a field of a type without a file, and for a value
  of no type, and none for a value of the type `xsd:boolean` or `xsd:double`, also of a text field that has a file. Both
  tests fail without the change.
  The test of the texts of record 0065 had a field the type does not define, which warns now.
- The fixture project holds neither case. Whether Salesforce writes such a path in a condition of a flow is not
  measured, and the fixture project is deployed to the test org as a whole, so a flow it refused would fail the deploy
  of the whole project. A record of a custom metadata type with a value of a field its type does not define cannot be
  deployed at all.
- The warning bears on more answers than it needs to. A value can name only an object, a field or a record of a custom
  metadata type, but a warning of that code bears on every answer that does not start at the record, whatever the
  answer holds. A repository that holds records of a type it does not define, such as a type of a managed package,
  makes every answer of what refers to a component incomplete. Before this record such an answer called itself
  complete and could miss what the value names. A narrower rule, which keeps the names of the value as a
  `PATH_NOT_FOLLOWED` keeps its names and bears only where the answer holds what they can be, is not built here.
- On the eight public codebases nothing changes: a script compared every reference and every issue of them, 286,619
  lines in all, before and after the change, and they are the same. Whether a large org holds either case was not
  checked.
