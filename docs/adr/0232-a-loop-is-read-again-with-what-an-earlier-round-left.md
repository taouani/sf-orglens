# 0232. A loop is read again with what an earlier round left

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that a review found while record 0231 was built, which the correctness gate
  (`docs/plans/correctness-gate.md`) corrects because the analysis missed references without a word of it, and the
  choices the author made in correcting it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rule 3, and
  [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in point 3: the body of a loop is read again where a
  later round can find more, and `break` and `continue` leave it with what the variables hold;
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md), in point 3, and
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in points 3 and 4: the rules for a list that a later
  round changes give way to it; and [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md), in points 3 and 8:
  the limit that it names is gone

## Context

The resolver follows the texts, the lists of texts and the maps of such lists that a member keeps in its variables, in
the order of its statements. A loop it read once, as if its body ran once or not at all (rule 3 of record
[0090](0090-the-resolver-of-apex-reads-names-in-texts.md)). Three things were lost that way, each without a word of it:

- What a later round reads that a statement further down gave the variable in the round before. In
  `for (...) { log.get(field); field = 'Status__c'; }` the second round reads `Status__c`.
- What a query in a loop reads of a list to which the loop adds after it: the limit that point 3 of record
  [0217](0217-the-resolver-follows-the-lists-of-a-map-of-texts.md) names.
- What a round gives a variable before a `break` or a `continue`. The resolver did not know the two statements, so in
  `if (late) { field = 'Amount__c'; break; } field = 'Status__c';` the first name was gone after the loop.

Two older rules worked around a part of this. An `add` to a key of a map that holds no list yet was done again at the
end of the loop (record 0217), and the variable of a loop through a list, and a list that a call hands on, was also a
text that is not known where a loop around it can change the list (points 3 and 4 of record
[0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md)).

A review of record [0231](0231-a-method-adds-to-a-list-or-a-map-it-is-handed.md) found the third form. All three are
older than that record.

## Decision

1. **A loop is read again.** The body of a loop is read as before, as if it ran once or not at all, and `do` as if it
   ran once. Where the variables then hold more than at the start of the loop, the body is read again, from what they
   held at the start and what the round left, up to four times in all. What a round reads is reported once, however
   often the body is read.

   Where the start of the last of the four rounds still holds more than the one before, a text can also be one that is
   not known, and nothing is known of a list. So a name that reaches a variable through more rounds than are read is
   never lost without a word of it.

2. **What counts as more.** Only a variable whose value the loop uses counts: not one that it only gives a value,
   compares, looks at (`isEmpty`, `size`, `contains`, `String.isBlank` and the like) or adds to.

   - Of a text: a text that it could not be before. One that holds no word, such as a comma that stands before every
     name but the first, names nothing and does not count.
   - Of a text that the loop only adds to, with `+=`, `text = text + part`, or that sum on one way of a condition: a
     word that none of its texts held. Such a text is longer after every round, and the second time that `, Status__c`
     follows itself adds no name.
   - Of a list, or the list of a key of a map: an item that it did not hold. The ways a list can be are one way at the
     start of a later round, those under the same conditions on parameters, with each item once. Which items stand
     together, and how often, changes no name.
   - A list of a key that a round gives the map counts too, and so does a list that a loop both gives another list and
     adds to, also where nothing in the loop reads it: this is what the rule of record 0217 for such an `add` was for,
     which is gone.

3. **A text that a loop builds and does not use.** In
   `if (query == null) query = 'SELECT ' + name; else query += ', ' + name;` the names stand in a query only where a
   round follows one that took the first way. So such a text is read a second time as well. A second round can make more
   texts than the 16 that are followed: six names give 12 texts after one round, and 84 after two. The text then stays
   what the first round made of it, since the second one adds the same names. That holds only where nothing else in the
   loop changes from one round to the next.

4. **`break` and `continue`.** `break` leaves the nearest loop with what the variables hold there, and the code after
   the loop finds that too. `continue` ends the round with it: the last part of a `for` runs after it, and the next
   round starts from it. What a `break` leaves is no start of a later round. Both run the block after `finally` on their
   way, as `return` does, and no `catch` takes them (record 0231). What stands after them in the same block cannot run,
   and is read as what stands after a `return`.

5. **What falls away.** The variable of a loop through a list that is followed holds the items of the list, those of a
   later round among them, and no longer also a text that is not known. The same is true of a list that a call in a loop
   hands on, and of a list that a method copies in a loop from another key of the map. A list that holds no item gives
   the variable no text.

6. **What stays.** A loop does not know how often it runs, and that a later round follows a way of a condition says
   nothing of its first round, so a variable can hold too much, never too little. The variable of a loop that keeps a
   record of custom metadata lets go of its conditions at the end of a round, as records
   [0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md) and 0217 say. A condition of a query in a
   text is still not read (point 5 of record
   [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md)).

   A query text that a loop builds, runs and starts again, with more than a few names that the code writes out, can now
   be more texts than are followed. Then the analysis says that a part of it is not known, beside the names, where it
   named them alone before.

## Consequences

- The test `extraction-apex-loops.test.ts` holds each of the points, and `extraction-apex-texts.test.ts` the functions
  that say what is more. Seven tests of older records changed: six said that a text is not known where the name is known
  now, and one held a name that an exception leaves a loop with, which the code after the loop cannot read.
- 40 deliberate faults were put into the code, one at a time. The tests of Apex fail with 37 of them. The other three
  change no answer: one leaves out a shortcut, one a step that only saves time, and one a reset of the conditions
  between two rounds that no program showed to matter.
- 18,900 random programs with nested loops, conditions, `break`, `continue`, `return`, `try`, lists, maps and texts were
  run, each many times with other choices, and the fields they read were held against what the analysis names. It lost
  none without a word of it. The version before lost a name in about 2 of 100 such programs. In 2,400 of them the answer
  is more exact than before in 203, and in 44 it says now that a part is not known where it was exact before, all of the
  kind that point 6 ends with.
- On the eight public codebases nothing moves: 292,958 lines of components, references and warnings are the same. A
  first form of this change moved two of them, both of the form that point 2 leaves out: a variable that holds a comma
  after the first round.
- A class with large loops takes longer to read: 1,000 records of custom metadata that a loop puts into a map took 106
  ms and take 189 ms, a method that fills a map from them, called in three nested loops, 225 ms and 1.1 seconds, and 40
  conditions in three nested loops, each with two items for a list that the loop reads, 38 ms and 606 ms. The eight
  public codebases take the same time as before.
- The fixture project holds no name that only a later round finds: key v5 does not change.
- Not verified on an org.
