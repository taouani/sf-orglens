# 0176. The step dates changes the permission sets and their group

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (the measure that step 3 of the faster refresh of record
  [0150](0150-the-refresh-is-made-faster-in-four-steps.md) starts with, which the maintainer chose on 9 December 2026,
  with the choices the author made in building it, which the maintainer can strike)
- Changes: [0174](0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md), point 3, which left the
  permission set, its group and the muting permission set to step 3, and [0033](0033-the-test-org.md), in what the test
  org is sent and what the step "refresh" prints
- Changed by: [0177](0177-a-refresh-takes-over-the-access-components.md), point 9: the step "refresh" takes a second
  refresh, of the whole snapshot, in which nothing changed, and a second whole snapshot, and still sends the 23 without
  the three

## Context

Step 3 of record 0150 reads: "The retrieve of the four types that give access is made only where one of them was
added, removed or changed, or a component they can give access to was added or removed. Otherwise the snapshot before
lends its files, where it holds `ACCESS_RETRIEVED` and no `ACCESS_INCOMPLETE`. The step starts with a measure of
whether the date of a profile or a permission set moves, under the same change of the data rule."

Run 60 measured the profile: its date moved with both deploys of the step "dates" (section 10 of the
[note on the test org](../research/gate/test-org.md)). Record 0174 left the permission set, its group and the muting
permission set out of the step, since a change of a set that a group holds makes Salesforce calculate the group again,
and the step "refresh" sends what the step "dates" changes.

The fixture project holds two permission sets, `Invoice_Manager` and `Invoice_Viewer`, a muting permission set,
`Invoice_No_Create`, and one group, `Billing_Team`, which holds all three. Runs 56 and 62 showed a refresh of the test
org taking longer than the whole snapshot after it, and the log of the step "refresh" says only how long each snapshot
took (section 12 of the note). Pass mark (6) of the [plan](../plans/correctness-gate.md) asks that a refresh in which
nothing changed takes less time than the whole snapshot after it.

## Decision

**The step "dates" changes 26 components: the 23 of record 0174, the permission set `Invoice_Manager`, the muting
permission set `Invoice_No_Create` and the group `Billing_Team`. The step "refresh" sends the 23 without the three
(`REFRESH_CHANGES` of `measure-dates.ts`). Each snapshot of the step "refresh" says how long each part of it took.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **One permission set is enough.** Both permission sets of the project are in the group, so either makes Salesforce
   calculate the group again. The description of `Invoice_Manager` gets ` (changed)` before its full stop, as the
   other descriptions of the step.
2. **The muting permission set gets a changed label.** Its file in the project has no description, and the step adds
   no element. Its label is shown only in Setup.
3. **The three change in one deploy.** The date of the group then cannot tell its own change from a calculation that
   a change of a set it holds starts `[my reading]`. Step 3 retrieves the four types again together where one of them
   changed, so whether the date of each moves with a change of its own is what it needs. A date that does not move is
   brought to the maintainer with the numbers before step 3 is built, as record 0150 says.
4. **The step "refresh" does not send them.** The file of a group holds its `status`, which the project writes as
   `Updated`. A refresh and the whole snapshot after it could hold the group in two states of a calculation
   `[unverified]`. The step would count that as a change of the org, which takes the line of the pass mark away, or,
   where the first and the whole snapshot hold the group alike and only the refresh holds it otherwise, as a fault of
   the refresh, which fails the step. The step "refresh" changes with the second part of step 3, which the plan says
   makes one refresh in which nothing that gives access changed and one in which a permission set changed.
5. **The deploys may meet a calculation.** Whether Salesforce refuses or delays a deploy of a set while the group is
   being calculated is not known `[unverified]`. The step sends the files back whatever became of the first deploy, and
   where that fails it says that the test org may hold the changed files, as before. A deploy is taken back as a whole,
   so the test org then holds all 26 changed, and the step "refresh" sends nothing until the step "deploy" has put them
   back: it finds a change already in its first snapshot. The step does not send the files back a second time. Where a
   run shows the refusal, the step gets a wait before its deploy back.
6. **The parts of the time of a snapshot.** The step "refresh" keeps the time of the first event of each step of the
   progress of a snapshot, but of the listing the last, and prints the time from one to the next: to open the workspace
   and log in, to list the org, to plan the chunks, store the listing and take over files, to retrieve the chunks, to
   retrieve the access components and translations again, to retrieve the active versions of flows, to describe and list
   the objects and end the snapshot, and to analyse and store. A part holds whatever the snapshot does between its two
   events: the part of the access components also reads the flows the snapshot holds. A part that a snapshot does not
   make is not printed, such as the Dependency API, which the step does not ask, or the active versions of flows where
   no flow came back as another version. It prints times only.

## Consequences

- A run of the step "dates" shows whether the dates of the permission set, the muting permission set and the group
  move. Step 3 is built on what it shows.
- The data rule of `CLAUDE.md` says that the step "dates" sends 26 components, and that the step "refresh" sends 23 of
  them.
- The next run of the step "refresh" says which part of a refresh takes its time.
