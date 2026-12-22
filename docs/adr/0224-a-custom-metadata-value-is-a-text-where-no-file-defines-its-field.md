# 0224. A value of a record of custom metadata is read as a text where no file defines its field

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a gap that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in the
  analysis of a repository of the maintainer's, which the gate corrects because the analysis missed references there,
  with the maintainer's choice of 21 December 2026 to read such a value as a text, and the choices the author made in
  building it, which the maintainer can strike)
- Changes: [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rule 1: a field of a custom metadata
  type that no file of the snapshot defines is a text too when the code reads it, of the values that the files of the
  records say are texts
- Changes: [0158](0158-two-names-the-analysis-dropped-are-read-or-warned.md), in point 2: a value of a field that no
  file defines is read as a text, a value of two names gives no warning, and a value of one name gives the warning only
  where it names nothing as a text
- Changes: [0065](0065-record-types-field-sets-and-records-of-custom-metadata.md), in point 10: a text of a field that
  no file of the snapshot defines is a name too, where the file of the record says that the value is a text

## Context

What the analysis reads of a value of a record of a custom metadata type depends on the file of the field. Point 10 of
record [0065](0065-record-types-field-sets-and-records-of-custom-metadata.md) reads a value as the name of a field only
where the file of its field gives the type `Text`, `TextArea` or `LongTextArea`. Rule 1 of record
[0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md) lets the resolver of Apex follow the texts that the
records hold in such a field, into a query, a `get` of a record and whatever else takes a name. Where the snapshot holds
no file of the field, neither is done: record [0158](0158-two-names-the-analysis-dropped-are-read-or-warned.md) warns
with `NAME_NOT_READ` that the value is not read, and for Apex the field is a text that is not known.

A snapshot of an org holds, as a rule, the file of each field of the types it holds. A repository holds what its authors
put into it. In work package 5 of the correctness gate a repository of the maintainer's held the records of several
custom metadata types and the files of only some of their fields: of one type the object and its checkboxes, and not the
text fields in which its records keep the names of fields. Code of the repository reads those names into a query and
into `get` of a record. On the snapshot of the org an answer about a field that the records name holds that code. On the
snapshot of the repository it did not: the analysis missed the references, and said so only through the warnings of the
records.

The file of a record says something of each value itself: its element `value` has the type `xsd:string` where the field
holds a text, and another type, as `xsd:boolean` or `xsd:double`, where it holds a flag or a number. Record 0158 reads
that type already, to give no warning for a flag. The maintainer chose on 21 December 2026 to go by it: "A value that
the record's own file types as a string is read as a text, probable at most, where no file defines its field. Apex then
follows it as in the org."

## Decision

The maintainer's choice is the rule. The statements below are how the author built it, and the maintainer can strike
any of them.

1. **Apex.** A field of a custom metadata type that no file of the snapshot defines is a text when the code reads it,
   where the file of a record of the snapshot gives it a value of the type `xsd:string` or of no type: it holds the
   values that those records give it (`held` of `extraction/apex-schema.ts`, with `asText` of a record, which
   `readRecord` of `extraction/custom-metadata.ts` fills). Everything else is as records 0092, 0171, 0220 and 0223 say
   of a text field: which records are read, a part that is not known where no record that is read gives the field a
   value, the tier `probable` at most and the step `metadata`. A value of another type is no value of the field, so a
   field that every record gives a flag or a number is a text that is not known, as before. A field that a file defines
   is read by its file, whatever the files of the records say: a number stays a number where a record writes it as a
   text.
2. **The record.** A value of such a field that the file of the record says is a text is read as point 10 of record 0065
   reads a text, with the way `text` and at `probable`: two names joined by a dot are the field where a file of the
   snapshot defines it, and one name is a field of an object that the same record names in a relationship to
   `EntityDefinition`, which a file of the snapshot must define to be known as one, or a field as an account shows it,
   such as `Name__pc` (record [0216](0216-a-field-as-an-account-shows-it-names-the-field-of-the-contact.md)).
3. **The warning.** A value of two names gives no warning any more. A relationship holds one name, so the value is a
   text and nothing else, and a text that names no field of the snapshot is no gap, as for a field that has a file. A
   value of one name that names nothing as a text keeps the warning `NAME_NOT_READ` of record 0158: it can be what a
   relationship holds, an object, a field or a record of another type, and nothing says which. A value of one name that
   is read as a text gives no warning.
4. **Where two values stand for one field**, which Salesforce does not write, the first is the value of the field, as
   before, and its type says whether it is a text.
5. **Not done.**
   - A condition of a query on a field that no file defines is still not read (point 6 of record
     [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md)): the query gives every record. A
     relationship is written as `xsd:string` too, and for a custom object Salesforce is said to keep an id for it, not
     the name the file holds (not measured), so reading the condition could leave out a record the query gives. So on a
     repository without the file such a query reads the names of more records than on the org, each a `probable`
     reference the code may not make.
   - Whether a field without a file is a relationship is not known. Code that reads a relationship as a text gets what
     Salesforce keeps for it. The analysis takes the name the file holds: where the two differ, a `probable` reference
     the code does not make. Code that reads the name through the relationship, as `Field__r.QualifiedApiName`, is not
     followed without the file, as before.
   - A picklist is written as `xsd:string` as well. With its file its values are no names (record 0092). Without it they
     are read as texts, and where code takes one for a name, the name is `probable`.
   - The warning of point 3 is not narrowed: one name warns also where it is no object, field or record that the
     snapshot holds. Record 0158 says of its warning that it bears on more answers than it needs to, and that holds. A
     repository that lacks the files of fields of text that hold one name each keeps most of its warnings, and its
     answers stay not complete.
   - Nothing asks an org for the fields that a repository lacks. A repository that tracks an org is analysed from its
     own files.

## Consequences

- `extraction-apex-conditions.test.ts` holds a type with fields that no file defines, read by a query in brackets,
  `getAll().values()` and `getInstance`: a value of the type `xsd:string` and one of no type are followed at `probable`
  with the step `metadata`, a value of `xsd:boolean` and one of `xsd:double` are not, a field that its file calls a
  number is not though its records write it as a text, and a condition on such a field keeps every record.
  `extraction-configuration.test.ts` holds the record: two names that are a field, two that are none and give no
  warning, a field as an account shows it, a field of the object that a relationship of the record names, and the
  warning for one name that names nothing, also of a type the source holds no file of. Both tests fail without the
  change. Two older tests of that file change with it: each held a value of two names of a field without a file, which
  warned and is a reference now.
- The two methods that the maintainer showed, in a test that is not part of the repository, with about 100 records: both
  find the fields with the files of the two text fields, as before, and now also without them. On the maintainer's
  repository it is not verified: only a new analysis of it shows it.
- On the eight public codebases nothing changes: a script compared every reference and every issue of them before and
  after, 289,849 lines, and none differs. None of them holds a record with a value of a field it holds no file of. The
  fixture project holds the file of each field of its type, and its key does not move.
- A snapshot of an org is read as before where it holds the file of each field of a type. Where it does not, as for a
  field that a retrieve left out, it is read as a repository is.
- An answer on a repository that lacks such files holds what the same question finds in the org, and can hold more: the
  names of records that a condition of a query leaves out in the org (point 5).
- `docs/cli.md` and `CLAUDE.md` say what is read. No shape of the JSON changes: the references are of the kinds, ways
  and tiers that existed, and the warning keeps its code, its message and its details.
