# 0237. A text that a loop only changes is another one in each round

- Status: Accepted
- Date: 2026-12-23
- Decisions: none (a fault that a review found while record 0235 was built, older than it, which the correctness gate
  (`docs/plans/correctness-gate.md`) corrects because the analysis missed references without a word of it, and the
  choices the author made in correcting it, which the maintainer can strike)
- Changes: [0232](0232-a-loop-is-read-again-with-what-an-earlier-round-left.md), in point 2: what a round makes of a
  text by changing it alone is no longer counted as added to it

## Context

A loop is read again where a round starts with more than the rounds before it found, and a round adds nothing to what an
earlier round added (record 0232). Every assignment that makes a text of the text the variable holds counted as adding
to it, also one that only takes something away. So in `while (name.endsWith('_old')) name = name.removeEnd('_old');` the
second round did not start from what the first one made. The code after the loop read the name as it was and with one
end taken away, and nothing said that there can be more. Of `Status__c_old_old`, the field `Status__c` was not found.

## Decision

1. **What is only changed is given.** Where the text of a variable comes round to it changed, by `trim`, `toLowerCase`,
   `removeEnd`, `String.escapeSingleQuotes` and the like, and nothing is put to it on any way round, each round gives
   the variable another text in its place, and the next round starts from it (`isOnlyChanged` of
   `extraction/apex-resolver.ts`). A way round can go through other variables, as
   `String cut = name.removeEnd('_old'); name = cut;` does, and through both ways of a condition. What is put to the
   text is asked for each name in it: `name = isOld ? name.removeEnd('_old') : other + '_old';` puts an end to `other`
   and nothing to `name`. What the loop writes down of the text elsewhere, as in `log = log + name;`, is on no way
   round.

2. **It ends as every loop does.** The body is read up to four times. Where the text no longer changes, no further round
   is read. Each character counts for that: `Status__c, Name,,` without a comma at its end names nothing new, and yet it
   is another text, which the next round makes one that can stand in a query. Before, a round that brought no new name
   was the last. For what a loop adds to a text it still is. Where the last round still makes another one, the variable
   can also hold a text that is not known, and the analysis says so. That is nearly always so for a text that a call
   gives: how often an end stands there, only the call knows. The method then says that a name is not known, and the
   call names the fields of the first rounds.

3. **What stays.** Where a round changes a text and adds to it, as `query = query.removeEnd(',') + ', ' + name;` or
   `query += name; query = query.trim();`, it counts as added to, as before. Such loops build queries, and each name
   they add is in a text of its own. A name that only several rounds make in that way, as
   `name = name.removeEnd('_old') + '_x';`, is still lost without a word. Variables of one name that a loop declares in
   two of its blocks count as one, so that what is put to one of them counts for the other.

## Consequences

- `extraction-apex-loops.test.ts` holds each of the points.
- 6,000 random loops change three texts, also through each other and beside a text that they are written down in, in a
  member or in a method that a call gives the texts. 7,600 more can also put another text together in the other way of a
  condition. A small interpreter ran each for up to seven rounds. Before, 28 of 1,000 loops of the first kind and 33 of
  1,000 of the second lost a name that a run reads without a word of it. Now none does, and in 24 of all of them the
  analysis says that a name is not known where a run reads one that the code writes. In 175 it names a field that no run
  reads, on a way that the loop never takes.
- The sub-agent that reviewed the change found both forms that it had left out: a condition whose other way puts a text
  together, and a round that takes away only a sign.
- 25 deliberate faults were put into the change one at a time, and the tests catch each.
- The eight public codebases do not move by a line.
- Key v5 does not change: the fixture project holds no such loop. No org was asked.
