# 0109. A refreshed sandbox keeps its source, and each snapshot keeps its org id

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)

## Context

Record [0032](0032-reading-an-org.md) says that the name of a source stands for one org: the first snapshot stores
the id of the org that answered with the source, and a later snapshot is refused with `ORG_MISMATCH` when another org
answers. A sandbox gets a new org id when it is refreshed, so a source of the kind `sandbox` is refused after every
refresh. Record 0032 leaves open whether a sandbox source follows its sandbox across a refresh, as a decision about
what its snapshots are compared as, and the overall plan leaves it to the phase that compares.

The question was put to the maintainer as Q10 of the [Phase 4 plan](../plans/phase-4.md), with two options: (a) a
source of the kind `sandbox` takes the new org once `org_id` in `orglens.toml` names it, and each snapshot keeps its
org id, (b) a refreshed sandbox is declared as a new source, and nothing is built. The maintainer chose (a) on 1
December 2026, with the recommended answers to the other nine questions of the plan.

## Decision

1. **A source of the kind `sandbox` takes the new org once `org_id` in `orglens.toml` names it.**
2. **The snapshots of the old org stay, each with its org id**, so a comparison across the refresh works, since keys
   do not hold the org.
3. **The org id moves from the source to each snapshot**, which is a migration of the store.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 3 of the
plan. The maintainer can strike any of them.

- **Only a sandbox follows its org.** A source of the kind `org` keeps the org of its first snapshot, since a
  production org keeps its id.
- **Without a change of `org_id`, a refreshed sandbox is still refused with `ORG_MISMATCH`**, and the hint says that
  `org_id` names the org a source takes. A sandbox source that declares no `org_id` keeps the org of its last
  snapshot, so its refresh is refused until `org_id` names the new org.
- **A refresh of a snapshot** (record [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md)) **never takes
  over files from a snapshot of another org.** The first snapshot after a refresh of the sandbox is whole.
- **The migration gets a record of its own** in work package 3, with the choices made in building it.

## Consequences

- After a refresh of a sandbox, one line of `orglens.toml` changes and the source goes on. Its history holds the
  snapshots of both orgs.
- A comparison across the refresh compares two orgs under one name of a source, the old snapshot and the new.
- It changes one point of record 0032, that the name of a source stands for one org, for a sandbox whose `org_id` is
  changed, and answers the open question of that record about a refreshed sandbox. It changes one point of record
  [0028](0028-configuration-files.md): the `org_id` of a sandbox source may change, and the source keeps its
  snapshots.
