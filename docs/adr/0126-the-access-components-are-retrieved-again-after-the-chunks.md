# 0126. The access components are retrieved again after the chunks

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (builds the retrieve of record 0105 in work package 6 of the Phase 4 plan, with the choices the
  author made in it, which the maintainer can strike)
- Changed by: [0128](0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md), in one point: the retrieve
  asks for the definition of each flow as well
- Changed by: [0177](0177-a-refresh-takes-over-the-access-components.md): a refresh takes the four types over from the
  snapshot before where nothing that gives access changed, and does not retrieve them again
- Changed by: [0178](0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md): after the translations,
  every setting of a profile the org lists is retrieved again, with every profile the snapshot holds

## Context

Record [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) holds what the maintainer chose for
question Q4 of the [Phase 4 plan](../plans/phase-4.md): after the chunks, a snapshot of an org retrieves every
profile, permission set, permission set group and muting permission set in a retrieve of their own, with every
component they can give access to, keeps what comes back of the four types, and splits the retrieve by permission sets
where it passes the limits of a retrieve. Record [0125](0125-what-profiles-and-permission-sets-grant.md) built the
readers of the four types. Until now a snapshot of an org held them as their chunks let them through, and said so with
the warning `ACCESS_INCOMPLETE` of record [0032](0032-reading-an-org.md).

Run 39 of "Live org" made this retrieve on the test org (section 3 of
[the note of the test org](../research/phase-4/real-org.md)): 567 members of 12 types ended after 45.5 seconds with 595
files, 6 %, 2 % and 2 % of the three limits of a retrieve, and the five access components of the fixture project came
back whole. A profile retrieved alone came back with none of the entries that give access to a component. That
retrieve held no page layout, which point 2 adds: how many files they add to a large org is not measured.

## Decision

1. **After the chunks and before the active versions of flows are fetched**, a snapshot of an org whose org lists a
   component of the four types retrieves them again (`retrieveAccess` of `api/org-snapshot.ts`). The members are every
   component of the four types the org listed, by the name it listed, and with them every component that the snapshot
   holds of the types that record 0105 names (`CustomObject`, which holds the custom metadata types and the custom
   settings, `ApexClass`, `ApexPage`, `CustomTab`, `CustomApplication`, `CustomPermission`, `Flow` and `RecordType`)
   and of the page layouts (`Layout`): those the org listed, by the name it listed, and those it did not list and that
   came back for the sake of their parts, such as a standard object whose fields or rules the org lists, by the name
   they came back with. A component that the chunks did not bring is not asked for: a component that fails every
   retrieve it is in would make every one of these fail too, and the snapshot holds no entry for it to give.
2. **The page layouts are asked for too.** A profile assigns them (`layoutAssignments`), record 0125 reads the
   assignments, and Salesforce writes an assignment only for a layout of the same retrieve, as it does for the other
   entries. Without them, a profile that its chunk gave layouts would lose them in this retrieve.
3. **What comes back of the four types takes the place of what the chunks held**, file by file, and a component of the
   four types that no chunk brought is in the snapshot now. Where the chunk that failed named only components of the
   four types, and each of them came back here, its `RETRIEVE_FAILED` is removed, so that it no longer makes the
   snapshot partial. What comes back of the other components is not kept, and neither are the remarks of Salesforce
   about them: the chunks said what they had to say about the same components. A component of the four types that
   came back under another name than the org lists it with gets the note a chunk writes for it.
4. **A retrieve that fails is tried again in two halves of the components of the four types, each with all the
   other members**, down to one, with the note `CHUNK_SPLIT`. That is the split of record 0105, made where Salesforce
   says that a retrieve failed, as a chunk is split: Salesforce says how large a retrieve is only once it has failed.
   After `failuresInARow` retrieves in a row that failed, 20 by default, the rest is not asked for: where the other
   members alone pass the limits, every half fails, and record 0105 says that then (a) does not work. A retrieve that
   gives no result after it was started as often as a chunk is, such as one that does not end in 30 minutes, is not
   split: the rest is not asked for at once. Its halves are hardly smaller, as the other members are most of it, and
   each would wait as long.
5. **A component of the four types that the snapshot holds and that did not come back in this retrieve keeps what its
   chunk held**, and the warning `ACCESS_INCOMPLETE` names it, with the types of such components in `details.types`, so
   that an answer counts it where it covers them (record 0125). Where a retrieve failed, the warning says what
   Salesforce said of the last one, and whether the rest was not asked for. It says that such a component may hold
   only a part of its access settings: in a snapshot that was continued, a retrieve of the run before can have brought
   it whole, and which components a run brought is not kept. A snapshot of which every one came back
   has no such warning, and the coverage of the four types no longer has the note that they hold a part of their
   access settings. A snapshot that an earlier version took keeps the warning it has.
6. **The note `ACCESS_RETRIEVED` says what was asked for**: how many components of the four types, with how many
   others, in how many retrieves, how many of those the snapshot holds came back, and how long it took. That is the
   time of the summary of the snapshot that record 0105 asks for, in the table of its issues.
7. **The note is the journal.** It is written last, in one transaction with the warning, and a snapshot that holds it
   does not make the retrieve again. A snapshot that is interrupted before it makes the whole retrieve again when it is
   continued: each retrieve puts the same files in the same places, so nothing is held twice. A job of this retrieve
   is not kept, as no job of a retrieve beside the chunks is (record
   [0062](0062-the-active-version-of-a-flow-is-fetched-by-its-number.md)). This departs from a sentence of the plan,
   which says that the retrieve is journaled as a chunk is: it is journaled as one step, so a continued snapshot makes
   it again from the start, and not from the half where it stopped. Where nothing fails it is one retrieve, so an
   interruption costs at most the retrieves made before it.
8. **The snapshot says it while it works**: the progress step `access`, with the number of components of the four
   types and of the others, comes before the first retrieve, once in each run that makes it, and the command line
   writes a line of it.
9. **A repository is read as before**, from its files.

## Consequences

- An answer of a snapshot of an org taken with this version holds every grant of every profile and permission set
  that came back, and is complete as far as they go.
- Every object, class, page, flow and layout of an org is retrieved a second time. The test org needed 45.5 seconds
  for it in run 39. How long a large org takes is measured in the test plan of the phase, as record 0105 says.
- Where the other members alone pass the limits of a retrieve, the snapshot spends `failuresInARow` retrieves before it
  gives up, and every component of the four types keeps the warning. That is the case record 0105 sends back to the
  maintainer with the numbers. A retrieve that does not end costs as many starts as a chunk, each of 30 minutes at
  most, and then the warning.
- A component that the chunks did not bring has no entry in a profile or a permission set of this retrieve. The
  snapshot is partial for it in any case, where it is of the logic tier.
- The warning `ACCESS_INCOMPLETE` of record 0032 names only the components that did not come back, as record 0105
  expects, and counts for an answer as record 0125 says.
