# 0253. A repository looks up what its files do not define in a snapshot of its org, where the setting asks for it

- Status: Accepted
- Date: 2026-12-30
- Decisions: none (asked for by the maintainer on 2026-12-29, who wants fewer warnings on the snapshots of orgs and
  repositories, and chosen by the maintainer on 2026-12-30: yes, but only with a new setting. The other points are choices
  the author made in building it, which the maintainer can strike)
- Changes: [0224](0224-a-custom-metadata-value-is-a-text-where-no-file-defines-its-field.md), in the last limit of its
  consequences: with the setting, the analysis of a repository asks a snapshot of the org for the fields the repository
  lacks; [0114](0114-the-comparison-of-two-snapshots.md) and
  [0115](0115-the-command-that-compares-two-snapshots.md), in what is compared: the analyses of two snapshots of one
  repository are not, where they used the definitions of other snapshots of the org

## Context

A repository often holds a part of what its org holds. It has the records of a custom metadata type and not the files of
its fields, or a class that reads a lookup field whose file somebody never retrieved. The analysis then warns: a value may
be a name and nothing says so, a relationship leads somewhere and nothing says where. A look at a copy of the snapshots of
the maintainer showed that the snapshot of the org each repository tracks, in the same database, holds the file of each
such field of custom metadata, and names the object behind most of the relationships the analysis had guessed.

`tracks` already says which org a repository describes. Until now only `orglens compare` used it. Record 0224 said that a
repository is analysed from its own files.

An analysis that takes something from an org is no longer about the files of one commit alone. The same commit can be
analysed with two snapshots of the org and give two answers. So the maintainer chose that nothing changes unless the
configuration asks for it.

## Decision

**With `org_definitions = true`, the analysis of a repository looks up the names its files do not define in the latest
snapshot of the org it tracks. The files of the repository come first, and the org never denies a name.**

1. **The setting.** `org_definitions` is a key of a source of the kind `git`, `true` or `false`, `false` by default. It
   needs `tracks`: without it the file is refused. `orglens source add` has no option for it, and the key is written into
   the file by hand.
2. **Which snapshot.** The latest one of the tracked source that ended, complete or partial, at the time of the analysis.
   Where there is none, the repository is analysed from its own files, and the note `ORG_DEFINITIONS_NOT_FOUND` says so.
   `orglens snapshot` of a repository that did not change analyses its snapshot again (record
   [0215](0215-a-repository-that-did-not-change-takes-no-new-snapshot.md)), and so does `orglens analyse`: both take the
   newest snapshot of the org. Nothing asks the org itself.
3. **What is taken.** What the files of the objects and the fields of the org say (`CustomObject` and `CustomField`: the
   type of a field, the objects a lookup points at, the name of the relationship), what the org said of its objects
   (record [0080](0080-an-org-describes-its-objects-to-a-snapshot.md)), and the names of its objects (record
   [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md)). Nothing else is: no record of a custom metadata
   type, no field set, no class, no label. Those are components a deploy of the repository does not hold, and what they
   refer to belongs to an answer about the org.
4. **The files of the repository come first.** What a file of the repository defines is read from that file, also where
   the org says something else. What the org said of a custom field that a file of the repository defines is left out, and
   so is a child relationship of the org that has the name of a lookup field of the repository on the same object: a
   reader that looks among the child relationships first would lose the field of the repository. The model of the standard
   objects that OrgLens ships (record [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md)) comes last. It
   stays where the org gives a field no object it leads to and the model knows one.
5. **The org never denies.** A snapshot of an org is taken at another time than a commit is made, and the commit can add
   the field that the org lacks. A name the org does not know is as it would be if the repository held the definitions of
   the org and not that one: `unresolved` or guessed, with the same warnings, and never `FIELD_NOT_DESCRIBED`. Of an
   object only the org defines, a name built as one of Salesforce is then `external` and `probable`, as of an object of
   the repository.
6. **A definition of the org is no component of the repository.** What refers to it is `external`, as what refers to a
   standard field is, and keeps the tier of its syntax: the name was checked. One tier can fall: a relationship that the
   org says leads to several objects, such as `Owner` of a custom object, is followed to the object of the short lists as
   `probable` at most, as record 0187 says of the standard objects, where a repository without the org takes it for a
   user. A question about such a field in the repository finds what refers to it. `list` does not name it, and `show`
   says that no file defines it.
7. **Each analysis says what it used.** `definitionsFrom` holds the source, the number of the snapshot and when it ended.
   It is kept with the analysis. The JSON of every report and answer about the snapshot has it. The text of `snapshot`,
   `analyse`, `coverage`, `impact`, `access` and `compare` has a line for it. That of `show` and `list` has none: both
   show what the files of the repository hold. It stays when the snapshot of the org is deleted, since it is about what
   the analysis read. The next analysis takes another one, or none.
8. **Two commits use one snapshot of the org.** `orglens impact --base --head` analyses the second commit with the
   definitions of the first, also where another command takes a snapshot of the org in between, or where there was none.
   The answer names the snapshot in the text, in the Markdown and in the JSON, and says where there was none
   (`definitionsNotFound`): the reports of the two snapshots, which have the note, are not shown.
9. **Two analyses with other definitions are not compared.** Where `orglens compare` holds two snapshots of one
   repository against each other, and their analyses used other snapshots of the org, or one of them none, a reference on
   one side only would say nothing about the files. Then only the files are compared, `analysis` is `otherOrgDefinitions`,
   and the text names the two commands that analyse both with the same ones. Two different sources are compared as
   before, and each side says which definitions it has: they can track two orgs, and one of them can be an org.

## Considered

- **On by default where `tracks` is there.** It would lower the warnings without a word to write. It would also change the
  answers about a repository whenever somebody takes a snapshot of the org, in a workspace that never asked for it. The
  maintainer chose the setting.
- **Taking the definitions of the org into the snapshot of the repository.** The snapshot would then hold files that the
  commit does not have. A comparison would show them, and an answer would name them as of the repository.
- **Refusing a name that the org does not know.** In a repository that adds a field, each reference to it would be refused
  until the deploy.
- **Taking the records of custom metadata as well.** The code reads the records of the org when it runs, so a text that a
  record holds is a name the code uses. Which records a deploy leaves in the org is not known from a snapshot, and an
  answer about the org holds those names. It can be asked for later.
- **A reference from the analysis to the snapshot of the org in the database.** Deleting a snapshot of the org would then
  have to keep it, or to empty the note that says what the analysis used.

## Consequences

- The database has a column more (`snapshot_analysis.definitions_from`, migration 25). An analysis of an earlier version
  has none in it, which reads as "from nowhere", and that is true.
- A relationship of the repository that was guessed gets the end the org names. It was a warning, and it can move a
  reference: from the lookup field the rule names to the same field with another object behind it.
- A field of a custom metadata type whose file only the org holds is read by its type: a text by record
  [0224](0224-a-custom-metadata-value-is-a-text-where-no-file-defines-its-field.md) is no text any more where the org says
  that the field is a picklist, and a relationship is followed where the org says what it names.
- An analysis with the setting reads the files of every object and field of the snapshot of the org. On four public
  codebases of `fixtures/corpora.toml` that took less than a tenth of a second for up to 817 fields, and the analysis
  after it took no longer than without the org, on the machine this was built on. Where another version of OrgLens was
  the last to analyse the snapshot of the org, its files are resolved again first: about three seconds for 30,000 fields.
- On the same four codebases (NPSP, EDA, PMM and Nebula Logger), with the files of their fields taken away and given back
  as those of an org, the analysis found every reference that it finds with them. NPSP then has 5,227 warnings of names,
  paths and guessed relationships, where it has 7,785 without its fields and 5,233 with them. A test holds the same for
  the fixture project.
- An answer in a pull request of a repository with the setting depends on a snapshot in the workspace. A workflow that
  takes no snapshot of the org gives the answer without it, and the answer says so.
- **The verdict of a component between two commits can be another one with the setting**, and so can the exit code of
  `--fail-on`, both ways, where the second commit changes the component. A class that now names a field only the org
  defines no longer looks as if it might still name the removed one: `reached` in the place of `refused`. A class that
  still names a removed lookup field by its child relationship is seen to do so where the org knows the relationship:
  `refused` in the place of `reached`. In both the setting tells what the files alone do not.
- The analysis can also give a warning that it did not give without the setting, one that it gives with the files: where
  the org defines the field a related list of a page layout is made of, and no field leads to the object of a column, it
  is not known through which field the list shows the column.

## What is not known

- How many warnings the setting takes away on the repositories of the maintainer. The look at the copy counted what the
  org holds, and no analysis ran with it.
- How often a snapshot of an org holds the description of a custom field and not its file. Then only the readers of Apex
  and of a Lightning email template find the field, and another reader, such as that of a formula, follows the
  relationship and leaves the names `unresolved`, as in the analysis of the org itself.
- Whether a repository that tracks a sandbox gets worse definitions than one that tracks production. The setting takes
  whatever `tracks` names.
