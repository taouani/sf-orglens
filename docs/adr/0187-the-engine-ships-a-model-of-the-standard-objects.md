# 0187. The engine ships a model of the standard objects

- Status: Accepted
- Date: 2026-12-13
- Decisions: none (part B of work package 9 of the plan of the correctness gate, which the maintainer approved on 13
  December 2026, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0080](0080-an-org-describes-its-objects-to-a-snapshot.md), points 4 and 5;
  [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md), points 4, 5 and 8;
  [0141](0141-every-reader-walks-a-relationship-the-description-names.md), point 4;
  [0167](0167-a-field-of-the-recipient-of-a-lightning-template.md) and
  [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md), as below; and the first rule of the data of
  `CLAUDE.md`, which gets one exception
- Changed by: [0188](0188-what-the-standard-model-moves-is-read.md), in point 5, as a choice of its author: a name the model holds as a field of an object, and not as a relationship, is no relationship there, whatever the short lists say
- Changed by: [0207](0207-a-snapshot-describes-the-objects-its-flows-read.md), in point 2, as a choice of its author:
  an object asked for only because a flow reads it, which the org lists and did not describe, gets the model
- Changed by: [0259](0259-a-relationship-to-several-objects-reads-the-field-of-each.md), in point 5: the objects the
  model names for a relationship to several objects are read each, where the short lists take none of them

## Context

A repository rarely holds a file of a field of Salesforce. In the code of Apex a reference to `Account.Name` is
`probable` in a repository, where the same reference to a custom field is `confirmed` (record 0087, point 4), and a
relationship or a child relationship that the short lists of `extraction/model.ts` do not name is not followed at all.
The plan of the correctness gate added work package 9 for it. Record 0186 built the step "standard" of "Live org",
which takes the model of the standard objects and fields from a fresh scratch org. Run 74 of "Live org" took it on 13
December 2026 from an Enterprise scratch org with five features, at API version 68.0: 886 objects, 16,228 fields and
2,104 child relationships, in a file of 3,040,784 bytes whose SHA-256 the log printed. The maintainer handed over the
artifact, and its SHA-256 is the one of the log.

## Decision

**The engine ships the model, and an analysis checks a name against it where nothing of the snapshot describes the
object. The model never denies.**

The statements below are choices of the author of this record, made in building the plan. The maintainer can strike
any of them.

1. **The file.** `packages/engine/standard/model.json`, as run 74 wrote it, outside `src`, listed in `files` of the
   package and left out of the formatting, so that its SHA-256 stays that of the log. The API layer reads it once in a
   process (`api/standard-model.ts`) and refuses a form it does not know, as a fault of the engine. A test holds the
   file to the form the step checks (`modelProblems` of record 0186), to the SHA-256 of run 74 and to its counts. A new
   model is the file of a new run, with its SHA-256.
2. **Which objects an analysis is given.** A snapshot of a repository gets every object of the model. A snapshot of an
   org gets the word of the org first: no object it described, and none it was asked to describe, which is every one
   it holds a file of, also where it said that it does not know one or gave no description of it; and where it gave
   its whole list of objects, none the list lacks. The plan gives the model to an object the org was asked about and
   did not describe; the author leaves such an object as the org left it, since its silence can be the word that the
   user who took the snapshot does not see it. The kind of the source says which: a snapshot of a Git source is one of a
   repository, whatever layout its files have. `AggregateResult` and `Name`, which the model holds as the list of an
   org does, are given to no analysis (`standardObjectsFor`), and are no objects here either (record 0172).
3. **An object of the model counts as one the org lists** (record 0168). An object whose name has no suffix and only the
   model knows, such as `Site` or `EmailMessage`, is `probable` in Apex, and a call of a method on it gives nothing.
4. **A field the model holds is checked,** as a field a description defines: in Apex it keeps the tier of its syntax.
   A field the model lacks stays as it would be without the model: the model never makes a name `unresolved`, never
   gives `FIELD_NOT_DESCRIBED` and never says that a field is absent from an object (`fieldOn`, record 0167).
5. **Relationships.** A relationship the model holds with one object leads to that object, where no file says where it
   leads. One to several objects, such as `Owner` of a case, leads where the short lists say, as before, so that no path
   is lost, but only where the model names that object among its objects: the short lists take an attachment for the
   parent of an attachment, which is one of some forty other objects, and there the path is not followed. In Apex what
   is read of a record reached so, and of what is reached through it, is `probable` at most, since the record can be of
   another of the objects (`Relationship.guessed`): the owner of a case can be a queue. The model adds the relationships
   it holds to those the short lists know (`isRelationship`), and takes none away.
6. **Child relationships.** A child relationship the model or a description of the org names refers to the lookup field
   it names, for every reader: the readers other than Apex, such as the joins of a report type, follow the child
   relationships the descriptions and the model name, as Apex does (`describedModel`). A field a description of the
   child object lacks is not taken there, as these readers check no name against the descriptions. The plan named only
   the model; the author takes the descriptions too, which point 4 of record 0141 left for a later change, so that an
   object an org described is not read with less than one it did not. The description of the parent checks the lookup
   field as before, also where the org did not describe the child object; the model checks it only where it holds the
   child object for the analysis, as point 2 says. A name of which a description or the model names two child
   relationships, each with another lookup field, is the last of them, and its field is not checked: the model of run 74
   holds three such names, of objects of approvals. A name that is a field and a child relationship of one object, as
   `Notes` of a social post in the model, is read as the child relationship, as it is with a description.
7. **A name in a text** stays `probable` at most (record 0090), whatever the model says.

## Consequences

- Record 0080, points 4 and 5: in a repository a field of Salesforce that the model holds is checked; one it lacks is
  `external` at `probable`, as before. The model is the one description of Salesforce the engine ships, and it is taken
  from an org, not written by hand.
- Record 0087, point 4: a name is checked also where the model holds it, and what is read behind a relationship to
  several objects is `probable` at most where the model names them. Point 5: in a snapshot of an org, an object the org
  did not describe and was not asked about is checked against the model where the org lists it. The model never makes a
  name `unresolved`, but through a relationship or a child relationship it adds, the code can now reach an object the
  org described, whose description can then say that it lacks a field (`FIELD_NOT_DESCRIBED`). Point 8: the
  test of the fixture lowers an entry of the key to `probable` only where the model lacks its field
  (`tierInRepository`): of the 29 entries of Apex at `confirmed` to a field of the list of standard fields of the key,
  the 16 on standard objects stay `confirmed` in a repository, and the 13 of `Invoice__c` do not.
- Record 0141, point 4, as point 6 says. Records 0167 and 0168, as points 2 to 4 say.
- `CLAUDE.md`: the first rule of the data gets its one exception, the model, which holds the names and types of the
  standard objects and fields of a fresh scratch org made for the purpose, and nothing else. Salesforce publishes them
  in its object reference.
- The model says what a fresh org of its edition, with its features, holds at one API version. In a repository of an org
  without one of the features, of another edition or with a feature turned off, a field of a feature is `confirmed`,
  and so is a field Salesforce added in a later version than the repository asks for. Code that names such a field
  directly does not compile in that org, so the harm is small (`[my reading]`). A field of a feature the definition
  does not turn on, `RecordTypeId` of an object that has no record type in a fresh org, the fields of a package and the
  standard fields of a custom object, such as `Name` of `Invoice__c`, are not in the model and stay as they were.
- The tests of the readers use a small model written for the purpose (`extraction-standard-model.test.ts`). The tests
  of the fixture project that answer questions read the shipped file, through the API or as the resolver test does.
  The mock org of the tests lists the task and the event, as an org does, where a test holds its snapshot against the
  folder of the project. The tests of the public codebases, which run only where the codebases were downloaded, still
  analyse without the model: with it their counts, the two samples and the digests of their formulas and flows move,
  which part C reads and writes down.
- `docs/cli.md` says what the analysis of each kind of snapshot reads of the model.
- The package grows by the file: about 3 MB unpacked.
- Not done here: the tests of the public codebases with the model, with the samples of Phase 3 and of work package 4,
  whose identity of a reference leaves the tier out so that the draws stay; the 30 references the maintainer reads; the
  list of what moved, of which a sample is read; and the runs `read` and `codebases` of "Live org". They are part C of
  the work package.
