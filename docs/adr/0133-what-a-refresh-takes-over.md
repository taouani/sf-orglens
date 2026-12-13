# 0133. What a refresh takes over

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (part A of work package 8 of the Phase 4 plan, which builds the refresh of record
  [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md), with the choices the author made in it, which the
  maintainer can strike)
- Changed by: [0150](0150-the-refresh-is-made-faster-in-four-steps.md), whose steps take over more, each in the pull
  request that builds it
- Changed by: [0165](0165-the-chunks-are-planned-by-the-sizes-of-the-snapshot-before.md), in the section "What run 45
  changed": a refresh plans the chunks of what it does not take over, by the sizes of the snapshot before, since a
  translation is retrieved again with what it translates
- Changed by: [0175](0175-a-refresh-takes-over-the-types-whose-dates-moved-in-run-60.md), point 2: a refresh takes over
  15 types, those whose date moved in run 60 and that a retrieve asks for by their own name
- Changed by: [0177](0177-a-refresh-takes-over-the-access-components.md), point 2: a refresh takes over the profiles,
  permission sets, their groups and the muting permission sets where nothing that gives access changed
- Changed by: [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md): a refresh keeps the rows of the Dependency API of the components it took over
  whose rows the snapshot before read whole

## Context

Record 0106 holds the answer of the maintainer to Q5 of the [Phase 4 plan](../plans/phase-4.md): a snapshot of an org
with a snapshot before it retrieves what is new, has another date of change or did not come back, and takes over the
files of the snapshot before for every other component. The types whose date the test org does not show to move are
retrieved every time, and so are the permissions with every object. `--full` takes a whole snapshot, and the analysis
runs over the whole new snapshot.

Run 39 of "Live org" measured the dates (section 4 of the [note on the test org](../research/phase-4/real-org.md)). The
dates of a class, of a field of a custom and of a standard object, of a validation rule and of a Lightning web
component moved with a change, also with a change of one file of the bundle. The date of the custom object did not move
with its field and its rule, and the org gives a standard object no date. No other type was measured. About half of
what the test org lists has no date, or the first instant of 1970, which is none.

A part, such as a field or a validation rule, comes with its object in a retrieve and is not named in one (record
[0049](0049-a-part-by-its-own-name.md)). The listing of a snapshot is kept in its journal
(`inventory_item`), with the id and the date of each component, and the store keeps each content once
(`store/blobs.ts`).

## Decision

1. **The snapshot before** is the latest snapshot of the source that ended, complete or partial. A snapshot that was
   given up is passed over. A snapshot refreshes it only where both were read from the same org, by the same version of
   OrgLens and with the same version of the Metadata API (`snapshotBefore` of `api/refresh.ts`). Otherwise the snapshot
   is whole, and the note `SNAPSHOT_NOT_REFRESHED` says why, with `details.reason` `org`, `engine` or `api`. Another
   org is a sandbox after its refresh (record [0109](0109-a-refreshed-sandbox-keeps-its-source.md)), another version
   of OrgLens may read a file otherwise, and another version of the API can give another file.
2. **Only the types of `DATED_TYPES` are taken over: `ApexClass` and `LightningComponentBundle`.** Run 39 showed their
   dates to move with a change. A field and a validation rule moved too, but each comes with its object, which is
   retrieved every time: a custom object, whose date does not move with its parts, and a standard object, which has no
   date. Taking over a field would not spare its object a retrieve. Every type that was not measured, `ApexTrigger`
   among them, is retrieved every time, and so are the permissions, as record
   [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md) reads them.
3. **A component is taken over** where all of these hold (`unchangedSince` of `api/refresh.ts`):
   - the snapshot before listed it under the same name, retrieved it, and it came back under that name;
   - the org lists it now with the id and the date of change it listed it with then, and the date is one, not the
     first instant of 1970;
   - neither listing puts it in a managed package installed in the org (`ofInstalledPackage` of `store/packages.ts`):
     the test org has none, so no date of one was seen to move;
   - the Salesforce library resolves files of it in the snapshot before, and those are the files taken over.

   Everything else the org lists is retrieved, as in a whole snapshot: a new component, one with a new id or another
   date, one without a date, and one that did not come back then. What does not come back again is an issue, as in a
   whole snapshot. A component the org no longer lists is not in the new snapshot.

4. **The take-over is written before the first retrieve**, in the transaction that plans the chunks: the files of the
   snapshot before, by their blobs (`takeOverFiles` of `store/snapshots.ts`), the rows of the journal as retrieved and
   taken over (`markTakenOver` of `store/journal.ts`), the coverage, and the note `SNAPSHOT_REFRESHED`, which names the
   snapshot and counts per type what was taken over. The chunks are planned as for a whole snapshot, of everything the
   org lists, and lose afterwards what is taken over: a chunk that holds nothing else is not retrieved (changed after
   run 45, see below). A snapshot that is continued keeps its take-over, and the retrieve of the access components
   asks for a class that was taken over as for one that was retrieved.
5. **The store keeps it** (migration 18): `snapshot.refreshed_from`, the snapshot refreshed, or `NULL`, and
   `inventory_item.taken_over`, 1 for a row whose files were taken over. A snapshot taken before this version has
   neither. `refreshed_from` is set to `NULL` when the snapshot it names is deleted.
6. **`orglens snapshot --full`** takes a whole snapshot of an org and writes neither note. An interrupted snapshot
   that refreshes another is not continued with it: it is given up, with the note `SNAPSHOT_GIVEN_UP`, and a whole one
   is taken. For a Git source it changes nothing.
7. **What the command says.** The JSON of a snapshot has `coverage.snapshot.refreshedFrom` and `takenOver`. The line of
   progress that plans the chunks says which snapshot is refreshed and how much was taken over. The note of each type of
   the coverage says how many of its components were taken over.
8. **The date is trusted.** A class whose date does not move with a change, if the org has one, keeps the files of the
   snapshot before in every refresh until a snapshot with `--full`. The author knows of no such case.

## Consequences

- A refresh of an org that changed little retrieves the objects, the permissions and every type without a measured
  date, and spares only the classes and the Lightning web components. In the test org that is the 34 classes and a few
  Lightning web components of the 1,796 components it lists (sections 3 and 4 of the note), so a refresh of it is not
  much shorter than a whole snapshot. The
  target of 5 minutes of record [0037](0037-performance-targets.md) stays open, as record
  0106 says. Part B of the work package measured a refresh of the test org in run 45: it took 294.5 seconds, and a
  whole snapshot right after it 204.4 (below). In run 46 the refresh took 217.1 seconds and the whole snapshot 198.1.
- A type joins `DATED_TYPES` only with a measure of the test org that shows its date to move, in the pull request that
  adds it, with a test.
- The analysis, the cross-check, the descriptions and the versions of flows run over the whole new snapshot, as
  before. A taken-over component keeps the id the org lists it with, so the cross-check matches its rows as before.
- A snapshot that refreshes another holds what a whole snapshot of the org holds at that time, as far as the dates are
  right, with one exception: where the retrieve of the access components fails, a profile or a permission set is kept
  as its chunk brought it (record 0126), and a chunk gives access only to what it holds. The classes taken over are in
  no chunk, so such a profile names fewer classes in a refresh than in a whole snapshot. `ACCESS_INCOMPLETE` names it
  in both. The tests hold a refresh of the mock org after scripted changes against a whole snapshot (pass mark 4,
  `org-snapshot-refresh.test.ts`): the same files, components, references, counts and status, and a comparison of the
  two that finds nothing.

## What run 45 changed

Run 45 of "Live org" refreshed a snapshot of the test org on 3 December 2026, after the five changes of the step
"dates" (section 13 of the [note on the test org](../research/phase-4/real-org.md)). The refresh took over 30
components, 29 classes and 1 Lightning web component, held each of the five changes, and its analysis found as many
components and references as that of a whole snapshot taken right after it: 5,315 and 32,439. But 4 components outside
the fixture project differed between the two, of the types `CustomObjectTranslation`, `Translations`,
`ProfilePasswordPolicy` and `ProfileSessionSetting`, which the org had not changed in what they mean: the snapshot
before the changes and the whole one held three of their files alike, and the fourth with other bytes only. The chunks
of the refresh were planned of what it did not take over, so, as the author reads it, its first chunk took in
components that a whole snapshot retrieves with the second. The log does not show the members of a chunk. As far as
the author knows, a retrieve hands out the translations only of the components it also asks for `[unverified]`, and
the author reads the four as files whose content can depend on what else their retrieve asks for, which the run does
not show for the settings of a profile.

So the chunks of a refresh are now those of a whole snapshot, less what is taken over, and a chunk that holds only
what is taken over is not retrieved. No translation and no setting of a profile names a class or a Lightning web
component, as far as the author knows `[unverified]`, so each chunk of a refresh hands out what the chunk of a whole
snapshot hands out, but for a profile in a chunk with a class that is taken over, which the retrieve of the access
components replaces (record [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md)). A test with
chunks of a small weight holds the retrieves of a refresh against those of a whole snapshot. The next run of the step
shows whether the four components are then the same.

The same can hold between any two snapshots whose chunks differ, such as an org and its sandbox, where one holds more
than the other: a translation can differ for that alone. The analysis reads no translation, so no impact answer is
changed by it, but a comparison can list such a component as changed. A profile, which is of the logic tier, depends on
what else its retrieve asks for as well (record [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md)).
The retrieve of the access components replaces it, and only where that retrieve fails is it kept as its chunk gave it,
as the consequences above say.

## What run 46 showed

Run 46 of "Live org" ran the step "refresh" again on 3 December 2026, with the chunks of this record (section 14 of the
note). The refresh took over the same 30 components, held each of the five changes, and held what the whole snapshot
held: 5,174 files, 5,315 components and 32,439 references, and none of the 4 components of run 45 differed. One file
differed, of a component of the type `CleanDataService` outside the fixture project, which the org handed out otherwise
in the snapshot before the changes and in the whole snapshot as well, in run 45 and in run 46, though nothing deployed
it. The author reads it as a file that the org hands out with other bytes from one retrieve to the next, not as one
the refresh holds wrongly, and pass mark 4 as met. The report of Phase 4 asks the maintainer whether that one file
leaves the mark met.
