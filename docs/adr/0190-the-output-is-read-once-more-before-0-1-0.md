# 0190. The output is read once more before 0.1.0

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (the first bullet of work package 7 of the plan of the correctness gate: the JSON output and the exit
  codes are read once more against `docs/cli.md` and the schema, and what is not meant to stay is taken out before
  `0.1.0`; the list below was sent to the maintainer on 2026-12-14, and the maintainer can strike any point of it)
- Changes: [0027](0027-json-envelope-and-exit-codes.md), its rule of compatibility: values of more fields can be
  added, a text for a person can change its wording, and a field of `details` is part of the contract only where
  `docs/cli.md` names it

## Context

Record [0051](0051-the-first-release-is-the-first-on-npm.md) freezes the JSON output and the exit codes with the first
version on npm without a pre-release part, and record [0149](0149-the-gate-ends-with-the-first-release.md) makes that
version `0.1.0`, at the end of the correctness gate. Work package 7 of the gate reads the output once more first.

The reading held every field of the schema, `packages/cli/schemas/output.schema.json`, against the code that writes it
and against `docs/cli.md`, and the exit codes and the error codes against `EXIT_OF_ERROR` of `packages/cli/src/output.ts`
and the tables of `docs/cli.md`. The exit codes and the 30 error codes are the same in all three. Every field of the
schema is either named in `docs/cli.md` or described in the schema. Four things were not as they should be when they
are frozen:

1. Only `message` of an error said that its wording can change. `hint`, `message` of an issue and of a warning, `why`
   of a result of `impact`, `note` of a type of the coverage and `summary` of a check of `doctor` are texts for a person
   too. The schema and `docs/cli.md` did not say whether a field of `details` of an error or an issue is part of the
   contract.
2. The schema allowed three values that no version writes. The origin `symboltable`: the symbol table of a saved class
   holds no reference, and nothing is compiled in an org (record [0034](0034-dependency-api-is-the-cross-check.md)).
   The origin `dependency-api`: the rows of the Dependency API are stored beside a snapshot and are never references,
   which a test holds (record 0034 and record [0045](0045-the-cross-check-of-a-snapshot.md)). The resolution
   `dynamic`: a part of a text that is not known is a `possible` reference to its object, which is `resolved`, or the
   warning `PATH_NOT_FOLLOWED` (record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)), and no reader of the engine
   gives a reference that resolution.
3. Three things were not documented: `note` of a type of the coverage, which had no description at all, the ids of the
   checks of `doctor`, and the reason `WORK_FOLDER_CHANGED` of the error `WORKSPACE_IO`.
4. The schema allowed two values that the output never has: `running` and `failed` for `status` of `latestSnapshot` in
   the output of `status`, which is the latest snapshot that ended complete or partial, and `resolved` for `resolution`
   of an entry of `unresolved` of an answer of `impact`, which lists only references whose target has no key.

## Decision

1. **A text for a person can change its wording.** `docs/cli.md` says so of `message` and `hint` of an error, `message`
   of an issue and of a warning, `why` of a result of `impact`, `note` of a type of the coverage and `summary` of a
   check of `doctor`, and that a program branches on the codes, never on a text. The schema says it at each of them.
2. **A field of `details` is part of the contract where `docs/cli.md` names it**, for an error, an issue and a check of
   `doctor`, as any other field is. Any other field of `details` can change or go.
3. **The three values leave the schema.** `origin` of a reference in the output of `impact` is one of the six origins of
   the readers of the engine, and `resolution` one of `resolved`, `unresolved` and `external`. The descriptions of
   `file` of a reference no longer speak of a reference that Salesforce reported without a place: every reference this
   version finds has a place, and `null` stays allowed for a reader that may give none.
4. **Values of more fields can be added.** Besides the values of a field `state` or `status`, those of a field named
   `kind`, `origin`, `resolution`, `via` or `reason` can be added within one `schemaVersion`, and a program handles a
   value it does not know. So an origin or a resolution that a later version needs comes back without a new
   `schemaVersion`.
5. **What was not documented is.** The schema describes `note` of a type of the coverage: how the type was listed, in a
   sentence, where `listing` is not `ok`, what the org said when it refused or why the type is not listed or is left
   out, and `null` where `listing` is `ok`. `docs/cli.md` and the schema name the checks of `doctor` in their order:
   `node`, `sqlite`, `sqlite-fallback`, `git`, `workspace`, `config`, `store` and `logins`, each there in every report,
   with the status `skipped` where it does not apply. `docs/cli.md` names `WORK_FOLDER_CHANGED`.
6. **The schema allows only what the output has** in the two fields of point 4 of the context.

Three things stay as they are, on purpose:

- `warnings` of the envelope. No command writes one yet. It costs a reader nothing, and a command that needs it later
  needs no new field.
- Eight descriptions of the schema that say what a field holds for a snapshot or an analysis that an older version
  wrote, such as `texts` of an origin, `list` of the descriptions and `sharing` of the code of `access`. `0.1.0` reads
  the databases of the pre-releases, which its migrations bring up to date, so a snapshot taken with a pre-release stays
  usable, and these descriptions stay true.
- `source` and `confirmedBy` of the line of the table of defaults that explains a difference of a comparison: the note
  of the runs of the test org that names the element, and the run of "Live org" whose step "read" showed the value.
  They say where the explanation comes from, which records [0113](0113-the-meaning-of-a-file-and-the-table-of-defaults.md) and
  [0117](0117-what-run-40-changes-in-the-comparison.md) ask for.

## Consequences

- A program written against the output of `0.1.0` can rely on the codes, the fields and the values the schema lists,
  and has to handle a value it does not know in the fields of point 4 of the decision.
- The output of no command changes: the three values and the two of point 4 of the context were never written, and the
  rest is what the schema and `docs/cli.md` say. No test of an output changes.
- Not done: the reference vocabulary of the engine (`core/references.ts`) still holds the two origins and the
  resolution, and the table `reference_vocabulary` of the database still names them. Record
  [0040](0040-components-and-references-in-the-database.md) keeps a number that leaves the list unused. To take them
  out of the engine changes the tests of the store, which write a reference without a place through the origin
  `dependency-api`, and the vocabulary of the engine is not part of the contract of the command line. The Phase 1 plan
  meant to take `symboltable` out, and did not.
- The JSON output is read once more at the close of the gate, after work package 5, for what the corrections it brings
  add.
