# 0161. A translation is retrieved again with what it translates

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (the answer of the maintainer of 10 December 2026 to the choice of the point "What a chunk changes"
  of work package 1 of the plan of the correctness gate, with the choices the author made in building it, which the
  maintainer can strike)
- Changed by: [0178](0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md): after the translations,
  the settings of the profiles are retrieved again in retrieves of their own, with the profiles

## Context

Record [0154](0154-a-translation-differs-with-its-chunk.md) counts the translations that differ between two snapshots
apart, in `retrieveDependent` of `orglens compare`, since a retrieve hands out a translation with only the entries of
the components it also asks for, as far as the author knows `[unverified]`. The
[plan of the correctness gate](../plans/correctness-gate.md) asks for the numbers of two snapshots of one org whose
chunks differ, and then a choice: a translation is retrieved with what it translates, as the permissions are, or the
type is left out of the comparison.

Run 49 of "Live org" gave the numbers ([section 2 of the note of the gate](../research/gate/test-org.md)): of three whole
snapshots of the test org, the second with smaller chunks, 52 components differed for the chunks alone, all of them
translations: `CustomFieldTranslation` 49, `CustomObjectTranslation` 2 and `Translations` 1, of which 49 were held by
one side only `[run 49]`. On 10 December 2026 the maintainer chose to retrieve a translation with what it translates,
in the retrieve of the access components (records
[0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md) and
[0128](0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md)). The author asks for the translations in
retrieves of their own right after it instead, so that they cannot cost the profiles and permission sets their
retrieve (point 1): the maintainer can strike that. Step 1 of the faster refresh of record
[0150](0150-the-refresh-is-made-faster-in-four-steps.md), which plans the chunks by the sizes of the components in the
snapshot before, waits for it.

## Decision

**After the chunks and the retrieve of the access components, a snapshot of an org retrieves every translation the org
lists again, in retrieves of their own, with what it translates, and keeps what comes back in the place of what its
chunk gave.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The translations are the types of `RETRIEVE_DEPENDENT_TYPES` that are no part of another**: `CustomObjectTranslation`,
   `GlobalValueSetTranslation`, `StandardValueSetTranslation` and `Translations`, each component of them that the org
   lists. The translation of a field comes as a part of the translation of its object. They are asked for after the
   profiles, permission sets, groups and muting permission sets of record 0126, in retrieves of their own, with every
   component the snapshot holds of `TRANSLATED_TYPES`, what a translation can translate: `CustomApplication`,
   `CustomLabel`, `CustomObject`, `CustomPageWebLink`, `CustomTab`, `Flow`, `GlobalValueSet`, `Layout`, `QuickAction`,
   `RecordType`, `ReportType`, `Scontrol`, `StandardValueSet` and `Workflow`, whose tasks the translation of an object
   names, and with the definition of each flow, as the retrieve of the access components (record 0128). A field, a
   validation rule, a field set and a link of an object come with the object. A retrieve that fails is tried in two
   halves of the translations, each with all the others, down to one, with the note `CHUNK_SPLIT`, and the retrieves
   are given up as those of the access components are, with a count of failures of their own: so the translations
   cannot cost the four types their retrieve, which an impact answer depends on. The retrieve of the access components
   asks for what it asked for before. Where the org lists no translation, nothing more is asked for.
2. **What comes back of a translation takes the place of what its chunk gave.** The translation of an object holds a
   file of each field it translates in its folder: a file that its chunk gave and that the retrieve did not give is
   taken out of the snapshot, and the snapshot no longer holds the translation of that field. A translation of one
   component, named `Name-language`, is kept only where that component came back in the same retrieve, under a name
   the snapshot holds it by, or the snapshot holds none of that name. Any translation is kept only where nothing of the
   retrieve that the Salesforce library could not read, or that belongs to no component, is of it: a problem of the
   translation or of the translation of one of its fields, one of its files, or a path through its folder or a file
   named after it. Otherwise it may lack the entries of that component or of its fields, and it keeps what its chunk
   gave, with its fields. A failure of a chunk that named only
   components of the four types and translations, each of which the snapshot holds now, is removed, as record 0126
   does for the four types. Nothing else of the retrieve is kept.
3. **A translation that did not come back so keeps what its chunk gave**, and the warning `TRANSLATIONS_INCOMPLETE`
   names it, with its type in `details.types`, the count, the names and, where a retrieve failed, what Salesforce said,
   as `ACCESS_INCOMPLETE` does. Its type has the note "May hold only the entries of what its chunk asked for.", and the
   translation of a field too where the warning names a translation of an object. The warning counts for no impact
   answer: the analysis reads no translation.
4. **The note `ACCESS_RETRIEVED` counts the translations**: how many the org listed (`details.translations`), how many
   the snapshot holds (`details.translationsHeld`) and how many of those came back (`details.translationsWhole`), and
   says it in its message. `details.granted` counts what is asked for with the four types and with the translations,
   each component once, and `details.retrieves` both kinds of retrieve. The step `access` of the progress of a snapshot
   counts the translations (`translations`), and the command line says so. The step "read" of "Live org" prints the
   three numbers.
5. **`retrieveDependent` of `orglens compare` counts only the types of which a side may hold a translation as its chunk
   gave it**: every type for a snapshot of an org that holds a translation and whose note `ACCESS_RETRIEVED` does not
   count the translations, as an earlier version wrote it, or that has no such note, and for one of this version the
   types `TRANSLATIONS_INCOMPLETE` names, or every type where the warning names none, with the translation of a field where it names that of an object. It is empty
   where each side is a repository or a snapshot of an org that retrieved every translation again. This changes point 2
   of record 0154. A difference of a translation between two snapshots of this version that is not counted is one of
   the org, or of what this record does not ask for.
6. **The step `chunks` of "Live org" warns of every type of which a component differs for the chunks alone where the
   comparison does not count it**, translations included: since this record, a translation that differs between the
   chunks of two snapshots of this version is not explained.

## Consequences

- Not verified `[unverified]`: that a retrieve with these types hands out every entry of a translation. A translation of
  a language can also name a bot, a prompt and other components that this record does not ask for: their entries can
  still depend on the chunks. The step `chunks` of "Live org" shows it: where no translation differs for the chunks
  alone, step 1 of the faster refresh of record 0150 follows.
- Not verified: whether a `StandardValueSetTranslation` depends on its value set. The test org listed such translations
  and no standard value set in run 48 `[run 48]`, so the retrieve asks for none, and run 49 showed none that differed
  `[run 49]`.
- A snapshot of an org makes more retrieves after the chunks: those of the translations, with what they translate. How
  long they take on a large org is not measured. A retrieve of the translations that fails costs them alone.
- A snapshot taken with an earlier version keeps what its chunks gave of its translations, and a comparison with it
  counts the translations that differ as before.
- `org-snapshot.test.ts` holds the retrieves on a mock org that hands out a translation with the entries of what its
  retrieve asks for: the translations come back whole in a retrieve after that of the access components, also where
  the org lists no access component and where the retrieve of the access components was given up; the file of a field
  that the chunk gave and the retrieve did not give is taken out with the translation of the field; a translation that
  does not come back keeps what its chunk gave and is named; the retrieve of the translations is split on its own; and
  the translation of an object keeps what its chunk gave where the object does not come back with it or a file beside
  it cannot be read, and comes back as it is where the snapshot holds no such object. `compare.test.ts` holds
  `retrieveDependent` for each kind of side and for warnings of one type, of the translation of an object and of no
  type, `store-snapshots.test.ts` the files below a folder, and `live-chunks.test.ts` the step `chunks`.
