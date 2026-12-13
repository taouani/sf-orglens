# 0179. A refresh keeps the rows of the Dependency API of what it took over

- Status: Accepted
- Date: 2026-12-12
- Decisions: none (step 4 of the faster refresh of record [0150](0150-the-refresh-is-made-faster-in-four-steps.md),
  which the maintainer chose on 9 December 2026, and issue 79, with the choices the author made in building them,
  which the maintainer can strike; the maintainer chose point 2 on 12 December 2026)
- Changes: [0045](0045-the-cross-check-of-a-snapshot.md) and [0069](0069-an-answer-below-the-limit-can-be-cut-off.md),
  in what the cross-check of a refresh asks the org for and in which types of target a type near the limit asks for by
  name, [0133](0133-what-a-refresh-takes-over.md), in what a refresh takes over,
  [0150](0150-the-refresh-is-made-faster-in-four-steps.md), in which readings step 4 keeps rows of, and
  [0177](0177-a-refresh-takes-over-the-access-components.md) and [0033](0033-the-test-org.md), in what the step
  "refresh" of "Live org" does and prints

## Context

Run 66 of "Live org" accepted step 3 of record 0150 on 11 December 2026 (section 16 of the
[note on the test org](../research/gate/test-org.md)). Step 4 reads: "The cross-check asks the Dependency API only for
the rows of components that changed, and keeps the rows of the others from the snapshot before, where that reading was
`whole` (record 0069). Issue 79 changes the same queries, and the two are done together."

Two things stand in the way of the words as they are.

- **A reading of a large org is seldom `whole` as a whole.** It is `partial` where one query of all its queries is cut
  off, fails, or asks for the rows of a type near the limit per group of components, for more components than one
  query can name (`queriesNotProven`): then nothing shows that a component the org does not list has no row. The
  reading of the large org of record 0150 was `partial`. Kept only from a `whole` reading, a refresh of such an org
  would keep nothing, and step 4 would not make it faster where it is slow.
- **What a reading read whole was not kept.** A reading kept its state, its counts and its rows. Which of its types it
  asked for to the end, and which components an answer put in doubt, was known while it read and then lost.

Issue 79: where the rows of a type are near the limit, the reader asks for them per pair of types, with each type of
target that any row of the reading has shown so far, also one that no component of the type refers to. Each type of
custom metadata an org refers to is a type of target of its own, and adds a query to every type near the limit.

That a component whose date of change did not move keeps its rows of the Dependency API was not measured (record 0150,
"What goes further") `[unverified]`.

## Decision

**A refresh keeps the rows of the Dependency API of each component it took over whose rows the snapshot it refreshes
read whole, and holds them against the answers of the org. Every type is asked for as a whole snapshot asks for it.
Only where the rows of a type are near the limit are they asked for per group of components, of those whose rows are
not kept and of one whose rows are.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What a reading read whole is kept with it**, in the new column `snapshot_dependency_reading.scope` (migration
   22), a JSON object of three sorted lists: `wholeTypes`, the types it asked for to their end with nothing that put the
   type as a whole in doubt; `doubtful`, the components, by the first 15 characters of their ids, of which an answer was
   cut off, failed or disagreed with another; and `unproven`, the types of which a component the org did not list may
   have rows. A type is in doubt where its rows could not be asked for per component, where a part of it or its rest
   failed, or where an answer of its own disagreed with another. A component is in doubt where it alone is near the
   limit, where its group failed, or where it has a row that an answer which asked for it lacks. A reading stored
   before this record, by an earlier build, has no scope (`null`), and counts as whole for every type only where its
   state is `whole`. Every reading stored since has one, and where the org answered no query, its three lists are
   empty.
2. **This goes further than the words of the maintainer**: the rows of a component are kept where its type and the
   component were read whole, also where the reading as a whole is `partial`. A `whole` reading read every type and
   every component whole, so it keeps the rows of all of them. Struck, only a `whole` reading keeps rows. On
   12 December 2026 the maintainer chose to keep the rows type by type, as this point says.
3. **A component the refresh took over keeps its rows where all of this holds** (`keptDependencies` of
   `api/refresh.ts`): its type is of `wholeTypes` and the component is not `doubtful`; every row of its type in the
   reading before is from a component the org listed then with that type, so that the ids the org lists are those the
   API writes and a component the org did not list had no row; and every row of the component is to a standard object
   or to a component the org lists now with the id it listed then, so that no row is to a component that went away or to
   a version of a flow that is no longer the latest. A component without a row is kept with none.
4. **Each type of which rows are kept is asked for as a whole snapshot asks for it**, `MetadataComponentType =
'<type>'`, also where every component of it is kept: a component the org made since it listed them shows there.
   An answer that is neither near the limit nor failed stands for every row of the type, and the rows kept are held
   against it (point 5). There the rows kept spare no query. Where the answer is near the limit or failed, the rows are
   asked for per group of components, as record 0069 asks for those of a type near the limit (`askPerComponent`), of the
   components the org lists whose rows are not kept and of the first one by its id whose rows are kept and that has
   rows. The groups have to give again the rows of that component and the rows of the answer of the type that are of a
   component not kept, or the type is in doubt: an org that does not read the condition on the ids as it is meant, or
   whose rows of that component changed, leaves nothing out unseen. After the groups, one query asks for the rows of
   every component the org does not list, with every id of the type it lists (`MetadataComponentId NOT IN (...)`), and
   where the ids take more than one query, the type is `unproven`. Where no component kept has rows and the answer of
   the type gave no row to hold the groups to, the type is asked for per pair of types, as a whole snapshot asks for a
   type near the limit.
5. **The rows it keeps are one more answer of the reading**, of the components it keeps: they are held against every
   row the reading holds in the end, as every answer taken as whole is (record 0069). A row of such a component that
   another answer gives, such as the first query for every row on a small org, and that they lack, counts the kept rows
   as cut off and disagreeing, makes the reading `partial`, and puts the component in doubt, so that the next refresh
   asks the org for it. The row stays in the reading. Where the org answers no query, nothing is kept, `kept` is `null`
   and the scope names nothing: the reading is `none`, or `partial` with the rows that answers which broke off after a
   page gave, and a refresh of it keeps nothing.
6. **The note `CROSS_CHECK_KEPT`**, of the severity `info`, says how many rows a refresh kept from which snapshot, of
   how many components of which types (`details.keptFrom`, `rows`, `components`, `types`), or why it kept none
   (`details.why`: `not-read`, `not-scoped`, `none-whole` or `not-answered`). A snapshot that refreshes none has no
   such note. `--no-cross-check` keeps nothing, since it asks nothing.
7. **Issue 79.** A type near the limit asks for its rows per pair of types only with the types of target that rows of
   that type have shown. Any other comes with its rest, which shows it for the next round, as before.
8. **The step "refresh" of "Live org"** takes each of its five snapshots with the cross-check. It prints what each
   refresh kept, and holds the cross-check of each refresh against that of the whole snapshot after it: the state, the
   rows of the Dependency API by their two ends, and the pairs each misses. A row or a pair that one of them holds only
   is the refresh's fault, unless it is from a component the org changed between the snapshot the refresh refreshes and
   the whole snapshot, which ends the step with a warning. A component the org did not change is one whose rows a
   refresh can keep, also those to a component that changed, which keeps its id. A state of the two that differs fails
   the step, since the run then shows nothing of the rows: where a query of the org failed, the fault says so, as a run
   again is what helps. A refresh that keeps the rows of no component fails the step. So a run of the step measures
   what record 0150 left unmeasured: whether the rows of a component the org did not change stay as they were. A row of
   a component the refresh kept that the org changes without moving the date of the component shows there as the
   refresh's fault, on the test org also as a `partial` reading of the refresh.

## Consequences

- Where no type is near the limit, as on the test org and the mock org of the tests, a refresh sends as many queries as
  a whole snapshot: the rows kept spare only the groups of a type near the limit, of which a refresh asks for the
  components not kept and one more where a whole snapshot asks for every component. That is where a reading of a large
  org sends most of its queries. How much time it spares there is not measured `[unverified]`.
- A row that the org changes while the component keeps its date is kept as it was, unless an answer of the reading
  gives the new row. Where the type is not near the limit, the answer of the type gives it, and the refresh sees it.
  Near the limit, only the rows of one component kept are asked for again, and the change may go unseen
  `[unverified]`. `--full` reads every row again.
- Pass mark 6 of the [plan of the gate](../plans/correctness-gate.md) asks that the cross-check of a refresh find what
  that of the whole snapshot finds. A run of the step "refresh" with this record accepts step 4 where it does.
- The schema of the store moves to version 22. A store of an earlier version is migrated, and its readings have no
  scope.
- Records 0033, 0045, 0069, 0133, 0150 and 0177 get a line that points here. Issue 79 is closed by the pull request.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
