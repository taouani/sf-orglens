# 0265. What is worked out of a text is kept with the text

- Status: Accepted
- Date: 2027-01-02
- Decisions: none (the second of the six steps that the maintainer chose on 2027-01-01 for a third round of fewer
  warnings, with the choices the author made in building it, which the maintainer can strike)
- Changes: none. No reference and no issue changes

## Context

The resolver of Apex compares the texts that code can put together, piece by piece and condition by condition. What it
worked out of a text, as its key, was kept in maps beside it (`WeakMap`), so that it is worked out once. Since records
[0263](0263-a-class-that-uses-what-it-holds-is-read-for-each-use.md) and
[0264](0264-what-the-code-keeps-or-asks-for-in-another-way-is-read.md) follow more of what code keeps, the texts became
many, and a profile of the slowest public project said where the time went: into the maps themselves, which the garbage
collector of Node.js goes through in each of its rounds, into keys that were put together again for pieces that differ in
nothing but a condition, and into comparing each condition with each other one.

## Decision

1. **A note stands with the object it is about.** What is worked out of a piece, a text or a condition is a private field
   of that object (`notesOn` in `extraction/noted.ts`), not an entry of a map beside it. It goes when the object goes, and
   a copy of the object does not have it. The objects stay what they are to all other code: no field of them shows.
2. **A key has two parts**: what the piece is, and under what it stands. A copy of a piece that differs in its conditions
   takes the first part over.
3. **What is the same is one object.** A step that puts the same condition on many pieces makes the changed piece once,
   and a step that finds texts again, with the last of their parts left out or put together otherwise, makes the pieces
   only for the texts that are left.
4. **Brackets and quotes are counted while a text grows**, from where the last piece ended, and not from its start again.
5. **Nothing of this changes an answer.** The public codebases give the same references and the same issues, each with
   the same details, before and after. A change for speed that moves one is a fault.

## Consequences

- The analysis of the Program Management Module takes about two thirds of the time it took, 48 seconds instead of 76 on
  the machine of the author, one run each. The Nonprofit Success Pack takes a tenth less, and the others take 4 to 14
  percent less.
- `extraction-noted.test.ts` holds what a note is. The tests of the texts are unchanged.
- **What stays.** What a call makes of a query that is built of many conditions, each with several texts, is still
  worked out pair by pair, for each call. Most of what the slowest public project takes is there.
