# 0145. Own components whose names differ only in case share a retrieve

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)

## Context

Record [0142](0142-names-that-differ-only-in-case-come-back-under-one-name.md) compares without case the names that
components come back under, where a component of a package can be held under its listed name, and plans in turns the
components whose short names are the same once folded. It said that an org cannot hold two components of its own whose
names differ only in case, and gave every component of such a name a turn of its own, the org's own ones last.

On 2026-12-09 a snapshot of the same large org of the maintainer's own choosing, taken with record 0142, showed that an
org can: it lists two Apex test suites of its own whose names differ only in the case of their letters. Record 0142
put them in two turns, so both came back, in two retrieves, and their files were stored under two paths that differ
only in case. The keys of components fold the case (record [0024](0024-component-key-grammar.md)), so the analysis
found two components of one key and refused the second with the error `KEY_COLLISION`, which makes the analysis
incomplete. Before record 0142, the two were asked for in one retrieve, Salesforce handed out one of them, and the
other was not handed out: a snapshot of the org taken before it shows the warning `NOT_RETRIEVED`, as the type is
outside the logic tier.

## Decision

**The org's own components whose names are the same once folded are asked for in one retrieve.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`planChunks` gives a turn of its own only to each component of a package** among those whose short names are the
   same once folded, in the order of their listed names, as record
   [0138](0138-components-that-come-back-under-one-name-are-retrieved-apart.md) says. The org's own ones all share the
   turn after them. Where no package has a component of such a name, they are all in the first turn, with every other
   member. A component is the org's own where its listed name is the name it comes back under, as in record 0138.
2. **Two of the org's own are not held apart.** Salesforce hands out one of them, and the other is not handed out: the
   warning `NOT_RETRIEVED` outside the logic tier, and in it the error, which makes the snapshot partial. That is how it
   was before record 0142, and how it is for an object whose name differs from another only in case (record 0142,
   point 2). Apart, both would come back, and the analysis would refuse one of them.
3. **A component of a package of such a name is still retrieved apart**, before them, and held under its listed name,
   as record 0142 says.
4. **A chunk is never cut between them.** One turn alone does not put two members in one retrieve: the members of a
   turn are in the order of their names by code unit, where `Chip` and `chip` stand far apart, and a chunk ends where
   its weight is full. So the members of a turn of one type whose names are the same once folded, or where one is the
   other behind a prefix and two underscores, are a group (`groupOf` of `sources/chunks.ts`): the group goes into the
   chunk where its first member is, with the weight of all of it, and `splitMembers` keeps it in one half where a
   retrieve fails and is tried in two halves. A group of one turn is two of the org's own, as above, or two that keep
   the name they come back under, such as an object and a copy of it in a package, which record 0142 asks for together
   too (point 2) and which a chunk could part until now as well. The test of a prefix does not know the prefixes of the
   org: a member whose name, behind its first two underscores, is the name of another member of the type is with that
   one, which at worst keeps two members together that could go apart.

## Consequences

- Two components of the org's own whose names differ only in case no longer give `KEY_COLLISION`. That is what the plan
  of a retrieve and the halves of a chunk show in the tests, also with a small weight of a chunk. The mock org of the
  tests lists no two such components: what a retrieve that asks for two components whose names differ only in case gives
  is shown by the test of record 0142 for an object and a copy of it in a package. It is not verified on the large org
  yet: a snapshot of it with this change will show it.
- A group weighs as all its members in one chunk, so a chunk can hold more than its weight only where a group alone
  is heavier than a chunk, as a member that weighs more is one alone. A failed chunk that is one group is not split.
- Which of the two Salesforce hands out is not known, as for an object in record 0142. The snapshot holds that one, and
  an impact answer about the name is about that one.
- Not done: holding both. Their keys are one key, as record 0024 builds keys, and a key that keeps the case would
  change every key of every snapshot.
