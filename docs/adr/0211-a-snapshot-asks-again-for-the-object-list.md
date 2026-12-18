# 0211. A snapshot of an org asks once more for the list of its objects after the descriptions

- Status: Accepted
- Date: 2026-12-18
- Decisions: none (the rule of work package 5 of the correctness gate, `docs/plans/correctness-gate.md`, that a fault
  that misses a dependency is corrected in the gate, with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md), in points 1, 3 and 4: where the org
  gave no list, it is asked once more after the descriptions, and the number of requests counts both;
  [0207](0207-a-snapshot-describes-the-objects-its-flows-read.md), in points 2 and 5: where the list comes only after
  the descriptions, the objects the flows read are described then, in a second part of the same reading

## Context

A refresh of the org of work package 5 could not reach the org for the list of its objects: the one request for it got
no connection three times in a row (`UND_ERR_CONNECT_TIMEOUT`), and every description the snapshot asked for right
after it was answered. Without the list, record 0207 asks for no object the flows read, so the four pairs from flows
to an object of a package that the descriptions of such objects had moved to `polymorphic` were errors again. And no
reader took an object that only the list names: the analysis held more `unresolved` references of Apex and of flows
than that of the snapshot before, which held the list. A failure of half a minute cost the analysis what it knows of
the objects of Salesforce that the snapshot holds no file of.

## Decision

**Where the org gave no list before the descriptions, a snapshot asks for it once more after them, and where it then
gives one, asks the org to describe the objects the flows read that the list names** (record
[0207](0207-a-snapshot-describes-the-objects-its-flows-read.md)), in a second part of the same reading
(`describeWhatFlowsRead` of `api/org-snapshot.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Once more, after the descriptions.** The descriptions of a large org take minutes, so the second request comes
   long after a network or a proxy failed for a moment `[my reading]`. More repetitions of the first request, one
   after the other, would only wait longer. A list that fails both times leaves the warning `OBJECT_LIST_NOT_READ`,
   and the snapshot goes on, as before.
2. **After any failure**: a request that got no answer after its repetitions, a refusal, a session the org does not
   accept and an answer that is no list. One more request, with its repetitions where no answer comes, costs as many
   of the requests a day the org allows.
3. **One reading of the descriptions.** The second part asks only for the objects the flows read that the first did
   not ask for, with the same limits. The reading keeps the time the first part started and the time the second ended,
   counts the objects and the requests of both, and the warning `DESCRIPTIONS_PARTIAL` names the objects of both in
   the order they were asked for. The step `describing` counts on from the first part, with the new total, and the
   text of `orglens snapshot` says in a line of its own that the org gave the list when it was asked again and how
   many objects its flows read are described too. The JSON keeps its shape.
4. **The list counts the requests of both readings**, in `requests` and in `details.requests` of its warning, and
   keeps the times of the second and, where both failed, the code of the second. The time of the list is that of the
   reading that gave it or failed last.
5. **A snapshot that is interrupted after the first part is continued as before**: it asks for the list and the
   descriptions again from the start, since it had not ended, and the reading of the list that is continued counts
   only its own requests, as record 0168 says of a reading that replaces an earlier one.

## Consequences

- A snapshot whose org fails for a moment to give the list before the descriptions holds the list, the descriptions of
  the objects its flows read and an analysis that reads them, as one where nothing failed.
- Where the org gives no list, a snapshot sends one more request, with its repetitions, also where it fails again,
  such as for a user who may not ask for it.
- The step "read" of "Live org" prints the requests of the list, which are as they were where the org gives it at the
  first request, as the test org has done so far. Where it does not, the count holds both readings.
- `org-descriptions.test.ts` holds a snapshot of the mock org that cannot be reached for the list three times and
  gives it the fourth, with a flow that reads three objects without a file: the order of the requests, the counts of
  the reading, of the list and of the warning, where each part leaves an object out, and the steps of the progress.
  It holds one where the flows read no such object, which describes nothing more, and one where the org refuses both
  requests. A snapshot interrupted after the first part is held by the test that continues a snapshot whose reading
  and list an earlier run left, since the second part writes nothing before it ends. `descriptions.test.ts` of the
  command line holds the line of the progress.

## Not done

- Whether the org of work package 5 gives the list at the second request is not known until a snapshot of it runs into
  such a failure again.
- A snapshot that ended without the list gets none later: `orglens analyse` does not ask the org. A new snapshot asks.
