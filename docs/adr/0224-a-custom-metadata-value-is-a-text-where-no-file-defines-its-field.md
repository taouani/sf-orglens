# 0224. A value of a record of custom metadata is read as a text where no file defines its field

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a gap that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in the
  analysis of a repository of the maintainer's, which the gate corrects because the analysis missed references there,
  with the maintainer's choice of 21 December 2026 to read such a value as a text, and the choices the author made in
  building it, which the maintainer can strike)
- Changes: [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rule 1: a field of a custom metadata
  type that no file of the snapshot defines is read as texts too when the code reads it, the values that the files of
  the records give the type `xsd:string`, and its type in the code stays not known
- Changes: [0158](0158-two-names-the-analysis-dropped-are-read-or-warned.md), in point 2: a value of a field that no
  file defines is read as a text where the file of the record gives it the type `xsd:string`, and then a value of two
  names gives no warning, and neither does a field as an account shows it that the snapshot holds
- Changes: [0065](0065-record-types-field-sets-and-records-of-custom-metadata.md), in point 10: a text of a field that
  no file of the snapshot defines is a name too, where the file of the record gives the value the type `xsd:string`
- Changed by: [0254](0254-a-repository-looks-up-missing-definitions-in-its-org.md), in the last limit of its consequences, with the choice of the maintainer: where the source of a repository has `org_definitions = true`, a field that no file of the repository defines is looked up in a snapshot of the org it tracks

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
any of them. "No file" means no file that the snapshot read: a file of a field that could not be read counts as none.

1. **Apex.** A field of a custom metadata type that no file of the snapshot defines is read as texts when the code reads
   it, where the file of a record of the snapshot gives it a value of the type `xsd:string`: it holds the values that
   those records give it (`held` of `extraction/apex-schema.ts`, with `asText` of a record, which `readRecord` of
   `extraction/custom-metadata.ts` fills). Everything else is as records 0092, 0171, 0220 and 0223 say of a text field:
   which records are read, a part that is not known where no record that is read gives the field a value, the tier
   `probable` at most and the step `metadata`. A value of another type is no value of the field, so a field that every
   record gives a flag or a number is a text that is not known, as before, also where the conditions of a query leave no
   record. A field that a file defines is read by its file, whatever the files of the records say: a number stays a
   number where a record writes it as a text, and a text is a text where a record writes it as a number or with no type.
2. **The type of the field in the code stays not known** (`byFile` of what `held` gives, read by `heldIn` of
   `extraction/apex-resolver.ts`, which adds the texts to the value the field had and marks it, `byRecords`). A
   relationship to a record of another type is written as `xsd:string` too, and the code reads it as an id. So a call
   that hands the field to a method is not chosen among methods of one name by it: each method that fits by the number
   of arguments is `probable`, as before. A field that its file calls a text is a `String`, as before. Two things the
   code does with such a field are read as of a text. The first is a method that only a text has: `trim`, `toLowerCase`,
   `toUpperCase`, `removeEnd` and `removeStart` of it give its texts changed, as they do of a `String` (`KEEPS_NAMES`,
   records 0090 and 0170). No other type of Salesforce has a method of one of those names, as far as is known. The call
   still counts as one on a value of no known class, which a method of that name of a class of the snapshot could run
   for (record 0156). The second is `+`: with such a field on either side it gives a text, as `+` with a text does,
   since a text and an id make a text with whatever stands beside them. The texts of the two sides are put together, a
   side that holds none is a part that is not known, and a name that two texts make is of the step `built`, with the
   files as without. The rule goes by the mark, not by what a value holds: any other value of no known type is left
   alone, also where it holds texts. A value of a class that the snapshot does not hold can have a method of such a name
   of its own, and a number in a conditional with `null` holds the texts of `null` and adds up. A conditional or `??` of
   such a field keeps the mark where its other way is such a field too, `null`, or of no type known here, since the two
   ways are of one type, and loses it beside a value of a known type. Any other operator gives what it gave: a
   comparison of two such fields is a flag.
3. **The record.** A value of such a field that the file of the record gives the type `xsd:string` is read as point 10
   of record 0065 reads a text, with the way `text` and at `probable`: two names joined by a dot are the field where a
   file of the snapshot defines it, and one name is a field of an object that the same record names in a relationship to
   `EntityDefinition`, which a file of the snapshot must define to be known as one, or a field as an account shows it,
   such as `Name__pc` (record [0216](0216-a-field-as-an-account-shows-it-names-the-field-of-the-contact.md)).
4. **The warning.** A value of two names that is so read gives no warning any more. A relationship holds one name, so
   the value is a text and nothing else, and a text that names no field of the snapshot is no gap, as for a field that
   has a file. A value of one name keeps the warning `NAME_NOT_READ` of record 0158, whatever it names as a text: it can
   be what a relationship holds, an object, a field of another object than the text rule takes, or a record of another
   type, and nothing says which. Where the one name was read as a field, the message ends with "It is read as a text.",
   and with "It is not read." otherwise. One name gives no warning: a field as an account shows it that a file of the
   snapshot defines on the contact. It is the same field as a text and as a relationship to a field, and no object and
   no record is named so.
5. **A value of no type** is not said to be a text by its file. Of a field without a file it is not read as one: the
   record gives the warning of record 0158 where it is one name or two, and Apex does not take it for a value of the
   field. It can be a text all the same. So where another record gives the field a text, and the code reads the field of
   a record that gives it a value of no type, a part that is not known stands beside the texts (`noType` of a record),
   as where a record is not in the snapshot. Where no record gives the field a text, nothing changes. Salesforce writes
   the type of each value, as far as is known, so only a file written by hand holds such a value. Where the files of the
   records give one field a text in one record and a flag or a number in another, which Salesforce does not write
   either, the field is one that its records say is a text, for every record: `+` and the five methods of point 2 take
   it for a text also where the record that the code reads gives it the number.
6. **Where two values stand for one field**, which Salesforce does not write, the first is the value of the field for
   Apex, as before, and its type says whether it is a text. The record itself reads each of the two by its own type, as
   it read each before.
7. **Not done.**
   - A condition of a query on a field that no file defines is still not read (point 6 of record
     [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md)): the query gives every record. A
     relationship is written as `xsd:string` too, and for a custom object Salesforce is said to keep an id for it, not
     the name the file holds (not measured), so reading the condition could leave out a record the query gives. So on a
     repository without the file such a query reads the names of more records than on the org, each a `probable`
     reference the code may not make.
   - Whether a field without a file is a relationship is not known. So what a record names through a relationship whose
     file is missing is still not read: the warning of point 4 says so, and an answer that it bears on is not complete.
     One name that is read as a field of the object that the record names can be, with the file, a field of another
     object or an object: then the `probable` reference is one the record does not make, beside the warning.
   - Code that reads a relationship as a text gets what Salesforce keeps for it. The analysis takes the name the file
     holds: where the two differ, a `probable` reference the code does not make. Code that reads the name through the
     relationship, as `Field__r.QualifiedApiName`, is not followed without the file, as before.
   - A picklist, an email address, a phone number and a URL are written as `xsd:string` as well, as far as is known (not
     measured). With its file such a field is no text that names something (record 0092). Without it its values are read
     as texts, and where code takes one for a name, the name is `probable`.
   - The warning of point 4 is not narrowed: one name warns also where it is no object, field or record that the
     snapshot holds. Record 0158 says of its warning that it bears on more answers than it needs to, and that holds. A
     repository that lacks the files of fields of text that hold one name each keeps most of its warnings, and its
     answers stay not complete.
   - Nothing asks an org for the fields that a repository lacks. A repository that tracks an org is analysed from its
     own files. Where a snapshot of an org lacks the file of a field, the description of its object is not asked what
     the field is either: the value is read by the file of the record, as in a repository.
   - A use of such a field that needs its type and is neither of the two of point 2 is not followed as with the file.
     One is known, which the fourth review of this change found: a call that hands the field to a method of the snapshot
     that has another of its name with as many parameters. The method is not chosen (point 2), so where the methods give
     back values of different types, as a text and a number, what the call gives is of no known type and a name in it is
     not read, which with the file it is. Where each gives back a text, the texts of each are read, more than with the
     file. The tests and the reviews tried about seventy other uses with the file and without, from a local variable and
     a cast to `String.format`, a list, a set, a conditional and a method that is handed the text, and found them the
     same. A use nobody tried can differ.

## Consequences

- `extraction-apex-conditions.test.ts` holds a type with fields that no file defines. A value of the type `xsd:string`
  is followed at `probable` with the step `metadata`, by a query in brackets, `getAll().values()`, `getInstance` and
  `getAll().get`. A value of no type, of `xsd:boolean` or of `xsd:double` is not, nor is the value of a record the
  snapshot lacks, a second value after a first that is a number, or a field that its file calls a number though its
  records write it as a text. A value of no type beside a text of another record leaves a part that is not known, and
  the record that gives the text alone leaves none. A text field with a file is read though a record writes its value as
  a number or with no type. A condition on a field without a file keeps every record, and a query whose conditions no
  record can meet reads nothing by such a field. A call that hands such a field to one of three methods of a name is
  `probable` to each, also where the query gives no record, and `confirmed` to the one that takes a text where the field
  has a file. Each of the five methods of point 2 gives the fields that the texts name, and a method that keeps no name
  and one that nothing has give a part that is not known, without the file as with it. One of the five on such a field,
  and `+` with it, make a text for the choice of a method, also where the conditions of the query leave no record, and
  on a flag without a file a method of a text says nothing. `+` of such a field and a value that holds no text, on
  either side, or a number is a text, and in the text of a query a name ends at the part that is not known. Two such
  fields that the code joins with `+` give the field that the two halves name, directly, through a local variable and in
  the text of a query, with the step `built`. Such a field stays one in a conditional with `null`, with another such
  field and with a value of no known type, and beside a value of a class that the snapshot does not hold it is none. No
  other value is a text by such a method or by `+`: not a value of a class that the snapshot does not hold, and not a
  value of no known type in a conditional or a `??` with `null`, which adds up with a number as before. Every one of
  these is run with the file of the field too. Two differ from it: the field itself handed to the method, which the file
  makes `confirmed`, and a conditional of the field and a value of a class that the snapshot does not hold, which with
  the file is a text. `+` of two values that hold no text, of two numbers and a comparison of two such fields are as
  before. A second value of no type after a first that is a text leaves no part that is not known. A name that can be a
  child relationship keeps what it held beside the texts.
- `extraction-configuration.test.ts` holds the record: two names that are a field, two that are none and give no
  warning, a field as an account shows it, with no warning where the source holds it and with one where it does not, a
  field of the object that a relationship of the record names, which is a reference and a warning, the warning for one
  name that names nothing, also of a type the source holds no file of, and a value of no type of one name and of two,
  which warn and are not read. The tests fail without the change. Two older tests of that file change with it: each held
  a value of two names of a field without a file, which warned and is a reference now.
- The two methods that the maintainer showed, in a test that is not part of the repository, with about 100 records: both
  find the fields with the files of the two text fields, as before, and now also without them. On the maintainer's
  repository it is not verified: only a new analysis of it shows it.
- On the eight public codebases nothing changes: a script compared every reference and every issue of them before and
  after, 289,849 lines, and none differs. None of them holds a record with a value of a field it holds no file of in the
  folders the script reads, which are their package folders. The fixture project holds the file of each field of its
  type, and its key does not move.
- A snapshot of an org is read as before where it holds the file of each field of a type. Where it does not, as for a
  field that a retrieve left out, it is read as a repository is.
- What Apex reads through the texts of such a field is found on a repository that lacks the file as on the org, as far
  as the uses go that were tried (point 7), and more can be found there: a call that the type of the field would choose
  is `probable` to each method it can be (point 2), and the names of records that a condition of a query leaves out in
  the org are read too (point 7). Less is found in one case: what a method gives back that is chosen among methods of
  one name by the type of the field (point 7). What a record itself names through a relationship whose file is missing
  is not found, as before, and the warning says so.
- `docs/cli.md` and `CLAUDE.md` say what is read. No shape of the JSON changes: the references are of the kinds, ways
  and tiers that existed, and the warning keeps its code and its details. Its message has a second ending.
