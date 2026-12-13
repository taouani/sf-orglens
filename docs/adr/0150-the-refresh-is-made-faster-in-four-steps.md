# 0150. The refresh is made faster in four steps

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (an answer of the maintainer to the plan of the correctness gate)
- Changed by: [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md), point 2, in step 4: a refresh keeps the rows of a component
  where the reading before read its type and the component whole, also where that reading as a whole is `partial`

## Context

Record [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md) builds a refresh that retrieves the
permissions with every object every time, and record [0133](0133-what-a-refresh-takes-over.md) takes over only classes
and Lightning web components. On the test org a refresh is not faster than a whole snapshot. On 8 December 2026 the
maintainer refreshed a snapshot of a large org of the maintainer's own choosing in which nothing had changed, as the
maintainer said, and the refresh took nearly as long as the whole snapshot before it: it took over a small share of
what the org lists, retrieved everything else again, and cross-checked, described and analysed the whole snapshot. The
maintainer said that a faster refresh waits for the plan of the gate.

The question was put to the maintainer as Q6 of the [plan of the correctness gate](../plans/correctness-gate.md), with
three options: (a) no, the refresh is measured and a whole snapshot becomes the default, (b) yes, in four steps, each
proven on the test org before the next, and (c) a whole snapshot as the default now, without measuring. The maintainer
chose (b) on 9 December 2026, with the recommended answers to the other six questions of the plan.

## Decision

The refresh is made faster in four steps, each proven on the test org before the next:

1. **The chunks are planned by the sizes of the components in the snapshot before**, so that fewer and fuller
   retrieves ask for what is not taken over, and a whole snapshot plans its chunks the same way. This step comes after
   work package 1 makes what an org hands out of a translation independent of the chunks, or it is dropped.
2. **More types are taken over**: each type whose date of change the test org shows to move. That measure changes
   components of the new types in the test org, so the data rule of `CLAUDE.md` that holds `measure-dates.ts` to five
   components changes, with a record. Objects stay out, since the date of an object does not follow its parts and a
   standard object has none.
3. **The retrieve of the four types that give access is made only where one of them was added, removed or changed, or
   a component they can give access to was added or removed.** Otherwise the snapshot before lends its files, where it
   holds `ACCESS_RETRIEVED` and no `ACCESS_INCOMPLETE`. The step starts with a measure of whether the date of a
   profile or a permission set moves, under the same change of the data rule.
4. **The cross-check asks the Dependency API only for the rows of components that changed**, and keeps the rows of the
   others from the snapshot before, where that reading was `whole` (record
   [0069](0069-an-answer-below-the-limit-can-be-cut-off.md)). Issue 79 changes the same queries, and the two are
   done together.

Each step says in a note what it took over.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 1 and pass
mark (6) of the plan. The maintainer can strike any of them.

- **One pull request per step, in their order.** Each is accepted where a refresh of the test org, made by
  `refresh-org.ts` around the changes of `measure-dates.ts`, holds what a whole snapshot holds, and a note records the
  time of each step on the test org.
- **Each step that changes record 0133 or a data rule gets a record of its own.**
- **Steps (2) to (4) trust the org a little more each.** That a component the org did not change keeps its rows of the
  Dependency API is not verified `[unverified]`, nor that the date of a profile moves `[unverified]`. A step whose
  measure shows otherwise is brought to the maintainer with the numbers before it is built.

## Consequences

- A refresh of an org in which little changed retrieves and cross-checks less. The analysis still runs over
  the whole snapshot.
- The target of 5 minutes of record [0037](0037-performance-targets.md) is measured on the test org and on the org of
  the maintainer, and stays a target until a measure meets it.
- Records 0106 and 0133 get a line that points here.
