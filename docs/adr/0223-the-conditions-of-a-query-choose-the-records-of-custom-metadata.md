# 0223. The conditions of a query choose the records of custom metadata whose texts are followed

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in the
  analysis of an org of the maintainer's, which the gate corrects because the analysis claimed references that are not
  there, with the maintainer's choice of 21 December 2026 to build it, and the choices the author made in building it,
  which the maintainer can strike)
- Changes: [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rules 2 and 6: a query of a custom
  metadata type gives the records of the snapshot that can meet the conditions of its `WHERE` that are read, where it
  gave every record of the type
- Changed by: [0230](0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md), in points 1, 4 and 6: a
  condition that compares a field with a value the code writes, or with a parameter whose value the calls give, chooses
  the records too, and the records that a method gives back are those its queries give; and
  [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md), in point 5: a loop is no longer read as if it
  ran once, but what two of its rounds add stands in no text together, so the conditions are still not read
- Changed by: [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md): a field that the file
  of a record names and leaves without a value is empty, and meets no condition that asks for a text

## Context

Record [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md) reads a field of a record of a custom
metadata type as the texts that the records of the snapshot hold in it. Its rule 2 says which records: those the code
names with `getInstance` or `getAll().get`, and every record of the type otherwise, among them the records that a
query of the type gives. Its rule 6 lists the condition of such a query as not read:
`[SELECT ... FROM Billing_Rule__mdt WHERE DeveloperName = 'X']` reads every record.

A type that maps fields often holds records of several kinds, and code asks for one of them: the records of one
object, or those a flag turns on. The texts of the other records are then names the code never reads. Each is a
`probable` reference the code does not make, and, where the code reads each name on one object, a name that is no
field of that object is an unresolved reference, which a snapshot of an org reports with `FIELD_NOT_DESCRIBED`. Since
record 0220 the resolver follows the texts of every record of a type, and no longer of the first 15, so a type of many
records shows more of them.

In work package 5 the analysis of a snapshot of an org of the maintainer's warned that a word of a sort order is no
field of an object. The method behind the warning, which the maintainer showed, asks for the records of one kind by a
condition on a text field, and builds a query of two fields of each. The records were not seen: a record of another
kind that holds a sort order in one of the two fields would give the warning. A made-up copy of the form, analysed
before this record, reads the fields of the records of every kind. A second method of that org, which records 0219
and 0220 read, asks for the records of one object that a flag turns on: a made-up copy of it reads the fields of the
records the flag leaves out, and of the records of the other object as fields that the first object does not have.

The maintainer chose on 21 December 2026 to build it: conditions with a literal value that are joined with `AND`
choose the records, and any other condition keeps every record, as before.

## Decision

1. **The conditions that are read.** The model of a query keeps the conditions of its `WHERE` that every record the
   query gives meets (`conditions` of `Query`, `conditionsOf` of the reader): the only condition of the clause, or each
   one the clause joins with `AND`, where it compares a field named alone, with no alias and no relationship in front,
   with a text or with `TRUE` or `FALSE` by `=`, `!=` or `<>`, or with a list of texts by `IN` or `NOT IN`. Brackets
   around one condition, or around the whole clause, change nothing. Any other condition is left out, and those beside
   it stay, since each condition that `AND` joins holds of every record: a condition with a bind, `null`, a number or a
   date, with `LIKE`, `<` and the like or `INCLUDES`, with a subquery, on a function such as `toLabel`, with a text that
   holds a `\`, and a group in brackets that holds more than one condition. A clause that joins its conditions with
   `OR`, or that starts with `NOT`, gives none. The second parser of the tests gives the same conditions, at the same
   places.
2. **The records that can meet them.** A query of a custom metadata type of which the snapshot holds records gives the
   records that can meet every condition that is read (`meeting` of the schema). A record is left out only where its
   file shows that it does not meet one.
   - A condition is read on a field that the file of the field gives the type `Text`, `TextArea` or `Picklist`, with
     texts; on a field of the type `Checkbox`, with `TRUE` or `FALSE`, which the file of a record writes as `true`,
     `false`, `1` or `0`; and on `DeveloperName`, with texts, which is the name of the record without the prefix of its
     package. A condition on any other field says nothing of the records: a field that no file of the snapshot defines,
     a field of another type, a value of another kind than the field, and the other fields of Salesforce, such as
     `MasterLabel`, `QualifiedApiName` and `NamespacePrefix`.
   - Where the field is to hold one of some texts (`=`, `IN`), a record is left out where it holds a text that is none
     of them. Salesforce compares texts without the case. Whether it tells two texts apart that differ only in white
     space, and how it compares a character outside ASCII, was not checked. So texts are compared without the case,
     without the white space around them and with one space for any white space inside, and a text that holds a
     character outside ASCII can be equal to any text.
   - Where the field is to hold none of some texts (`!=`, `<>`, `NOT IN`), a record is left out where it holds one of
     them exactly, character by character. What a record holds is the value of its file without the white space around
     it, as record 0092 reads it. That Salesforce keeps a text so was not checked.
   - A record whose file gives the field no value can meet any condition. Salesforce writes a value for every field of
     a record it hands out, and a repository can leave one out: the field then holds its default value in the org,
     which is not read here. So can a record whose file gives the field two values that differ, or a value and none,
     which no org hands out: which of them the org holds was not checked (`twice` of the reader of a record).
   - A record that the source defines in more than one place can meet any condition on a field, whatever the definition
     that is read gives the field (`elsewhere`, from `duplicates` of the resolution, which `analyseSnapshot` hands to
     the analysis). Record [0214](0214-a-component-in-two-folders-is-read-from-one.md) reads the definition whose path
     sorts first, and the org can hold another one. Both have the name of the record, so a condition on `DeveloperName`
     still chooses. The same holds of two records whose names differ only in case, of which the analysis reads the first
     and refuses the second with `KEY_COLLISION`: Salesforce compares names without case (record
     [0142](0142-names-that-differ-only-in-case-come-back-under-one-name.md)), so the two are one record to an org.

   The records that are left are the records the code reads, as those that `getInstance` names are (rule 2 of record
   0092): a field of a record gives the texts that they hold, each under the condition of record 0171. Where none is
   left, the code gets no record, and its fields give no text.

3. **A record the query asks for by a name the snapshot lacks.** A condition that asks for a record by its
   `DeveloperName`, with `=` or `IN`, and gives a name that no record of the type in the snapshot has, names a record
   that is none of the snapshot, as `getInstance` does with such a name (rule 3 of record 0092): a field of the record
   adds a part that is not known to the texts it holds.
4. **What keeps the records.** The records that a query gives are known where the code cannot have put another record
   in their place:
   - at the query itself, where the code reads a field of it, an item of it by an index or by `get`, or loops through
     it, also as a loop of lists;
   - in a local variable of one record that is declared with the query and never assigned again, and in a constant of
     one record;
   - in a local list or array that is declared with the query, is never assigned again and that its member only reads,
     as with `size`, `isEmpty`, `get`, `contains`, `containsAll`, `indexOf`, an index, a loop through it, a copy of
     it, a comparison, a bind, `String.join` and a DML statement on it, which writes the records and puts no other in
     the list: every use but those of the next paragraph (`listsLetGo` of record 0180, asked so that `add` and `addAll`
     let a list go);
   - in a value of two ways, of `? :` or `??`, that are both such: the records of both.

   Anything else can hold any record of the type, as before: a list that its member adds to, removes from, sorts,
   clones, sets an item of, assigns to another variable, hands to a method or gives back; a set, a list or a map that
   is made of the list; a member variable; a constant that holds a list or a map, which any code can add to; a
   parameter; what a method gives back; a variable that is declared without the query or assigned again; and a value
   of two ways of which one is none of the above. The uses of a list are found by its name in the whole member, so a
   use of another variable of the same name lets the list go as well.

5. **A query in a text.** A text that `Database.query` and the like run (record 0090) is read without its conditions:
   its query gives every record of the type, as before. Three things stand against reading them. The text that is read
   is one of those the code can build, and not always every one: a loop is followed as if it ran its body once or not
   at all (rule 3 of record 0090), so a text that a later round of a loop changes, or assigns anew, is read as the
   first round runs it. That is harmless for the names of a text, of which a round more adds none that is wrong, and
   not for its conditions, which would leave out the records that only the later text gives. A part of a text that is
   not known can hold `OR`, or the end of a text between quotes and more. And the text is put on one line to be read,
   with a space for each white-space character, so what stands between its quotes is not always the text the code
   wrote. A first form of this record read the conditions of a text of which every part is known, and its review
   showed a record left out in each of the three ways. A query in brackets is read as it is written.
6. **Not done.**
   - A condition with a bind, also of a constant or of a variable that holds one text, and a condition that the code
     checks itself, as `if (rule.Kind__c != 'X') continue;` in a loop through the records: every record.
   - The conditions of a query in a text (point 5), also of a text that is one literal: every record.
   - A condition on `MasterLabel`, `QualifiedApiName`, `NamespacePrefix`, `Language` or `Id`, on a number, a date or a
     field of another type that is not listed in point 2, with `null`, with `LIKE` or with a comparison of order.
   - A condition on a field that no file of the snapshot defines, which a repository can lack: nothing says that the
     field holds a text.
   - Conditions that `OR` joins, a condition after `NOT`, and a group in brackets of more than one condition: of
     `(A OR B) AND C` only `C` is read.
   - A field that is named with the alias of the query, as `r.Kind__c`.
   - The default value of a field, for a record whose file gives it no value.
   - A list of the records that is handed to a method, kept in a member variable or in a map, or given back by a
     method: every record of the type.
   - A record that the query can give and the snapshot does not hold, other than by its `DeveloperName` (point 3). A
     snapshot of an org holds the records the org has. A repository can hold fewer, as with every type.

## Consequences

- A test holds the forms (`extraction-apex-conditions.test.ts`), each by the fields of an object that a method reads by
  the names four records hold: each comparison of point 2, on a text, a text area and a picklist, with a record that
  gives the field no value, one that gives it two and two that give it a value and none, a checkbox written as `0`, as
  `1` and in capitals, a record of a package by its name with and without the prefix, a prefix that holds a `_`, a text
  with a character outside ASCII, and two spaces compared as one; a record that the source defines in a second place, by
  its name or by one that differs only in case, which stays whatever its fields hold, but for its name; the conditions
  that are left out beside one that is read, and the clauses that give none; a name the snapshot lacks, alone, beside
  every name of the snapshot, and after `!=`, where it names no record; 30 uses of a list, a set, a map, a constant and
  a member variable, of which four keep the records: a list and an array that are only read, a list that is copied, and
  a loop of lists; a record alone, an item, a value of two ways, also where one way is of no known type; a query in a
  text, whole, built of a local or a constant, with a part that is not known, changed by a later round of a loop, and
  with a tab or a line end between its quotes, each of which gives every record; and a condition in the code or with a
  bind, which is not read.
- A test of the analysis of a stored snapshot (`analyse.test.ts`) holds a class of the fixture project, written for
  the test, against a rule that a second folder defines once more: the rule is one the query can give.
- The test of the reader holds the conditions of each form of clause, and the test of the two parsers holds 26 clauses
  against the second parser, as text and in a class.
- The test of record 0220 holds a made-up copy of the second method: it no longer reads the fields of the records of
  the other object, which were unresolved references before.
- The references and the issues of the eight public codebases were held line by line against those before this
  record: none moved. Their code holds queries of eight custom metadata types with a condition that is read, of which
  the snapshot holds records. Seven ask for the records a checkbox turns on, or does not mark as deleted, and every
  record of those types is such. One, in a test class of NPSP, asks for the sections of one kind of page and is given
  three of eight records, and the class reads no text of them as a name. The other queries compare with a bind, or are
  of a type of which the snapshot holds no record. The counts are those that `meeting` gave while the codebases were
  analysed. The key of the fixture project does not move either: the project holds no such query. So the tests are the
  proof, and
  the org of the maintainer's is not verified: `orglens analyse` of its snapshot shows it, since the analysis reads the
  files the snapshot holds.
- An answer about the delete of a field no longer holds a method whose query does not ask for the record that names the
  field. Where a record is left out that the org gives the query, a reference is missed: point 2 leaves a record out
  only on what its file says, and keeps it wherever something is not known.
- No output changes its shape.
