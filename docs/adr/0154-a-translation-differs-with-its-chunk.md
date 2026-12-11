# 0154. A translation differs with its chunk

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (the third point of work package 1 of the plan of the correctness gate, with the choices the author
  made in it, which the maintainer can strike)
- Changed by: [0161](0161-a-translation-is-retrieved-again-with-what-it-translates.md), in point 2:
  `retrieveDependent` counts only where a side may hold a translation as its chunk gave it, since a snapshot of an org
  retrieves every translation again with what it translates
- Changed by: [0178](0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md), in point 1: as the author
  reads runs 45 and 65, the settings of a profile depend on whether their retrieve holds the profiles, and are retrieved
  again with them

## Context

A snapshot of an org asks for its components in chunks (record [0032](0032-reading-an-org.md)). Run 45
of "Live org" refreshed a snapshot of the test org, and 4 components outside the fixture project differed between the
refresh and a whole snapshot taken right after it, which the org had not changed in what they mean: a translation of an
object (`CustomObjectTranslation`), the translations of a language (`Translations`) and two settings of the profiles
(section 13 of the [note on the test org](../research/phase-4/real-org.md)). The chunks of the refresh were planned of
what it did not take over, so they held other components than those of the whole snapshot. Record
[0133](0133-what-a-refresh-takes-over.md) made a refresh plan the chunks of a whole snapshot, and in run 46 the 4 were
the same. As far as the author knows, a retrieve hands out of a translation only the entries of the components it also
asks for `[unverified]`, and run 45 is what shows it of these two types.

Record 0133 says that the same can hold between any two snapshots whose chunks differ, such as an org and its sandbox,
where one holds more than the other. The point "What a chunk changes" of work package 1 of the
[plan of the gate](../plans/correctness-gate.md) asks that the comparison says so of a difference in such a type, with
a warning that names it, and the documentation too. Where the test org or the org of the maintainer then shows such a
difference between snapshots of one org, the plan brings a choice to the maintainer with the numbers: a translation is
retrieved with the components it translates, as the permissions are, or the type is left out of the comparison.

## Decision

**A comparison counts the translations that differ apart where a side is a snapshot of an org, and says that such a
difference may be none.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The types are `RETRIEVE_DEPENDENT_TYPES` of `sources/chunks.ts`**: `CustomObjectTranslation` and `Translations`,
   which run 45 showed, and `CustomFieldTranslation`, `GlobalValueSetTranslation` and `StandardValueSetTranslation`,
   which are translations too, and are in the list by their kind, which no run showed. The two settings of the
   profiles of run 45, `ProfilePasswordPolicy` and `ProfileSessionSetting`, are not in it: one of the 4 components came
   back with other bytes from two snapshots that were planned alike, and the run does not show that the settings of a
   profile depend on what else their retrieve asks for. A profile, which depends on it, is retrieved again with every
   component it can give access to (records [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) and
   [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md)).
2. **`retrieveDependent` of the report of `orglens compare`** holds each such type of which components differ, with how
   many, sorted by type, where a side is a snapshot of an org or a sandbox. It is empty between two repositories, which
   hold what their files hold. A component counts where it is changed. An added or a removed `CustomObjectTranslation`,
   `Translations`, `GlobalValueSetTranslation` or `StandardValueSetTranslation` does not count: the org lists them, and
   one it listed and did not hand out is set apart as not read, so a chunk does not make one come or go `[my reading]`.
   A `CustomFieldTranslation` is not listed: the Salesforce library keeps it as a part of the translation of its object,
   with a file of its own. Where a chunk asks for the translation of an object without the field, the org hands out no
   entry of the field `[unverified]`, so the part comes or goes, and nothing sets it apart. Such a type is in
   `RETRIEVE_DEPENDENT_PARTS`, and a component of it counts also where it is added or removed.
3. **The text says it in a line after the table of the types**: how many components that differ are translations, of
   which type, and that, as far as is known, an org hands out a translation with only the entries of what else its
   retrieve asks for, so that a snapshot of an org can hold one otherwise for its chunks alone. The component stays
   changed, added or removed, and is listed as any other: which of its entries differ for that reason, the comparison
   cannot tell.
4. **Neither `complete` nor the exit code changes.** Such a difference is no gap of what the comparison holds, but a
   difference that may be none. The analysis reads no translation, so no impact answer depends on one, and
   `orglens impact --base --head` compares two snapshots of a repository, which have no such line.
5. **The output changes, so the schema of the output and `docs/cli.md` change with it**, with a changeset. A key added
   to the JSON is a change of the contract of `--json`, which the version of the next pre-release says.

## Consequences

- A person who compares an org with its sandbox, or with a repository, sees that a translation that differs may differ
  for the chunks alone, and can look at its entries before taking it for a change of the org.
- No measure stands behind more than run 45 yet. The plan of the gate asks for the numbers before the choice between
  retrieving a translation with what it translates and leaving the type out of the comparison: two snapshots of one
  org whose chunks differ, of the test org by "Live org" and of the org of the maintainer, show how many translations
  differ for the chunks alone. Until that choice, step 1 of the faster refresh of record
  [0150](0150-the-refresh-is-made-faster-in-four-steps.md), which plans the chunks by the sizes of the components in
  the snapshot before, waits, since it moves the chunks between two snapshots of one org.
- A translation of a type that is not in the list, such as one Salesforce adds, is compared as any other component and
  is not counted apart. A test holds the two lists as this record names them, and the types the schema of the output
  allows against the list.
