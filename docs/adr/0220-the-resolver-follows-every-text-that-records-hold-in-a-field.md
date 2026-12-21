# 0220. The resolver follows every text that the records of a custom metadata type hold in a field

- Status: Accepted
- Date: 2026-12-21
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, which the gate corrects because the analysis missed a reference, with the
  choices the author made in building it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rule 2: a value is followed as at most 16
  forms of texts, and as at most 1,024 texts of one form, where it was at most 16 texts; and
  [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rule 5, and
  [0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md), in rule 6: a value keeps its conditions
  within those limits, also where it is more than 16 texts; and
  [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in point 3, and
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in point 4: a list of texts and the variable of a
  loop through one are followed within the same limits

## Context

Rule 2 of record 0090 follows a value as at most 16 texts: of a value that can be more, the first 15 are followed, and
a part that is not known stands for the others. The limit was set for the ways in which code makes a value, such as the
branches of an `if`, of which a member has few.

Record 0092 reads a field of a record of a custom metadata type as the texts that the records of the snapshot hold in
it. Where the code reads the field of any record, as in a loop through `getAll().values()` or through a query of the
type, the field is one text for each record that holds a different one. That is a different kind of many: the code
makes the value in one way, and the metadata says what it is. A type that maps fields, with a record for each field,
holds as many texts in a field as it has records, and the limit cut them at 15. Records 0180, 0217 and 0219 follow such
texts into a list, into the lists of a map and into a method that is handed the list, and each kept the limit.

In work package 5, after records 0216 to 0219, the maintainer asked again what refers to a custom field of the
contact, for its delete, in a snapshot of an org. The answer held the records of custom metadata that name the field,
and still not the class whose two methods read the fields those records name. A made-up copy of the form of the two
methods, analysed with a type of 5 records, finds the field in both methods; with 42 records it finds it in neither,
and reports only a `possible` reference to the object. How many records the type of the org holds was not known when
this was written.

## Decision

1. **The form of a text.** Two texts of a value are of one form where they differ only in the characters that metadata
   holds (`held`, record 0093) and in the conditions they are made under: the same pieces at the same places, with
   characters of metadata at the same places. The texts that the records of a type hold in one field, read at one place
   of the code, are of one form, and so are the texts the code makes of each of them in the same way, such as a query
   with one of them in its list of fields. A text that holds no characters of metadata is alone of its form
   (`formOf` of `extraction/apex-texts.ts`).
2. **The limits.** A value is followed as at most 16 forms (`MOST_TEXTS`, as before for texts) and as at most 1,024
   texts of one form (`MOST_HELD`). A value of code alone, in which every text is alone of its form, is followed as
   before. Of a value of more forms, the first 15 forms are followed, and of a form of more texts the first 1,024, and
   a part that is not known stands for the others where the code uses the value, as rule 2 of record 0090 says. No text
   of such a value keeps a condition, as rule 5 of record 0170 says.
3. **The conditions.** A value within the limits keeps the conditions of its texts, also where it is more than 16
   texts. So the texts that 40 records hold in two fields, read on one variable, still go together only as one record
   holds them (record 0171).
4. **Where it holds.** Wherever a value of texts is kept: a variable, a list of texts (one text for each way it can
   be, record 0180), the lists of a map (record 0217), the variable of a loop through a list, what a method gives back,
   and what a call reads of a text or a list it hands a method (records 0091 and 0219). A list that a loop fills with
   the field of each record is one way for each record, of one form. A list of more than 15 names that the code writes
   out is as before: each name is alone of its form.
5. **Texts put together.** Where the code puts one value after another (`+`, `+=`, `String.join`, and `add` and
   `addAll` of a list), each text of the first goes with each of the second, as before, up to 1,024 pairs (`joined`).
   Beyond that (`paired`):
   - Two texts made under a condition on the same variable that holds a record go together wherever one record makes
     both, as each with each gives them.
   - Any other text goes with the first text of each form of the other value that it can be made with. So it goes with
     every text that is alone of its form, and with one of the texts that differ only in what metadata holds.
   - For the pairs of two forms that this leaves out, one more text of the two forms is made, with a part that is not
     known where metadata holds the characters. A query that is such a text gives a `possible` reference to its
     object.

   So each text of either value is followed in a text of each form the code makes of it, and the texts that metadata
   holds in one value are not held against those of the other, each with each. A query that joins the fields that 40
   records name for one object and the fields that 30 records name for another reads each of the 70 names once, with
   one name of the other list beside it.

6. **What keeps the cost down.** A value that was told apart is not told apart again, and neither are the texts that
   one text is put before or after, which stay as many and of as many forms (`TOLD_APART`). The texts a call reads are
   gathered and told apart once, not after each. A condition on a variable that holds a record names the records that
   hold a text, and whether conditions can hold at once is asked with those names as a set (`valuesOf`). None of the
   three changes what is read.
7. **Not built here.**
   - A type of more than 1,024 records that hold different texts in a field: the first 1,024 texts are followed, in
     the order in which the analysis holds the records, and a part that is not known stands for the others.
   - A list of more than 15 names that the code writes out, and the variable of a loop through it (point 4 of record
     0219).
   - The `WHERE` of a query of the records. A query that picks the records of one object by a field of the type still
     gives the texts of every record, so a name that a record holds for another object is read on the object of the
     query, where it is `unresolved` unless that object has a field of the name.
   - Texts that a method of a text cuts differently, so that they hold characters of metadata in a different number of
     pieces: they are of different forms, and count each among the 16.
   - The pairs of point 5 that are left out: where a text is read differently with one text of the other value than
     with another, as a text that holds the word `FROM`, what it names so is not read.

## Consequences

- The test of the resolver holds a made-up type of 70 records, 40 that name a field of the account as an account shows
  it and 30 that name a field of another object, in the form of the two methods of record 0219 and 0217: a method that
  keeps the names in a map of lists by the object each record names and joins both lists into one query, a method that
  hands a list of the names to a method that reads each on two records, and a loop that reads two fields of each
  record. Each of the 70 names is read where it was one of the first 15 before. A second test holds a type of 1,025
  records: the first 1,024 are followed, and a `possible` reference stands for the last.
- The test of the texts holds the forms: 40 texts of one form kept with their conditions, 15 texts of code beside them,
  17 forms cut to 15, 1,029 texts of one form cut to 1,024, two fields of one record held against the pairs that each
  with each gives, 1,024 records that give 1,024 texts of two fields, two lists that metadata holds joined beyond 1,024
  pairs, with the text that stands for the pairs left out, and what a call, `String.join` and a loop make of them.
- On the eight public codebases, no count of `extraction-corpora.test.ts` moves, and neither do the sample of Phase 3,
  the sample of the gate and the draw of what the model of the standard objects moves: none of them holds a field of a
  type of more than 15 records that code reads into a text. The analysis of Nebula Logger, NPSP and EDA takes as long
  as before, within what two runs differ by.
- A made-up copy of the form of the two methods of the class of the maintainer's org is read in about 0.15 seconds with
  40 records, 0.5 seconds with 400 and 1 second with 1,000, and finds the field in both methods each time.
- What it costs where the texts are many: on a made-up project in which a method builds a query of the texts that the
  records of a type hold, and each of some classes runs the query twice through it and hands a list of the texts to a
  method that reads each, the analysis of Apex took 2 seconds for 100 records and 50 classes (10,250 references of
  names in texts), 14 seconds for 1,000 records and 50 classes (101,150) and 54 seconds for 1,000 records and 200
  classes (401,600), on the machine it was built on. That is about 0.13 ms for each reference it reports. Before, each
  of those uses followed 15 texts. The time grows with what is found, not faster.
- The fixture project holds no type of more than 15 records: key v5 does not change.
- Not verified on an org: the next analysis of the maintainer's snapshot shows it, and needs no new snapshot
  (`orglens analyse`).
