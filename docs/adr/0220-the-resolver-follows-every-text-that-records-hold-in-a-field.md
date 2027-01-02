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
- Changed by: [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in points 1, 2 and 5:
  what is kept of a value that is cut keeps its conditions on a variable, and a list is of one form however many items
  of a form it holds; and [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md), in points 1 and 2: where
  a value is more than is followed, the texts that lack some parts of another one are one text with it; and
  [0266](0266-up-to-4096-texts-of-one-form-are-followed.md), in points 2, 5 and 6: up to 4,096 texts of one form are
  followed, and as many pairs of texts that one record ties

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
and reports only a `possible` reference to the object. The maintainer said afterwards that the type of the org holds
more records than the limit.

## Decision

1. **The form of a text.** Two texts of a value are of one form where they differ only in the characters that metadata
   holds (`held`, record 0093) and in the conditions they are made under: the same pieces at the same places, with
   characters of metadata at the same places. The texts that the records of a type hold in one field, read at one place
   of the code, are of one form, and so are the texts the code makes of each of them in the same way, such as a query
   with one of them in its list of fields. A text that holds no characters of metadata is alone of its form
   (`formOf` of `extraction/apex-texts.ts`).
2. **The limits.** A value is followed as at most 16 forms (`MOST_TEXTS`, as before for texts), as at most 1,024
   texts of one form (`MOST_HELD`), and as texts that hold at most 1,048,576 pieces in all (`MOST_PIECES`: 64 for each
   of 16 times 1,024 texts). A piece is characters the code knows at one place, or a part it does not know. A value of
   code alone, in which every text is alone of its form, is followed as before, short of that many pieces. Of a value
   of more forms, the first 15 forms are followed, of a form of more texts the first 1,024, and of a value of more
   pieces the first texts that hold as many, and a part that is not known stands for the others where the code uses the
   value, as rule 2 of record 0090 says. No text of such a value keeps a condition, as rule 5 of record 0170 says.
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
   Beyond that, the two values are put together by their forms (`paired`). The texts of two forms that are 1,024 pairs
   or fewer go each with each, so a text that is alone of its form goes with every text of the other value. Of two
   forms of more pairs:
   - Two texts made under a condition on the same variable that holds a record go together wherever one record makes
     both, as each with each gives them (`tiedPairs`): the first 1,024 such pairs, in the order of the texts. Finding
     them takes a step for each record that a condition names and for each text that a record ties another to, and
     ends after 16,384 steps (`MOST_STEPS`).
   - What stands for the texts of a form (`standIn`) is one text: the form, with a part that is not known where
     metadata holds the characters. It is under no condition on a variable that holds a record, since another text of
     the form is made of another record, and under the conditions on parameters that every text of the form is made
     under, so that what such a condition rules out goes with no text of the form.
   - A text goes beside what stands for the texts of the other form, unless every pair that a record ties was made and
     the text is made under a condition on a variable on which each text of the other form is made under one too: then
     the pairs that were made are all that each with each gives of it.

   So each text of either value is followed under its own conditions, beside a part that is not known where the other
   value enters the text, and the texts that metadata holds in one value are not held against those of the other, each
   with each. A query that joins the fields that 40 records name for one object and the fields that 30 records name
   for another reads each of the 70 names, and is a `possible` reference to the object of each list where that list
   stands as a part that is not known. Once the texts that are made are more than 16 times 1,024, or hold more pieces
   than a value is followed with, no more are made, and the value is cut short (`cutShort`): its first texts are kept
   as point 2 says, without their conditions, and a part that is not known stands for the others. That is asked after
   each text that is made, since one text can hold as many pieces as a value is followed with. What the two values
   make is told apart as any value is (point 2).

6. **A call.** Where a call hands a value to a method, each text of the method takes each text of the arguments, as
   before, up to 1,024 texts in all (`usedAt`). Beyond that, the texts of the method are read by their forms. The texts
   of a form that the call makes 1,024 texts of or fewer still take each text of the arguments. A text of any other
   form takes, of each argument, the forms whose texts make 1,024 pairs or fewer with the texts of its own form, and
   what stands for the texts of the other forms of the argument. Where an argument was not taken whole so, what stands
   for the texts of the form of the method takes each text of the arguments, once. A call that makes more than 16 times
   1,024 texts, or more pieces than a value is followed with, is cut short as point 5 says.
7. **What keeps the cost down.** A value that was told apart is not told apart again, and neither are the texts that
   one text is put before or after, which stay texts that differ, of no more forms (`TOLD_APART`). A value that every
   way of a branch leaves as it was is that value (`either`). The texts of a value of more than 16 are told apart by
   the numbers of their pieces (`Numbered`): they are made of the same pieces for the most part, so each piece is read
   once, and two texts have the same numbers where what `keyOf` writes of them is the same. What stands for the texts
   of each form of a value is worked out once (`sideOf`). The texts a call reads are gathered and told apart once, not
   after each, what the call makes of the conditions of a text is worked out once for each set of conditions, and what
   it gives a parameter once for each argument. A condition on a variable that holds a record names the records that
   hold a text, and whether conditions can hold at once is asked with those names as a set (`valuesOf`). None of these
   changes what is read of a value within the limits.
8. **Not built here.**
   - A type of more than 1,024 records that hold different texts in a field: the first 1,024 texts are followed, in
     the order in which the analysis holds the records, and a part that is not known stands for the others. They are
     followed without their conditions (point 2), so the step from 1,024 records to 1,025 is a large one for two
     fields that are read on one variable: 1,024 records give the 1,024 texts of both fields, each by its record, and
     1,025 records give no text of both, only each text of either field beside a part that is not known.
   - A list that holds the texts of more than one field, as the fields of the records of two types or two fields of
     each record: an item of a list does not keep the place it was read at (record 0180), so its texts are of one form
     wherever they were read, and the variable of a loop through the list is followed as the first 1,024 of them.
   - A list of more than 15 names that the code writes out, and the variable of a loop through it (point 4 of record
     0219).
   - The `WHERE` of a query of the records. A query that picks the records of one object by a field of the type still
     gives the texts of every record, so a name that a record holds for another object is read on the object of the
     query, where it is `unresolved` unless that object has a field of the name.
   - Texts that a method of a text cuts differently, so that they hold characters of metadata in a different number of
     pieces: they are of different forms, and count each among the 16.
   - The pairs of points 5 and 6 that are not made. A text is read beside a part that is not known, so what it names is
     read only as far as the text says it without the other value: of the fields that the records of one type name and
     the objects that the records of another name, put into one query beyond 1,024 pairs, each object is read and no
     field, with the warning `PATH_NOT_FOLLOWED`. A part that is not known in a query, or that a loop through a list
     gives its variable, is a `possible` reference to the object, also where every text that could stand there is read
     in another text of the value.
   - A text beside what stands for a form that it goes with no text of, or only with some. A text goes beside what
     stands for the other form unless one variable is such that it and each text of that form are made under a
     condition on it. So it does where a record ties it to some texts of the form and others are under no condition on
     the variable, which is a `possible` reference more, and where each text of the form is ruled out for it, one by a
     record of one variable and another by a record of another, or each by a condition on a parameter of its own:
     then the text is read beside a part that is not known where each with each reads nothing of it, and a text that
     two ways make keeps the conditions both ways have, which are fewer. The same holds beyond the first 1,024 pairs
     that records tie, and where the steps run out: the pairs that were found are made, and each text goes beside
     what stands for the other form too. The steps run out from 5,462 records that hold a text in each of two fields,
     at three steps for a record, where the records share 1,024 texts or fewer in each field. More texts than that
     are cut first, as the first point of this list says.
   - A record that holds nothing in a field. What stands for the texts of a form is under no condition on a variable
     that holds a record, so it goes with a text that is made only where the variable holds a record that holds no text
     of the form. A query of the names of a list, the field of each record and the object that the record names reads,
     beyond 1,024 pairs, the names of the list on the object of a record whose field is empty, with a `possible`
     reference to that object. Each with each reads nothing on that object. When it runs, the code makes that text,
     with `null` where the field stands. A condition on what stands for a form that names every record of its texts
     would rule the text out, and is not built.
   - What stands for a form, handed on. A text with a part that is not known is a text that is not known to a
     condition: where a method is handed it, it passes every condition of the method on that parameter, as any text
     that is not known does (record 0170), also a condition that none of the texts it stands for passes.
   - Values of many forms that are each of many texts: what two such values make together is more than 16 forms, of
     which the first 15 are followed.
   - A faster reading of a value at its limits. Where a value holds as many texts or pieces as are followed, each text
     that the code puts after it takes up to about a third of a second where the texts are many, and up to about a
     second and a half where they are few and long, since few texts are told apart by their pieces as they are
     written. The analysis of a member that does so many times takes seconds (see the consequences).
   - A limit on one text. The limit on pieces bounds what a value holds, not the time it takes to read one long text,
     which is as it was before this record. What a call makes of a text (`filled`) and what `String.join` makes of one
     list (`separated`) take time that grows with the square of the length: a call reads a text of 32,768 pieces in
     about 5 seconds and one of 65,536 in about 26, and one list of 4,096 items is joined in about 9 seconds and one of
     8,192 in about 37. A text that is read as a query takes time and memory that grow with its characters: a literal
     of 100 characters that the code puts after itself 18 times, which is 26 million characters, is read in about 40
     seconds with about 4.5 GB, with the code before this record as with this one. Put after itself 20 times it is
     longer than a text of JavaScript can be when it is told apart, and the member is not analysed
     (`ANALYSIS_FAILED`), as before. Such texts come of code that puts a value after itself many times in a row. A
     limit on the pieces or the characters of one text would bound all of these, and is not built.

## Consequences

- The test of the resolver holds a made-up type of 70 records, 40 that name a field of the account as an account shows
  it and 30 that name a field of another object, in the form of the two methods of record 0219 and 0217: a method that
  keeps the names in a map of lists by the object each record names and joins both lists into one query, a method that
  hands a list of the names to a method that reads each on two records, and a loop that reads two fields of each
  record. Each of the 70 names is read where it was one of the first 15 before. A fourth method reads a field of each
  record beside a list of the 70 names, in a query of the object the record names: the field is read on the object of
  its own record alone, and each name of the list on each of the two objects.
- A second test holds a type of 600 records with two fields. Two lists of the 600 names of each, joined into one query,
  are read to the last name of both, with a `possible` reference to the object where each list stands as a part that is
  not known. A loop that puts both fields of each record into one query reads them by record, and nothing stands for a
  pair. A third test holds a type of 1,025 records: the first 1,024 are followed, and a `possible` reference stands for
  the last. A fourth holds the record that holds nothing in a field (point 8), with 5 records, which are held each
  against each, and with 40.
- The test of the texts holds the forms: 40 texts of one form kept with their conditions, 15 texts of code beside them,
  17 forms cut to 15, 1,029 texts of one form cut to 1,024, and 600 texts at each of two places, which are two forms.
  It holds what `paired` makes against the pairs that each with each gives, with their conditions: two fields of one
  record, two texts that one record gives in one value, a text that two conditions leave one record for, a variable
  that only one of the two values is made under, records that hold a text in one value only, and 1,024 records that
  give 1,024 texts of two fields. It holds what stands for a form: two lists that no record ties, two values of 600
  texts of which none is cut, texts under conditions on two variables, a value of which a record ties some texts and
  none the others, as the first value and as the second, and the conditions on parameters, which what stands for a
  form keeps where each of its texts has them and not where only some do, also where the first text of the form has
  one alone. It holds the limits: more pairs that records tie than are made, more steps than are taken, while the
  texts of the second value are read and while those of the first are, two values of five and of eight forms each
  that are cut short, a value of more pieces than are followed, as it is put together and as it is told apart, and
  exactly 1,024 pairs, which go each with each in the order of the values, of two values, of two forms, at a call, of
  a form of a method and of a form of an argument. And it holds a call: 300 texts given to a parameter of a method
  that gives back 300, a text of the method that is alone of its form, a way of the method that the call rules out,
  and a call that is cut short.
- A test holds the time: a text of 131,072 pieces, or a short one, before each of 1,024 texts, and the same text given
  to a parameter of a method that gives back 1,024 texts. The texts are cut to the first 7 either way, and the test
  ends within its limit of 30 seconds only where no more texts of that length are made first. It takes about 4
  seconds. Making all of them first, as the code did before the third review, took 46 seconds and 2.4 GB for the
  first, as that review measured, and about 150 seconds for the call.
- A value of more than 16 texts is told apart by numbered pieces. On 1,791 random values that the code of the tests of
  the second review makes, of up to 15,361 texts, each of 32,300 values on the way was the same, text for text and in
  the same order, as with the pieces as written. That check is not part of the tests.
- The random checks of the third review were run again on the code as it is merged, against each text with each, with
  limits made small so that they are met: 56,316 pairs of values and 42,514 calls, and 53,633 pairs and 49,574 calls
  more with a small limit on pieces. No text that each with each makes was left without a text that reads it, no
  condition was lost, and no text was known that could not be. Of 28 changes of one line of the code that the review and the author tried, such as a
  limit moved by one or a check left out, 27 fail a test. The one that does not is the count of texts in `Made`,
  which bounds the work and changes no text: a value of that many texts is cut the same way when it is told apart.
  Neither check is part of the tests.
- On the eight public codebases, no count of `extraction-corpora.test.ts` moves, and neither do the sample of Phase 3,
  the sample of the gate and the draw of what the model of the standard objects moves: none of them holds a field of a
  type of more than 15 records that code reads into a text. The analysis of Nebula Logger, NPSP and EDA takes as long
  as before, within what two runs differ by.
- A made-up copy of the form of the two methods of the class of the maintainer's org is read in 0.1 to 0.3 seconds
  with about 100 records in its two lists, however they are split between the two, 0.8 seconds with 500 for each and
  0.9 seconds with 1,000 for one, and finds the field in both methods each time.
- What it costs where the texts are many: on a made-up project in which a method builds a query of the texts that the
  records of a type hold, and each of some classes runs the query twice through it and hands a list of the texts to a
  method that reads each, the analysis of Apex took 1.6 seconds for 100 records and 50 classes (10,250 references of
  names in texts), 14 seconds for 1,000 records and 50 classes (101,150) and 59 seconds for 1,000 records and 200
  classes (401,600), on the machine it was built on. That is about 0.14 ms for each reference it reports. Before, each
  of those uses followed 15 texts.
- What it costs at the limits, measured on made-up values on the same machine. Two values of 1,000 texts each are put
  together in about 0.2 seconds or less, whether a record ties each text to one of the other value, no record ties
  them, one record ties each to each or each text is made under a condition that names 200 records, and so is a call
  that gives 1,000 texts to each of three parameters of a method that gives back 1,000. Where each text is made under
  a condition that names 1,000 records they take 0.6 to 0.7 seconds, and 3.5 to 4.2 seconds with about 1.3 GB of
  memory where it names 5,000: the memory is that of the records each condition names. Two values of 15 forms of 1,024
  texts each take 0.2 seconds, 0.5 seconds where a record ties them, and a call of a method of as many with two such
  arguments 0.5 to 0.6 seconds. The slowest are values that the code makes in many steps, and their times differed
  between runs: 30 values of 1,000 texts put one after another took 4 to 5.5 seconds where no record ties them and 2.5
  to 4.6 seconds where one variable ties them all, a list to which 20 items are added, each one of 1,000 texts, 2
  seconds and `String.join` of it 2.5 to 3.8 seconds, and a value of 1,000 texts put after itself 12 times, which
  doubles the length of its texts each time, 2 seconds. Without the limit on pieces the last did not end. One text of
  131,072 pieces before each of 1,024 texts takes about 1 second and about 400 MB.
- A query in which the texts of two values are not held each against each gives a `possible` reference to its object
  that the analysis did not give for fewer texts, at the place where each value enters the text.
- The fixture project holds no type of more than 15 records: key v5 does not change.
- Not verified on an org: the next analysis of the maintainer's snapshot shows it, and needs no new snapshot
  (`orglens analyse`).
