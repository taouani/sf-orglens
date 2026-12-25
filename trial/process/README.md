# The process discovery trial

This folder holds the trial of process discovery: can code alone, with no language model, list the business processes of
a Salesforce project so that they match what its documentation says it does? The approved plan is
[docs/plans/process-trial.md](../../docs/plans/process-trial.md), and record
[0244](../../docs/adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md) says why it runs beside the
correctness gate. The folder is not part of the engine and is not shipped.

**What is built so far is the ground** (work package 1): the invented project, the keys of the development data, the
reader of a stored snapshot, and the scorer with its sheets and numbers. There is no finder yet, and so no command that
makes a report. The scorer has only been tried on reports made by hand.

## What is here

| File                       | What it is                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `fixture/waiver-sfdx/`     | An invented project with two processes, and the rows of its two configuration objects in `exports/`. |
| `fixture/keys/`            | The answer keys of the two projects for development, `waiver-sfdx` and `fixtures/billing-sfdx`.      |
| `src/snapshot.ts`          | Reads a stored snapshot, with the workspace database opened read-only.                               |
| `src/answer-key.ts`        | The types and the reader of an answer key.                                                           |
| `src/manifest.ts`          | The types and the reader of a manifest.                                                              |
| `src/report.ts`            | The types and the reader of the process report, `process-report/0-trial`.                            |
| `src/names.ts`             | When a name of a key means a name of a report, and which components a kind of start can mean.        |
| `src/score.ts`             | Rules 1 to 6 of the match rule.                                                                      |
| `src/sheets.ts`            | The judging sheet with rule 7, the list of misses, and the sample with the draw of rule 8.           |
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
# The other run has to be of the same project and finder, and both with Apex or both without it.
node trial/process/src/numbers.ts <folder> --against <folder>

# The runs of a set taken together: of one finder, all with Apex or all without it, and of the same families. It draws
# the sample and writes it as `sample.csv`. Run it again once the maintainer has filled in that sheet.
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
- A run writes into a folder outside the repository, and never over another run. A report that could not be read back is
  refused before anything is written.

### The key

The format is in the plan. Two things about it are decided here: `who` may be left out where nobody starts a process,
such as a schedule, and `roles` and `not_processes` may be left out altogether. An unknown field is an error, and so is
a `count` below the number of variants that are written out, and a variant that names one field twice in `selects`, such
as `K__c` and `W__c.K__c`.

A value in `selects` can be empty (`''`), in a key and in a report. It stands for a blank cell of a configuration row,
which holds for every value.

`check-key.ts` also says what is not wrong and may still not be meant:

- a variant with neither `selects` nor `path`, and a process that no listed process can match;
- a start whose name an entry of `not_processes` has too, with or without its object in front. Two that are the same
  only by a label are not seen, since a key holds no labels;
- a selecting value or the value of a proof that stands without quotes and that YAML reads as something else, such as
  `1.0`, which it reads as `1`, or `~`. The scorer compares it as the text it is.

## How the match rule is read

The rule is in the plan, under "When a listed process counts as one of the key". Where its text leaves a choice, the
scorer takes the most literal reading. These are the choices.

**Names**

1. Names are compared without regard to case, and nothing else is evened out: `Ask_For_A_Waiver` and `Ask for a waiver`
   are the same only where the second is the label.
2. The scorer reads nothing but the report, so it knows only the labels the report holds in its part `labels`.
3. The name of a workflow rule or an approval process holds its object, as in `Dispute__c.Dispute_Desk`. The name after
   the object counts as well.
4. A value of a key is compared as the text the file holds, with or without quotes: `1.0` is not `1`, and `true` is the
   text `true`. An empty selecting value is the same as an empty one only.
5. The record type of a record is one field, whether a key writes `RecordType`, `RecordTypeId`,
   `RecordType.DeveloperName` or `RecordType.Name`. Its value is a component, so its label stands under the key the
   engine gives that, such as `RecordType:waiver__c.courtesy`. A report names a record type by its developer name.

**Rules 1 and 2**

6. The kind of a start limits the types its name can mean, by the table below, so that a page is not taken for the class
   of the same name. Nothing else of the kind is compared: a flow the key calls a `button` can be a `screen-flow` of the
   report. A start of the kind `outside` is never shared, also where its words are the name of a component.
7. An outcome is shared when object, field and value are the same. One in words, and one whose value is no literal,
   never is.
8. What is shared is counted one for one, in components and outcomes the listed process has. So a component that two
   starts of a key name counts as one, also where one of them writes its label, and so does an outcome that is given by
   its value and by its label. A start of the key that can mean two components counts as one too.
9. The matches are given out from the best pair down: the pair with the most shared outcomes, then the most shared
   starts, then the key of the listed process and the id of the process of the key that sort first. So a process whose
   best match is taken gets its next best. The order is that of the characters, so `P10` stands before `P2`. This is not
   the only reading of rule 2. In another one such a process gets no match, and beside that reading this one can raise
   mark 1. `matchesNotFirstChoice` counts the matches that are not the first choice of both of their sides.
10. The match runs over all processes of the key, also of families the run does not measure. Those are left out when it
    is counted.
11. A split is a listed process that is left over and could match a process of the key. A merge is a process of the key
    that is left over and could match a listed one. Each counts once.

| Kind of the start | What its name can mean                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `screen-flow`     | A flow                                                                                                                                     |
| `component`       | A Lightning web component or an Aura component                                                                                             |
| `page`            | A Visualforce page                                                                                                                         |
| `api`             | An Apex class                                                                                                                              |
| `record-change`   | A flow, a workflow rule or an Apex trigger, and an assignment, auto-response or escalation rule, which no finder reads yet                 |
| `button`          | An approval process, or what a button can open or run: a flow, a component, a page, an Apex class, a quick action, a custom button or link |
| `schedule`        | A flow, an Apex class, a workflow rule with an action that waits, or an escalation rule                                                    |

**Rules 4 to 6**

12. The selecting values are the same when both sides have the same fields with the same values, no more and no fewer.
    Where a key gives selecting values and a path, only the values are compared. One listed variant stands for one of the
    key, and of all the ways to give them out the one that finds the most counts, so the order of the lines in a key
    changes no count.
13. A variant that a key lists with a name only is not written out in full, so it counts by number, and any listed
    variant covers it, whatever it is. That favours the finders. `variantsFoundBy` says how many of the variants found
    were found by their values or path, and how many by number.
14. The variants beyond the count of the key are the number listed less the count. For a process with the count 0 that
    is every listed variant. A variant that is listed twice counts once: one with the same key, which the reader of a
    report refuses, or with the same selecting values and the same path. Two without selecting values are told apart by
    their keys.
15. Splits, merges, outcomes and misses are counted over the families the run measures.

**Rules 7 and 8**

16. **A listed process with several starts is not recognised as soon as one of them is named in `not_processes`.** That
    holds also where the process matches one of the key, so it can be found for mark 1 and not recognised for mark 2.
    The numbers count these cases apart (`notRecognisedByRule7AndMatched`). The judge cannot change such a verdict, and
    the maintainer can. An entry has no kind, so it goes by the name alone: one that is meant for a page also takes a
    class of the same name. `check-key.ts` says where that touches a start of the key.
17. Every listed process counts in mark 2, also one of a family the run does not measure. A listed process has no family,
    so mark 2 is given per project and per set, and not per family. One that belongs to another family can move the mark
    either way: down where it is recognised, and up where it is not. So `mark2WithoutOtherFamilies` stands beside it: mark
    2 without the listed processes that match, after the judging, a process of a family the run does not measure. One that
    matches none stays in both.
18. The judge can name one process of the key for several listed ones. Mark 1 after the judging then takes the best of
    them by rule 2. One listed process cannot be given to two of the key.
19. The sample is drawn once every run of a set is judged. Two processes with the same key stand in the order of their
    projects. A row the maintainer leaves empty counts as not checked.
20. A mark with nothing to count is neither met nor missed (`null`).

**Numbers**

21. A listed process with starts of several kinds counts once under each of them.
22. The evidence counts the links of listed processes that match one of the key in a measured family. The unknowns are
    those of every listed process.
23. Where two reports are compared, each part of the processes that both list is held against the other, and the
    housekeeping and the unknowns too. The order of the steps is a part of its own. The order of the fields on a screen
    and of the approvers of a variant belongs to its part, and the order of any other list makes no difference. Left out
    are the places of the evidence and of the housekeeping, since an org hands out its files in other folders than a
    repository, and the links, the labels and the coverage of the report.
24. `passes` of a set says whether both marks are met. The marks count the runs with Apex, so it is `null` for a set of
    runs without it, and as long as one mark is open and the other is not missed. It does not wait for the maintainer:
    `sampleDrawn` and `sampleChecked` stand beside it and say how far the sample is checked.

## What the report has beside the plan

The shape of the report is that of the plan, with three parts that may be left out. The example of the plan is read as it
stands there, and a test holds that.

- `labels`: the labels of the components, objects, fields and values a report names, by the key the engine writes, such
  as `CustomField:waiver__c.waiver_stage__c#value:upheld`, or `RecordType:waiver__c.courtesy` for a record type. Without
  it no name of a key could be compared by label. The engine makes no key of a name with a line end, so such a value has
  no label.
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
  follow how a finder groups automation, so a split or a merge is to be expected there. One variant, `P3-V1`, says what
  the screen is meant to do, and its files hardly allow it. A comment beside it says why.

## Limits

- The finders are written with these two projects in view, so no result of the trial comes from them.
- The time, the memory, the coverage and the links have their place in the numbers. Nothing fills them yet.
- No file of the trial is covered by the coverage gate of the repository, and none is checked by dependency-cruiser.
