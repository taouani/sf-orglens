# 0179. A refresh keeps the rows of the Dependency API of what it took over

- Status: Accepted
- Date: 2026-12-12
- Decisions: none (step 4 of the faster refresh of record [0150](0150-the-refresh-is-made-faster-in-four-steps.md),
  which the maintainer chose on 9 December 2026, and issue 79, with the choices the author made in building them,
  which the maintainer can strike)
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
read whole, and asks the org for the rows of the other components of such a type by their ids. Every other type is
asked for as a whole snapshot asks for it.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What a reading read whole is kept with it**, in the new column `snapshot_dependency_reading.scope` (migration
   22), a JSON object of three sorted lists: `wholeTypes`, the types it asked for to their end with nothing that put the
   type as a whole in doubt; `doubtful`, the components, by the first 15 characters of their ids, of which an answer was
   cut off, failed or disagreed with another; and `unproven`, the types of which a component the org did not list may
   have rows. A type is in doubt where its rows could not be asked for per component, where a part of it or its rest
   failed, or where an answer of its own disagreed with another. A component is in doubt where it alone is near the
   limit, where its group failed, or where it has a row that an answer which asked for it lacks. A reading stored
   before this record has no scope (`null`), and counts as whole for every type only where its state is `whole`.
2. **This goes further than the words of the maintainer**: the rows of a component are kept where its type and the
   component were read whole, also where the reading as a whole is `partial`. A `whole` reading read every type and
   every component whole, so it keeps the rows of all of them. Struck, only a `whole` reading keeps rows.
3. **A component the refresh took over keeps its rows where all of this holds** (`keptDependencies` of
   `api/refresh.ts`): its type is of `wholeTypes` and the component is not `doubtful`; every row of its type in the
   reading before is from a component the org listed then with that type, so that the ids the org lists are those the
   API writes and a component the org did not list had no row; and every row of the component is to a standard object
   or to a component the org lists now with the id it listed then, so that no row is to a component that went away or to
   a version of a flow that is no longer the latest. A component without a row is kept with none.
4. **The other components of such a type that the org lists are asked for by their ids**,
   `MetadataComponentType = '<type>' AND MetadataComponentId IN (...)`, in groups of `idsPerQuery`, a group near the
   limit in two halves down to one component, which is then cut off and in doubt. Where they take more than one query,
   the type is asked for first, as a whole snapshot asks for it, and an answer that is neither near the limit nor failed
   stands for the type. A type whose components the refresh keeps all costs no query. A component of such a type that
   the org does not list is not asked for, and a type `unproven` before stays `unproven`.
5. **The rows it keeps are one more answer of the reading**, of the components it keeps: they are held against every
   row the reading holds in the end, as every answer taken as whole is (record 0069). A row of such a component that
   another answer gives, such as the first query for every row on a small org, and that they lack, counts the kept rows
   as cut off and disagreeing, makes the reading `partial`, and puts the component in doubt, so that the next refresh
   asks the org for it. The row stays in the reading. Where the org answers no query, nothing is kept, and the reading
   is `none` as before.
6. **The note `CROSS_CHECK_KEPT`**, of the severity `info`, says how many rows a refresh kept from which snapshot, of
   how many components of which types (`details.keptFrom`, `rows`, `components`, `types`), or why it kept none
   (`details.why`: `not-read`, `not-scoped`, `none-whole` or `not-answered`). A snapshot that refreshes none has no
   such note. `--no-cross-check` keeps nothing, since it asks nothing.
7. **Issue 79.** A type near the limit asks for its rows per pair of types only with the types of target that rows of
   that type have shown. Any other comes with its rest, which shows it for the next round, as before.
8. **The step "refresh" of "Live org"** takes each of its five snapshots with the cross-check. It prints what each
   refresh kept, and holds the cross-check of each refresh against that of the whole snapshot after it: the state, the
   rows of the Dependency API by their two ends, and the pairs each misses. A row or a pair that one of them holds only
   is the refresh's fault, unless an end of it is a component the org changed between the snapshot the refresh refreshes
   and the whole snapshot, which ends the step with a warning. A refresh that keeps no row fails the step. So a run of
   the step measures what record 0150 left unmeasured: whether the rows of a component the org did not change stay as
   they were. A row of a component the refresh kept that the org changes without moving the date of the component shows
   there as the refresh's fault, on the test org also as a `partial` reading of the refresh.

## Consequences

- A refresh of an org in which little changed asks the org for fewer rows: on the mock org of the tests, the second
  refresh of the step "refresh" sends 14 queries where the whole snapshot sends 23. On a large org, a type near the
  limit whose components were taken over is no longer asked for per group of components, which was the most queries of
  a reading. How much time it spares on the test org and on a large org is not measured `[unverified]`.
- A row that the org changes while the component keeps its date is kept as it was, unless another answer of the
  reading gives the new row. On a small org the first query gives every row, and the refresh sees it. On a large org it
  may not `[unverified]`. `--full` reads every row again.
- Pass mark 6 of the [plan of the gate](../plans/correctness-gate.md) asks that the cross-check of a refresh find what
  that of the whole snapshot finds. A run of the step "refresh" with this record accepts step 4 where it does.
- The schema of the store moves to version 22. A store of an earlier version is migrated, and its readings have no
  scope.
- Records 0033, 0045, 0069, 0133, 0150 and 0177 get a line that points here. Issue 79 is closed by the pull request.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
