# 0128. The retrieve of the access components asks for the definitions of the flows

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (a correction made after run 43 of "Live org" in work package 6 of the Phase 4 plan, with the
  choices the author made in it, which the maintainer can strike)
- Changed by: [0129](0129-a-flow-without-its-definition-is-a-warning.md), in one point: a flow the retrieve holds
  without its definition is a warning

## Context

Record [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md) built the retrieve of record
[0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md): after the chunks, a snapshot of an org
retrieves every profile, permission set, group and muting permission set again, with every component of the types they
can give access to that the chunks brought, the flows among them, and keeps what comes back of the four types.

Run 43 of "Live org" made that retrieve on the test org (section 11 of [the note of the test
org](../research/phase-4/real-org.md)). All 77 components of the four types came back, and the fixture project was the
same as in the repository, but for the user of the outbound message. One thing moved against run 42, which held the
profile of the fixture project as its chunk let it through: the profile `Billing_Clerk` held 8 entries `flowAccesses`
in run 42, one for each flow of the org, which the comparison explained, and none in run 43. The retrieve of record
0105 in run 39 held every flow too, and gave none of the 45 profiles an entry `flowAccesses`, though it gave each an
entry for every class, application and page of the retrieve, also where the entry gives nothing. The chunks ask for
every type the org lists, the definitions of the flows (`FlowDefinition`) among them, and the two retrieves of the
access components do not. The profile was in the first chunk of run 42, which held the flows and their definitions:
its entries for fields, classes and page layouts name components of that chunk, which the planner fills in the order
of the types `[my reading]`. An issue of the Salesforce command line reports the same: a profile came back with no
entry `flowAccesses` from a retrieve of a flow, and with the entry once the definition of the flow was asked for too
([forcedotcom/cli#2856](https://github.com/forcedotcom/cli/issues/2856)). That the definitions are what Salesforce
writes the entries for is my reading of the runs and the issue `[unverified]`: the issue changed two things at once,
and the documentation of the Metadata API does not say which members make Salesforce write the entry.

The profile of the fixture project gives access to no flow, so run 43 lost no grant of it, and every entry
`flowAccesses` of a profile seen so far gave nothing. A profile of another org that gives access to a flow would lose
that entry where Salesforce leaves it out as it left out these `[unverified]`: the retrieve of record 0126 replaces
the file its chunk held. A permission set is not affected, as it comes back whole also alone (run 39), and the entry
`flowAccesses` of the permission set `Invoice_Manager` came back in run 43.

## Decision

1. **The retrieve of the access components asks for the definition of each flow as well** (`BESIDE_TYPES` of
   `api/org-snapshot.ts`): every component of the type `FlowDefinition` that the snapshot holds, by the name the org
   listed it with, as for the other members of point 1 of record 0126. A definition that the chunks did not bring is
   not asked for. What comes back of the definitions is not kept, as nothing of that retrieve is but the four types.
2. **The definitions are no components the four types give access to.** The progress step `access` and `granted` of
   the note `ACCESS_RETRIEVED` count them apart: the note counts them in `details.definitions` and its message names
   them where there are some.

## Consequences

- A profile of a snapshot of an org taken with this version holds its entries `flowAccesses`, where Salesforce writes
  them as the issue says, and an answer about a flow holds the profiles that give access to it.
- The retrieve holds one more member for each flow of the org. That is a small part of what it holds: the test org
  has 8 flows among 730 members.
- Whether the profile gets its entries `flowAccesses` back was to be shown by the next run of "Live org". Run 44
  showed it after the merge: the retrieve held 8 definitions of flows, the explained differences of the profile held
  the 8 entries again, and nothing else of the files, the components, the cross-check or the descriptions moved
  (section 12 of [the note of the test org](../research/phase-4/real-org.md)). Whether an entry that gives access to a flow comes back is not shown on the
  test org, as the profile of the fixture project gives access to no flow.
- A source that leaves `FlowDefinition` out (`exclude_types`) asks for no definition here either. Its profiles can
  hold no entry for a flow, and no warning says so: the note `ACCESS_RETRIEVED` counts 0 definitions. The same holds
  for a flow whose definition did not come back with its chunk. A warning for it waited for the next run, which was to
  show whether the definitions are what the entries need. Run 44 points to them: the retrieve changed only by the
  definitions, and the entries came back. The warning is not built yet.
