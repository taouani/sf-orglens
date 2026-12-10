# removed-members

Numbers from `pnpm run corpora:history`
([`packages/engine/test/corpora/history.ts`](../../../packages/engine/test/corpora/history.ts)), recorded on 10 December
2026 for pass mark (5) of the [plan of the correctness gate](../../plans/correctness-gate.md): none of the 40 verdicts
`refused` of nebula-logger is given where the second commit no longer names the member, and the history of the fixture
still gives exactly its changes and verdicts. The change measured is the second part of the second point of work package
1: a member that a class loses is traced into the second commit (decision record
[0153](../../adr/0153-a-member-a-class-loses-is-traced-into-the-second-commit.md)).

In short:

- **Pass mark (5) is met.** On the last 20 commits of nebula-logger, the answers hold 5,539 verdicts, and all are
  `reached`: none is `refused` and none `unknown` `[history]`. The code before the change gave the 40 `refused` and
  5,499 `reached` of the note of Phase 4 ([public-history.md](../phase-4/public-history.md)), in the same commits
  `[history]`.
- **The history of the fixture gives exactly its changes and verdicts** with key v5: 9 commits and 125 verdicts, of
  which 6 are of the new commit `change-members` `[test]` (`changes-history.test.ts`, `compare-history.test.ts`).
- **Nothing else moved.** The files, the components, the members and the results of the answers are those of the note
  of Phase 4 for both codebases, and apex-recipes still has no verdict `[history]`.

## The verdicts by commit

| Commit | Before: `refused` | Before: `reached` | After: `reached` | What the commit does to the member |
| --- | ---: | ---: | ---: | --- |
| `91518a07ad51` | 1 | 21 | 22 | gives a method other parameters |
| `dba69dc5ad6d` | 4 | 6 | 10 | gives a method other parameters |
| `325a258ca4bf` | 3 | 1,072 | 1,075 | turns a member variable into a property of the same name |
| `55ba832d1d51` | 6 | 2,041 | 2,047 | removes a method and a property and changes their users |
| `f649b84e644c` | 26 | 2,359 | 2,385 | removes methods and changes their users |
| All 20 | 40 | 5,499 | 5,539 | |

All numbers are `[history]`. "Before" is the code of this repository at `62ee7b0`, which judges a removed member as
record [0123](../../adr/0123-the-verdicts-of-the-changes-between-two-commits.md) does. "After" is the code of the pull
request of record 0153. Record 0152, which lies between the two, adds no result here: both give the same 22,917
results. The other 15 commits have no verdict before or after: no member is removed in them, or nothing refers to the
one that is.

The three kinds of the note of Phase 4 are each taken by a point of record 0153 `[my reading]`: a method with other
parameters and a variable turned into a property by "by name" (point 2), and a member whose users the commit changes by
"no more" (point 3). The 40 results were not read again one by one: the note of Phase 4 read them, and the verdicts
moved where it said they are wrong.

## What the reading of the text changed

A first run of the change, without the text that point 3 reads for a variable or a property, gave 147 verdicts `unknown`
in commit `55ba832d1d51`, and 1,900 `reached` `[history]`. The commit removes the property `USER_SESSION_ID` of `Logger`
and changes what read it. Code that reads a variable or a property that a class does not declare leaves no reference
(record [0152](../../adr/0152-a-call-of-a-member-a-class-does-not-declare-is-kept-unresolved.md), Consequences), so the
snapshot of the second commit could not say that the results read it no more, and point 4 gave `unknown` to them and to
what is found through them. With the text read, no file of those results holds the name as a word, and all 2,047 are
`reached`. That first run met the letter of the pass mark, since none of the 40 was `refused`, but an `unknown` stops a
gate on `unknown`, and these results no longer name the property.

## Conditions

One machine, Linux x64, a virtual machine with 4 cores, Node.js v24.22.3, SQLite with the default driver, the codebases
at the commits `fixtures/corpora.toml` pins, from the source of the engine. One run of each codebase with the change,
one more of both after the review of its pull request had made a changed component of another type than Apex judged by
the rules, a call on an abstract class read through the interface it implements, and a `new` with arguments of a class
that declares no constructor kept, which gave the same numbers, and one run of nebula-logger with the code before it. In
the first run with the change, a commit of nebula-logger took 4.5 to 7.2 seconds and 4.6 to 7.1 without it, 105.0 and
103.4 seconds in all `[history]`. The note of Phase 4 has 3.6 to 5.0 and 83.2 in all; I did not look into why the runs
of both versions here took longer, and the times are not part of the pass mark.

## Limits

The same as those of the note of Phase 4: two codebases and 40 commits, along the first parents only, and of the
5,539 verdicts none was read by hand here. Point 4 of record 0153, which gives `unknown` where whether a result still
names the member cannot be told, gave no verdict on these commits once the text was read, so it is held only by the
tests. A whole class removed is still judged by the rules of record 0123 for every changed caller, and no commit of
either codebase removes one.
