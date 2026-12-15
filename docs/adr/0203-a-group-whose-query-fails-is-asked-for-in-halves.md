# 0203. A group whose query fails is asked for in halves

- Status: Accepted
- Date: 2026-12-15
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0192](0192-a-type-whose-query-fails-is-asked-for-per-group-of-components.md), in point 3: the first group
  that fails no longer ends the asking, a group that fails is asked for in halves, down to one component, and a known
  row of a component whose group was answered has to come again also where another group failed

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. In its second snapshot the query for every row of the type `ApexPage`
failed with `UNKNOWN_EXCEPTION`, and record
[0192](0192-a-type-whose-query-fails-is-asked-for-per-group-of-components.md) asks for such a type per group of the
components the org listed. In the third snapshot, taken with that record, the query of the first group of pages failed
as well, with the same code. Record 0192 takes a first group that fails as the org refusing the way of asking: it
counted one query as failed, put the type in doubt and asked for no other group. The reading again held no row from a
page, and the cross-check compared no pair from one.

In the first snapshot of the same org, the query of the pages was answered. Nothing in the answers says why the org
fails it now. One component whose rows the org cannot give would make it fail every query that names that component,
the query of the type and that of its group alike, and leave every other group answered; an org that refuses the way of
asking fails every group. The reading cannot tell the two apart from the first group alone. A group near the limit is
already asked for in two halves, down to one component (record
[0069](0069-an-answer-below-the-limit-can-be-cut-off.md)).

## Decision

**A group of components whose query fails is asked for in two halves, down to one component, as a group near the limit
is. A component whose query fails alone counts as one failed query, and its rows, not those of its type, are in doubt.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **After a group is answered, a group that fails is halved at once.** The org answers groups of the part, so the way
   of asking works, and the halves find the component the org fails on. Its query counts as failed, with a cut
   `failed` of one component, and the component is in `doubtful` of the scope of the reading (record
   [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md)). The type stays of
   `wholeTypes` where nothing else puts it in doubt, so that a refresh can keep the rows of the other components.
2. **Before a group is answered, the group after the first that fails is asked, and then the halves, level by level.**
   The group after the first one that fails shows whether the org answers a group of the part where the components it
   fails on lie together, since components the org made at one time can have ids next to each other. Then the halves
   of each group that failed are asked, after those of the groups that failed before it, so that a half is asked only
   once every larger half failed. A component whose query fails alone then is counted once a group is answered. One or
   two components that make the org fail are stepped around before a fifth query fails: where the group after the
   first holds neither, it is answered second; where each of the two holds one, a half of the first holds neither; and
   where only one group is asked for, it and its halves fail at most, and of the halves of one of them, one holds
   neither.
3. **After five groups that fail with none answered, the part is given up** (`failedAtStart`), and so where no group is
   left. The org then refuses the way of asking, or more components make it fail than the halves step around: one query
   counts as failed, that of the first group, and the type is in doubt, as record 0192 did after the first group.
4. **A query that runs out of time is not halved.** The queries on the way down to a component that takes the org too
   long would run out of time in a row, and after three in a row the reading stops (`timeoutsInARow`), with every type
   after it unread. Such a group counts as failed as a whole where a group was answered, and gives the part up where
   none was, as record 0192 did. Halves are asked only where the org answered with a refusal, such as
   `UNKNOWN_EXCEPTION` or `QUERY_TIMEOUT`, which does not count towards the timeouts in a row.
5. **After eight components of a part that failed alone, a group that fails is counted as failed as a whole**
   (`failedAlone`), with all its components in doubt, and not halved further. Components that already wait to be asked
   alone are still asked. A component found by halves costs up to two requests per halving, and each request counts
   against the daily limit of the org and the limit of the reading (`requestsInAll`).
6. **The rows known to be of the part are held against the groups, but those of a component whose group failed or was
   cut off.** Before, one group of the part that failed or was cut off near the limit exempted every row known to be of
   the part, so that a group that left out such a row of another component was taken as whole. Now a row of a component
   whose last group was answered has to come again, or the type is in doubt, as record 0192 says.
7. **Nothing else changes.** The query that failed is not asked again, a group that failed is not asked again once its
   halves are, and the query for the components the org did not list comes as before.

## Consequences

- The next snapshot of the org of work package 5 asks for the halves of the first group of its pages. Whether one or
  two pages make the org fail, and whether the other pages are answered, is not verified: the next snapshot shows it.
  Where more pages of the first group make it fail, the pages are in doubt as in the third snapshot.
- A type the org refuses as a whole and in groups costs up to four requests more than under record 0192, and one whose
  groups run out of time costs as before. A component the org fails on costs up to two requests per halving, and after
  eight of a part no group that fails is halved further.
- A reading can count more than one failed query for a type: one for each component that failed alone and each group
  counted as a whole. `CROSS_CHECK_PARTIAL` says so, as for any failed query.
- `sources-dependency-api.test.ts` holds a group whose first half fails: the second half is asked first, then each
  page of the first half alone, and only the page the org fails on is in doubt; a group that fails after one was
  answered is halved at once; a page in each half of the first group is found; three pages of the first group are
  found once the group after it is answered; after `failedAlone` pages a group that fails counts as a whole; an org
  that fails every group is given up after five queries, with one counted as failed, and so where no group is left;
  `failedAtStart` 1 gives a part up as record 0192 did; a group that runs out of time is not halved, and the reading
  goes on; and a known row that a group leaves out puts the pages in doubt also where a page of them failed alone.
