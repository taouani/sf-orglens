# 0196. A record variable of a flow names its object

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0061](0061-the-elements-of-a-flow.md), its points 10 and 12 and its consequences: the object a variable
  declares (`objectType`) is read, and is `references` without `op`

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left an error `REFERENCE_MISSED` from a flow to an
object, where a script of the maintainer showed that only a record variable of the flow names the object. Record
[0193](0193-two-kinds-of-pair-that-no-file-names-are-counted-with-a-reason.md) kept it an error, as a fault the gate
corrects in a pull request of its own. The variable was of this form (the names here are made up):

```xml
<variables>
    <name>Lantern</name>
    <dataType>SObject</dataType>
    <isCollection>false</isCollection>
    <objectType>Wick__c</objectType>
</variables>
```

Record 0061 says which object such a variable holds a record of (point 7), so that a path from it is followed, and
lists the object a variable declares among what is not read and gives no reference, so that a variable that declares a
value not built like a name gets no warning (point 10). Salesforce reports the pair.

## Decision

**A record variable of a flow refers to the object it declares, and so does a transform that makes a record.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A record variable refers to its object.** An element `variables` whose `dataType` is `SObject`, one record or a
   list, `references` the object of its `objectType`, `confirmed`, with the origin `parser:flow` and the `via`
   `object`, from the component of the variable (`Flow:<flow>#element:<name>`). It has no `op`: the variable does
   nothing to the records. A value that is not built like a name, such as a token of a build tool, is the warning
   `NAME_NOT_READ`, as for every other object of a flow (record 0061, point 10), and the variable holds a record of no
   known object, as before. A variable of another type names no object.
2. **A transform that makes a record refers to its object the same way.** It already sets fields of the object its
   `objectType` declares. No file of the fixture, of the public codebases or of the org showed one, so that Salesforce
   reports its pair is not known `[my reading]`.
3. **Verdicts.** The line of `RULES` for what a flow names in any way judges the reference: a flow refuses the delete
   of the object. That Salesforce refuses the delete of an object that only a record variable names was not asked of
   the test org `[my reading]`.
4. **Key v5 adds five references to files of older versions.** The four flows of the fixture project that hold a
   record variable keep their files, and key v5 adds a reference for each of their five variables, each with a note
   that names this record. The files are of Phase 2. The older versions stay as their phases were scored with them,
   and the tests of the older versions hold key v5 without these five (`ADDED_TO_OLDER_FILES` of
   `fixture-key.test.ts`). Version 3 added entries of Phase 3 to files of Phase 2, but no record before this one
   added an entry of the phase of a file to it after that phase closed: the correction is in what the analysis reads,
   and not in the project.

## Consequences

- An answer about an object holds each record variable of it, and behind it its flow. In the fixture project, the
  answer about `Invoice__c` holds four more elements, all of flows it already held. The answers about the five
  variables hold what refers to their flows.
- `flow-negative/expected.yaml` holds the reference of the one record variable of its flows.
- Of the public codebases, 13 record variables of Apex Recipes, Nebula Logger and Coral Cloud refer to their objects,
  each one of which the codebase holds a file, and the 4 of PMM give the warning `NAME_NOT_READ` for the token before
  their object. Each was held against its file, and the digests of the check by hand moved
  (`docs/research/phase-2/public-codebases.md`). No codebase holds a transform.
- Every flow of the fixture project that holds a record variable names its object in another element too, so the
  cross-check of the test org shows no new pair `[my reading]`.
- In the next snapshot of the org of work package 5, the pair is found `[my reading]`.
- Not done: the Apex class that a variable of the type `Apex` declares (`apexClass`), of which no snapshot showed a
  pair missing, and the object of a picklist.
