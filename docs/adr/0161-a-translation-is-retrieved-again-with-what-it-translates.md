# 0161. A translation is retrieved again with what it translates

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (the answer of the maintainer of 10 December 2026 to the choice of the point "What a chunk changes"
  of work package 1 of the plan of the correctness gate, with the choices the author made in building it, which the
  maintainer can strike)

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
in the retrieve of the access components (records [0126](0126-the-access-components-are-retrieved-again-after-the-chunks.md)
and [0128](0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md)), which already asks for every object, page
layout, application, tab and definition of a flow the snapshot holds. Step 1 of the faster refresh of record
[0150](0150-the-refresh-is-made-faster-in-four-steps.md), which plans the chunks by the sizes of the components in the
snapshot before, waits for it.

## Decision

**After the chunks, a snapshot of an org retrieves every translation the org lists again, in the retrieve of the access
components, with what it translates, and keeps what comes back in the place of what its chunk gave.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The translations are the types of `RETRIEVE_DEPENDENT_TYPES` that are no part of another**: `CustomObjectTranslation`,
   `GlobalValueSetTranslation`, `StandardValueSetTranslation` and `Translations`, each component of them that the org
   lists. The translation of a field comes as a part of the translation of its object. They are asked for with the
   profiles, permission sets, groups and muting permission sets, in the same retrieve and in the same halves where it
   fails (record 0126), with what that retrieve asks for anyway, and, where the org lists a translation, with every
   component of `TRANSLATED_TYPES` the snapshot holds: `CustomLabel`, `CustomPageWebLink`, `GlobalValueSet`,
   `QuickAction`, `ReportType`, `Scontrol`, `StandardValueSet` and `Workflow`, whose tasks the translation of an object
   names. A field, a record type, a validation rule, a field set and a link of an object come with the object. Where
   the org lists no translation, the retrieve asks for what it asked for before. Where the org lists translations and
   no access component, the retrieve is made for the translations.
2. **What comes back of a translation takes the place of what its chunk gave.** The translation of an object holds a
   file of each field it translates in its folder: a file that its chunk gave and that the retrieve did not give is
   taken out of the snapshot. A failure of a chunk that named only components of the four types and translations, each
   of which came back, is removed, as record 0126 does for the four types. Nothing else of the retrieve is kept.
3. **A translation that did not come back keeps what its chunk gave**, and the warning `TRANSLATIONS_INCOMPLETE` names
   it, with its type in `details.types`, the count, the names and, where a retrieve failed, what Salesforce said, as
   `ACCESS_INCOMPLETE` does. Its type has the note "May hold only the entries of what its chunk asked for." The warning
   counts for no impact answer: the analysis reads no translation.
4. **The note `ACCESS_RETRIEVED` counts the translations**: how many the org listed (`details.translations`), how many
   the snapshot holds (`details.translationsHeld`) and how many of those came back (`details.translationsWhole`), and
   says it in its message. `details.granted` counts what the translations translate too. The step `access` of the
   progress of a snapshot counts them (`translations`), and the command line says so.
5. **`retrieveDependent` of `orglens compare` counts only where a side holds a translation as its chunk gave it**: a
   snapshot of an org whose note `ACCESS_RETRIEVED` does not count the translations, as an earlier version wrote it, a
   snapshot of an org with the warning `TRANSLATIONS_INCOMPLETE`, and a snapshot of an org without the note that holds a
   translation. It is empty where each side is a repository or a snapshot of an org that retrieved every translation
   again. This changes point 2 of record 0154. A difference of a translation between two snapshots of this version is
   one of the org, or of what this record does not ask for.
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
- The retrieve of the access components grows by the translations and by what they translate. How much longer it takes
  on a large org is not measured.
- A snapshot taken with an earlier version keeps what its chunks gave of its translations, and a comparison with it
  counts the translations that differ as before.
- `org-snapshot.test.ts` holds the retrieve on a mock org that hands out a translation with the entries of what its
  retrieve asks for: the translations come back whole, the file of a field that the chunk gave and the retrieve did not
  give is taken out, and a translation that does not come back keeps what its chunk gave and is named.
  `compare.test.ts` holds `retrieveDependent` for each kind of side, and `live-chunks.test.ts` the step `chunks`.
