# 0184. A reading of the Dependency API keeps why it is partial

- Status: Accepted
- Date: 2026-12-13
- Decisions: none (work package 3 of the plan of the correctness gate asks whether the two codebases are read whole,
  and the choices below are the author's, which the maintainer can strike)
- Changes: none

## Context

Pass mark (2) of the [plan of the correctness gate](../plans/correctness-gate.md) asks of the components of Apex
Recipes and Nebula Logger that every pair the Dependency API reports and the analysis lacks is found or named with a
reason. A pair can only be held against the analysis where its row was read. In runs 69, 70 and 71 of "Live org", the
reading of Nebula Logger was `partial`: 9 queries were counted as cut off
([note of work package 3](../research/gate/codebases.md)).

Run 71, at `cbb5105`, printed what the reading keeps of that since record
[0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md): of the types of the rows read, the
classes were the only one not read to its end, with 2,448 rows read; no component was in doubt alone, and no type was
unproven. A type of which no row was read is not named either way. It could not say why
the 9 queries were counted. A reading counts a query in `cutOff` for five reasons
([record 0069](0069-an-answer-below-the-limit-can-be-cut-off.md)): its answer was near the limit with no smaller part to
ask for; it was near the limit and held a row of a component the org did not list; rows it gave did not come again
with its groups of components; another answer showed that it lacks rows; or it was the last rest of the types and near
the limit. Each needs another remedy, from asking in smaller parts to nothing at all, and only the counts are kept.

## Decision

1. Each query that a reading counts in `cutOff`, `failed` or `unproven` is kept, in the order the reading met it, as a
   `DependencyCut` (`sources/dependency-api.ts`): why, what the condition of its query names, the rows its answer gave,
   the number it said it had, the rows in question and the code of a failure. The reasons are `near-limit`,
   `not-listed`, `not-again`, `lacking`, `unproven`, `failed` and `stopped`, one for each kind of place in the reading
   that counts a query. A query is described by the type of the components that refer and of those referred to it names, the
   number of types it leaves out by name, and the number of components it names or leaves out by id (`queryOf`). No id
   is kept.
2. The snapshot keeps them with the reading, as one JSON array in the column `cuts` of
   `snapshot_dependency_reading`, which migration 23 adds. A reading from before has none (`null`), and an array this
   version cannot read is read as none rather than in part.
3. The step of a codebase of "Live org" prints them after what record 0179 keeps, at most 40, in the order the reading
   met them, each with its reason, the types of its condition as the public log takes names of metadata types, and
   numbers (`cutLines` of
   `packages/engine/test/live/deploy-codebase.ts`).
4. Nothing else reads them. No command prints them, and no answer changes. What the next run shows decides what
   changes in the reading, in a record of its own.

## Consequences

- The next run with the choice `codebases` says why each of the 9 queries of Nebula Logger was counted. Where it is an
  answer that another answer shows to lack rows, the rows it lacks were read by that other answer, and the question is
  whether any row was read by none. Where it is an answer near the limit with no smaller part, the reading can ask in
  smaller parts. Neither is assumed here.
- A snapshot of a large org keeps why its reading is partial in the same way, without a name or an id. No command shows
  it yet: the maintainer's org can be read for it with a tool once the reasons of the codebases are known.
- `cutOff`, `failed` and `unproven` and the number of the cuts of each reason agree, and so does `disagreed` with the
  number of `not-again` and `lacking`: `sources-dependency-api-random.test.ts` holds that on every org it makes, also
  for a refresh. `sources-dependency-api.test.ts` holds `queryOf` and the cuts of each reason, at most of the places
  that count one,
  `store-dependencies.test.ts` the column, also an array it cannot read, and `live-codebase.test.ts` the lines.
- The schema of the database is at version 23.
