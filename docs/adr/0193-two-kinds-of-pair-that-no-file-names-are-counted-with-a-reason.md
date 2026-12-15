# 0193. Two kinds of pair that no file of the snapshot names are counted with a reason

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a choice the maintainer made on 14 December 2026 in work package 5 of the correctness gate: to count
  the pairs of both kinds with a reason, under strict conditions, with the evidence in a record. The conditions are
  choices of the author of this record, which the maintainer can strike)
- Changed by: [0206](0206-a-list-of-objects-of-process-builder-names-no-object.md), point 1: of the file of a flow,
  the list of objects that Process Builder writes for a field a process sets holds no word

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Pass mark 1 asks that every pair the Dependency API reports and the
analysis lacks is found after the corrections of the gate or named by a reason of the cross-check. The second snapshot
of work package 5 left two kinds of pair that no reader can find, because no line of the files the snapshot holds
names their target. A script of the maintainer printed what the files of their components hold, as forms and counts.

1. **Twelve pairs from a flow to an object.** Each of the twelve flows refers to an object that has a lookup field the
   description of the org gives more than one object for: a field that can hold the id of a record of any of them, such
   as `WhatId` of `Task` or `RelatedRecordId` of `FlowOrchestrationWorkItem`, which the org described with many
   objects each. Eight of the flows name such a field, the four others only its object,
   `ProcessInstance` or `ContentDocumentLink`. Salesforce reported one object for each, the same custom object for the
   seven flows that name `WhatId` and the same object of a managed package for the five others. No file of the flows
   names the object, and the object is among those the description gives for the field, where the script could read
   it `[my reading]`. Salesforce seems to report one of the objects such a field can lead to, by a rule it does not
   document `[my reading]`.
2. **One pair from a knowledge article type to a Lightning page.** The object is a knowledge article type, whose name
   ends with `__kav`. The page is a record page (`<type>RecordPage</type>`) whose `sobjectType` names the object. The file
   of the object holds no override of an action, and the overrides of the one application of the snapshot that names
   the object assign it other pages, for a record type, as far as the script showed `[my reading]`. Where Salesforce keeps
   the assignment it reports is not known: the snapshot holds no file that names it.

A thirteenth pair of the first kind is from a flow that names the object as the type of a record variable
(`objectType`), which the reader of flows does not read yet. It is a fault the gate corrects, in a pull request of its
own, and the conditions below keep it an error until then.

Each pair is the error `REFERENCE_MISSED` of the analysis (record
[0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)). Record
[0159](0159-a-flow-reaches-the-object-of-a-lookup-through-the-field.md) counts a pair from a flow to an object apart
where the flow names a lookup field whose file says that it leads to the object. A standard field such as `WhatId` has
no file, and a field that leads to many objects names none of them in a way a file of the snapshot holds.

## Decision

**A pair Salesforce reports from a flow to an object, which the analysis lacks, is counted in the field `polymorphic`
of the cross-check, and a pair from a knowledge article type to a record page of it in the field `recordPage`. Neither
is an issue.** The analysis makes no reference for either.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **`polymorphic` holds a pair from a flow to an object where three things hold** (`polymorphicOf` of
   `engines/cross-check.ts`):
   - the analysis has from the flow, or from an element or a resource of it, a reference to a lookup field that the
     description of the org gives more than one object;
   - the object of the pair is among the objects of that field, as the description gives them;
   - and no file of the flow holds the name of the object of the pair as a word, without regard to case.
     The first asks for the field, not its object. A flow that refers only to the object, as the four others do as far
     as the script showed, does not count: nearly every object has the owner field `OwnerId`, which leads to a user and
     a group, so that any pair to `User` or `Group` from a flow that refers to an object would be counted where no file of
     the flow names it. The third
     keeps a pair an error where the flow names the object in a way no reader reads yet, as the thirteenth pair does.
     The second needs the description of the org: an object it did not describe gives no field, and a pair through it
     stays an error. The model of the standard objects (record [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md)) does
     not count, as it holds no object of the org.
2. **`recordPage` holds a pair from an object to a Lightning page where three things hold** (`recordPageOf`):
   - the name of the object ends with `__kav`, the suffix of a knowledge article type, as the evidence is of one;
   - the file of the page is a `FlexiPage` whose `type` is `RecordPage`;
   - and its `sobjectType` names the object, without regard to case.
     A record page of any other object that Salesforce reports and nothing assigns stays an error, until an org shows
     that Salesforce reports such a pair.
3. **Both are counted only where the analysis lacks the pair**, after every reason before them, in the order of the
   fields: `notRead`, `noMetadata`, `throughLookup`, `byApplication`, `ofAggregate`, then `polymorphic` and
   `recordPage`, then `notFollowed`.
4. **An answer does not follow such a pair.** An answer about the object of a pair of the first kind does not hold the
   flow, as no reference leads from the field to the object: a record of the object can be the value of the field when
   the flow runs, as one of any other object the field leads to can, and the flow does not depend on the object more
   than on the others `[my reading]`. An answer about the page of a pair of the second kind does not hold the object, and
   one about the object does not hold the page: where Salesforce assigns the page to the object, the snapshot does not
   show it, so an impact answer about the page can miss that it is assigned. The record says so; the answer does not.
5. **The analysis of the cross-check reads files only for these two reasons.** `api/analysis.ts` hands the cross-check
   the lookup fields of the descriptions that lead to more than one object, a function that says whether the files of a
   component hold a name as a word, and one that reads the object of a record page from its file with the reader of the
   engine (`extraction/xml.ts`). Both functions read a file only for a pair that no other reason counts. A file that
   cannot be read, and a component of which no file is known, give no reason. The files of two components whose names
   differ only in case, which have one key (record [0145](0145-own-components-whose-names-differ-only-in-case-share-a-retrieve.md)),
   are read together.
6. **`pairs` is the sum of `agreed`, `coveredByPart` and the lengths of the lists**, the two new ones among them. In
   `--json` both fields are always there, as lists of pairs with `from` and `to`, sorted as the others are. A comparison
   stored by an earlier version has neither: it is read with them empty, and such a pair stays in its `missed` until
   `orglens analyse` compares again, as record [0110](0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md)
   says of `noMetadata`.
7. **The text output** adds to the sentence of the counts that the analysis "counts apart N from a flow to an object that
   a lookup of several objects can lead to" and "N from a knowledge article type to its record page", and lists the pairs
   below it with a sentence that says why they are no error. **The read step of "Live org"** prints each such pair on a
   line of its own, as it prints the other lists.

## Consequences

- In the next snapshot of the org of work package 5, the eight pairs of flows that name such a field and the pair of
  the knowledge article type move out of `missed`, `[my reading]` as far as the files of the snapshot are as the script
  showed them. The four pairs of flows that name only `ProcessInstance` or `ContentDocumentLink` stay errors. They move
  only where the org described that object and the analysis has from the flow a reference to its lookup field of
  several objects (`TargetObjectId`, `LinkedEntityId`), which the script did not show. The snapshot shows it.
- A pair of a flow that refers to such a field is counted apart, though the flow may name the object of the pair in
  another way the analysis does not read, where no file of the flow holds its name: by an id or in a text that is
  built. Such a flow was not seen. A flow that refers to an owner field (`OwnerId`) has a pair to `User` or `Group`
  counted apart so, where no file of the flow names the object.
- A flow whose analysis left a `PATH_NOT_FOLLOWED` keeps that warning, and it bears on an answer as before. A pair
  counted apart from such a flow can be one through the relationship that was not followed, not through the field.
  The warning still says that the analysis may miss it.
- The descriptions name an object by the name the org listed it with. An object of a package that came back without
  the prefix of its package (record [0047](0047-what-the-org-says-where-the-library-falls-short.md)) has
  another key in the snapshot, and a pair to it stays an error `[my reading]`.
- Whether the test org reports either kind is not measured: the fixture project holds no flow that names a field of more
  than one object and no knowledge article type. The test org missed no pair in run 78 of "Live org".
- `engines-cross-check.test.ts` holds both reasons with every condition and its negative, and that `throughLookup`
  and `byApplication` count a pair first. `analysis-cross-check-files.test.ts` holds the lookups by field, the match of
  a word and the record page. `org-cross-check.test.ts` holds a snapshot of the mock org that describes a field the
  flow refers to with a second object and reports the pair to it, and a stored comparison without the fields.
  `packages/cli/test/cross-check.test.ts` holds the text and the JSON.
