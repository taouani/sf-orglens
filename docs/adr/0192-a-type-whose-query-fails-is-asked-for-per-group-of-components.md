# 0192. A type whose query fails is asked for per group of components

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0069](0069-an-answer-below-the-limit-can-be-cut-off.md), in one point: the query for a type that fails,
  where no pair of types could split it, is asked for per group of the components the org listed

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Two snapshots of it were taken with the reading of the Dependency API of
record [0069](0069-an-answer-below-the-limit-can-be-cut-off.md) and the cuts of record
[0184](0184-a-reading-of-the-dependency-api-keeps-why-it-is-partial.md). In the first, the rows from Visualforce pages
came. In the second, the query for every row of the type `ApexPage` failed with `UNKNOWN_EXCEPTION`, and the reading
held no row from a page at all. The cuts of the reading say so: one query counted as failed, of the type `ApexPage`,
with no type of target. The pairs the cross-check compares from pages fell away, and with them every warning and every
count of what a page names that is not read.

The reading asks for a type whose query failed in the same parts as one near the limit: per pair of types, with the
types of target that rows of the type have shown, and then the rest. A type of which no row is known shows no type of
target, so no pair was asked for, the rest was the query that had failed, and the reading counted it as failed and
went on. The reading asks for the rows of a type per group of its components only where a part is near the limit, or
where the org refuses the list of types of a rest. Whether the org failed the query because it took too long on its
side or for another reason, its code does not say. A group of components asks the org for fewer rows than the whole
type.

## Decision

**Where the query for a type failed and no pair of types split it, and the org listed components of the type with an
id, the rows of the type are asked for per group of those components, as the rows of a part near the limit are.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only where nothing else could be asked.** A type whose query failed and whose rows show types of target is asked
   for per pair of types as before. The groups come where the rest that would follow is the query that failed: no row
   of the type is known, or the org refused by name every type of target its rows show.
2. **Only where the org listed components of the type with an id**, the ids the reading is given for its groups. A
   standard object is listed by its name, and the query of `StandardEntity` that an org refuses with
   `INVALID_TYPE_FOR_OPERATION` counts as failed as before, with no group asked.
3. **The groups are read as every other reading per component** (`askPerComponent`): groups of `idsPerQuery`
   components, a group near the limit split in two, the first group that fails ending the asking with one query
   counted as failed, and one more query for the components the org did not list where the ids fit into it. Where they
   do not, the reading counts the type as not proven: nothing shows that a page the org did not list has no rows. The
   query that failed is then no cut of its own, as the query of a rest whose list of types the org refused is none: the
   groups stand for it.
4. **Nothing is asked twice.** The query that failed is not asked again. An org that failed it once for its size can
   fail it again, and a second try costs a request of the daily limit of the org with no more to show for it.

## Consequences

- The next snapshot of the org of work package 5 asks for the rows of its pages per group of pages. With more pages
  than one query names by id, the reading counts the type as not proven, and it was partial already. Whether the org
  answers the groups is not verified: the next snapshot shows it.
- A reading costs one request for each group of the components of such a type, and one more where the ids fit into
  one query. A type the org refuses as a whole and in groups costs one request more than before.
- `sources-dependency-api.test.ts` holds a type whose query fails with no row known: the groups give every row, and
  the reading is whole where the ids fit into one query; with more groups it is not proven; where the groups fail too,
  one query counts as failed; without ids the query that failed counts as before.
