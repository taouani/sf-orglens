# 0190. The output is read once more before 0.1.0

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (the first bullet of work package 7 of the plan of the correctness gate: the JSON output and the exit
  codes are read once more against `docs/cli.md` and the schema, and what is not meant to stay is taken out before
  `0.1.0`; a list of what to change was sent to the maintainer on 2026-12-14, and the maintainer can strike any point
  of this record)
- Changes: [0027](0027-json-envelope-and-exit-codes.md), its rule of compatibility: values of more fields can be
  added, a text for a person can change its wording, and a field of `details` is part of the contract only where
  `docs/cli.md` names it

## Context

Record [0051](0051-the-first-release-is-the-first-on-npm.md) freezes the JSON output and the exit codes with the first
version on npm without a pre-release part, and record [0149](0149-the-gate-ends-with-the-first-release.md) makes that
version `0.1.0`, at the end of the correctness gate. Work package 7 of the gate reads the output once more first.

The reading held every field of the schema, `packages/cli/schemas/output.schema.json`, against the code that writes it
and against `docs/cli.md`, and the exit codes and the error codes against `EXIT_OF_ERROR` of `packages/cli/src/output.ts`
and the tables of `docs/cli.md`. The exit codes and the 30 error codes are the same in all three. A code review of the
first draft of this record found more, which is in the points below. These were not as they should be when they are
frozen:

1. Record 0027 says that messages and hints are for people and can be reworded, but `docs/cli.md` and the schema said
   so only of `message` of an error. `hint`, `message` of an issue and of a warning, `why` of a result of `impact`,
   `note` of a type of the coverage, `problem` of the store in `status` and `summary` of a check of `doctor` are texts
   for a person too. Neither said whether a field of `details` of an error, an issue or a check is part of the
   contract, and some of them hold messages, such as `details.said`, what Salesforce said.
2. The schema allowed three values that no version writes. The origin `symboltable`: the symbol table of a saved class
   holds no reference, and nothing is compiled in an org (record [0034](0034-dependency-api-is-the-cross-check.md)).
   The origin `dependency-api`: the rows of the Dependency API are stored beside a snapshot and are never references
   (record 0034 and record [0045](0045-the-cross-check-of-a-snapshot.md)). The resolution `dynamic`: a part of a text
   that is not known is a `possible` reference to its object, which has a key, or the warning `PATH_NOT_FOLLOWED`
   (record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)), and no reader of the engine gives a reference
   that resolution. Every reference of this version is made by a reader of the engine, with an origin `parser:` and a
   place.
3. Things were not documented: `note` of a type of the coverage had no description at all, and `driver`,
   `schemaVersion` and `sizeBytes` of the store and `description`, `loginUrl` and `sandboxName` of a source had none in
   the schema. `docs/cli.md` named neither the ids of the checks of `doctor` nor the reason `WORK_FOLDER_CHANGED` of the
   error `WORKSPACE_IO`.
4. The schema allowed values that the output never has. `status` of `latestSnapshot` in the output of `status`, the
   latest snapshot that ended complete or partial, allowed `running` and `failed`. `resolution` of an entry of
   `unresolved` of an answer of `impact`, which lists only references whose target has no key, allowed `resolved` and
   `external`, though only an unresolved reference has no key: a reference to something outside the snapshot, such as
   a standard field, has one and leads to a result. `resolution` of the reference a result is found by allowed
   `unresolved`, though that reference always has a key.

## Decision

1. **A text for a person can change its wording.** `docs/cli.md` says so of `message` and `hint` of an error, `message`
   of an issue and of a warning, `why` of a result of `impact`, `note` of a type of the coverage, `problem` of the store
   in `status` and `summary` of a check of `doctor`, and that a program branches on the codes, never on a text. The
   schema says it at each of them.
2. **A field of `details` is part of the contract where `docs/cli.md` names it for that code or check**, for an error,
   an issue and a check of `doctor`, as any other field is, and where such a field holds a message, its wording can
   change as that of any message. Any other field of `details` can change or go.
3. **The schema allows only what the output has.** `origin` of a reference is one of the six origins of the readers of
   the engine. `resolution` of the reference a result is found by is `resolved` or `external`, and of an entry of
   `unresolved` is `unresolved`. `status` of `latestSnapshot` in `status` is `complete` or `partial`. The descriptions
   of `file` of a reference no longer speak of a reference that Salesforce reported without a place: every reference
   this version finds has a place, and `null` stays allowed for an origin a later version may add.
4. **Values of more fields can be added.** Besides the values of a field `state` or `status`, those of a field named
   `kind`, `origin`, `resolution`, `via`, `reason`, `listing`, `runs` or `how` can be added within one `schemaVersion`,
   and a program handles a value it does not know. `listing` got the value `excluded` once already (record
   [0048](0048-types-a-snapshot-leaves-out.md)), and a new way of Apex to run a statement in the mode of the user would
   add to `runs` and `how`. So what point 3 takes out, or a value a later version needs, can come without a new
   `schemaVersion`. The values of `confidence`, `verdict`, `severity` and `direction` stay closed: a program decides by
   them, and `--fail-on` and the exit code `3` follow `verdict`.
5. **What was not documented is.** The schema describes `note` of a type of the coverage: what a person should know
   about how the type was read, in one sentence or more, such as what the org said when it refused to list it, why it
   is not listed or is left out, that its components were found only inside the files of others, how many a refresh
   took over, or that its files may hold only a part of what the org has, and `null` where there is nothing to say. It
   describes the fields of the store and of a source of point 3 of the context. `docs/cli.md` and the schema name the
   checks of `doctor` in their order: `node`, `sqlite`, `sqlite-fallback`, `git`, `workspace`, `config`, `store` and
   `logins`, each there in every report, with the status `skipped` where it does not apply. `docs/cli.md` names
   `WORK_FOLDER_CHANGED`: the files of a retrieve could not be converted, and the project file OrgLens wrote into the
   work folder is gone.

Three things stay as they are, on purpose:

- `warnings` of the envelope. No command writes one yet. It costs a reader nothing, and a command that needs it later
  needs no new field.
- Eleven descriptions of the schema that say what a field holds for a snapshot or an analysis that an older version
  wrote, such as `texts` of an origin, `list` of the descriptions, `sharing` of the code of `access` and `noMetadata` of
  the comparison of the cross-check. `0.1.0` reads the databases of the pre-releases, which its migrations bring up to
  date, so a snapshot taken with a pre-release stays usable, and these descriptions stay true.
- `source` and `confirmedBy` of the line of the table of defaults that explains a difference of a comparison: the note
  of the runs of the test org that names the element, and the run of "Live org" whose step "read" showed the value.
  They say where the explanation comes from, which records
  [0113](0113-the-meaning-of-a-file-and-the-table-of-defaults.md) and
  [0117](0117-what-run-40-changes-in-the-comparison.md) ask for.

## Consequences

- A program written against the output of `0.1.0` can rely on the codes, the fields and the values the schema lists,
  and has to handle a value it does not know in the fields of point 4 of the decision.
- The output of no command changes: what point 3 takes out was never written, and the rest is what the schema and
  `docs/cli.md` say. The tests of the command line validate every output they produce against the narrower schema.
- The test that a cross-check makes no reference of the rows of the Dependency API asked the database for references
  of the origin `'dependency-api'` as a text, in a column that holds numbers, so it could not fail. It now asks for
  every reference whose origin is not that of a reader, and checks that the snapshot holds references at all.
- Not done: the reference vocabulary of the engine (`core/references.ts`) still holds the two origins and the
  resolution, and so do the types `ImpactStep` and `ImpactUnresolved` that the engine package exports. The table
  `reference_vocabulary` of the database still names them, and record
  [0040](0040-components-and-references-in-the-database.md) keeps a number that leaves the list unused. To take them
  out of the engine changes the tests of the store, which write a reference without a place through the origin
  `dependency-api`. Record 0051 freezes the output of the command line and the names of the packages, not the types of
  the engine. The Phase 1 plan meant to take `symboltable` out of the engine, and did not.
- The plan does not read the output a second time after work package 5. A correction of work package 5 that changes an
  output changes the schema and `docs/cli.md` in its own pull request, as every change of an output does.
