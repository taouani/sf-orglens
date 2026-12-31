# 0115. The command that compares two snapshots

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the third part of work package 3 of the Phase 4 plan, with the choices the author made in
  it, which the maintainer can strike)
- Changed by: [0227](0227-the-folders-of-lightning-email-templates-have-a-second-name.md), in one point: a component that an org listed and did not hand out is found under the whole path of its folders also where it is an email template or its folder
- Changed by: [0254](0254-a-repository-looks-up-missing-definitions-in-its-org.md), in point 4, as a choice of its author: only the files of two snapshots of one repository are compared where their analyses looked up missing definitions in other snapshots of the org

## Context

Record [0114](0114-the-comparison-of-two-snapshots.md) holds the comparison of two snapshots in the engine. Record
[0103](0103-a-comparison-compares-what-a-file-means.md) and work package 3 of the [Phase 4 plan](../plans/phase-4.md)
ask for the command that shows it: `orglens compare <a> <b>`, each side a source with an optional snapshot number,
with one source the other side the source it `tracks` or is a `sandbox_of`, text output by type and JSON output with
a schema. It ends with `0` whether or not the two differ, and with `5` where a side is partial: then it compares only
what both sides hold, and says so. Record 0114 notes that a partial snapshot, or one whose analysis is not complete,
can show a component as `removed` or a reference as on one side only where it was not read. This record holds the
choices made in building the command.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The sides.** `orglens compare <first> [second]` holds the second side against the first: a component is `added`
   where only the second defines it, and `removed` where only the first does. A side is the name of a source, or the
   name, `@` and the number of a snapshot (`prod@12`). Without a number it is the latest snapshot of the source that
   ended as complete or partial. A source can be held against itself, and a snapshot against itself.
2. **A side named alone** is the second side, and is held against the latest snapshot of the source it `tracks`, for a
   repository, or is a sandbox of, for a sandbox: what a deploy of the repository or of the sandbox would change. An
   org named alone, a repository that tracks nothing and a sandbox that names no org are refused as a command line the
   command cannot act on (`USAGE`): the other side is missing. The command line finds the other side, from the
   declarations the engine gives, as it finds the only source of a workspace for `impact`. The engine takes both sides.
   A source that is not declared is refused by the engine with `SOURCE_NOT_FOUND`, also where it is named alone.
3. **Only what both hold is compared.** A component that one side defines and the other does not is no difference
   where the other side may lack it only because it did not read it. It is listed apart (`notRead`), with the side that
   holds it and the reason, the first of three that holds for the component or for the component it is part of:
   - `notRetrieved`: the other side is a snapshot of an org that listed it and did not hand it out. That holds for a
     component of a managed package and for one outside the logic tier too, which do not make a snapshot partial. A
     component is found under the name the org listed and under each name of the rules by which a component comes back
     under another name (records 0047, 0071, 0072 and 0076): a document without the ending of its file, something of
     person accounts under `PersonAccount.`, a component of a package without the prefix the org states for it, and a
     report, a dashboard or a folder of them under any path that ends with the listed name. The file of custom labels
     of an org that lists no label holds nothing, and is not counted.
   - `typeNotRead`: the other side did not list or read its type: the org refused to list it, the configuration leaves
     it out, or Salesforce never lists it.
   - `readErrors`: the other side has errors of its reading that name its type (`readErrorTypes`), such as a file of
     the type that could not be read as metadata, or an Apex file without its file of metadata, which costs a class or a
     trigger; or errors that name no type (`readErrors`), such as a folder of a repository that could not be read. What
     an error that names no type costs is not known, so everything this side holds alone is listed apart. An error
     whose cost what the org listed tells is left out here, as the first two reasons cover it: a type the org could not
     list, components it listed that did not come back, and a retrieve that failed, whose components are such. Outside
     the logic tier, a snapshot of an org writes such an error as a warning, which counts the same.
4. **Complete, and the exit code.** The comparison is not complete (`complete: false`) where a snapshot is partial,
   where files or components of a snapshot cannot be placed as the engine places them now (`filesNotPlaced`,
   `componentsNotPlaced`), or, where the analyses are compared, where an analysis had errors, which can leave a
   reference on one side only. `REFERENCE_MISSED`, a pair of the Dependency API that the analysis lacks, is no such
   error: the analysis of the same files on the other side lacks it too, and a file that differs shows already. Every
   org whose analysis misses a pair would else end with `5`. The command then ends with `5`, and says why in its
   second line. Else it ends with `0`, whether or not the two differ. Where a side is not analysed, or two versions of
   the engine analysed them, only the files are compared, the command says so, and it does not end with `5` for it:
   every file is compared, and a reference comes from a file.
5. **The JSON** holds the two snapshots, each with what the comparison depends on (the version that analysed it, its
   errors of the reading that name no type and the types the others name, its errors of the analysis, and its files
   and components that cannot be placed), whether the analyses are compared, whether the comparison is complete, the
   counts per type (`same`, `sameButForDefaults`, `changed`, `added`, `removed`, `notRead`), every component that is
   not the same and every one that is the same but for what the table of defaults explains, the components not read,
   and those without a key.
   A difference holds both values in full, also the whole text of a file read as text. A line of the table of defaults
   is given by its element, its source and the run that confirmed it, and not by its value, whose shape the table may
   change. A reference on one side only is written flat, with its side.
6. **The text** says which snapshot is held against which, whether the comparison is complete and why not, whether the
   analyses are compared, the totals and a table by type. Then each changed component with its files: at most 10
   differences of each file that the table does not explain, each value on one line and cut after 60 characters, and a
   file read as text by the first line that differs; the differences the table explains are counted; then the
   references and the parts on one side only, at most 10 of each. Then the components added, removed and not read, by
   type, with at most 20 names of each type. The text does not name the version of the engine where both analyses are
   of one, so that its golden file does not change with every version.

## Consequences

- `orglens compare repo` on a repository that tracks an org shows what a deploy of the repository changes. The org
  holds many more components than the repository, such as its standard objects and profiles. They are `removed`,
  counted per type in the table and named 20 per type. The JSON names them all.
- A repository with one error of its reading that names no type, such as a folder that could not be read, makes every
  component that only the org holds `notRead`, and the command ends with `5`. That is a lot to set aside for one
  error, but what it cost is not known, and the error is the one to fix. A class without its file of metadata sets
  apart only the classes and triggers, and their members.
- A component of a managed package that the org listed and did not hand out is listed as not read, not as added or
  removed, in a comparison with a repository that holds it under the listed name or without the prefix.
- The JSON of two snapshots whose classes differ much is large, since it holds both texts of each class. The text
  output stays short.
- The step "read" of "Live org" compares the files of the fixture project by what they mean, file by file. Holding the
  snapshot of the test org against the snapshot of the project with this comparison, as the pass mark of work package 3
  asks, is a change of the tool of the tests that follows this record.
