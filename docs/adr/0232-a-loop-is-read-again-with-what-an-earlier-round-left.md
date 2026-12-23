# 0232. A loop is read again with what an earlier round left

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that a review found while record 0231 was built, which the correctness gate
  (`docs/plans/correctness-gate.md`) corrects because the analysis missed references without a word of it, and the
  choices the author made in correcting it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rules 3 and 4, and
  [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in point 3: the body of a loop is read again where a
  later round can find more, and `break` and `continue` leave it with what the variables hold;
  [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 3: what a call is given that the same call
  gave back before is of the caller; [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in point 3, and
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in points 3 and 4: the rules for a list that a later
  round changes give way to it; and [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in points 3 and 8:
  the limit that it names is gone

## Context

The resolver follows the texts, the lists of texts and the maps of such lists that a member keeps in its variables, in
the order of its statements. A loop it read once, as if its body ran once or not at all (rule 3 of record
[0090](0090-the-resolver-of-apex-reads-names-in-texts.md)). Five things were lost that way, each without a word of it:

- What a later round reads that a statement further down gave the variable in the round before. In
  `for (...) { log.get(field); field = 'Status__c'; }` the second round reads `Status__c`.
- What a query in a loop reads of a list to which the loop adds after it: the limit that point 3 of record
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md) names.
- What a round gives a variable before a `break` or a `continue`. The resolver did not know the two statements, so in
  `if (late) { field = 'Amount__c'; break; } field = 'Status__c';` the first name was gone after the loop.
- What reaches a variable through another one, as `had` in `had = query; query = had + ', ' + name;`, where the code
  after the loop reads `had`.
- A name that is in a query only after what an earlier round gave. In
  `if (query == null) query = 'SELECT Id'; else query += ', ' + name;` one round makes `SELECT Id` or `, Status__c`, and
  only two rounds make a query that holds the name.

Two older rules worked around a part of this. An `add` to a key of a map that holds no list yet was done again at the
end of the loop (record 0217), and the variable of a loop through a list, and a list that a call hands on, was also a
text that is not known where a loop around it can change the list (points 3 and 4 of record
[0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md)).

A review of record [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md) found the third of them. All five are
older than that record. Two earlier forms of this record were reviewed and given up. The first read a later round as the
first, so every order and number of what the rounds add was a text of its own: it reached the 16 texts that are followed
in loops that were exact before. The second put together in one text what all rounds add: it lost names that were found
before, and took minutes where a round adds the text to itself.

## Decision

1. **A loop is read again.** The body of a loop is read as before, as if it ran once or not at all, and `do` as if it
   ran once. Where a variable that the loop uses can start a later round with more than the rounds before found, the
   body is read again, from what the variables held at the start and what each round left, up to four times in all
   (`loop`, `MOST_ROUNDS`). What a round reads is reported once, however often the body is read.

   A variable asks for another round where the loop uses its value: not where it only gives it one, compares it, looks
   at it (`isEmpty`, `size`, `contains`, `String.isBlank` and the like) or adds to it. One that the loop both gives a
   value and adds to asks for one too, where a round gave it a value that is new. Where the last of the four rounds
   still starts with more, the variable can also hold a text that is not known, and nothing is known of a list, and the
   same holds of every variable whose value the loop makes of it (`madeOf`). So a name that reaches a variable through
   more rounds than are read is never lost without a word of it.

2. **A round adds nothing to what an earlier round added.** A round adds to a text with `+=`, `text = text + part`,
   `String.format` or `trim`, also through another variable, and to a list with `add`, `addAll` or a method that fills
   it. A later round adds to what the variable held before the loop and to what the loop gives it in its place, and
   never to what an earlier round made by adding (`Rounds` of `extraction/apex-loops.ts`). That stands beside it: what
   reads the variable finds both. So nothing grows from round to round, however many loops stand in each other, and each
   name that a round adds is in a text of its own, as it was where a loop was read once.

   - In a later round, a text that says nothing new is left out (`grown`, `anew`): each of its names stands in a text
     that the variable holds at that place, of the same start, the same object, with no fewer words of a query, under no
     more conditions on parameters and with no part besides that is not known. Of texts that are all left out, the
     shortest of each kind stays, for what the code adds to it next. What starts with a comma, an `AND` or an `OR` says
     nothing that the same text without it does not say.
   - Where the only thing that is new to a round is a comma, an `AND` or an `OR` in place of an empty text, the round
     starts with it alone, so the names are not read a second time without it.
   - A variable that is given the text of another one, as `had` in `had = query; query = had + part;`, is given what the
     earlier rounds added to the other one too, where the loop uses it or the code after the loop can. Two variables
     that grow by each other can grow in every round, and then a text of theirs is not known after the rounds that are
     read.

3. **`break`, `continue` and the ways out.** `break` leaves the nearest loop with what the variables hold there, and the
   code after the loop finds that too. `continue` ends the round with it: the last part of a `for` runs after it, and
   the next round starts from it. What a `break` leaves is no start of a later round, and neither is what a way leaves
   that ends with a `return`, or with a `throw` that no clause in the loop takes. Both run the block after `finally` on
   their way, as `return` does, and no `catch` takes them (record 0231). What stands after them in the same block cannot
   run, and is read as what stands after a `return`.

4. **A name in a text that is no query.** Where some of the texts that a query can be are read as one and others are
   not, a name in one of the others that no text that is read holds gives the warning `PATH_NOT_FOLLOWED`, at the place
   of the name (`namesNotRead`). A word of the language, a word in quotes and a part that is not known give none.
   Before, such a text was passed over where another one was read. That holds outside loops too.

5. **A part before a dot.** A part of a query that is not known and stands before a dot, as in `prefix + '.Name'`, is a
   relationship of the path, also where a condition can stand. It was read as a whole condition, and the text was no
   query.

6. **What a call gives back to itself.** In `while (name != null) { name = readAndNext(log, name); }` the call is given
   in the second round what it gave back in the first. The characters of that text stand at the call, and there the
   resolver took them for what the method says itself, which the method reports. A text that a call is given stands at
   the argument now (`movedTo`), so its names are read and are the caller's.

7. **What falls away.** The variable of a loop through a list that is followed holds the items of the list, those of a
   later round among them, and no longer also a text that is not known. The same is true of a list that a call in a loop
   hands on, and of a list that a method copies in a loop from another key of the map. A list that holds no item gives
   the variable no text.

8. **What stays.** A name that stands in a query only together with what two rounds add is not read as one: a query that
   a loop puts together of its pieces (`SELECT Id`, then ` FROM Account`, then ` ORDER BY Name`), or `AND` and a
   condition behind a `WHERE` that only another round adds. That is as it was, and point 4 or a part that is not known
   says so.

   A path whose parts several rounds add, as with `path += part + '.'`, is read with one part, as it was: of
   `Owner.Manager.Name` the field `ManagerId` is lost, and nothing says so. That is a fault of its own, which a change
   after this one corrects.

   What a round adds to an empty text counts as added, also where it is the start of the query.

   A loop does not know how often it runs, and that a later round follows a way of a condition says nothing of its first
   round, so a variable can hold too much. A loop leaves more texts than one round makes, so the code after it reaches
   the 16 texts that are followed a little earlier, and the analysis then says that a part of the query is not known,
   beside the names. The variable of a loop that keeps a record of custom metadata lets go of its conditions at the end
   of a round, as records [0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md) and 0217 say.

## Consequences

- `extraction-apex-loops.test.ts` holds each of the points from the text of a class to the fields it reads, and
  `extraction-apex-rounds.test.ts` what `Rounds` makes of the texts. Tests of older records changed where they said that
  a text is not known and its name is known now (records 0219 and 0231), and where a list held a name that an exception
  leaves a loop with, which the code after the loop cannot read (record 0231).
- On the eight public codebases every one of 292,958 lines of components, references and warnings is as it was.
- The fixture project holds no name that only a later round finds: key v5 does not change.
- Not verified on an org.
