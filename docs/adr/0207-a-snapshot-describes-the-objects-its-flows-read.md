# 0207. A snapshot of an org describes the objects its flows read that it holds no file of

- Status: Accepted
- Date: 2026-12-15
- Decisions: none (an answer of the maintainer on 15 December 2026 in work package 5 of the correctness gate: to
  describe the standard objects that flows read, with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0080](0080-an-org-describes-its-objects-to-a-snapshot.md), in point 1 and in the statement that an object
  of which the snapshot holds no file is not described, on the maintainer's answer: such an object is described where
  a flow reads it and the org lists it; [0085](0085-an-org-describes-its-objects-through-the-rest-api.md), in points 1,
  2 and 7: the test that holds every address holds these descriptions, the objects are also those the flows read, and
  the org is asked after the list of its objects; [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md),
  in point 3: the org is asked for the list before the descriptions;
  [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md), in point 2, as a choice of the author: an object
  asked for only because a flow reads it, which the org lists and did not describe, gets the model
- Changed by: [0211](0211-a-snapshot-asks-again-for-the-object-list.md), in points 2 and 5,
  as a choice of its author: where the list comes only after the descriptions, the objects the flows read are
  described then, in a second part of the same reading

## Context

Record [0193](0193-two-kinds-of-pair-that-no-file-names-are-counted-with-a-reason.md) counts a pair that Salesforce
reports from a flow to an object, and that the analysis lacks, in `polymorphic` where the analysis has from the flow a
reference to a lookup field that the description of the org gives more than one object, the object of the pair among
them, and no file of the flow names the object. The third snapshot of work package 5 left four such pairs as errors,
from four flows to one object of a managed package. A script of the maintainer showed that the flows read records of
`ProcessInstance` or of `ContentDocumentLink` by their lookups `TargetObjectId` and `LinkedEntityId`, which can lead
to a record of many objects. The analysis refers to both fields. But the snapshot holds no file of either object,
since the Metadata API hands out none, so the org was never asked to describe them (records
[0080](0080-an-org-describes-its-objects-to-a-snapshot.md) and
[0085](0085-an-org-describes-its-objects-through-the-rest-api.md)), and the model of the standard objects holds neither
field. Nothing says where the lookups lead, and the first condition of record 0193 fails.

The maintainer was asked whether a snapshot should describe the standard objects that flows read, and chose to.

## Decision

**A snapshot of an org asks the org to describe, beside the objects it holds a file of, each object that a file of a
flow of the snapshot names as the object of an element that reads or writes records, of its start or of a variable,
that the list of the objects of the org names and that the snapshot holds no file of** (`objectsFlowsRead` of
`api/flow-objects.ts`). The descriptions are kept with the others and read as they are, so `polymorphic` and every
reader take them in.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The names are the texts of the elements `object` and `objectType`, at any depth of the file of a flow**, trimmed,
   where they are built like the name of an object. `object` names the object of an element that reads or writes
   records and of the start, and `objectType` the object of a variable. A value of Process Builder (`ObjectType`) is
   not read: a process starts on an object of which the snapshot holds a file, as far as is known. A file that cannot
   be read as XML names nothing; its analysis says why.
2. **Only an object the list of the org names, by the name the list gives it, without regard to case.** The list
   comes first, so the order of the end of a snapshot is: the cross-check, the list of the objects, the descriptions.
   Where the org gives no list, no such object is asked for: the snapshot does not know which objects the org has, and
   a name the org does not know would leave a warning that says nothing.
3. **Not an object of which the snapshot holds a file**, which is asked for as before, nor `AggregateResult` or `Name`,
   which hold no metadata (record [0172](0172-a-field-of-the-object-of-an-aggregate-query.md)).
4. **The files of the flows are those of the folder `flows`** of the snapshot, as the Metadata API hands them out,
   the active version of a flow among them (record
   [0062](0062-the-active-version-of-a-flow-is-fetched-by-its-number.md)). The store finds them by the key of its
   table (`snapshotTreeBelow`), and they are read one at a time. A file that holds no text `<object` names nothing and
   is not parsed.
5. **One reading, as before.** The objects are asked for after those the snapshot holds a file of, in the same
   reading, with the same limits. `asked` and `described` of the JSON count both, the step `describing` counts both,
   and the warning `DESCRIPTIONS_PARTIAL` and the line of the text say "the objects the snapshot holds a file of or its
   flows read". The JSON keeps its shape.
6. **An object asked for only because a flow reads it, which the org did not describe, gets the model of the standard
   objects** where the model holds it, as it did before this record. Record 0187 leaves an object the org was asked
   about and did not describe without the model, since its silence can be the word that the user who took the
   snapshot does not see it. Here the list of the org, which follows the same permissions, named the object, so the
   user sees it `[my reading]`. The snapshot does not keep which objects it asked for, so the analysis tells them
   apart only by the files it holds (`withFiles` of `api/standard-model.ts`).
7. **A description does not change what the list makes of a name.** An object that only the list knows by a name
   without a suffix, such as `ProcessInstance`, is `probable` in Apex, and a call of a method on its name gives
   nothing, since Salesforce has classes of some such names, such as `Site` (record
   [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md), point 6). A description says that the org
   has the object, as the list did, and nothing of a class of its name, so it leaves both as they are
   (`listedOnly` and `object` of `extraction/apex-schema.ts`). It checks the fields of the object, as any
   description does.

## Consequences

- In the next snapshot of the org of work package 5, the org is asked to describe `ProcessInstance`,
  `ContentDocumentLink` and every other object its flows read that it lists and the snapshot holds no file of. Where
  the descriptions give `TargetObjectId` and `LinkedEntityId` the object of the package among their objects, the four
  pairs move from `missed` to `polymorphic` `[my reading]`. Whether they do is not known until then.
- Such an object is now checked against its description, and no longer against the model of the standard objects:
  a field the description lacks is `unresolved` in Apex (`FIELD_NOT_DESCRIBED`), and every reader walks its
  relationships as the description says. A snapshot holds a few more descriptions, and takes a few more requests,
  which count against the requests a day the org allows.
- A snapshot that an earlier version took holds no description of such an object, and its analysis is as it was. A
  new snapshot has them.
- The fixture project holds no flow that reads an object of which it holds no file, so the test org is asked for no
  more descriptions for it. The step "read" of "Live org" takes a snapshot of every flow of the test org, and no count
  of it moves only where the test org holds no other flow that reads such an object `[my reading]`. The flows the step
  "codebases" deploys to scratch orgs name only `Account` and objects of their own projects, of which the snapshot
  holds a file.
- `flow-objects.test.ts` holds which names are taken and which are not. `org-descriptions.test.ts` holds a snapshot of
  the mock org with a flow that reads three such objects, of which the org describes one, lists one without
  describing it and does not list the third, and one where the org gives no list. `org-cross-check.test.ts` holds the
  pair of record 0193 through `TargetObjectId`, missed without the description and counted in `polymorphic` with it.
  Another test of `org-descriptions.test.ts` holds point 6 with a flow that reads the contact, and
  `extraction-apex-resolver.test.ts` holds point 7 with a described object that only the list knows.
  The test that holds every address of a snapshot is as it was, since no flow of the fixture project reads such an
  object.

## Not done

- Whether the description of `ProcessInstance` and `ContentDocumentLink` that a real org gives names the object of the
  pair among the objects of their lookups is not verified.
- An object that only Apex or another reader names, and of which the snapshot holds no file, is still not described,
  as record 0080 says.
- How long the reading of the files of the flows of a large org takes is not measured. It comes after the list of the
  objects and before the first line of the step `describing`, and has no line of its own.
