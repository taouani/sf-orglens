# 0105. Profiles and permission sets are read whole, by a retrieve of their own

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)

## Context

Access impact (record [0014](0014-access-impact.md)) asks which profiles, permission sets and permission set groups
give access to a component. The documentation of the Metadata API says that a retrieve of a profile or a permission
set holds only the permissions on components of the same retrieve: "For object or field permissions: you must also
retrieve the associated object" ([salesforce-libs.md](../research/phase-0/salesforce-libs.md)). A snapshot of an org
retrieves in chunks, so a profile holds what its chunk let through. Record
[0032](0032-reading-an-org.md) says so with the warning `ACCESS_INCOMPLETE`, and leaves how these files are read to a
decision before access impact is built and before an org and a repository are compared on them.

The question was put to the maintainer as Q4 of the [Phase 4 plan](../plans/phase-4.md), with three options: (a) a
retrieve of its own after the chunks, of every profile, permission set, group and muting permission set with every
component they can give access to, (b) queries of the setup objects that hold permissions (`PermissionSet`,
`ObjectPermissions`, `FieldPermissions`, `SetupEntityAccess` and `PermissionSetGroupComponent`), which are queries of
the data API that the data rules forbid today, (c) every chunk also names every profile and permission set, and
OrgLens merges the parts that come back. The maintainer chose (a) on 1 December 2026, with the recommended answers to
the other nine questions of the plan.

## Decision

1. **After the chunks, a snapshot of an org retrieves every profile, permission set, permission set group and muting
   permission set in a retrieve of its own**, with every component they can give access to: every object the org
   lists, the standard ones named one by one, and every class, page, tab, application, custom permission, flow,
   record type and custom metadata type.
2. **What comes back of the other components is not kept.** The chunks hold them already.
3. **This is the same reading as for a repository** (decision A5, record [0009](0009-one-ingestion-path.md)), and
   needs no new kind of request to the org.
4. **Where the retrieve passes the limits of a retrieve**, 10,000 files, 39 MB zipped or 600 MB unzipped, it is split
   by permission sets, each part with all the other components.
5. **It is measured** on the test org in work package 2 of the plan, and on an org of the maintainer in the test plan
   of the phase. If it is too slow or too large there, (c) or (b) is the way out, and the question comes back to the
   maintainer with the numbers.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 6 of the
plan. The maintainer can strike any of them.

- **The retrieve comes after the chunks and before the cross-check.** What comes back of the four types takes the
  place of what the chunks held. It is journaled as a chunk is, so a snapshot that was interrupted continues it, and
  its time is counted in the summary of the snapshot.
- **A profile and a permission set `grants`** each object they give access to, with its actions in `attrs`, each
  field with read and edit, and each class, page, tab, application, custom permission, record type, flow and custom
  metadata type, with the origin `parser:xml`. An entry that grants nothing, such as a field with read and edit both
  false, is no reference. A group refers to each permission set and muting permission set it holds. A muting
  permission set `grants` what it takes away, with `attrs.muted`. The layouts a profile names per record type are of
  the presentation tier and are read as names only.
- **`MutingPermissionSet` joins the logic tier with its reader**, so a snapshot that misses one is partial, as it is
  for a profile, a permission set and a group today.
- **The user permissions** of a profile or a permission set, such as "View All Data" and "Modify All Data", are kept
  as attributes and not as references, since they name no component. Login hours, ranges of IP addresses and the
  like are not read.
- **A `grants` is a reference as any other** in an impact answer. A profile or a permission set is a result of what
  refers to an object, a field or a class it grants, and the walk goes on to its groups. The golden answers of Phases
  1 to 3 change where key v4 grants what they ask about, and each change is reviewed with the key.
- **The warning `ACCESS_INCOMPLETE` of record 0032 is no longer given where the retrieve came back whole.** The record
  of work package 6 says what a retrieve that came back in part gives, and what a snapshot that an older version took
  says.
- **A repository is read as before**, from its files: its profiles hold what its files hold.

## Consequences

- Access impact can be built on profiles and permission sets that hold every permission, and an org and its
  repository can be compared on these types.
- Every object, class, page and flow of an org is retrieved a second time, and objects are most of an org: 3,983 of
  the 5,010 files of the test org in Phase 0. The time this adds on a large org, against the 60 minutes of a first
  snapshot of record [0037](0037-performance-targets.md), is not known.
- Once the other components alone pass the limits of a retrieve, (a) does not work, and only (c) or (b) does.
- A refresh of a snapshot (record [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md)) retrieves the
  permissions every time, with every object.
- It changes one point of record 0032: the consequence that profiles and permission sets are incomplete in a snapshot
  of an org, and that how they are read is still to be decided.
