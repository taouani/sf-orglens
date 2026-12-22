# 0222. A flow that runs a batch job refers to its definition

- Status: Accepted
- Date: 2026-12-21
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) showed on a
  large org, which the gate corrects because the analysis missed references, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0164](0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md), in its decision and its consequences:
  an action of the type `batchJobAction` refers to what it runs too

## Context

Record 0164 reads an action of a flow of the type `outboundMessage`, `quickAction`, `component`, `lwcComponent` or
`generatePromptResponse` as a reference to what it runs, by the table `STARTS` of `extraction/flows.ts`. An action of
any other type gives no reference and no warning. The record says so in its consequences: such an action "still names
nothing that is read. The large org showed no pair for one."

In work package 5 of the correctness gate the maintainer analysed a snapshot of a second large org. Its Dependency API
reported a pair from a flow to a component of the type `BatchProcessJobDefinition` for each flow of the org that runs
a batch job, and the analysis had none of them: each is the error `REFERENCE_MISSED` (record
[0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)), and the errors make the analysis incomplete.

The script of the gate printed the lines of each such flow that hold the type and the name of an action. In every one
the action has the `actionType` `batchJobAction`, and its `actionName` is the name the org lists the definition with,
alone: no object in front of it and no namespace.

`batchJobAction` is a value of `InvocableActionType` in `@salesforce/types`, which the test of the types of action
holds the table against. `BatchProcessJobDefinition` is a type of the Metadata API that the Salesforce library knows,
of the feature Batch Management: a definition says which flow the job runs for each part of its records, and where the
records come from.

## Decision

**An action of a flow of the type `batchJobAction` refers to the definition of the batch job of its name, `confirmed`,
with the origin `parser:flow` and the `via` `action`** (`STARTS` of `extraction/flows.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The definition is named by its name alone**, as a prompt template is. A name that is not built as one is the
   warning `NAME_NOT_READ`, and a definition that the snapshot does not hold is `unresolved`, as for every other action
   of the table.
2. **The action `references` the definition**, as point 5 of record 0164 says of an alert: only an Apex class and a
   flow are `calls`.
3. **The definition itself is not read.** Its file names the flow the job runs and can name an object and fields. The
   type is not analysed, so an answer about what refers to a component lists it in `notCovered`, as any type the
   analysis does not read whose components can name a type of the answer (record
   [0073](0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md)). An answer about the flow a job runs
   therefore does not hold the flow that starts the job.
4. **No line of the rules is written for it.** The line for a flow holds (record
   [0122](0122-the-verdicts-of-a-change.md)): a flow refuses the delete of what it names, in any way no other line
   names, so a flow that runs the job is `refused`. What Salesforce says of the delete of a definition that a flow
   runs is not measured, as record 0164 says of a local action and of a prompt template. Run 55 of "Live org" showed
   that Salesforce lets an outbound message go that a flow sends, so the verdict can be too strong. A line of the
   rules cannot say `unknown` for one way of one type, and a verdict that is too strong does not hide a result.
5. **The fixture project does not hold the case.** Batch Management comes with some products of Salesforce, whether
   the test org has it is not known, and a deploy that fails costs the whole run of "Live org", as run 53 showed
   (record 0164). The test of the reader holds the three forms: a definition of the snapshot, one it does not hold,
   and a name that is none.
6. **The parameters of the action and `nameSegment` are not read**, as points 6 and 7 of record 0164 say.

## Consequences

- An analysis of an org whose flows run batch jobs has those pairs, and the errors `REFERENCE_MISSED` for them go with
  the next analysis of the snapshot, where the snapshot holds the file of each definition. No new snapshot is needed
  then. A definition that the org lists and did not hand out leaves the reference `unresolved` and the pair missed.
- The form of the name was read in the output of the script of the gate, for every missed pair of that org. That the
  analysis of that org agrees with its Dependency API in each of them is not verified until the maintainer analyses the
  snapshot again.
- An answer about a definition of a batch job holds the flows that run it. For `--change delete` each of them is
  `refused`, by the line for a flow, which no validation holds for this action (point 4).
- Whether the test org reports such a pair is not measured, since the fixture project holds none (point 5).
- Not done: the reading of a definition (point 3). Until it is read, a chain from the flow that starts a job to the
  flow the job runs, and to what that flow reads and writes, ends at the definition.
- Not done: an action of another type that can name a component of the org, such as `dataProcessingEngineAction`,
  `decisionTableAction`, `runExpressionSet` or `externalService`, still names nothing that is read, without a warning.
  No org showed a pair for one. A warning for every type the table lacks would stand at each standard action of
  Salesforce, which names nothing of the org, so it is not written.
