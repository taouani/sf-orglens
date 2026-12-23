# 0232. A loop is read again with what an earlier round left

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that a review found while record 0231 was built, which the correctness gate
  (`docs/plans/correctness-gate.md`) corrects because the analysis missed references without a word of it, and the
  choices the author made in correcting it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rules 3 and 4, and
  [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in point 3: the body of a loop is read again where a
  later round can find more, what its rounds add is put together, and `break` and `continue` leave it with what the
  variables hold; [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in point 3, and
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in points 3 and 4: the rules for a list that a later
  round changes give way to it; [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), in points
  4 and 5: a list that a loop adds to is one text with every item, and not one text for each;
  [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md), in point 5: another reason why the
  conditions of a text are not read; and [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in points 3 and
  8: the limit that it names is gone

## Context

The resolver follows the texts, the lists of texts and the maps of such lists that a member keeps in its variables, in
the order of its statements. A loop it read once, as if its body ran once or not at all (rule 3 of record
[0090](0090-the-resolver-of-apex-reads-names-in-texts.md)). Four things were lost that way, each without a word of it:

- What a later round reads that a statement further down gave the variable in the round before. In
  `for (...) { log.get(field); field = 'Status__c'; }` the second round reads `Status__c`.
- What a query in a loop reads of a list to which the loop adds after it: the limit that point 3 of record
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md) names.
- What a round gives a variable before a `break` or a `continue`. The resolver did not know the two statements, so in
  `if (late) { field = 'Amount__c'; break; } field = 'Status__c';` the first name was gone after the loop.
- A name that is in a query only together with what another round adds. In
  `if (query == null) query = 'SELECT Id'; else query += ', ' + name;` one round makes `SELECT Id` or `, Status__c`, and
  only two rounds make a query that holds the name.

Two older rules worked around a part of this. An `add` to a key of a map that holds no list yet was done again at the
end of the loop (record 0217), and the variable of a loop through a list, and a list that a call hands on, was also a
text that is not known where a loop around it can change the list (points 3 and 4 of record
[0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md)).

A review of record [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md) found the third form. All four are
older than that record. A first form of this record read the second round of a loop as the first and let every order and
number of what the rounds add be a text of its own. Its review showed names lost in ten forms, most of them where that
made more than the 16 texts that are followed, and loops that took minutes to read.

## Decision

1. **A loop is read again.** The body of a loop is read as before, as if it ran once or not at all, and `do` as if it
   ran once. Where a variable that the loop uses can start a later round with more than the rounds before found, the
   body is read again, from what the variables held at the start and what each round left, up to four times in all
   (`loop`, `MOST_ROUNDS`). What a round reads is reported once, however often the body is read.

   Only a variable whose value the loop uses asks for another round: not one that it only gives a value, compares, looks
   at (`isEmpty`, `size`, `contains`, `String.isBlank` and the like) or adds to. Where the last of the four rounds still
   starts with more, the variable can also hold a text that is not known, and nothing is known of a list, and the same
   holds of every variable whose value the loop makes of it (`madeOf`). So a name that reaches a variable through more
   rounds than are read is never lost without a word of it.

2. **What the rounds add is put together once.** A round adds a part to a text with `+=`, `text = text + part` or that
   sum on one way of a condition, and to a list with `add`, `addAll` or a method that fills it. The parts are put
   together in one text, or one list, each once and in the order of the code, after what the loop starts with (`Rounds`
   of `extraction/apex-loops.ts`). This text stands beside those that a round made, and a later round starts with it
   too. A part that it holds already is not added to it again. So a loop that adds 40 names gives one query with the 40
   names, where every order and number of them would be more texts than are followed.

   - The parts are put after each text that the loop starts with or gives the variable in its place, up to 4, and under
     each set of conditions on parameters under which it adds a part, up to 16.
   - A comma, an `AND` or an `OR` that the loop adds as a part of its own stands only between two parts: no query ends
     with one, or has two in a row. One that the code adds to a text that is still empty stands at its start too, as in
     `'SELECT Id' + names`. A part with which a query starts stands first. Two parts that would make one word have what
     the loop adds between them, and the second is left out where the loop adds nothing such.
   - Where a variable can be more ways than are followed, the starts and what is put together stand for them, if they
     hold every word of them, with up to 8 of the ways beside a text. Otherwise the value is cut short, as rule 2 of
     record 0090 says.
   - What is put together and the ways the rounds made are kept in turn, one of each. Where the code after the loop
     makes more texts than are followed, the first are, and either kind can be the one that is a query.

3. **`break`, `continue` and the ways out.** `break` leaves the nearest loop with what the variables hold there, and the
   code after the loop finds that too. `continue` ends the round with it: the last part of a `for` runs after it, and
   the next round starts from it. What a `break` leaves is no start of a later round, and neither is a part that is
   added on a way that ends with a `return`, or with a `throw` that no clause in the loop takes. Both run the block
   after `finally` on their way, as `return` does, and no `catch` takes them (record 0231). What stands after them in
   the same block cannot run, and is read as what stands after a `return`.

4. **A name in a text that is no query.** Where some of the texts that a query can be are read as one and others are
   not, a name in one of the others that no text that is read holds gives the warning `PATH_NOT_FOLLOWED`, at the place
   of the name (`namesNotRead`). A word of the language, a word in quotes and a part that is not known give none.
   Before, such a text was passed over where another one was read.

5. **A part before a dot.** A part of a query that is not known and stands before a dot, as in `prefix + '.Name'`, is a
   relationship of the path, also where a condition can stand. It was read as a whole condition, and the text was no
   query. That matters more now that one text holds what several held before.

6. **What falls away.** The variable of a loop through a list that is followed holds the items of the list, those of a
   later round among them, and no longer also a text that is not known. The same is true of a list that a call in a loop
   hands on, and of a list that a method copies in a loop from another key of the map. A list that holds no item gives
   the variable no text. A list to which a loop adds the texts that the records of a type hold in a field is one text
   with every item, and no longer one text for each record: a query that joins two such lists makes no pairs (point 5 of
   record 0220), and reads every name with nothing beside them that is not known.

7. **What stays.** A loop does not know how often it runs, and that a later round follows a way of a condition says
   nothing of its first round, so a variable can hold too much, and the text that is put together can be one that the
   code never makes. Its names are names of the code. Its conditions are not those of any one query, and a condition of
   a query in a text is still not read (point 5 of record
   [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md)). The variable of a loop that keeps a
   record of custom metadata lets go of its conditions at the end of a round, as records
   [0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md) and 0217 say.

   A loop now leaves up to three kinds of texts, where it left two: what it started with, what a round made, and what is
   put together. So the code after it reaches the 16 texts that are followed a little earlier, with three optional parts
   and not with four, and the analysis then says that a part of the query is not known, beside the names.

## Consequences

- `extraction-apex-loops.test.ts` holds each of the points from the text of a class to the fields it reads, and
  `extraction-apex-rounds.test.ts` what `Rounds` puts together. Tests of older records changed where they said that a
  text is not known and its name is known now (records 0219 and 0231), where a list gave pairs that are not made any
  more (record 0220), and where a list held a name that an exception leaves a loop with, which the code after the loop
  cannot read (record 0231).
- 73 deliberate faults were put into the code, one at a time. The tests of Apex fail with 67 of them. The other six
  change no answer that a program showed: four leave out a step that only saves time, one leaves out a guard that a
  later check repeats, and one the reset of the conditions between two rounds.
- RANDOM PROGRAMS PENDING
- On the eight public codebases no field is lost that was named before. Of 292,958 lines of components, references and
  warnings, 17 are other ones: 14 warnings of queries with subqueries, which nested loops build, say now that the text
  could not be read, and not that its object is not known, and one warning has another text. One warning is gone and one
  is new, since the code after its loop makes more texts than are followed. One query is exact where a part was not
  known, and one has a part more that is not known, beside the same names.
- A class with nested loops takes longer to read, since each loop is read up to four times. Four nested loops around a
  method that fills a map took 69 ms and take 1.0 second, 40 conditions in three nested loops 49 ms and 0.7 seconds,
  five nested loops through lists 27 ms and 0.9 seconds, and 60 statements in four nested loops in a `try` 25 ms and 0.6
  seconds. A loop that puts 1,000 records into a map took 119 ms and takes 261 ms.
- The fixture project holds no name that only a later round finds: key v5 does not change.
- Not verified on an org.
