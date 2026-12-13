# 0185. Rows the org filters by another type of target

- Status: Accepted
- Date: 2026-12-13
- Decisions: none (work package 3 of the plan of the correctness gate asks whether the two codebases are read whole,
  and the choices below are the author's, which the maintainer can strike)
- Changes: [0069](0069-an-answer-below-the-limit-can-be-cut-off.md)

## Context

In runs 69 to 72 of "Live org", the reading of the Dependency API of the scratch org of Nebula Logger was `partial`,
with 9 queries cut off ([note of work package 3](../research/gate/codebases.md)). Run 72, at `f25eb87`, printed why,
as record [0184](0184-a-reading-of-the-dependency-api-keeps-why-it-is-partial.md) keeps it. All 9 are of the same
kind: a query for the rows from Apex classes to one type of target, taken as whole, that another answer showed to
lack rows of that pair.

| Type of target     | Rows the query gave | Rows it lacks | Classes of the codebase that hold the name of the object |
| ------------------ | ------------------- | ------------- | -------------------------------------------------------- |
| `ApexClass`        | 342, said 342       | 8             | 11 (`ApexClass`)                                         |
| `ApexTrigger`      | 0                   | 6             | 9 (`ApexTrigger`)                                        |
| `CustomPermission` | 0                   | 1             | 1 (`CustomPermission`)                                   |
| `PermissionSet`    | 0                   | 2             | 2 (`PermissionSet`)                                      |
| `Profile`          | 0                   | 14            | 16 (`Profile`)                                           |
| `Role`             | 0                   | 7             | 7 (`UserRole`)                                           |
| `User`             | 0                   | 36            | 37 (`User`)                                              |
| `UserLicense`      | 0                   | 11            | 11 (`UserLicense`)                                       |
| `Queue`            | 0                   | 5             | 8 (`Group`)                                              |

The last column counts the classes of `nebula-logger/core` at the pinned commit whose file holds the name as a word,
also in a comment, which is more than the code that uses the object. Four types agree exactly, and the others come near
`[my reading]`. The 90 rows lacking are also close to the 94 rows that, in every run, have an end that is no component
the org listed. So Salesforce reports a reference from Apex to such an object of the setup with the type `User`, `Role`
and so on, probably with an id of no component the org lists `[my reading]`, and a condition
`RefMetadataComponentType = 'User'` does not give that row, which run 72 shows. What Salesforce filters it by is not
known, and run 72 does not say which answer gave the rows: that the rest of the classes, which leaves `User` out by
name, gives them is what this record expects, not what was seen. For a standard object it writes `StandardEntity`, and refuses a
condition that names that type ([record 0069](0069-an-answer-below-the-limit-can-be-cut-off.md), run 11). Here it
answers, with no row.

A query of the reading is taken as whole where its answer is below half the limit, and then has to hold every row of
the reading its condition asks for, as the condition is written. For these rows, the condition as written is not the
one the org reads. The query is not cut off: the reading gave the rows by other queries, and nothing shows that a row
is missing. But the rows may also be in the reading only because a query near the limit gave them, and then a row of
the same kind that no query gave would go unseen.

## Decision

1. A row that an answer gave although the condition of its query on the type of the target leaves it out, as the row
   writes that type, is a row the org filters by another type than it writes (`notAsWritten` of
   `sources/dependency-api.ts`). Such a condition is `RefMetadataComponentType = 'T'` with another type, or
   `RefMetadataComponentType NOT IN (...)` with the row's type in the list, as the rest of a type writes it. Only a row
   whose type is built as a name counts, as only such a type stands in a condition.
2. Where the reading holds its answers against the rows it read, the query whose condition names the type the row
   writes (`RefMetadataComponentType = 'T'`, alone or with ids) is not held against such a row: it does not give it,
   and a query that leaves that type out does. Every other query is held against it as before: the query for every
   row, and every rest of a type, also one whose list leaves other types out, since the type the org filters the row by
   is in no list a query of the reader writes. A row that no such answer gave is held against every query, as before:
   where only an answer near the limit gave it, the query that names its type still lacks it.
3. The reading counts such rows per type of target, sorted by type. The snapshot keeps the counts as one JSON array in
   the column `not_as_written` of `snapshot_dependency_reading`, which migration 24 adds; a reading from before has none
   (`null`), and an array this version cannot read is read as none.
4. The step of a codebase of "Live org" prints the counts, whole or partial (`notAsWrittenLines` of
   `packages/engine/test/live/deploy-codebase.ts`). No command prints them, and no answer changes.

## Consequences

- Where the next run with the choice `codebases` shows the 90 rows of Nebula Logger among such rows and its reading
  whole, pass mark (2) holds for every row of Nebula Logger the Dependency API gives. Where the rest of the classes did
  not give them, the reading stays partial, and the same 9 queries are counted.
  Run 73, at `8069cc8`, showed the first case: 90 such rows, of the 9 types and in the numbers of the table, and the
  reading whole, with the same numbers of rows and requests as before.
- An org that filters a type of the component that refers by another type than it writes would still be counted as
  cut off. No org has shown that.
- The rows to these objects are not compared: their target is no component the org listed `[my reading]`. The analysis
  reads the same objects in the code of the classes. Whether those references can be held against these rows is open.
- `sources-dependency-api.test.ts` holds the reading against a mock org that filters rows to `User` as a standard
  object: it is whole where the rest gives them, counts the query that names `User` where no such answer gives the row,
  still holds the query for every row against them, and a first rest that leaves only other types out and lacks such a
  row, and counts no row of a type that is not built as a name, which the org filters as a field.
  `sources-dependency-api-random.test.ts` holds that a reading of an org that filters every row by the type it writes
  names none, and, of 60 orgs that cut nothing off unseen and filter the rows of one type of target as a standard
  object, that no reading is whole and lacks a row, and that every row it counts is of that type: 20 of them are whole
  with such rows. `store-dependencies.test.ts` holds the column, and `live-codebase.test.ts` the line.
- SOQL compares a type without case, and the reader compares it as written. That is right as long as the org writes
  each type in one case, as every run so far did.
- The schema of the database is at version 24.
