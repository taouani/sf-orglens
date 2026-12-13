# 0106. A snapshot of an org can refresh the one before

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)
- Changed by: [0150](0150-the-refresh-is-made-faster-in-four-steps.md), which makes the refresh faster in four steps at the gate, each in the pull request that builds it
- Changed by: [0174](0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md), whose step "dates" changes one component of each type of the fixture project that a refresh could take over, where it changed five

## Context

Record [0037](0037-performance-targets.md) sets a target of 5 minutes for an incremental refresh of an org of 100,000
components. Nothing of a refresh is built: every snapshot of an org retrieves every component. The listing of an org
gives each component a date of change, which a snapshot keeps with the id of the component (`store/journal.ts`). The
Phase 0 note on the Salesforce libraries calls it the only portable signal of change for an org without source
tracking, and says that its reliability per type is not verified.

Record [0033](0033-the-test-org.md) and the data rules of `CLAUDE.md` allow two deploys to the test org, both by a
tool of the tests: the fixture project as a whole, and in a step of its own one flow of it as a draft. Nothing in the
test org changes otherwise, so it cannot show which dates move with a change.

The question was put to the maintainer as Q5 of the [Phase 4 plan](../plans/phase-4.md), with three options: (a) a
refresh now, with a deploy of changed files to the test org that shows which dates move, (b) as (a) without the
deploy, trusting the dates for every type where the documentation does not say otherwise, (c) no refresh before the
correctness gate. The maintainer chose (a) on 1 December 2026, with the recommended answers to the other nine
questions of the plan.

## Decision

1. **`orglens snapshot <source>` of an org with a snapshot before it**, complete or partial, lists the org, retrieves
   each component that is new, has another date of change or did not come back before, and takes over the files of
   the snapshot before for every other component.
2. **The types whose date the test org shows not to move are retrieved every time.**
3. **The permissions are retrieved every time, with every object**, as record
   [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) reads them. A refresh of the permissions that
   retrieves less is not built in this phase.
4. **`--full` takes a whole snapshot.**
5. **The analysis runs over the whole new snapshot**, as before.
6. **The tool of the tests deploys five files of the fixture project changed** to the test org, lists the org, and
   deploys them back as they are. That changes the rule of what is deployed by one more step, as the draft of a flow
   did in Phase 2.
7. **The cost of the permissions is measured, and the target of 5 minutes at the size of record 0037 stays open.**

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work packages 2 and 8
of the plan. The maintainer can strike any of them.

- **A snapshot refreshes only a snapshot of the same version of OrgLens.** After an upgrade the next snapshot is
  whole, since a newer version may read a file differently.
- **A component is retrieved where the org lists it with a new id**, another date of change, or where it did not come
  back in the snapshot before. A component that is no longer listed is gone. What does not come back again stays an
  issue, as in a whole snapshot.
- **Standard objects are retrieved every time.** The author expects that their dates do not follow their fields
  `[unverified]`.
- **Taking over a file costs nothing in the store**, which keeps each content once (`store/blobs.ts`).
- **The snapshot names the snapshot it refreshed and how many components it took over.** That is a migration of the
  store, with a record of its own in work package 8.
- **On the test org the whole of it runs in one run of the read step**, since the step removes its workspace when it
  ends: a snapshot, the deploy of the five changed files, a refresh, a whole snapshot, and the deploy of the files
  back as the repository holds them. If a run stops in between, the next deploy of the fixture project puts its
  files back. A flow among the five files would keep a version for each deploy, so work package 2 says which five
  files it changes and why.
- **The data rules of `CLAUDE.md` and record 0033 change** in the pull request of the step that deploys the changed
  files, not before.

## Consequences

- A snapshot of an org that changed little retrieves less, but never less than the permissions and every object. The
  5 minutes of the target are out of reach where the objects alone take longer, and a cheaper refresh of the
  permissions is a question for the plan of the correctness gate, with the numbers.
- A refresh that trusts a date that does not move misses a change, and a missed change is a missed dependency. Only
  the types the test org shows are trusted, `--full` is always there, and the test plan compares a refresh of an org
  of the maintainer with a whole snapshot.
- The test org is changed for the time of one step and put back. Its history of deployments shows both deploys.
