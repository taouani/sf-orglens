# The process discovery trial

This folder holds the trial of process discovery: can code alone, with no language model, list the business processes of
a Salesforce project so that they match what its documentation says it does? The approved plan is
[docs/plans/process-trial.md](../../docs/plans/process-trial.md), and record
[0244](../../docs/adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md) says why it runs beside the
correctness gate. The folder is not part of the engine and is not shipped.

**What is built so far is the ground and the facts** (work packages 1 and 2): the invented project, the keys of the
development data, the reader of a stored snapshot, the scorer with its sheets and numbers, and the facts that both
finders rest on. There is no finder yet, and so no command that makes a report. The scorer has only been tried on reports
made by hand.

## What is here

| File                       | What it is                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `fixture/waiver-sfdx/`     | An invented project with two processes, and the rows of its two configuration objects in `exports/`. |
| `fixture/keys/`            | The answer keys of the two projects for development, `waiver-sfdx` and `fixtures/billing-sfdx`.      |
| `src/snapshot.ts`          | Reads a stored snapshot, with the workspace database opened read-only.                               |
| `src/answer-key.ts`        | The types and the reader of an answer key.                                                           |
| `src/manifest.ts`          | The types and the reader of a manifest.                                                              |
| `src/report.ts`            | The types and the reader of the process report, `process-report/0-trial`.                            |
| `src/names.ts`             | When a name of a key means a name of a report.                                                       |
| `src/score.ts`             | Rules 1 to 6 of the match rule.                                                                      |
| `src/sheets.ts`            | The judging sheet with rule 7, the list of misses, and the sample with the draw of rule 8.           |
| `src/facts/`               | What the automation of a snapshot does and what sets it off. The section "The facts" says more.      |
| `src/run-folder.ts`        | The folder of a run: what is written into it, and what is read from it.                              |
| `src/tally.ts`             | The file of numbers.                                                                                 |
| `src/checked.ts`, `csv.ts` | Checks of what a file gives, and CSV.                                                                |
| `src/numbers.ts`           | The command that writes the numbers of a run, or of a set of runs.                                   |
| `src/check-key.ts`         | The command that checks keys before they are sealed.                                                 |
| `test/`                    | The tests. They run with `pnpm run test`.                                                            |

## Commands

Node.js runs the TypeScript files as they are. From the root of the repository:

```sh
# What is wrong with a key, with the line, and what may not be meant. For every key, before it is sealed.
node trial/process/src/check-key.ts <key.yaml> [<key.yaml> ...]

# The numbers of one run, once its sheets are filled in. Before the judging it gives mark 1 and leaves mark 2 open.
node trial/process/src/numbers.ts <folder>

# The same, and how its report differs from the one of another run: the reference app of the org against the one of Git.
node trial/process/src/numbers.ts <folder> --against <folder>

# The runs of a set taken together, of one finder. It draws the sample and writes it as `sample.csv`. Run it again once
# the maintainer has filled in that sheet.
node trial/process/src/numbers.ts --set <name> --out <folder> <folder> [<folder> ...]
```

The first command of the plan, `src/run.ts`, comes with the first finder. It will read a manifest, open the snapshot,
run the finder and call `writeRun`, which is there.

### The manifest

Paths are relative to the folder of the manifest. `key`, `families` and `configuration` may be left out: without a key
the run is not scored, and without `families` it measures all three.

```yaml
version: 1
project: waiver-sfdx # the project the key names
workspace: ../workspace # the folder with the orglens.toml
source: waiver-sfdx # the name of the source in that workspace
key: keys/waiver-sfdx.yaml
families: [approval, care, other]
configuration:
  - object: Waiver_Step__c
    export: exports/Waiver_Step__c.csv
    selects: [Waiver_Kind__c] # only where Apex reads the rows. Each field is counted as a hint.
```

### The folder of a run

| File                  | What it is                                                                                                                  | Filled in by   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `process-report.json` | The report of the finder.                                                                                                   |                |
| `judging-sheet.csv`   | One row per listed process. The columns `verdict`, `changed match` and `remark` are for the judge.                          | The key writer |
| `misses.csv`          | One row per process or variant that was not found. The column `cause` is for the runner.                                    | The runner     |
| `key.yaml`            | The key as the run used it.                                                                                                 |                |
| `run.json`            | Time, peak memory, number of components, the families, and the number of hints of the manifest.                             |                |
| `numbers.json`        | The file of numbers. It holds numbers, words of fixed lists and names of projects, and no name of a process or a component. |                |
| `sample.csv`          | In the folder of a set only: the judged processes that were drawn. The column `your verdict` is for the maintainer.         | The maintainer |

- A `verdict` is `recognised`, `partly recognised` or `not recognised`. A sheet with no verdict counts as not judged. A
  sheet with some of them is refused.
- `changed match` is left empty where the proposed match is right. Otherwise it holds the id of one process of the key,
  or `none`.
- A `cause` is one of `no-start-found`, `start-not-taken`, `chain-breaks-in-apex`, `chain-breaks-at-managed-package`,
  `chain-breaks-elsewhere`, `outcome-not-found`, `outcome-no-literal`, `variants-not-exported`,
  `variants-kept-elsewhere`, `merged`, `listed-as-housekeeping`, `no-automation` and `other`, in the order of the list of
  the plan. A variant of a process that was not found takes the cause of its process where its own is left empty.
- A run writes into a folder outside the repository, and never over another run.

### The key

The format is in the plan. Two things about it are decided here: `who` may be left out where nobody starts a process,
such as a schedule, and `roles` and `not_processes` may be left out altogether. An unknown field is an error, and so is
a `count` below the number of variants that are written out.

## The facts

`readFacts(snapshot, configuration)` of `src/facts/facts.ts` gives everything a finder needs of a snapshot, and
`linksFrom(facts, effect)` what an effect sets off. Both only read. The facts are:

| Part                   | What it holds                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flows`                | Each flow with what starts it, its scheduled paths, and its steps: the ways that lead on, `when` a step is reached, the outcomes of a decision, lookups, actions, the fields of a screen, and stage steps. |
| `rules`, `actions`     | Each workflow rule with its condition, and each field update, mail, task and message a rule or an approval process starts.                                                                                 |
| `approvals`            | Each approval process with its entry condition, its steps and approvers, and what it does on submit, approve, reject and recall.                                                                           |
| `apex`                 | Triggers, what each method calls, reads and writes, the classes above a class, and who calls Apex from outside.                                                                                            |
| `objects`              | Labels, fields with their values and whether their history is tracked, record types and paths.                                                                                                             |
| `exports`              | The rows of the configuration objects, by object and by id.                                                                                                                                                |
| `effects`, `listeners` | The two forms below, of the automation that is active.                                                                                                                                                     |
| `stateFields`          | The picklists with a path, or with two of the other three signs, and what gives each sign.                                                                                                                 |
| `unknowns`             | Everything that was not read, by the kinds of the plan, with its name and place.                                                                                                                           |

**An effect** is a record that is created, changed, deleted or restored, with the fields that are set and every value
each can get. It says whether it is a save of its own or a part of the save that set its automation off (`save`),
whether it runs later, and what is known of the record beforehand (`before`), from the start of the flow, its decisions
and the filters of the step. **A listener** is a flow, a process of Process Builder, a workflow rule or a trigger, with
its object, its events and its condition. An effect of an approval process is linked as any other, and `linksOfSubmit`
and `linkOfUser` of `links.ts` say which approval process a record can enter, by a flow and by a user.

**A condition** has one form, whatever wrote it: tests joined by and, or and not, also by a logic such as
`1 AND (2 OR 3)`. The formulas of flows and rules are read into it where they are made of comparisons, `AND`, `OR`,
`NOT`, `IF`, `ISPICKVAL`, `ISBLANK`, `ISCHANGED`, `ISNEW` and `PRIORVALUE`. The answer to one is yes, no, or open, and an
open one names the parts nobody can decide, in the words of the source. Any other function in a formula leaves its part
open. That is not counted as an unknown.

### What was decided where the plan leaves room

- **A value is known only where the source writes it out.** Of a formula such as `IF` or `CASE` that is each value
  it can give. What a user types, what is computed and what a field of another record holds is not known, and a test of
  it is open.
- **A new record that is not given a field has its default or nothing**, since the source does not say which. A default
  is an open answer for that reason. A field without a default is empty, and a checkbox without one is `false`.
- **Two texts in other letters are neither the same nor different.** The answer is open. So it is for the label of a
  picklist value where a condition should hold its name.
- **A field counts as changed where it is set**, unless what was known of it before says that it held the value already.
- **What is set in a save that goes on links only where the listener tests it.** The save sets the listener off with or
  without it.
- **A state field has to be a picklist.** A path shows that a field is one. A field with the signs whose type no file and
  no description says is counted, and is none. A value Apex writes is not read yet, so it does not count as a sign.
- **A flow without a status counts as active**, since a repository can leave that to the deployment.
- **No workflow rule runs on an answer in an approval process**, unless a field update asks for the rules to be
  looked at again. Then the link is `probable`.
- **Names of users are not kept.** An approver or an assignee that is one user is kept by the type alone. Queues,
  roles and groups keep theirs.

### What was not checked

Which automation runs in a save, and in which order, follows the order of execution as I know it from the documentation
of Salesforce: flows before the record is stored by their `triggerOrder`, then triggers, then workflow rules with their
field updates, then flows after it. No org confirmed it. Where the order is not given, a link is `probable` with the open
part "the order in the save". Which fields have the values of a standard value set is said by a table in `objects.ts`, for no
file says it. A test holds its names against the Salesforce library, and its fields against the model of the standard
objects that the engine ships, as far as that has them.

### What is counted and not read

A reader marks each element it takes, and what is left at the end is counted. The tests make one flow, one workflow rule
and one approval process with every element that the types of the Metadata API know, and list what of it is counted.

- `element-not-read`: transforms, the conditions of collection filters, visibility and validation rules of screens, exit
  conditions of stages, operators on dates such as `IsToday`, `In` and `NotIn`, triggers of a flow other than records,
  platform events and a schedule, a formula that does not parse, a standard value set that is not in the table, an export or a column of it that is not there, and a file that cannot be read. Each component of a type
  without a reader is counted once: assignment, escalation and auto-response rules, entitlement processes, quick actions,
  and the others in `TYPES_NOT_READ` of `facts.ts`. What the analysis of the engine could not follow in Apex and in
  Lightning components is counted as `analysis:` and its code.
- `apex-condition-not-read`: each trigger, once.
- `apex-value-no-literal`: each write of a field in Apex. Work package 5 reads the literals among them.
- `page-script-not-read`: each script of a Visualforce page.
- `managed-package`: a flow or code whose content is hidden, a call into a class that is in no snapshot, and a field of a
  package that would be a state field if it were a picklist.

Elements that say nothing of what a flow does, such as places on the canvas, are left aside and not counted. `LEFT_ASIDE`
of `flow-file.ts` lists them.

### What is left to the packages after this one

- A chain through Apex: the calls are there, and nothing follows them. An effect of Apex holds the fields that the same
  method sets on the object. What a trigger sets on its own records without a save is in `writes` of the member only.
- The methods that a Visualforce page names in `action`, and whether it saves through its standard controller, are
  neither read nor counted.
- `readFacts` has no switch for Apex. A run without Apex leaves out the effects whose `by` is `apex` and the triggers.
- What a flow hands to a subflow is in `inputs` of the action of the step. Nothing binds it to the variables of the
  subflow yet, so a value that comes in that way is not known there.
- A flow can set itself off again. The link is there, as the condition says, and a chain has to stop at it.
- Change data capture: a listener on such an event is counted, and no effect leads to it.
- A name in a repository of a package does not carry the namespace of its own, and nothing here knows it.

## How the match rule is read

The rule is in the plan, under "When a listed process counts as one of the key". Where its text leaves a choice, the
scorer takes the most literal reading. These are the choices.

**Names**

1. Names are compared without regard to case, and nothing else is evened out: `Ask_For_A_Waiver` and `Ask for a waiver`
   are the same only where the second is the label.
2. The scorer reads nothing but the report, so it knows only the labels the report holds in its part `labels`.
3. The name of a workflow rule or an approval process holds its object, as in `Dispute__c.Dispute_Desk`. The name after
   the object counts as well.
4. A value of a key is compared as the text the file holds: `1.0` is not `1`.
5. The record type of the main record is one field, whether a key writes `RecordType`, `RecordTypeId`,
   `RecordType.DeveloperName` or `RecordType.Name`.

**Rules 1 and 2**

6. The kind of a start is not compared, only its component. A start of the kind `outside` is never shared, also where
   its words are the name of a component.
7. An outcome is shared when object, field and value are the same. One in words, and one whose value is no literal,
   never is.
8. A component that two starts of a key name counts as one shared start, and an outcome that is given twice as one.
9. The matches are given out from the best pair down: the pair with the most shared outcomes, then the most shared
   starts, then the key of the listed process and the id of the process of the key that sort first. So a process whose
   best match is taken gets its next best. The order is that of the characters, so `P10` stands before `P2`.
10. The match runs over all processes of the key, also of families the run does not measure. Those are left out when it
    is counted.
11. A split is a listed process that is left over and could match a process of the key. A merge is a process of the key
    that is left over and could match a listed one. Each counts once.

**Rules 4 to 6**

12. The selecting values are the same when both sides have the same fields with the same values, no more and no fewer.
    Where a key gives selecting values and a path, only the values are compared.
13. A variant that a key lists with a name only is not written out in full, so it counts by number.
14. The variants beyond the count of the key are the number listed less the count. For a process with the count 0 that
    is every listed variant.
15. Splits, merges, outcomes and misses are counted over the families the run measures.

**Rules 7 and 8**

16. **A listed process with several starts is not recognised as soon as one of them is named in `not_processes`.** That
    holds also where the process matches one of the key, so it can be found for mark 1 and not recognised for mark 2.
    The numbers count these cases apart (`notRecognisedByRule7AndMatched`). The judge cannot change such a verdict, and
    the maintainer can.
17. Every listed process counts in mark 2, also one of a family the run does not measure. A listed process has no family,
    so mark 2 is given per project and per set, and not per family.
18. The judge can name one process of the key for several listed ones. Mark 1 after the judging then takes the best of
    them by rule 2. One listed process cannot be given to two of the key.
19. The sample is drawn once every run of a set is judged. Two processes with the same key stand in the order of their
    projects. A row the maintainer leaves empty counts as not checked.
20. A mark with nothing to count is neither met nor missed (`null`).

**Numbers**

21. A listed process with starts of several kinds counts once under each of them.
22. The evidence counts the links of listed processes that match one of the key in a measured family. The unknowns are
    those of every listed process.
23. Where two reports are compared, the places of the evidence are left out, since an org hands out its files in other
    folders than a repository.

## What the report has beside the plan

The shape of the report is that of the plan, with three parts that may be left out. The example of the plan is read as it
stands there, and a test holds that.

- `labels`: the labels of the components, objects, fields and values a report names, by the key the engine writes, such
  as `CustomField:waiver__c.waiver_stage__c#value:upheld`. Without it no name of a key could be compared by label.
- `links`, on a process: its links by kind and tier, for the measure "Evidence that carried the finds".
- `coverage`: how many active flows, triggers, and components and pages that call Apex belong to a listed process, for
  the measure "Coverage".

A step can also be of the kind `delete` or `approve`, and names its approvers in `approvers`.

## The projects for development

**The waiver project** follows the section "Invented data for development" of the plan. A row of `Waiver_Rule__c` stands
for a pair of kind and amount band, and the rows of `Waiver_Step__c` below it are its chain of approvers. One chain has
its rows in the wrong order on purpose: `Step_Order__c` gives the order. The approver whose turn it is answers in
`Step_Answer__c`, and the flow `Waiver_Moves_On` hands the waiver on. The trigger on `Waiver__c` is not there yet, and
comes with the fourth work package.

No org has accepted this project. Its files were held once against the metadata types of `@jsforce/jsforce-node` 3.13.4.
The fields those types do not know are newer than they are, as far as I know: those of flows, `viewAllFields` of a
permission set and `processOrder` of an approval process. The engine takes a snapshot of it and analyses it without an
issue.

**The keys** were written by hand from the files, before any code that scores.

- The first process of the waiver key is the example of the plan. The second is the dispute the plan describes. It is
  care, since a customer complains and a desk answers, though it runs through an approval process.
- The billing project has no documentation of its processes, so its key is `read by hand`. A process there is what
  someone in billing would call one piece of work: to enter an invoice, to send it and chase it, to review it on the
  screen, and to pay it. The flows, rules and jobs that act on their own are part of the work they serve. The job that
  voids old invoices ends the chase, and the two components with the button "Pay" are one process. The key does not
  follow how a finder groups automation, so a split or a merge is to be expected there.

## Limits

- The finders are written with these two projects in view, so no result of the trial comes from them.
- The time, the memory, the coverage and the links have their place in the numbers. Nothing fills them yet.
- No file of the trial is covered by the coverage gate of the repository, and none is checked by dependency-cruiser.
