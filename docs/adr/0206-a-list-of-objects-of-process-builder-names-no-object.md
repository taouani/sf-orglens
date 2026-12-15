# 0206. A list of objects that Process Builder writes in a flow names no object

- Status: Accepted
- Date: 2026-12-15
- Decisions: none (a correction of work package 5 of the correctness gate, under the choice the maintainer made on 14
  December 2026 to count such pairs with a reason, with the choices the author made in it, which the maintainer can
  strike)
- Changes: [0193](0193-two-kinds-of-pair-that-no-file-names-are-counted-with-a-reason.md), point 1: of the file of a
  flow, the list of objects that Process Builder writes for a field a process sets holds no word

## Context

Record [0193](0193-two-kinds-of-pair-that-no-file-names-are-counted-with-a-reason.md) counts a pair that Salesforce
reports from a flow to an object, and that the analysis lacks, in `polymorphic` where three things hold: the analysis
has from the flow a reference to a lookup field that the description of the org gives more than one object, the object
of the pair is among them, and no file of the flow holds the name of the object as a word. The third condition keeps a
pair an error where the flow names the object in a way no reader reads yet.

The third snapshot of work package 5 left three pairs from a flow to one custom object that the third condition kept
errors. Each of the three flows is a process of Process Builder, and refers to `WhatId` of `Task`, which the
description of the org gives many objects, the object of the pair among them. A script of the maintainer printed the
lines of the files of the three flows that hold the name of the object, with the lines before them. In each, the only
such line is the value of a `processMetadataValues` element whose `name` is `leftHandSideReferenceTo`, a text that
lists objects separated by `;`, as `Account;Asset;...`, and the element before it is the label of the field,
`leftHandSideLabel`, `Related To ID`. The script printed no line that says which element holds the two. In the process
of the fixture project, and in the flows of the public codebases, both stand in an assignment of a field that the
process sets (`inputAssignments`), with an empty list. Process Builder writes the list beside a field the process sets
and lists the objects that the field can lead to `[my reading]`: it names every object of the field, not one the flow
depends on.

The reader of flows reads no value of Process Builder but `ObjectType`, the object a process starts on
(`NO_ELEMENTS` of `extraction/flows.ts`): such a list gives no reference. It made the third condition fail only because
the word check reads the whole file.

## Decision

**In the text of a file of a flow that the word check of record 0193 reads, each `processMetadataValues` element whose
`name` is `leftHandSideReferenceTo` and whose value lists more than one object is left out, with its value**
(`PROCESS_BUILDER_TARGETS` of `api/analysis.ts`). The analysis, its references and the other reasons of the cross-check
do not change.

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only that name.** The other values of Process Builder stay in the text. `ObjectType` names the object a process
   starts on, which the flow depends on, and no other value was seen to list objects.
2. **Only a list of more than one object**, a value that holds a `;`. A value of one object names the object a field
   of one object leads to, which the flow depends on, and it stays in the text.
3. **Only the files of a component of the type `Flow`**, in the form of a project or of the Metadata API. The file of
   a component of another type that holds the same text is read as before, also where its path ends as that of a flow.
4. **Only the element as Process Builder writes it**: its `name`, then its `value` with one `stringValue`, with white
   space between them. An element of another form stays in the text, and a pair whose object only it names stays an
   error.
5. **The text a file holds once the elements are left out is the one the word check reads for every name**, also for
   a name that is not the object of a pair of the list.

## Consequences

- Once the third snapshot of the org of work package 5 is analysed again, by `orglens analyse` or in the next
  snapshot, the three pairs move from `missed` to `polymorphic` `[my reading]`, as far as the files of the three flows
  are as the script showed them.
- A process whose list names the object, and that also names the object elsewhere in its file, keeps the pair an error,
  as before.
- The cross-check runs only for a snapshot of an org, so no count of the tests of the fixture project or of the public
  codebases can move. Their files hold the element only with an empty value.
- `analysis-cross-check-files.test.ts` holds two such lists in a flow of a project and one in a flow of the form of the
  Metadata API, and keeps in the text a list beside a value that names the object, a list of another name
  (`rightHandSideReferenceTo`), a list of one object, an element of another form, and the same text in a class and in
  a document whose path ends with `.flow`.

## Not done

- Whether the test org reports such a pair is not measured: the fixture project holds no process of Process Builder
  that sets a field of more than one object.
- Which element holds the three lines of the org of work package 5 was not printed.
