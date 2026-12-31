# 0255. A name stays with the query that the code puts it in

- Status: Accepted
- Date: 2026-12-30
- Decisions: none (the first of the five steps that the maintainer chose on 2026-12-30 for fewer warnings, "all five, in
  this order", with the choices the author made in building it, which the maintainer can strike)
- Changes: [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rules 1, 3 and 5: a condition can
  be on what a record holds, a text is left out wherever the code cannot make it, and the texts that are kept of a value
  that is cut keep their conditions; [0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md), in rule 3:
  so does a condition of the code on such a record; [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md),
  in points 1 and 2: the texts that lack some parts of another one are one text with it, where a value is more than is
  followed; [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in what stands for the
  ways of a list that another way holds: what the code adds to them later is in the list; [0140](0140-an-alias-of-a-query-is-no-field.md), in point 2: an alias that a text gives counts too; and
  [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in what is said of a text that is no query

## Context

A look at a copy of the snapshots of the maintainer showed that many warnings of the kinds `FIELD_NOT_DESCRIBED` and
`RELATIONSHIP_GUESSED` were no faults of the code: OrgLens had read a field on the object of another query. The causes
were these.

- **A query of many parts.** `if (name != null) query += ' AND Name = :name'` for each of several parameters makes a text
  for every choice of them, 32 for five. Record 0090 follows 16 texts. Of a value that is more, record 0170 took the
  conditions of all of them away, so that what one way of an `if` adds landed on the object of the other way.
- **Records that the code sorts itself.** `if (rule.From_Object__c == 'Invoice__c') invoiceFields.add(rule.Field_Name__c);
else lineFields.add(...)` put the names of all records into both lists. Record 0223 reads such a condition only in the
  query of the records.
- **A loop that changes some of its texts**, as `if (name != 'Id') name += '__c'`.
- **An alias that a text gives**, as in `Database.query('SELECT toLabel(Status__c) StatusLabel FROM Invoice__c')`, which
  `get` of a row then reads. Record 0140 knows the aliases of queries in brackets.

Beside them stood a silent one. A query with the date `2026-10-12T16:25:11.000+0000`, which Salesforce takes, is none that
the reader knows, and then its object was a `possible` reference and its fields were not in the answer, without a warning.

## Decision

**A name goes with the ways of the code that can make its text, and with no other. A text that is known and that no reader
knows as a query leaves a warning.**

1. **Texts that lack parts of another one are one text with it.** Where a value would be more texts than are followed, and
   is at most 256, a text that is another one without some of its parts goes with it (`folded` of
   `extraction/apex-texts.ts`). Each part that can be missing keeps the conditions under which it is made
   (`Part.only`), and the text those of its whole. The text is read as one query with every part, so the names of 20 such
   parts are found where those of four were. It is one part only where the text around it says the same without it: a part
   does not begin or end inside a name, a quote or a bracket, and holds none of the words that say what the query reads or
   how it runs, such as `FROM`, `WITH` and the functions that make rows of another type. Which of `WHERE` and `AND` starts a
   part tells no two texts apart, since the code chooses it by what stands before (`wordOf`). Where the text with every part
   is no query, it is read again with the right word at each place (`joinedRight`).
2. **A part that a call leaves out names nothing there.** A call reads the text again, as record 0170 says, and decides of
   each part on its own: it is in the text, out of it, or can be either where the call does not say. A part that is out
   still stands in the text, so that it can be read, and its names are left out.
3. **Where the whole is no query**, as one with two parts that each hold an `ORDER BY`, the text is read without any part,
   and with each part beside those that are made with it (`partsToLeaveOut`). What no reading knows leaves one warning for the
   query, not one for each reading.
4. **Of a value that is more than that, the first texts are kept with all their conditions**, in turn one for each set of
   conditions on the parameters (`firstForms`), so that a call that rules out some of them finds others. Record 0170 took them away
   since a text that is left out could be the same as one that is kept, under other conditions. The part that stands for
   the texts that are left out says that already (`OTHERS`, record
   [0233](0233-a-call-says-that-it-gives-more-names-than-are-followed.md)).
5. **A condition of the code on a record of custom metadata** says which records run the way it stands in: `==` and `!=` of
   a field of the record with a text the code knows, `equals` and `equalsIgnoreCase`, a field of the type `Checkbox`, alone
   or compared with `true` or `false`, a `switch` on a field, and `!`, `&&` and `||` of those (`saidOf`). The variable is one of
   rule 1 of record 0171, and the field can be read into a variable first. What does not hold is said of a record only where
   its file gives the field another text. A record without a value, or one that is not in the snapshot, can run either
   way, and so can every record where the variable can hold another text than that of the record. A variable that the code
   gives such a text can be `null` too, of which `!=` holds, so where a comparison of it does not hold, that says nothing.
   The records that the code sorts into lists of its own, with `first.add(rule)` or `(isOne ? first : second).add(rule)`,
   go on with the list, by their names (`recordsAsTexts`).
6. **So does a condition on the variable of a loop through texts** (`Resolver.asRounds`, record
   [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md)): it says which rounds run the way.
7. **A text is left out where the code cannot make it**, not only where two texts are put together: where it is read, where a
   variable or a list is given it, and where the ways of the code meet (`madeWhere`, `eitherUnder`). It is so for a
   condition on a parameter as well. A way that no record of the snapshot runs adds nothing of a record to a list or to what
   a variable holds after it. What a record would name in it is not known (`OF_NO_RECORD`): a `possible` reference to the
   object, or a warning. What the code itself writes there stays, since the org can have a record that the snapshot lacks.
8. **An alias that a text gives is no field** where a text of the same class, as `+` puts it together of literals and other
   values, gives it to what `toLabel`, `FORMAT` or `convertCurrency` makes, the functions that a query of records takes in
   its list, and no file, description or short list knows a field of the object by that name (`isAliasOfText`). A text that
   names an object after `FROM` gives an alias of that object only.
9. **A text that no reader knows is read again with some values in another form** (`withValues`): a date with an offset
   without a colon, `IN ( )` of a list without a value, and a value whose start the code shows and whose rest is not
   known, as `THIS_`, three capital letters of a currency or a date before `T00:00:00Z`. No character moves. A part that is
   not known behind a whole value, as behind `= 5`, can be another condition, and stays one that is not known. An ending
   alone, as `__c` where a name before it is empty, is no name of a field.
10. **A text that is known as a whole and that is still no query leaves the warning `PATH_NOT_FOLLOWED`**, also where the
    object after its `FROM` is known. Before, the `possible` reference to the object was all that was said.
11. **What the code adds to a list is in it**, also where the list was more ways than are followed before. Record 0239 lets a
    mark stand for the ways of a list that another way holds, and left out what a later round of a loop added to such a way,
    without a warning (`besideOthers`).

## Consequences

- In the class `UTIL_Typeahead` of NPSP, a method builds a search of five parts that each can be missing. Its tests hand it
  `Account` and a condition on `BillingCity`. The analysis read `BillingCity` and `Name` of a contact there, and now reads
  them of an account. `docs/research/phase-3/since-the-draw.tsv` lists the references that moved, each read by hand.
- Of the eight public codebases, 7 warnings of paths go away, one is new and four say something else, 11 references are new
  and right, 3 were wrong and are gone, and 4 `possible` references to a contact are gone, since the query they stood for
  is read. The analysis takes as long as before.
- The fixture project holds none of the forms: key v5 does not change.
- About 1,600 programs made at random, each run in the test as Apex would run it, were read before and after. No name that
  such a program reads is missing without a word, and the names that it does not read are fewer by a third. The program that
  makes them is not in the repository.
- `extraction-apex-parts.test.ts` and `extraction-apex-sorted.test.ts` hold the rules, and the tests of record 0170 that
  expected a value that is cut to have no conditions now expect them.

## What is not known

- A measurement on the copy shows how many warnings go away on the snapshots of the maintainer. Its numbers are not in the
  repository. It showed wrong readings that stay: of records that the code sorts into lists of a class or hands on to a
  method, and of a query of records in a constructor. They are of the next steps.
- A name that the code takes from the keys of a map that it fills with records, `byPath.put(rule.Aim__c, rule)`, is not
  followed. The query has a `possible` reference to its object, and no warning where the rest of it is known.
- Whether Salesforce takes `IN ( )` in a query of a text. The code that makes it usually does so for a list that OrgLens
  does not know the values of, and the names around it are right either way.
- A condition that compares a field of a record with `null`, `String.isBlank` of one, and one on a field that a method gives
  back are not read. Every record can run both ways of them, as before.
