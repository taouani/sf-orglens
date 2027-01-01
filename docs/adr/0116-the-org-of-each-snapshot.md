# 0116. The org of each snapshot, and a sandbox that takes the org of its refresh

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the last part of work package 3 of the Phase 4 plan, with the choices the author made in it,
  which the maintainer can strike)
- Changed by: [0262](0262-a-command-that-reads-brings-an-older-database-up-to-date.md), in one point: a command that only reads brings a database of an older schema up to date, and no longer ends with `STORE_OUTDATED`

## Context

Record [0109](0109-a-refreshed-sandbox-keeps-its-source.md) holds the answer of the maintainer to Q10 of the
[Phase 4 plan](../plans/phase-4.md): a source of the kind `sandbox` takes the new org of its sandbox after a refresh
once `org_id` in `orglens.toml` names it, the snapshots of the old org stay, each with its org id, and the org id moves
from the source to each snapshot, which is a migration of the store. Until now the table `source` held the org id,
written by the first snapshot (record [0032](0032-reading-an-org.md)), and `checkSource` in `store/snapshots.ts`
refused any snapshot of another org under the name with `ORG_MISMATCH`. Record 0109 says that the migration gets a
record of its own. This record holds it and the choices made in building the rest.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Migration 16 adds `snapshot.org_id`**: the org id of the org or the sandbox a snapshot was read from, `NULL` for a
   Git source. It fills the column of every snapshot that is there with the org id of its source, since until then a
   source stood for one org. A snapshot of a source that names no org gets `NULL`. The column has no check of its form:
   it holds what the org stated, as `source.org_id` does.
2. **The source keeps an org id too**: the org it stands for now, which the next snapshot is checked against. It is
   the org of its last snapshot, and the first snapshot of a sandbox after its refresh sets it again. Keeping it saves
   a look at the latest snapshot of each source, and `checkSource` stays as it was for an org.
3. **When a sandbox takes another org.** `checkSource` is handed the org the login belongs to and the org that
   `orglens.toml` names (`org_id`). It lets a source of the kind `sandbox` read another org than the one it stands for
   only where `org_id` names the org it reads. Org ids are compared by their first 15 characters, as everywhere in the
   engine (`sameOrg`). The check of the login refuses a login of another org than `org_id` before, so the org a
   sandbox takes is always the one `org_id` names. A source of the kind `org` is refused as before, whatever `org_id`
   says. A sandbox without `org_id` is refused too, and the hint says which line to write: `org_id` is what tells a
   refresh from a login that points at the wrong sandbox.
4. **What a sandbox whose `org_id` still names the old org is told.** Its snapshot is refused by the check of the
   login: with `ORG_MISMATCH` for a linked login or a login with a key, and with `LOGIN_FAILED` where the Salesforce
   CLI holds no login of the old org any more, as after a new login to the refreshed sandbox. The hints of both say,
   for a sandbox, that a refreshed sandbox has a new org id and `org_id` is to be set to it.
5. **An interrupted snapshot of the old org is given up**, not continued with the new org, with an issue
   `SNAPSHOT_GIVEN_UP` that names both orgs. It ends as `failed`, as one given up with `--restart` does. That is a third
   reason to give a snapshot up, beside `--restart` and another version of OrgLens (record
   [0032](0032-reading-an-org.md)). Where several hold, the issue gives this one.
6. **Every new snapshot states its org**: `insertSnapshot` takes the org id as a value that must be given, `null` for
   a Git source, so a later caller cannot leave it out by mistake.
7. **`orglens compare` shows the org of each side**: `orgId` in the JSON of each snapshot, `null` for a Git source,
   and a line below the first where two snapshots of one source are of two orgs. Nothing else of the comparison
   changes: keys hold no org, so the two snapshots are compared as any two are.
8. **Going back.** A sandbox whose `org_id` is set back to an org it read before takes that org again. Nothing tells
   that from a refresh, and the configuration is what names the org.

## Consequences

- The org of a snapshot is read from the snapshot. The refresh of work package 8 (record
  [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md)) reads it to take over files only from a snapshot of
  the same org, as record 0109 says. It is not built yet, so nothing reads the column for that now.
- The schema version is 16. A database of version 15 is migrated when a command writes to it, such as
  `orglens snapshot` or `orglens analyse`. Until then a command that only reads it, such as `compare` or `impact`,
  ends with `STORE_OUTDATED`. An older OrgLens refuses a migrated database as newer, as for every migration.
- Two sandboxes of one source that are not a refresh of each other can be read under one name, if `org_id` is changed
  to the second. That is the cost of choice 3: the configuration is trusted to name the sandbox.
- The refusal `ORG_MISMATCH` of the database still names the org the source stands for, the org of its last snapshot,
  also where a sandbox holds snapshots of more than one org.
- Not built: a command that lists the orgs of the snapshots of a source. `orglens compare --json` shows them for the
  two it compares.
