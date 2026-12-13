# 0177. A refresh takes over the access components where nothing that gives access changed

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (step 3 of the faster refresh of record [0150](0150-the-refresh-is-made-faster-in-four-steps.md),
  which the maintainer chose on 9 December 2026, with the choices the author made in building it, which the maintainer
  can strike)
- Changes: [0133](0133-what-a-refresh-takes-over.md), point 2, where the permissions are retrieved every time,
  [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md), where every snapshot of an org retrieves
  the four types again after the chunks, [0176](0176-the-step-dates-changes-the-permission-sets-and-their-group.md),
  point 4, in what the step "refresh" does, and [0033](0033-the-test-org.md), in what the step "refresh" prints
- Changed by: [0178](0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md), points 6 and 7: a refresh
  that took the four types over asks for the settings of the profiles again too, with the profiles it took over, and the
  event `access` is sent where it does
- Changed by: [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md), point 8: each snapshot of the step "refresh" asks the Dependency API,
  and the cross-check of each refresh is held against that of the whole snapshot after it

## Context

Step 3 of record 0150 reads: "The retrieve of the four types that give access is made only where one of them was
added, removed or changed, or a component they can give access to was added or removed. Otherwise the snapshot before
lends its files, where it holds `ACCESS_RETRIEVED` and no `ACCESS_INCOMPLETE`. The step starts with a measure of
whether the date of a profile or a permission set moves, under the same change of the data rule."

The four types are `Profile`, `PermissionSet`, `PermissionSetGroup` and `MutingPermissionSet`. A snapshot of an org
retrieves them again after the chunks, in a retrieve of their own with every component they can give access to and the
definitions of the flows, since an org hands out a profile with the entries of what else the retrieve asks for (records
0126 and [0128](0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md)). The translations are retrieved
again after them, in retrieves of their own (record
[0161](0161-a-translation-is-retrieved-again-with-what-it-translates.md)).

Run 60 showed the date of the profile to move with a change, and run 63 the dates of the permission set, the muting
permission set and the group, each with both deploys of the step "dates" (sections 10 and 13 of the
[note on the test org](../research/gate/test-org.md)). The test org listed 45 profiles, 8 permission sets, 23 groups and
1 muting permission set in run 63, each with a date. In run 64, the retrieve of the four types and the translations took
108.7 of the 248.1 seconds of the first snapshot, 105.0 of the 277.3 of the refresh and 98.7 of the 196.2 of the whole
snapshot (section 14).

## Decision

**A refresh takes over all the components of the four types, with the files the snapshot before holds of them, and
retrieves none of them again, where each of these holds (`takenOverSince` of `api/refresh.ts`):**

1. The snapshot before holds the note `ACCESS_RETRIEVED` and not the warning `ACCESS_INCOMPLETE`.
2. The org lists each of the four types, each type they can give access to, `FlowDefinition`, `CustomField` and
   `InstalledPackage` as it did for the snapshot before: the listing of each is the same in the coverage of both, and
   none is `failed` or `unlistable`. The snapshot does not leave `InstalledPackage` out (`exclude_types`). An org that
   describes no such type has no installed package.
3. The org lists the same components of the four types, by type and name, each with the id and the date of change it
   listed it with then, and that date is one, not the first instant of 1970. The snapshot before holds each under the
   name the org lists it with, with files of its own, and holds no other component of the four types.
4. The org lists the same components of the other types of point 2, by type, name and id, and each installed package
   with a date, the one it listed it with then.
5. Once its chunks are done, the refresh retrieved the same components of the types they can give access to and of
   `FlowDefinition` as the snapshot before (`retrievedApart`): the retrieve of their own asks for them with what the
   snapshot retrieved of these, so a profile retrieved with other components can hold other entries. Where the org did
   not hand out a class for the snapshot before and does now, or the other way round, the refresh retrieves the four
   types after all, as a whole snapshot does, with the files it took over in the place of a chunk. They are no longer
   taken over, and the note `SNAPSHOT_REFRESHED` says so in the same transaction, so that a refresh that is continued
   retrieves them (`keptLent` of `api/org-snapshot.ts`). The test org lists two objects and two record types that it
   never hands out: both snapshots lack them, so they do not keep a refresh of it from taking the four types over.

**Otherwise it retrieves all of them again, as a whole snapshot does.** The note `SNAPSHOT_REFRESHED` says which it did
(`details.access`) and why it retrieved them (`details.accessWhy` and `details.accessFirst`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **All of them or none.** A group holds permission sets and muting permission sets, and what one of them gives can
   depend on another. A refresh that took over some and retrieved others would put files of two times side by side. On
   an org where one profile changes between two refreshes, all are retrieved again, and nothing of this step is gained.
2. **What they can give access to is watched by its id, not by its date.** An entry names a component by its name, so a
   change of a class or a field does not change an entry for it. A component added, removed, or deleted and made again
   under its name, which gives it a new id, can give a profile an entry or take one away, and the date of the profile
   need not move with it `[unverified]`. The types are those the retrieve of the four types asks for
   (`GRANTED_TYPES` of `api/org-snapshot.ts`), with `CustomField`, since a profile holds an entry for each field of an
   object it holds.
3. **What is not watched** `[unverified]`. Runs 60 and 63 moved the dates of the four types by deploying their own
   files. No run measured whether the date of a profile or a permission set moves where access is given from the other
   side: the field-level security set on the page of a field, the access to a class or a page set on its page, the
   assignment of a page layout, the profiles of an application, or a record of `FieldPermissions`, `ObjectPermissions`
   or `SetupEntityAccess` written through the API. Where it does not move, a refresh takes over the files of the
   snapshot before, which lack that change. A change of a field that Salesforce writes no entry for, such as a field
   made required, may change what a profile holds where neither the date of the profile nor the id of the field moves.
   A standard field or object that a release of Salesforce adds is not listed as a component of `CustomField`, as far as
   the author knows. `--full` takes a whole snapshot. Only a change made by hand in the test org can measure the first
   of these, since the data rules let no tool write a record.
4. **An installed package is watched by its date too.** An upgrade of a package can change what its permission sets
   give. Whether the date of a permission set of a package, or of the package itself, moves with an upgrade is not
   measured `[unverified]`. A component of the four types of an installed package is taken over with the others: where
   the date of the package or of the component moves, all are retrieved again. A package the org lists with no date,
   and a snapshot that leaves the packages out, cannot tell an upgrade, so the four types are retrieved again.
5. **The definitions of flows are watched by name and id**, since a profile came back with an entry of a flow only
   where its retrieve held the definition (record 0128). The warning `FLOW_ACCESS_UNKNOWN` of the snapshot before is
   copied to the refresh.
6. **The translations are still retrieved every time**, in the retrieves of their own: what an org hands out of a
   translation depends on what else is asked for, and no run measured their dates.
7. **The notes.** `SNAPSHOT_REFRESHED` counts the components of the four types among those taken over, and says in a
   sentence that they were taken over, or why they were retrieved again: `access` is `taken-over`, `retrieved`, with
   `accessWhy` `not-retrieved-before`, `not-listed`, `changed`, `added-or-removed` or `retrieved-apart` and
   `accessFirst`, a component (`Type Name`) or a type, or `none`, where the org lists none of them. `accessFirst` is the
   first, by code unit, of what the check that failed found, or, where the snapshot before holds no `ACCESS_RETRIEVED`
   or an `ACCESS_INCOMPLETE`, the first component of the four types the org lists, which says nothing of why. `ACCESS_RETRIEVED` of a
   refresh that took them over says how many came from which snapshot (`takenOverFrom` and `takenOver`) and that each
   holds every access setting it held there, asks for none of them, and makes no `ACCESS_INCOMPLETE`. The progress of a
   snapshot sends no event `access` where nothing is asked for, a refresh that took them over in an org without
   translations, and the note of each of the four types in the coverage says how many were taken over.
8. **A refresh that is continued keeps it.** The take-over is written with the plan of the chunks and the note, as for
   the other types, and the retrieve of the four types reads the note. Where point 5 of the decision does not hold, a
   component of the four types that does not come back keeps the files it took over, and `ACCESS_INCOMPLETE` names it,
   as one that keeps what its chunk gave.
9. **The step "refresh" of "Live org"** takes a second refresh, of the whole snapshot, in which nothing changed in the
   org since, and a second whole snapshot, before it sends the files back, and holds the second refresh against the
   second whole snapshot as it holds the first refresh against the first, with the first whole snapshot in the place
   of the first snapshot. The second refresh must take over the four types, and its time is printed against that of the
   second whole snapshot: pass mark (6) of the [plan of the gate](../plans/correctness-gate.md) asks a refresh in
   which nothing changed to take less time, and a refresh that does not is a warning until the four steps are built.
   The first refresh retrieves the four types again, since the profile changed. The plan asks for a refresh in which a
   permission set changed. The profile is one of the four types, and record 0176, point 4, keeps the permission sets and
   their group out of the step "refresh", so the profile stands for them. A component named first that is not of the
   fixture project is counted by its type, as the rule of record 0033 asks.

## Consequences

- A refresh of an org where none of the four types changed and nothing they can give access to came or went retrieves
  none of them. On the test org that saves less than the about 100 seconds that the four types and the translations
  took together in each snapshot of run 64, since the translations are still retrieved. No run measured the two apart.
  On a large org the share is not known.
- A refresh retrieves them all where one of them changed, which on an org whose profiles change often is most
  refreshes.
- The limits of points 3 and 4 hold until a measure shows otherwise. The first of point 3, access given from the other
  side, is the one an admin meets most often.
- Records 0033, 0126, 0133 and 0176 get a line that points here.
- A run of the step "refresh" accepts this step, as record 0150 asks: the second refresh holds what the second whole
  snapshot holds and takes over the four types.
