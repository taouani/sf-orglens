# 0128. The retrieve of the access components asks for the definitions of the flows

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (a correction made after run 43 of "Live org" in work package 6 of the Phase 4 plan, with the
  choices the author made in it, which the maintainer can strike)

## Context

Record [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md) built the retrieve of record
[0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md): after the chunks, a snapshot of an org retrieves
every profile, permission set, group and muting permission set again, with every component of the types they can give
access to that the chunks brought, the flows among them, and keeps what comes back of the four types.

Run 43 of "Live org" made that retrieve on the test org (section 11 of
[the note of the test org](../research/phase-4/real-org.md)). All 77 components of the four types came back, and the
fixture project was the same as in the repository. One thing moved against run 42, which held the profile of the
fixture project as its chunk let it through: the profile `Billing_Clerk` held 8 entries `flowAccesses` in run 42, one
for each flow of the org, which the comparison explained, and none in run 43. The retrieve of record 0105 in run 39
held the flows too and gave the same profile no such entry either. The chunks ask for every type the org lists, the
definitions of the flows (`FlowDefinition`) among them, and the two retrieves of the access components do not. An
issue of the Salesforce command line reports the same: a profile came back with no entry `flowAccesses` from a
retrieve of a flow, and with the entry once the definition of the flow was asked for too
([forcedotcom/cli#2856](https://github.com/forcedotcom/cli/issues/2856)). That the definitions are what Salesforce
writes the entries for is my reading of the two runs and the issue `[unverified]`: the issue changed two things at
once, the logs do not say which chunk held the profile, and the documentation of the Metadata API does not say which
members make Salesforce write the entry.

The profile of the fixture project gives access to no flow, so run 43 lost no grant of it. A profile of another org
that does would lose it: the retrieve of record 0126 replaces the file its chunk held. A permission set is not
affected, as it comes back whole also alone (run 39), and the entry `flowAccesses` of the permission set
`Invoice_Manager` came back in run 43.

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
- Whether the profile gets its entries `flowAccesses` back is shown by the next run of "Live org": the explained
  differences of the profile hold the 8 entries again where it does. Whether an entry that gives access to a flow
  comes back is not shown on the test org, as the profile of the fixture project gives access to no flow.
