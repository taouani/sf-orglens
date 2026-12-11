# 0178. The settings of a profile are retrieved again with the profiles

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (a fix of step 3 of the faster refresh of record
  [0150](0150-the-refresh-is-made-faster-in-four-steps.md), which the maintainer chose on 9 December 2026, with the
  choices the author made in it, which the maintainer can strike)
- Changes: [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md), in what a snapshot of an org
  retrieves again after the chunks, [0161](0161-a-translation-is-retrieved-again-with-what-it-translates.md), in what
  comes after the translations, [0177](0177-a-refresh-takes-over-the-access-components.md), points 6 and 7, in what a
  refresh that took the four types over asks for and in the event `access`, and
  [0154](0154-a-translation-differs-with-its-chunk.md), point 1, in what the author reads of the settings of a profile

## Context

Run 65 of "Live org" ran the step `refresh` on 11 December 2026 at 21:23 UTC, at `8676242`, which holds record 0177:
a refresh takes over the profiles, permission sets, permission set groups and muting permission sets where nothing that
gives access changed. The second refresh took them over, 77 components, and took 123.5 seconds against 228.5 for the
second whole snapshot. But it failed pass mark 6 of the [plan of the gate](../plans/correctness-gate.md): two
components outside the fixture project differed between the second refresh and the second whole snapshot, one of the
type `ProfilePasswordPolicy` and one of the type `ProfileSessionSetting`, in one path each, which the first and the
second whole snapshot held alike (section 15 of the [note on the test org](../research/gate/test-org.md)). Both were
retrieved by both snapshots. The test org lists one component of each of the two types (run 61).

A component of either type holds settings of one profile: a password policy, or the settings of a session. Neither is
a part of the file of the profile, and neither is a type a refresh takes over. So both snapshots retrieved them in
their chunks. The chunks are planned in the order of the types and the names, and the two types follow `Profile`, so a
chunk of a whole snapshot that holds them holds the profiles too, unless a chunk ends between them. The second refresh
took the profiles over, so its chunks held the two settings without any profile. The log does not show what differed
in the two files, nor of which profile they are `[unverified]`.

Run 45 showed the same two types differ, one component each, between a refresh and a whole snapshot whose chunks were
planned otherwise (record [0133](0133-what-a-refresh-takes-over.md)): there the first chunk of the refresh reached
further into the list of types than that of the whole snapshot. Record 0154 left them out of the types that depend on
their chunk, as the run did not show why they differed. Runs 62 and 65 showed both change between the first snapshot
and the whole snapshot, after the step deployed the profile of the fixture project with another description: what of
the deploy changed them is not known `[unverified]`.

## Decision

**A snapshot of an org asks for every setting of a profile the org lists again, after the translations, in retrieves
of their own with every profile the snapshot holds, and keeps only the settings of what comes back.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The types are `ProfilePasswordPolicy` and `ProfileSessionSetting`** (`PROFILE_SETTING_TYPES` of
   `api/org-snapshot.ts`), as runs 45 and 65 showed them. As the author reads the two runs, the org hands out such a
   setting otherwise from a retrieve that holds no profile `[my reading]`. The author knows of no other type of the
   Metadata API that holds settings of a profile in a file of its own.
2. **With every profile the snapshot holds** once the components of the four types were retrieved again, by the name
   it is asked for with, also one a refresh took over and one whose chunk failed and that the retrieve of the four
   types brought, and with nothing else: a whole snapshot and a refresh then ask for the settings with the same
   components, whatever their chunks held, and it does not matter which profile a setting is of. The profiles of this
   retrieve are not kept: they would hold only the entries of the components of the same retrieve. Where the org lists
   no profile, the settings are not asked for again and not counted. Where it lists one and the snapshot holds none, as
   where every retrieve of a profile failed, they are not asked for again either, since a retrieve of them alone is
   what their chunks were, and the warning of point 4 names them.
3. **As the translations are asked for**: in halves where a retrieve fails, each half with every profile, with the
   note `CHUNK_SPLIT`, and with a count of failures of their own, so that they cannot cost the four types or the
   translations their retrieves.
4. **What comes back of a setting takes the place of what its chunk gave.** One that did not come back keeps what its
   chunk gave, and the new warning `PROFILE_SETTINGS_INCOMPLETE` names it, as `TRANSLATIONS_INCOMPLETE` names a
   translation: its types in `details.types`, the count and the names in `details.count` and `details.components`,
   `details.givenUp`, and what the last retrieve that failed said. Its type has a note in the coverage. The analysis
   reads no setting of a profile, so the warning counts for no impact answer.
5. **The notes.** `ACCESS_RETRIEVED` says in a sentence of its own how many settings were asked for, with how many
   profiles, in how many retrieves, and how many came back, and counts them in `details.settings`,
   `details.settingsHeld` and `details.settingsWhole`. `details.retrieves` counts these retrieves too. The event
   `access` of the progress of a snapshot counts them in `settings`, and is sent also where only the settings are asked
   for, as in a refresh that took the four types over in an org without translations. The command line names them in
   its line of that event.
6. **The steps of "Live org".** The step "read" counts the settings in its line of the retrieve of the access
   components, and the step "refresh" names them in the part of the time of a snapshot that retrieves the access
   components and the translations.
7. **`orglens compare` does not count them apart** as it counts a translation (record 0154). A snapshot taken before
   this record holds them as its chunk gave them, so between such a snapshot and a later one they can differ for that
   alone. A refresh refreshes only a snapshot of the same version of OrgLens (record 0133), so it is not affected.

## Consequences

- Every snapshot of an org that holds a profile and whose org lists a setting of a profile makes one retrieve more, on
  the test org of 45 profiles and 2 settings. How long it takes is not measured `[unverified]`: a profile retrieved with
  no other component holds few entries.
- A refresh that takes the four types over holds the settings as a whole snapshot does, where the org hands them out
  alike to two retrieves of the same components. A run of the step "refresh" shows whether it does, and accepts step 3
  of record 0150 where the second refresh holds what the second whole snapshot holds.
- Records 0126, 0154, 0161 and 0177 get a line that points here.
