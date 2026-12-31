# The process discovery trial

This folder holds the trial of process discovery: can code alone, with no language model, list the business processes of
a Salesforce project so that they match what its documentation says it does? The approved plan is
[docs/plans/process-trial.md](../../docs/plans/process-trial.md), and record
[0244](../../docs/adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md) says why it runs beside the
correctness gate. The folder is not part of the engine and is not shipped.

**What is built so far is the ground, the facts and both finders, with Apex in their chains** (work packages 1 to 5
and 7): the invented project, the keys of the development data, the reader of a stored snapshot, the scorer with its
sheets and numbers, the facts that both finders rest on, a finder that follows flows, workflow rules, approval
processes and Apex, also from a Lightning component or a Visualforce page, and a finder that follows the state of a
record. What both finders gave on six public projects and on an invented app is in
[`docs/research/process-trial`](../../docs/research/process-trial/README.md): the trial does not pass.

**A second part writes a first draft for somebody who does not know the org**
([docs/plans/process-draft.md](../../docs/plans/process-draft.md), record
[0251](../../docs/adr/0251-a-second-part-of-the-process-trial-drafts-the-processes-of-an-org.md)). Of it, round 1 is
built, the draft by rules, and on two fresh public projects it misses its marks
([results](../../docs/research/process-draft/README.md)). Round 2 (record
[0258](../../docs/adr/0258-round-2-of-the-process-draft-goes-on-after-a-miss.md)) sorts the draft better and tests a
language model beside the rules, which does much better
([results](../../docs/research/process-draft/round-2.md)). The section "The draft" says what it is, and what changed in the
finders for it stands with each of them. The numbers of the first part can be measured again only at the commit that its results name.

## What is here

| File                         | What it is                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `fixture/waiver-sfdx/`       | An invented project with two processes, and the rows of its two configuration objects in `exports/`.  |
| `fixture/keys/`              | The answer keys of the two projects for development, `waiver-sfdx` and `fixtures/billing-sfdx`.       |
| `src/snapshot.ts`            | Reads a stored snapshot, with the workspace database opened read-only.                                |
| `src/answer-key.ts`          | The types and the reader of an answer key.                                                            |
| `src/manifest.ts`            | The types and the reader of a manifest.                                                               |
| `src/report.ts`              | The types and the reader of the process report, `process-report/0-trial`.                             |
| `src/names.ts`               | When a name of a key means a name of a report, and which components a kind of start can mean.         |
| `src/score.ts`               | Rules 1 to 6 of the match rule.                                                                       |
| `src/sheets.ts`              | The judging sheet with rule 7, the list of misses, and the sample with the draw of rule 8.            |
| `src/facts/`                 | What the automation of a snapshot does and what sets it off. The section "The facts" says more.       |
| `src/finder/`                | The finder from flows. The section "The finder from flows" says more.                                 |
| `src/lifecycles/`            | The finder from lifecycles. The section "The finder from lifecycles" says more.                       |
| `src/draft/`                 | The draft of a report, its questions and answers, and its marks. The section "The draft" says more.   |
| `judged/`                    | What a judge said of the entries of both finders, before round 1 of the second part.                  |
| `measured/`                  | What the first part was measured with, in `fresh/` and `round-2/` the new projects of the second one. |
| `src/run.ts`                 | The command that runs a finder and writes the folder of the run.                                      |
| `src/draft.ts`               | The command that writes the draft of a run and the file with its questions.                           |
| `src/marks.ts`               | The command that prints the marks of the second part for some runs.                                   |
| `src/model.ts`, `src/model/` | What the test of a language model needs. The section "The draft" says more.                           |
| `src/check-names.ts`         | The command that searches files for names of a project.                                               |
| `src/search-names.ts`        | The search itself: which names there are, and in which forms a line can hold one.                     |
| `src/run-folder.ts`          | The folder of a run: what is written into it, and what is read from it.                               |
| `src/tally.ts`               | The file of numbers.                                                                                  |
| `src/checked.ts`, `csv.ts`   | Checks of what a file gives, and CSV.                                                                 |
| `src/numbers.ts`             | The command that writes the numbers of a run, or of a set of runs.                                    |
| `sample/process-report.json` | The sample report. The section "The sample report" says how to read it.                               |
| `src/check-key.ts`           | The command that checks keys before they are sealed.                                                  |
| `test/`                      | The tests. They run with `pnpm run test`.                                                             |

## Commands

Node.js runs the TypeScript files as they are. From the root of the repository:

```sh
# Find and score.
node trial/process/src/run.ts <manifest.yaml> --finder <flows|lifecycles> --out <folder> [--no-apex] [--no-words]

# The draft for a reader, `draft.md`, and `answers.yaml` with its questions, into the folder of the run. Run it again
# once some are answered. `--answers` takes the answers of an earlier run.
node trial/process/src/draft.ts <folder> [--answers <answers.yaml>]

# The marks of the second part, for each run and all together, by the verdicts of a judge.
node trial/process/src/marks.ts --judged trial/process/judged/<flows|lifecycles>.csv <folder> [<folder> ...]

# Which names of the project of a manifest stand in some files. For a change that was made with a real org in view, on
# the computer that holds its snapshot, before the change is merged. What it prints stays there.
node trial/process/src/check-names.ts <manifest.yaml> <file or folder> [<file or folder> ...]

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

`run.ts` opens the latest snapshot of the source that the manifest names, and it takes none itself. With `--no-apex`
nothing of Apex takes part, and without it the run reads Apex. The report says which in `apex`. With `--no-words` no
list of English words gives a hint (`WordList` of `src/finder/words.ts`), which shows how much of a result rests on the
language. It prints how many processes it found and no name of the project.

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
| `draft.md`            | The draft for a reader. `draft.ts` writes it.                                                                               |                |
| `answers.yaml`        | The questions of the draft. The column `answer` of each is for somebody who knows the org.                                  | Who knows it   |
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

### The sample report

`sample/process-report.json` is what `run.ts` writes for the waiver project with the finder from flows and with Apex. A
process has its `starts`, `steps`, `branches`, `outcomes` and `variants`, and the numbers in `at` of each are places in
its own `evidence`, counted from 0, which name the component, the file and the line it was read from. `tier` says how
sure a part is, from `confirmed` over `probable` to `possible`, and what stands beside `processes`, such as
`housekeeping`, was seen and is listed as no process.

A test in `finder-projects.test.ts` runs the command again and compares the two byte for byte. After a change that is
meant, it writes the sample anew with `-u`.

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

## The facts

`readFacts(snapshot, configuration, { apex })` of `src/facts/facts.ts` gives everything a finder needs of a snapshot, and
`linksFrom(facts, effect)` what an effect sets off. Both only read. With `apex: false` no effect, no listener and no
unknown is of Apex. `apex` itself stays, for the coverage counts the triggers that no process holds. The facts are:

| Part                   | What it holds                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flows`                | Each flow with what starts it, its scheduled paths, and its steps: the ways that lead on, `when` a step is reached, the outcomes of a decision, lookups, actions, the fields of a screen, and stage steps. |
| `rules`, `actions`     | Each workflow rule with its condition, and each field update, mail, task and message a rule or an approval process starts.                                                                                 |
| `approvals`            | Each approval process with its entry condition, its steps and approvers, and what it does on submit, approve, reject and recall.                                                                           |
| `apex`                 | Triggers, what each method calls, reads, writes with its value, submits, starts and hands to Salesforce, what a class is to a caller outside, the classes above a class, and who calls Apex from outside.  |
| `objects`              | Labels, fields with their values and whether their history is tracked, record types and paths.                                                                                                             |
| `exports`              | The rows of the configuration objects and the records of custom metadata types, by object and by id.                                                                                                       |
| `effects`, `listeners` | The two forms below, of the automation that is active.                                                                                                                                                     |
| `stateFields`          | The picklists with a path or with two of the other four signs, and what gives each sign.                                                                                                                   |
| `people`               | How many profiles and permission sets give access to a flow or an object, what an approver can be named by, and the flows that something else than a flow opens.                                           |
| `unknowns`             | Everything that was not read, by the kinds of the plan, with its name and place.                                                                                                                           |

**An effect** is a record that is created, changed, deleted or restored, with the fields that are set and every value
each can get. It says whether it is a save of its own or a part of the save that set its automation off (`save`),
whether it runs later, and what is known of the record beforehand (`before`), from the start of the flow, its decisions
and the filters of the step. **A listener** is a flow, a process of Process Builder, a workflow rule or a trigger, with
its object, its events and its condition. An effect of an approval process is linked as any other, and `linksOfSubmit`
and `linkOfUser` of `links.ts` say which approval process a record can enter, by a flow and by a user.

**What a flow leaves in a record** is followed for three kinds of record: the one that set the flow off, a row that a
lookup found, and a record that a step created. What the flow saved in one of them is kept beside what its filters and
the conditions on the way say of it, so a later update, a submit and a link start from it. The next row of a loop and a
lookup that runs again start anew, and on the way of a fault the record holds what it held before the save. A flow
that runs before the record is stored makes no save of its own: "Update Triggering Record" there is an assignment to
`$Record`, and the flow has one effect for each step after which it can end without setting the record again, with
everything the steps set by then. So a value that a later step always replaces is never an effect. Such an effect has no
link of its own to a trigger of the object, since the save that set the flow off sets the trigger off as well, and that
save has the link.

**What a subflow leaves behind** goes on in the flow that calls it. A record that a subflow created or found and gives
back, as itself or by its id, is known to the caller by the step of the call and that of the subflow
(`{ created: 'make_it>create_it' }`), which is the name the finder gives it, with the fields the subflow saved in it. A
value the subflow took from the caller is the value the caller gave. What a subflow saved in a record it was handed is
kept with that record too. `leaves` of a flow holds both. Where the snapshot does not hold the subflow, or it hides what
it does, is not active or leads back to its caller, the record is open: what the caller saved in it before is not taken
to stand, and what it takes back is not known. That is counted as `subflows.outputAssignments` and
`subflows.inputAssignments`. A variable that more than one step fills is open and not counted.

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
  is an open answer for that reason, and so is the default that a record type gives a picklist, since a new record can
  be of any record type. A field without a default is empty, and a checkbox without one is `false`.
- **A record that is created is known in full only where the flow built it from an empty variable.** A copy of a row
  that was found, the output of a transform and a record that a component of a screen gives back hold fields nobody
  read, so `complete` is false for them and a field that was not set is open. An update is `complete` also for a row
  that was found, since the flow knows what it changed in it.
- **A record came to meet a condition only where the value before is excluded.** A field that changes held another
  value before, and that is all that is known of it: an update to `A` came to meet `Status = A`, and may have met
  `Status <> C` before, which is open. `PRIORVALUE` of a new record is taken as its present value, as the review says
  Salesforce documents it, which was not looked up here, and `$Record__Prior` of a flow is empty there.
- **Days and moments are compared only in the ISO form**, a day with a day and a moment with a moment. A day in
  another form, such as `1/31/2027` or `TODAY`, is open. So is the number of a formula against a percent field, which
  the formula sees as a fraction, and a test for the empty text on a field without a value.
- **The name of an outcome of a decision that is compared with `true` is the condition of the outcome**, with none of
  the outcomes before it. Process Builder asks so whether a field has changed.
- **A field of a screen that takes several choices can give a text nobody knows**, `A;B`, beside each choice, and a
  required field that a rule of the screen can hide can stay empty. The rule itself is not read.
- **An object without a file is taken as the flow writes it**, where a record or an event of it sets the flow off. The
  listener and what the flow sets before the save are `probable` then.
- **A task that a rule or an approval process starts is a `Task` that is created**, in a save of its own, with the
  status and the priority of its element. Its subject, its date and the one it is assigned to are not read.
- **Two texts in other letters are neither the same nor different.** The answer is open. So it is for the label of a
  picklist value where a condition should hold its name.
- **A field counts as changed where it is set**, unless what was known of it before says that it held the value already.
- **What is set in a save that goes on links only where the listener tests it.** The save sets the listener off with or
  without it.
- **A state field has to be a picklist.** A path shows that a field is one. A field with the signs whose type no file
  and no description says is counted, and is none. A value that Apex writes out counts as a sign, as one that a flow
  writes does, also one that a trigger sets before the save. A value that a flow hands to a subflow, which writes it,
  does count. Automation that asks for one value and writes another one is one more sign, see "Extensions after the
  first measured run".
- **A flow without a status counts as active**, since a repository can leave that to the deployment.
- **No workflow rule runs on an answer in an approval process**, also where a field update asks for the rules to be
  looked at again: "Considerations for Field Update Actions" in the help of Salesforce says that a field update of an
  approval action sets off no workflow rule. A web search found that page by the sentence, and its text was not read
  here. A link from such an answer to a flow or a trigger is `probable` at most, with the open part "the order after an
  answer in an approval process", since no org confirmed the order.
- **Names of users are not kept.** An approver or an assignee that is one user is kept by the type alone. Queues,
  roles and groups keep theirs.

### What was not checked

Which automation runs in a save, and in which order, follows the order of execution as I know it from the documentation
of Salesforce: flows before the record is stored by their `triggerOrder`, then triggers, then workflow rules with their
field updates, then flows after it. No org confirmed it. Where the order is not given, a link is `probable` with the open
part "the order in the save". Which fields have the values of a standard value set is said by a table in `objects.ts`, for no
file says it. A test holds its names against the Salesforce library, and its fields against the model of the standard
objects that the engine ships, as far as that has them.

### No address in a fact

A text in the form of a mail address, which the name of a user of Salesforce has too, can name a person, and a report may
name none. So `[@address]` stands in its place in every text the facts keep: a condition, a value, an input of an action,
a label, a cell of an export. A value with an address in it is `not-known`, so that a condition on it stays open and two
addresses are never taken for one. `Part` does it for every text of a file of metadata, and `literal` and `notKnown` of
`values.ts` for Apex. A new reader that takes a text in another way has to call `withoutAddresses`. The name of a person
that is written as a name is not found.

### What is counted and not read

A reader marks each element it takes, and what is left at the end is counted. The tests make one flow, one workflow rule
and one approval process with every element that the types of the Metadata API know, and list what of it is counted.

- `element-not-read`: transforms, the conditions of collection filters, visibility and validation rules of screens, exit
  conditions of stages, operators on dates such as `IsToday`, `In` and `NotIn`, triggers of a flow other than records,
  platform events and a schedule, a formula that does not parse, a standard value set that is not in the table, an export or a column of it that is not there, and a file that cannot be read. Each component of a type
  without a reader is counted once: assignment, escalation and auto-response rules, entitlement processes, quick actions,
  and the others in `TYPES_NOT_READ` of `facts.ts`. The definition of a flow (`FlowDefinition`) is none of them: an org
  hands one out for each flow, and a repository mostly holds none, so a count of it would differ between the two for
  one project. What the analysis of the engine could not follow in Apex and in
  Lightning components is counted as `analysis:` and its code.
- `apex-condition-not-read`: each trigger, once.
- `apex-value-no-literal`: each write of a field in Apex with a value that the code does not write out: no literal, no
  constant of a class that is declared with one, no local variable that is declared with one of these and never assigned
  again, no value of an enum and no label. One side of `? :` is enough. A write that the code holds in a text, as with
  `put`, is counted too where the place does not fit.
- `page-script-not-read`: each script of a Visualforce page, and each page or component that writes with no Apex the
  snapshot shows: `JavaScript remoting` of a page that names no method the snapshot shows, a `record form` of Salesforce
  in the markup of a component, and the `user interface API` or Lightning Data Service in its script.
- `managed-package`: a flow or code whose content is hidden, a call into a class that is in no snapshot, and a field of a
  package that would be a state field if it were a picklist.

Elements that say nothing of what a flow does, such as places on the canvas, are left aside and not counted. `LEFT_ASIDE`
of `flow-file.ts` lists them by the types of the library, and nothing else of a flow is put aside. So the object, the
filters and the sort of a record choice set are counted, the picklist a choice set offers, how many rows a step reads or
keeps and by which order, the field an upsert finds its record by, and a step of a stage that locks its record or is
neither for a user nor for a flow in the background. The filters, the sort and the picklist of a choice set are one count
each.

### The facts of Apex

`apex.ts` parses each class and trigger once, with the reader of the engine (`apex-code.ts`), and joins what it finds to
the stored references by their places. It resolves no name itself, but the name of a class that is handed to Salesforce
and the type of a record that is submitted. `apex-reader.ts` loads the grammar when the module is imported, so
`readFacts` stays a plain function.

- **The walk.** `startsOf(apex)` of `apex-graph.ts` gives every active trigger, every method that a flow or a component
  calls, and every method a class offers: per verb of a REST resource, `webservice`, the handler of inbound mail,
  `@InvocableMethod`, `@AuraEnabled`, `@RemoteAction`, and what Salesforce runs of a schedulable, a batch and a
  queueable. Each has the `place` at which it is declared, the line with its name, below its annotations. `declared` has
  that of every class, method, constructor and trigger. Where Salesforce runs a job of a class whose method stands in a
  class above it, the start is of the class that can be scheduled (`of`), and an abstract class is none.
  `reachFrom(apex, start.member, start.of)` walks the stored calls from one, each member once, and once more for what
  runs later, so it ends where methods call each other. The start values and the initialisers of a class run once one of
  its members is reached. Where the code hands an instance to `System.enqueueJob`, `Database.executeBatch`,
  `System.schedule` or `System.scheduleBatch`, also `this` or a variable with a type, the walk goes on to the methods
  Salesforce runs of its class, marked `later`. Every member is `probable` at most.
- **Which override a call reaches.** The stored calls lead from a method to every method that overrides it. The walk
  follows one only for a class of which it saw an instance, or of a class below that one: made with `new`, wherever it
  is kept, handed to Salesforce, or of a class that the code names as `Handler.class` or in a text for `Type.forName`.
  Where the code puts the name of an inner class together (`name + '.Constructor'`), the inner classes of those it names
  count. An instance made later in the walk than the call counts too. So a handler that shares a base class with a
  hundred others gives its own work and not that of the others. Where a map holds the handlers of several objects,
  each trigger that reads it gets all of them. Where no override can be followed, the place is in `noOverride` and is
  counted once (`Apex.call of no known override`), as with a handler that custom metadata names.
- **A class made by a name** is a start of its own (`by: 'name'`, with `from`, the start whose code makes it). Where the
  code calls `Type.forName` with a text that nobody wrote out, and then a method for which no instance is seen, each
  class of the snapshot that overrides that method may be the one that runs. The documentation of
  [`Type.forName`](https://developer.salesforce.com/docs/atlas.en-us.apexref.meta/apexref/apex_methods_system_type.htm)
  has the form, and the public projects EDA and NPSP run their trigger handlers with it, by records that name the class.
  A snapshot holds no such records, so nothing says which of the classes are switched on.
- **Which fields a save holds** (`apex-saves.ts`). Each field that is set looks for its save by itself. In its own member
  it goes with the next save of its record, by the place in the code and not by the order of work, which nobody reads,
  and with one save on each way of an `if`. A value set after the last save of its record is in no save. Else the save
  is that of the same variable of the class, then the nearest one in what the member calls, then in the members that
  lead to it. Where the code shows the record on its way there, as an argument or as what a call gives back, the field is
  as sure as the save, and else it is `possible` (`FieldWrite.tier`). A field that finds no save this way goes with any save of its object, so
  that it is not lost. The two parts of a walk, what runs at once and what runs later, are dealt out apart.
- **How a record came about** decides too. A new one is only created and a stored one only updated. One that is given an
  `Id` is stored, and a list is of the records it is made from. A statement that stores records of no known object, as a
  unit of work does, is one effect for each object whose fields it holds, `possible` unless the same member sets them.
  Where the analysis names the objects of the lists that such a class keeps (decision record 0259), the statement is an
  effect for each of them, as sure as the analysis is, also for a start whose own unit stores no record of the object:
  the statement is one, whichever unit runs it.
- **A trigger that runs before the save** sets fields of its own records with no statement: that is one effect with
  `save: 'before'` and `ofTrigger`, `probable` where the code takes the record from `Trigger.new` itself and `possible`
  where a method is handed it. A field set on a record that nothing on the way stores is in `unstored` and is no effect.
- **Values.** A write holds a literal, the value a `final` variable of a class is declared with, over four steps at
  most, that of a local variable that is declared with one and never assigned again, both sides of `? :`, the name of a
  value of an enum, and the text of a label. The constructor form is read too. Any other variable, `map.get`, what a
  method gives back, a parameter and what a static block sets are not read, and counted. `record` says how the member
  came by the record, and `caught` whether the write stands in a `catch`.
- **Submits.** `Approval.process` with a `ProcessSubmitRequest` is a submit of the member, with the object where the
  member declares the record with a type or takes it from `Trigger.new`, the process it names and whether it skips the
  entry criteria. A member with several requests gives one submit per kind of record.
- **A trigger on an object without a file** takes the object and the events of its first line, as `probable`.
- **Counted:** a class that only `Type.forName` names (`Apex.Type.forName`), an instance handed to Salesforce of no
  known class, a submit of no known object, an answer in an approval process (`Apex.ProcessWorkitemRequest`), and code
  that does not parse, all as `element-not-read`. A call of a method that no class of the snapshot declares
  (`Apex.calls of no known method`) is `managed-package` where a class above is of a package or not in the snapshot, and
  `element-not-read` otherwise.
- **Not read:** every condition, the order in which code runs, what most variables and parameters hold, the target of a DML statement, and
  `Database.insert` and the like beyond what the analysis stores. A flow that `Flow.Interview.createInterview` names by
  a variable is counted (`Apex.flow of no written name`) and is in no `flows`. A controller that does `update record;`
  with no field named gives an effect without fields.
- Change data capture: a listener on such an event is counted, and no effect leads to it.
- A name in a repository of a package does not carry the namespace of its own, and nothing here knows it.

### Pages and components as starts

`pages.ts` reads every Visualforce page and component, Lightning web component and Aura component into
`apex.screens`, and `startsOf` gives the outermost ones after the starts it gave before, which are as they were.

- **The shape.** Such a start has `by: 'page'` (a Visualforce page or component) or `by: 'component'` (a Lightning web
  component or an Aura component), the key of the page or the component as `member`, no `callers`, no `as`, and
  `screen`: its `name` and `label`, `methods` (each with the method, the page or component that names it, `via`, tier,
  place and `onLoad`), `direct` (what it writes with no Apex), `holds`, `heldBy`, `outermost`, `openedBy` (the flows,
  layouts, objects, quick actions, applications, Lightning pages and tabs that name it), `opens` (the constructors that
  run when a page opens), `object` (of a standard controller) and `who`.
  `reachFrom(apex, start.member)` takes such a key and walks from all its methods, so a finder needs no second way.
  A start is given where the page or component is outermost and has a method or a direct write. Whether a method
  writes a record is for the finder to ask of the walk: a component that only reads is a start with no effect.
- **A Lightning component** runs the methods the snapshot stores as its calls. **A page** runs the methods its
  attributes `action` name, read with the reader of markup of the engine: `{!name}` is the method of that name without
  arguments of an extension, in the order the page lists them, then of the controller, each with the classes it
  extends. Such a method is `probable`. The action of `apex:page` itself has `onLoad`. The constructor of the controller,
  the one without arguments, and that of each extension, the one with one argument, run when the page opens, and the
  class keeps its variables from one click to the next. So a page is one walk, and what a constructor sets is held by the
  save of an action.
- **A standard controller.** `{!save}`, `{!quicksave}` and `{!delete}` that no class of the page declares are a direct
  write of the kind `standard-controller`, with the object. Where a class behind the page calls `save`, `quicksave` or
  `delete` of a standard controller, that is an effect of the walk: an update or a delete of a record of the object of
  the page, with the fields the class sets on it. `cancel`, `edit`, `view`, `list` and the like give nothing.
- **What holds what.** A page or a component holds another where the snapshot stores a reference between the two that
  is no link (`$Page.Name`), no selector of a style and no comment: a tag, an import of a module, `apex:include`,
  `apex:composition`, a Visualforce component, `$Lightning.createComponent`, and what an Aura component extends. What it
  holds runs with it, so the methods and the direct writes of everything below it are its own, and one that another
  holds is no start, unless something else than a page or a component opens it as well. Of components that only hold each other, the first by its key is the start.
- **What nobody can open.** A Lightning web component whose file says `isExposed` `false` can be put on no page, so only
  other code can show it. Where no reference leads to it and its name stands in no other file, it has `shut`, and the
  finder lists it apart. A component that the script of another one opens by its name is a part of that one, as the
  dialogs of the public project NPSP are: the name stands there with the namespace in front (`c/waiverDesk`) or as a
  `componentName`. Any other place with the name, also a comment, leaves the component in the list. So does any script of
  the project that opens a component whose name it does not write out as one text (`import(name)`, `import('c/' + name)`,
  `$A.createComponent(name, …)`, `componentName: name`) or that makes several at once (`$A.createComponents(…)`): then no component is `shut`, since data can hold the name. Nothing else is taken for shut. A page can always be
  opened by its address, an active screen flow from Setup, and the caller of a class or its schedule is in no file. An
  exposed component that no file places is listed too, since the files can lack the page.
- **Who can open it.** `who` counts the profiles and the permission sets that give access to the page, or for a
  Lightning component to the class of one of the methods it runs, since nothing gives access to a component itself. A
  page inside another is counted by its own entries. Groups of permission sets and muting sets are not followed.
- **A remote action that a script of a page names** is a method of the page, `probable` and with the `via` `remoting`:
  `$RemoteAction.Class.method`, the first argument of `Visualforce.remoting.Manager.invokeAction`, and `Class.method(`
  where the class is a controller or an extension of the page. The name is all that is read of the script. A method with
  `@RemoteAction` stays what its class offers.
- **Written with no Apex that is read, and counted** as `page-script-not-read`: JavaScript remoting of a page whose name
  is built or of no class of the snapshot, once per page. And a form of Salesforce in the markup of a component
  (`lightning-record-form`, `lightning-record-edit-form` and their Aura forms, with the object where `object-api-name`
  is written out), and in a script `createRecord`, `updateRecord` or `deleteRecord` of `lightning/uiRecordApi`,
  `saveRecord` of Lightning Data Service, and the events `e.force:createRecord` and `e.force:editRecord`. Each is in
  `direct` with `how`, with `action` where only one of creating, updating and deleting can be meant, and in a Lightning
  web component with the object where the script imports the names of only one from `@salesforce/schema`. A form with
  `mode="readonly"` writes nothing and is none of these. An object that says how the org is set up, such as `User`, is
  not taken for the object of any of them (`isSetup` of `model.ts`): scripts name it to show who works with the record.
  The scripts are searched as text without their comments, and a page without what a comment of its markup holds.
- **Counted as `element-not-read`:** an action of a page in another form than `{!name}`, such as a formula, and one
  that names no method the snapshot shows. Such an action is `managed-package` where a class behind the page shows no
  code or is not in the snapshot, and so is a component whose files are `(hidden)`.
- **A platform event.** An effect of Apex has `published`, true for `EventBus.publish`. It stays an effect that creates
  a record of the event, so `linksFrom` leads to the flows and the triggers that the event sets off, and
  `reach.published` names each event with its triggers.
- **Decided where the plan leaves room:** a Visualforce component is read as a page and belongs to the page that holds
  it. An import of a module of the project counts as holding it. The action of a page that runs when it opens is a
  method like any other.
- **Not done:** `apex:actionFunction` and the like are read by their attribute `action` only, an expression such as
  `{!IF(...)}` is not read, and a getter or a setter that writes is not a method of the page. Of a Lightning page only
  the names of its components are read, and of a tab what it opens. The test of time holds 2,000
  made classes: the facts parse each once, and the snapshot with the facts took 7 seconds.

## The finder from flows

`findFromFlows(facts)` of `src/finder/flows.ts` gives the report. The rules are those of the plan, under "The finder
from flows".

| File               | What it does                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `acts.ts`          | One form for a flow with the flows it calls, a workflow rule, an approval process and Apex: a **piece** with its **acts** in order. |
| `chain.ts`         | The walk from the acts of a start to what they set off, at most six links far. It keeps each link with both of its ends.            |
| `entries.ts`       | Where processes start, their main records, the groups of what no person starts, and the schedules.                                  |
| `outcomes.ts`      | The values of state fields that nothing in the chain follows.                                                                       |
| `variants.ts`      | The variants, from the first source that tells the ways of a process apart.                                                         |
| `telling.ts`       | What a field and its values say: which kind a record is, how far it has come, or how the work goes on.                              |
| `read-rows.ts`     | The variants of rows that Apex reads, by the fields that the manifest names or a custom metadata type shows.                        |
| `approval-ways.ts` | The variants of approval processes: the chains of steps that different records go through.                                          |
| `words.ts`         | The words in a name, and whether it is that of a log.                                                                               |
| `describe.ts`      | The report: steps, branches, names, labels, evidence, links, unknowns and coverage.                                                 |

A flow that another one calls stands in its caller, once for each call, with what the caller hands over in place of its
variables. So ten screen flows that call one subflow are ten processes, and each has the values it hands over itself.

### What it finds on the projects for development

| Project        | Apex | Processes of the key found | Variants of the key found | Mark 1 | Listed | Listed that match none of the key | Named by the key as no process |
| -------------- | ---- | -------------------------- | ------------------------- | ------ | ------ | --------------------------------- | ------------------------------ |
| `waiver-sfdx`  | off  | 2 of 2                     | 4 of 4                    | 6 of 6 | 2      | 0                                 | 0                              |
| `waiver-sfdx`  | on   | 2 of 2                     | 4 of 4                    | 6 of 6 | 2      | 0                                 | 0                              |
| `billing-sfdx` | off  | 3 of 4                     | 5 of 5                    | 8 of 9 | 3      | 0                                 | 0                              |
| `billing-sfdx` | on   | 4 of 4                     | 5 of 5                    | 9 of 9 | 7      | 3, all splits                     | 0                              |

Mark 2 is a judgement of the key writer and is not made here: the column before the last says what the match rule
proposes for it. The process that is missed without Apex, to pay an invoice, starts at two components of a page. With
Apex both are starts, and since they are two components they are two processes that share the one of the key: a split.
The process that a new invoice starts is found again (see "Groups" below). Its variants are the record types: the first
decision in its chain goes by a threshold and names no kind. With Apex the screen that reviews an invoice has the
outcome that its method writes, the batch class that voids invoices is a start of the process of the status, and the
class that reminds, which writes no state field and leaves a task, is a process of its own, though the key names it as a
start of the one of the status: the second split. The process of the other state field of an invoice is then listed
beside the one of the status and shares with the same process of the key: the third split. The process that sends an
invoice lists the two record types beyond its key, which has no variants for it. The finder was written with both
projects in view, so this says that it does what was meant, and nothing of how good it is.

### What was decided where the plan leaves room

**Starts and main records**

- **A start without a main record is counted and not listed.** It creates, updates or submits no record that the finder
  can see: a screen flow that only sends a mail, or only deletes, is one. A flow that a record sets off is not listed
  either where it does nothing but look and call Apex.
- **A step belongs to the depth it stands at.** The main record is decided by what the start itself writes, with the
  flows and the Apex it calls taken together, and only where that is nothing by what one link behind it writes, and so
  on.
- **A record that is given the id of another record the same start created is its detail**, whatever the type of the
  field and whether a file defines it: an order and its lines, an account and its contact. So is a record with a
  master-detail field to another. Of the objects a start creates, the one with a state field decides, then the one that
  is no detail, then the one that the name of the start speaks of, then the one whose code the fewest starts share, then
  the one created last. The id is known where a field is set to the step that created the record, to the record variable
  it saved or to its `Id`, also through a call of a flow and where a subflow gives the record or its id back. An id that
  a step only stores in a variable of its own (`assignRecordIdToReference`) is not followed.
- **A detail of a record that is updated beside it does not decide.** Neither do activities, notes, files, posts and
  shares, wherever the start writes any other record: a flow that sets a status and leaves a task behind is about the
  record with the status, and one that creates a case and a task is about the case. The list of these objects is in
  `entries.ts`, and holds standard objects of every org. A log of what a program did does not decide either. Which object
  is one is said in "Extensions after the first measured run".
- **A flow that an event starts has no record of its own**, so its main record is what it creates or updates.
- **A screen flow that only other flows call belongs to them**, unless a quick action, an application or a page opens
  it, or exactly one flow calls it and it is about a record of its own. Of screen flows that call each other in a circle
  the first by its key is the start.
- **An orchestration that nothing starts by itself is the start of the screen flows that its steps show**, as one process
  of the kind `screen-flow`, since the plan has no kind for it and a person meets it on those screens. A screen flow
  that a page opens as well is a start of its own too.
- **A flow that nothing in the snapshot starts is listed apart** in `notStarted`: one without a record, a schedule or a
  screen, which no other flow calls and no Apex starts by name, and the flows that only such a flow calls. A button, an
  agent or a caller outside the org can start one of them, which nothing here follows. Without Apex the flows that
  only Apex starts are among them.

**The chain**

- **What a chain only comes by is a step, and nothing is followed from it.** An update of a due date says nothing about a
  flow that asks for the status. Such a step is `probable`, has no part in the outcomes, and its automation stays in
  the group it belongs to. It does not make the process less sure, though `links` counts the link to it.
- **What the chain rules out itself is no step.** Where a chain comes to automation only by the way, and that automation
  asks for a value of a field that the chain has just set to something else, on the same record, it is dropped: a flow
  that cancels a record and then writes a note on it does not send the mail for booked ones. A field that several ways
  leave with more than 4 values rules nothing out, and neither does what one of two ways of a flow has set.
- **A step that is left to a user** is one into an approval process that the record can enter, and one to automation that
  asks for a field the chain left empty, such as the answer of an approver, where it is about the state the chain left.
  Where the chain submits the record itself, no user does.
- **The chain knows what a record holds only in fields that no automation changes.** So a flow that asks for the kind of
  a waiver is not followed for another kind, also three links later.
- **The tier of a step is that of the conditions on the way to it**, and the tier of a process that of its weakest link
  that brings something about.

**Groups**

- **Automation is left out of the groups only where every act of it that does something is reached by a start of a
  person.** So one flow can stand in a process of a screen flow and in a group as well.
- A group is of the state field its automation writes, or else asks for. **On an object without a state field there is
  no group.** Automation there that a record sets off only tidies: it is listed apart in `housekeeping`, is no listed
  process and is counted in no mark, unless a listed process sets it off, and then it is a later step of that one. Three
  things make it a process all the same: it creates a record of an object that has a state field or moves such a field
  in another record, and is then of that object and field; it submits a record for approval, and is then of the object
  it submits; or it leaves work to somebody, as "Extensions after the first measured run" says, and is then of its own
  object.
- **On an object that has a state field, automation that neither writes nor asks for one is one process of the
  object**, beside the processes of its state fields. Its key is the key of the object, it is named by the object, and
  it has no outcomes. This is the answer to a question the review of the finder left open. Rule 4 of the plan groups
  "per object and state field", and the finding of the review was made with objects that have no state field, for
  which it stands. A record with a state has a life that the finder sees, and what a save of it sets off is part of the
  work on it: both keys for development agree, since the billing key names such automation as a process (to enter an
  invoice) beside the one that moves the state, and the waiver project has none. Where other listed processes set all
  of it off, it is a later step of them and no process. The risk is on the side of mark 2: on an object with a state
  field, automation that truly only tidies is now listed as one process of the object, and not as housekeeping.
- **The entry points of a group** are its automation that no other automation of the group sets off by itself. What
  another piece of the group sets off is a later step, with its steps in the report and no entry in `starts`. What waits
  for a person to go on with the record is an entry point, and of automation that sets each other off in a circle the
  first by its key is. This matters for rule 7 of the match rule: a listed process is not recognised as soon as one of
  its starts is named in `not_processes`.
- **A schedule** joins the group of the state field it writes, and is a start of it, of the kind `schedule`. Otherwise
  it joins the only process of a person that writes the field, or of several the one that writes a value which the
  filter of the schedule asks for. There it is a later step and no start, since the person started what it goes on with,
  and its steps stand after all the others. Where no process of a person or several fit, it is a process of its own. A
  schedule that writes no state field is one where it leaves work to somebody, and housekeeping otherwise.

**Outcomes**

- **A value is no outcome where anything in the chain can set another one after it**: later in the same flow, by what
  the value sets off, also through another field, by an answer in an approval process, or by the next row of a
  configuration object. What the final actions of an approval process set always is one. A flow that its own change sets
  off again chooses the same value again, unless it asks for the field it has set.
- A process without a state field has no outcomes. None is guessed.

**Variants**

- **Rows** count where the filters of the lookup compare a field of theirs with something that differs from record to
  record. Lookups that stand behind each other, by an id or by a field the first row filled, are taken together. A filter
  on the number of a step, or on the state of the record, tells where a record stands and selects no variant.
- **A row stays only where it can meet the filters**, by the logic between them. Of `1 AND (2 OR 3)` the first filter
  counts for every row, and a row that neither of the others allows is left out. A filter whose other side is no
  written value leaves every row.
- **The field that selects a row** is named by the field of the main record where the filter compares with one, or with
  a value that the same flow also writes to one, such as a kind that a caller hands over. Otherwise it is named by the
  column of the row. Two variables of one name, in a flow and in a flow it calls, are not told apart there.
- **An id with 15 characters is the one with 18 that starts with it**, where the rows of two exports are put together.
- **The path** of a variant is the column that holds names of roles, queues, groups, permission sets or profiles, or else
  the first column a flow uses, or else `Name`. A cell with the id or the mail address of a user is left out.
- **A decision** counts where two of its branches do something that the others do not, and one asks for a field of the
  main record that is no state and that the chain does not change, whatever its operators are. The first such decision
  counts, but where no value of it names a kind and a later one has such a value. Where there is none, one counts whose
  branches only get something different ready, such as who gets the record, and then one that does something on one
  branch and nothing on the other. A branch that only shows a screen, such as one that says what is wrong, does nothing,
  and one that comes back to its decision, as "Add another line?" does, is no way. A branch that asks whether the field
  equals a value selects that value. Any other, such as one by a threshold, selects none and has the key of its decision
  and its rule. Where the default way leads at once to another decision on the same field, as each criterion of a process
  of Process Builder does, the rules of both count, and so on. A choice on a screen counts where the flow stores it in
  such a field. The branch that is left over selects a value where only one is left.
- **A state selects no variant**, neither the one of the process nor another one, also of another record. Which picklists
  are states here is said in the next section, in the row on those that automation only fills in new records. A field
  that is no state selects none either where the chain changes it. What creates a record changes nothing in it, and
  neither does a flow for new and for changed records that fills in what is empty or writes what a user gave.
- **Record types** count where the start leaves at least two of them open.
- More sources stand among these: rows that Apex reads, the steps of approval processes, automation that asks for
  different values of one field, and decisions on something else than the main record. The next section has them, and
  says which source is taken.

### Extensions after the first measured run

The first measured run gave the author of the finder numbers for each source, by the kind of start and the cause of a
miss, and nothing of what a source or its key says. Most of what was missed was variants. The rules below were added
for the forms in which Salesforce projects in general keep such things. Each form was first built on invented data,
where the finder missed it (`finder-forms-variants.test.ts` and `finder-forms-starts.test.ts`). A review of the rules
then found forms in which they hid true variants and processes or listed false ones. What was changed for it is held by
`finder-variants-review.test.ts` and `finder-starts-review.test.ts`, and what a last review found by
`last-review.test.ts`. The rules of the plan stand as they were, and each line says what it could list wrongly. How
often each of them does that was not counted: the [results](../../docs/research/process-trial/README.md) have the
verdicts on what the finders list, and not on each rule.

**Variants** (rule 7 of the finder from flows). The plan names three sources: rows, a decision and record types. The
rows of an object that the manifest names come first, whatever they say. Of the others the first counts that tells two
to ten ways apart, at least one of them by a value that names a kind, and not only yes, no or a number, or with somebody
who works on it. Where none does so, the first counts that tells them apart by any value, so a tick such as "Urgent?"
counts only where nothing names a kind. Both times they are asked in this order:

1. records of custom metadata;
2. the steps of approval processes, or a decision on the main record where more of its ways have a value;
3. a decision whose branches only get something different ready, and then one that does something on one branch only;
4. what a user chose on a screen;
5. automation that asks for values of one field;
6. record types.

Where none of them does, the first that says anything counts, such as a decision by a threshold or a choice that no
field keeps. The last is a decision on something else than the main record. Two ways of one decision can ask for the
same, and a rule can be called "Otherwise" as the way that is left over is here, so a key that is taken gets a number
behind it. Before the review the first source that said anything counted, so that a threshold or an amount in an
approval process hid the kinds that a later source names.

| Extension                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Why                                                                                                                                                                             | What it adds                                                                                              | What it could list wrongly                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The records of a custom metadata type are rows, though no manifest names them, where they make two to ten ways and either differ by a picklist or the record type of the main record or name roles or queues. A row for a value that the picklist lacks is left out.                                                                                                                                                                                                                                                                                                                                                            | They are configuration and stand in the source. An id is made of the type and the name, so rows can name each other.                                                            | The rows that a flow looks up.                                                                            | Records that hold a setting for each value of a picklist, such as the text of a mail, and no way of the work.                                                                                                                                           |
| Rows count where a flow reads all of them and a decision in its loop compares a row with the record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | A flow that looks for the one that fits does so in a loop as often as in a filter.                                                                                              | The same variants as a filter would give.                                                                 | Nothing more than a filter does.                                                                                                                                                                                                                        |
| Rows count where Apex reads them: by the fields that the manifest names in `selects`, and of a custom metadata type by the columns with the name of a field of the main record that is no state and no checkbox and that does not only count the rows. The path is the column with names of roles and queues, also of rows that hold the id of such a row, in the order of a column that counts 1, 2, 3.                                                                                                                                                                                                                        | No condition of Apex is read. The manifest says what selects a row, and a column with the name of a field of the record is meant for it.                                        | The rows of an approval matrix that a class reads.                                                        | A table that code reads for another purpose and that shares the name of a picklist with the record. The settings of triggers, such as which handler runs, are the most common one.                                                                      |
| The chains of steps in the approval processes of the main record. Values that make a difference to a criterion are tried, also none where a criterion asks for a blank field, at most 500 combinations. The processes are asked in their order, and a step that is passed, or that ends the process, is taken as its element says. Each chain is a way, with the value that all its records share. A step whose criteria cannot be decided stands in every chain. Where there are more than ten chains, none is listed.                                                                                                         | A step with a criterion of its own sends some records to one more approver, which is what a document calls a kind of case.                                                      | One variant for each chain, where there are two to ten.                                                   | A chain that no real record goes through, since the values that go together in practice are not known. The number of chains doubles with each optional step: three tick boxes make eight ways, and a fourth one makes the finder say nothing.           |
| A decision counts by what its branches do that the others do not, and not by where they lead: a check that lets a user go on, shows what is wrong or fills in what is missing is passed over.                                                                                                                                                                                                                                                                                                                                                                                                                                   | Most flows check first and tell records apart afterwards.                                                                                                                       | The ways of the later decision, in place of "right" and "wrong".                                          | A decision about a detail of the work, where an earlier one that did nothing on one side was the true one.                                                                                                                                              |
| A decision on what a user chose on a screen counts, though no field keeps the choice, where two of its ways do something that the others do not. It counts too where another object keeps the choice, where the flow asks whether a choice was selected, and where the flow that asks hands the answer to the one that decides. Not where every choice only says how the work goes on: yes or no, a number, now or later, new or existing, approve or reject. The words of the course are taken out of the choices first, so "New employee" and "New contractor" are kinds, and "New customer" and "Existing customer" are not. | "What do you want to do?" is how a screen flow says which kind of case it is.                                                                                                   | One variant for each such choice, without a value that selects it, or with the field of the other object. | A choice about the course of the work in other words than those the finder knows, which are English. Where the ways only set the state and tell somebody, it is an answer and not listed. A choice that no field keeps loses to two record types.       |
| A decision on a field of a record that the flow is handed in a variable counts as one on the record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | A flow that a button starts gets the whole record.                                                                                                                              | The ways of such a flow.                                                                                  | Nothing more than a decision does.                                                                                                                                                                                                                      |
| Several acts that ask for different values of one field of the main record, in their start or on the way to them, are one way for each value, where there are two to ten.                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Many projects have a flow, a rule or an alert for each kind, and no decision that names them all.                                                                               | A variant for each value, of the field with the most values.                                              | Values that only pick the text of a mail.                                                                                                                                                                                                               |
| Last, a decision on a field of another record that is no state of it, also one behind a relationship, of the project or of Salesforce, and then one that compares any other resource with a word. Two of its ways have to do something that the others do not, and one of the words has to name a kind: not yes or no, no number and not that there is none.                                                                                                                                                                                                                                                                    | What kind of case it is can be the kind of the customer or the place, or a word that a page hands to the flow.                                                                  | The ways of such a decision, where nothing else was found.                                                | A decision that is about the other record alone.                                                                                                                                                                                                        |
| For the variants, a state field without a path is no state where automation writes two or more values of it and only in new records, so it can select a variant. It is one all the same where its name holds status, stage or phase, or where automation waits for people to change it. Either of the two makes a state of a picklist with fewer than two signs as well.                                                                                                                                                                                                                                                        | Two values that nothing changes say which kind a record is. That no automation changes them does not say that nobody does: a name and a flow that waits can say that people do. | Decisions and rows by that field.                                                                         | A state that is set at the beginning and then moved by people only, where neither its name nor automation says so. A kind is lost where its field is called a status, or where it has two signs and a flow for new and for changed records fills it in. |
| A way of a decision names who works on it: the approvers on the way, the steps of the approval process it submits to by name, and the roles, queues and groups it names.                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The plan gives a variant its path, and rows did this already.                                                                                                                   | `path` of a decision, which can match a variant of a key without `selects`.                               | A group that only gets a message.                                                                                                                                                                                                                       |

**Processes** (rules 1, 2 and 4 of the finder from flows).

| Extension                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Why                                                                                                                                                                | What it adds                                                                                                     | What it could list wrongly                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A schedule without a state field is a process where it leaves work to somebody: it creates a record that is no log, no post and no copy, submits one, or hands it to another owner. It is about that record, or where it only leaves a task about the record it goes through. A picklist that it sets does not count: a job that works out a level every night writes several values, and one that closes old records writes one.                                                                                                                                                                     | "Every month the visits are planned" is a process that people know. Housekeeping was meant for what only corrects, adds up, logs or deletes, and that stays there. | A process of the kind `schedule` for each.                                                                       | A job that makes technical records. A job that moves a state which nothing else shows to be one is housekeeping, and so missed.                                                                                               |
| What a record without a state sets off is a process of its object where it creates a record that is no log, no copy and no part of it, or gives it a new owner. An owner that is copied from another record counts for nothing, here and on a schedule. A copy is a record of a custom object that takes over a field beside links and the name and gets no owner and no value of a picklist, of an object with no state, record types or approval process, and with no picklist that has the name of a state or whose value automation waits for. Code that several starts share does not count.     | The same. A contact that follows the owner of its account, and a snapshot beside each contact, only keep fields in step.                                           | One process for the object.                                                                                      | Automation that makes a technical record with nothing but links beside each new one, or an owner that Apex takes over through a variable or a map. A record that people do work on and that only takes over fields is missed. |
| What a record sets off that moves the state of another record belongs to the process of that state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | The work is on the other record.                                                                                                                                   | A start of a listed process, and seldom a new process.                                                           | A side effect as a start.                                                                                                                                                                                                     |
| Automation that asks for one value of a picklist and writes another is one more sign of a state field, beside the four of the plan, also where it runs for new records too. That the same automation asks for the value is no second sign.                                                                                                                                                                                                                                                                                                                                                            | It says that the record goes from here to there. A correction, from `UK` to `GB` or from `Low` to `High`, does so too, and so it is not enough alone.              | State fields with one step that is automatic, where the history is tracked or something else asks for the field. | A classification that automation corrects and that has a second sign.                                                                                                                                                         |
| A screen flow is one process for each main record where a user picks one of several listed choices, the choices lead to records of different objects, and nothing beside them writes one. What a user types or ticks is no such choice, and yes or no is none. A way that only leaves an activity or a log is about no record of its own. Two ways that write one object, or of which one writes the parts of the other one's, stay together.                                                                                                                                                         | Such a flow is a menu.                                                                                                                                             | One process more for each further object.                                                                        | Two halves of one job on two objects. A menu that a component of the project draws is not seen.                                                                                                                               |
| Where two ways of an answer on a screen, picked, ticked or typed, give the state field of one stored record different values, the flow is about that record, and not about what only one of the ways creates. So is a start that sets the state of a record and creates one without a state that names it in a lookup, such as the survey after a case is closed, unless its name speaks more of the new one.                                                                                                                                                                                         | "Approve" sets the state and creates an order, and "Reject" sets the state. The plan takes what is created, and then the request and both its outcomes are lost.   | Nothing more to list. It changes the main record and its outcomes.                                               | A flow that is told as one about the new record, though it also answers the old one or moves it on. The process and its variants are lost then.                                                                               |
| A screen flow that exactly one flow calls, and that is about a record of its own which is no part of the caller's, is a process, and its caller is a start of it too.                                                                                                                                                                                                                                                                                                                                                                                                                                 | A project splits a long flow into its parts, and a document describes each.                                                                                        | One process for each such flow.                                                                                  | A part of the work that nobody would name alone.                                                                                                                                                                              |
| A start of a person takes in only what is of its record: automation with a state on another object, and an approval process of another object, stay processes of their own and are its later steps as well. Such an approval process starts with the button as `probable`.                                                                                                                                                                                                                                                                                                                            | One screen that comes by many objects swallowed the life of each.                                                                                                  | The processes of those objects.                                                                                  | A second process for what a document tells as one.                                                                                                                                                                            |
| Of several records a start writes that the rules of the plan leave, those on the state field and on the details, the one decides whose name stands in the name of the start, by all its words. A first word with an article or "us" behind it is a verb: "Order a part" does not speak of an order.                                                                                                                                                                                                                                                                                                   | People name a flow after what it is about.                                                                                                                         | Nothing more to list. It changes the main record.                                                                | The wrong record, where a flow has an old name or a word means something else. A wrong main record loses the process and all its variants, whatever else is right.                                                            |
| A log is never the main record where something else is written. An object is one by a word of its name (`debug`, `error`, `log`, `logger`, `logging`), and only where it has no state field, no record types and no approval process and the start of the person does not speak of it: "Log a call" is about the log of the call. A log into whose records more answers of the screens go than into any other object is what the user fills in, such as his hours, and counts as any record. Members of teams, roles of contacts and ways to reach a person go with another record, as activities do. | They say nothing of the work.                                                                                                                                      | Nothing more to list. It changes the main record.                                                                | The wrong record, where an object keeps a log as its work and nothing of this shows it, as with a component that hands the answers to Apex. That loses the process and its variants as well.                                  |
| A page is a start with the remote actions that its script names, and a component that writes through a form of Salesforce or the user interface API is one where its object is known. A form that is read-only by its `mode` writes nothing, and an object of the setup such as `User` is not taken for the object.                                                                                                                                                                                                                                                                                   | These are common ways to write without a method that the markup names.                                                                                             | A process for each such page or component.                                                                       | A small form that is a part of a larger page, and a form whose mode or fields are read-only in a way that only its script says. A component that changes users is missed.                                                     |

**What stays a miss**, because nothing in the source says it or the plan leaves it unread: a process that people do with
no automation at all; a way that only a condition of Apex or of a script tells apart; values that code, a label or a
custom setting keeps; the ways of a class that is open to callers outside; records of a custom metadata type whose
columns do not have the name of a field of the main record; ways of which a source names more than ten; which fields of a screen show for whom; and what a quick
action or a custom button creates. Two components that run one method are two processes, for the reason below.

**Why two components that run one method are not put together.** The file of numbers counts a split where both are
listed for one process of a key, and a rule could make one process of two starts that reach the same methods and have
the same main record. It was not built, because it does not hold:

- The start differs in what it hands over, and that stands in a script, which nobody reads. One component calls
  `move(id, 'Upheld')` and another one `move(id, 'Turned_Down')`, or two call `createCase(kind)` for a fault and for a
  question. The facts of these two are the same as those of one button that stands in two places. A test keeps such a pair
  as two processes.
- Rule 4 of the plan says one process for each start of a person, and names a component.
- The two mistakes do not weigh the same. A split leaves the process found, and both listed ones can be recognised. Two
  processes put together are one at most by rule 2 of the match rule, so the other one is lost with its variants.

What is one start for certain is one already: a component with everything it holds, and the same component opened in
several places.

### Apex in the finder

A run reads Apex unless it is started with `--no-apex`, and the report says which in `apex`. With the option nothing of
Apex takes part: no piece, no act, no link and no sign of a state field, and an action that calls Apex is a step that
nothing is followed from.

- **A trigger is a piece** as a flow that a record sets off is one, with its object and events for a listener. Its acts
  are what `reachFrom` of the facts gives from it: one for each save of records, each submit and each flow the code
  starts, of every method the stored calls reach, and of the methods Salesforce runs of a class the code hands on. So a
  trigger that hands over to a handler with a base class, a service and a unit of work is one piece, and no class of it
  is a process. A chain comes to a trigger from every save of its object and operation, since its condition is not read.
- **A method that an action of a flow calls stands in the flow**, as a flow it calls does, with what the method writes.
  So a screen flow whose only writing is in Apex has its main record and its outcomes from there.
- **From Apex back.** A record that Apex creates or a field it sets leads to flows, workflow rules, triggers and, as a
  step of a user, approval processes, by the same links as an effect of a flow. A record that Apex submits reaches the
  approval process, and no user submits it then. A flow that the code starts with `Flow.Interview` runs as a whole.
- **Tiers.** Every act of Apex, every link from one and every link to a trigger is `probable` at most, and `possible`
  where the facts say so, as for a save through a unit of work. A process that starts in Apex is `probable` at most.
- **A step** names the method by its key and has no label. One method gives one step for what it creates, one for what
  it updates and one for what it deletes, whatever the number of statements. The steps of Apex stand by class and line,
  which says nothing of the order in which they run, and there is no branch.
- **A class that a caller outside the org can call** (`@RestResource`, `webservice`, a handler of inbound mail) is a
  start of the kind `api`, with all the methods it offers so taken together, where they write a record. Its name is the
  name of the class. One that writes none is in `withoutRecord`.
- **A scheduled or a batch class** is put where a scheduled flow is put: to the process whose state field it writes, and
  where it writes none to a process of its own or to `housekeeping`. No filter of it is read, so of several processes of
  a person that write the field none is chosen, and the class starts a process of the field. A batch class that other
  Apex starts is no start: what it does belongs to the code that starts it, as with a queueable. Of batch classes that
  start each other in a circle the first by its key is the start. One that is open to a caller as well and writes no state
  field is a process for each.
- **The main record is decided over all that a start writes**, whoever of its code writes it, as rule 2 of the plan
  says: what it creates before what it updates, and of several created ones the one with a state field. The rule has a
  cost: a start that updates a record with a state and creates a record of some other kind beside it is about that one,
  unless it is a detail of the record, names it in a lookup and has no state itself, or is a log by its name.
- **What is the start's own says more than what many starts share.** `Act.shared` is the number of starts that reach the
  code. The rule above is first asked of the code that the fewest starts reach, and of all the code after that. The
  first answer is taken, unless only the record of the second one has a state or is what the name of the start speaks of, or unless only that one is created and the first one has no state that the second one lacks. So a helper that every service calls to keep a line of a history does not decide what each of them is
  about, and a service that does the work for many starts still does.
- **What says how the org is set up is no main record**: a custom setting (an object with `customSettingsType`) and a
  custom metadata type, unless no other record is known. A wizard that keeps its last choice in a setting is about the
  records it makes.
- **A class made by a name** starts as the code does that makes it: a handler that a trigger makes with the save of a
  record, and one that the code of a page makes with that page. `byName` of the start says so, and the draft takes it for
  no start by a person, since nothing in the files says when it runs. Its name is the name of the class. A handler of a
  trigger is grouped with other automation by its main record, or is housekeeping, and one that writes to no known record
  is in `withoutRecord`.
- **A value that only Apex could follow stays an outcome.** No condition of Apex is read, so nothing says that its code
  sets a value after another one and not instead of it. A flow or a rule behind the code still takes a value out. A value
  that a `catch` sets is an outcome as well, since the plan takes every literal that is written. Where
  Apex writes no literal, the outcome has no value, and the facts count it as `apex-value-no-literal`.
- **What is counted and not read** is what the facts count in the files of the classes that a process rests on: each
  trigger once as `apex-condition-not-read`, each value that is no literal, and what the walk could not follow. The
  count is by file, so a process holds what is not read anywhere in a class that its chain passes.
- **An approval process that code may submit to starts with the button probably, and not surely.** Where a flow or a class
  submits a record of no known object, and names no approval process or this one, the process and its outcomes are
  `probable`: if that code submits to it, no user has to.

**Pages and components as starts**

- **A Visualforce page, a Lightning web component or an Aura component is a start where what it runs writes a record**:
  the methods that it and what it holds call, taken together, and the saves of a standard controller. It is a process
  with its label for a name and with the profiles and permission sets that the facts give for `who`. One that only reads
  is none and is in no list. One that writes through a form of Salesforce or `ui-api` and through no Apex is one as well
  where its object is known. One that deletes, or that writes where nothing says what, is in `withoutRecord`, and
  `page-script-not-read` counts it.
- **One page is one process, by rule 4 of the plan**, whatever its buttons do, with one main record by rule 2. This
  has a cost. A page with a button that updates a dispute and another one that creates a record of some other object is
  about that other object, since what is created decides before what is updated, and the outcomes of the dispute are in
  no process of the page. The report shows the writes as steps, and nothing says which button each belongs to.
- **The name of a start with no label is that of what opens it**: the label of the quick action, the button or the link
  that opens the page, the component or the flow, or else of its tab (`openers.ts`). Of several labels the one that most
  of them have is taken, and two or three that as many have are all given ("Back / Lodge a waiver"). `nameFrom` of the process says where its name is from: `label`, `opener`, or `component` for the
  bare name, which the draft marks as technical.
- **Two components that call one method are two processes.** The end of "Extensions after the first measured run" says
  why.
- **A component that a screen flow shows belongs to the flow**, with everything its methods write, where nothing but
  flows opens it. Where a quick action, an application, a Lightning page or a tab opens it as well, it is a start too,
  and so is a component that another component holds.
- **A page or a component that only opens another start is none**: it writes nothing itself, and what it opens is a
  start of its own.
- **What a standard controller saves** is a create and an update of its object, since nothing says which. The fields of
  the page are not taken for fields it sets, and the link is counted as `apex-to-record`.
- Each start in Apex stands where its class, its method or its page is declared. Its process is `probable` at most.

**The time of a run** was measured on projects made for the measurement and not kept, on a machine that other work
shared, so each number is a rough one. It is the time of the finder alone, without the reading of the facts. The projects
of flows have 270 flows each. In the first, 180 of them are screen flows that each start a chain through the other 90.
In the second, 10 objects have one screen flow each, and most chains reach every flow. In the project of Apex, 100
objects have a state field, a trigger, a handler of one base class, a service that updates two other objects, a class
open to callers outside and a flow, so that every chain reaches every trigger.

| Project                  | Before                                  | Now                                    |
| ------------------------ | --------------------------------------- | -------------------------------------- |
| 270 flows, 182 processes | 19.9 s, 490 MiB, 33,120 steps in 9.5 MB | 8.5 s, 364 MiB, 18,200 steps in 5.3 MB |
| 270 flows, 10 processes  | 2.3 s, 308 MiB, 5,220 steps in 1.5 MB   | 2.1 s, 293 MiB, 1,000 steps in 0.3 MB  |
| 100 objects with Apex    | 36 s, 398 MiB, 40,800 steps in 13 MB    | 1.2 s, 369 MiB, 9,978 steps in 3.3 MB  |

Four things changed. The walk of the facts through Apex gets only the members on the way of a trigger, where it went
through all of them. A chain is walked once for the same starts. What a value of a field sets off is worked out once for
all processes. And **a process lists at most about 100 steps**: what it starts from as a whole, and then the nearest
automation of its chain, up to the first that would make more. `stepsLeftOut` counts the others. The main record, the
outcomes, the variants, the tier, the links and what is not read still rest on the whole chain. The cut costs the far
steps and branches of a process whose chain passes a whole org, and a step that a key names there is missed.

The walk is still made from each start, so the time grows with the number of starts times the length of their chains:
540 flows of the first form take 23 seconds and 536 MiB, 810 of the second 5 seconds, and 300 of the objects with Apex 7
seconds and 567 MiB. An org with several thousand flows whose chains all reach each other would probably still take many
minutes. 1,800 flows whose chains are short take 1.5 seconds. These numbers are from before each name was folded once and
what a condition says was kept: 200 flows that a record starts, with 20 updates each, and 60 screens took 132 seconds
before it and 48 after it, with the same report.

### What it does not do

- A loop is walked once. A flow is taken to do each of its acts for one record.
- Two processes can hold the same step. No step is given to one of them alone.
- A called flow is followed for at most 500 calls in one flow. A call beyond them is a step alone.
- An outcome is a value of a state field, by the signs of the plan and the one added to them. A picklist that only says
  what kind a record is, is a state field where automation writes two of its values and a rule tests it, and its values
  are then outcomes. That is corrected for the variants only.
- `who` of a start can hold the counts 0 and 0. For a flow that says nothing else: nobody is named for it, and it is
  open to everyone who may run flows.
- What a script of a page or a form of Salesforce writes is counted and not read. It gives a step only where no Apex of
  the component writes and its object is known, and never a field.
- A row that is found by an id through a relationship (`Waiver_Rule__r.Name`) needs the same form of the id in both
  exports. Only the step from one lookup to the next takes the two forms for one.

### What the packages after it need to know

- Apex is in the pieces: a trigger, the methods of a class taken together (`Pieces.ofMethods`), and the acts of a
  method inside the flow that calls it. The walk, the outcomes and the report ask nothing of where a piece comes from.
  `Act.effect` is the form of the facts, and `Act.shared` is above 0 for an act of Apex.
- A page and a component are pieces too (`Pieces.ofScreen`), and `Pieces.shownByFlows` has those that a flow shows.
- `Piece.members` has the members of Apex that run with a piece, by which the rows of a configuration object that code
  reads are found.
- `Taken.aside` and `ChainLink.aside` mark what a chain only comes by. Nothing is followed from it, and an outcome, a
  tier or a group never rests on it.
- `Chain.links` has the act a link starts from and the piece it leads to, so a walk back from an outcome reads the same
  chain.
- The effects of a walk through Apex and the fields of each stand by their places in the code, so nothing depends on the
  order of the stored calls, and `Act.key` with `Act.place` tells two saves of one member apart.
- `Process.tier` is how sure it is that a process starts the way it is listed. `Walker.from(pieces, atMost)` walks a
  chain that is no surer than that.

## The finder from lifecycles

`findFromLifecycles(facts)` of `src/lifecycles/lifecycles.ts` gives the report, and `run.ts --finder lifecycles` runs
it. The rules are those of the plan, under "The finder from lifecycles". It asks which states a record goes through, where
the finder from flows asks what a start sets off. Both rest on the same facts, and this one takes from the other the
pieces, the walk along a chain, the entry points, the variants and the parts of the report.

| File            | What it does                                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `origins.ts`    | Every entry point with the chain behind it, and what each chain does to the records of an object: its **deeds**. |
| `moves.ts`      | The **moves** of a state field: each value that a deed sets, with the states it can leave.                       |
| `asked.ts`      | The values that automation asks for in the fields of a record.                                                   |
| `states.ts`     | The states of one lifecycle: the first ones, their order, the ways out of each, and the ends.                    |
| `find.ts`       | Which lifecycles there are, with their record types and starts, and which state fields are left apart.           |
| `join.ts`       | One entry for the lifecycles of a record that differ in the state field alone.                                   |
| `describe.ts`   | The report.                                                                                                      |
| `lifecycles.ts` | Puts them together.                                                                                              |

### What it finds on the two projects

| Project        | Apex | Processes of the key found | Variants of the key found | Mark 1 | Listed | Listed that match none of the key | Named by the key as no process |
| -------------- | ---- | -------------------------- | ------------------------- | ------ | ------ | --------------------------------- | ------------------------------ |
| `waiver-sfdx`  | off  | 2 of 2                     | 4 of 4                    | 6 of 6 | 2      | 0                                 | 0                              |
| `waiver-sfdx`  | on   | 2 of 2                     | 4 of 4                    | 6 of 6 | 2      | 0                                 | 0                              |
| `billing-sfdx` | off  | 1 of 4                     | 0 of 5                    | 1 of 9 | 1      | 0                                 | 0                              |
| `billing-sfdx` | on   | 1 of 4                     | 0 of 5                    | 1 of 9 | 1      | 0, two merges                     | 0                              |

Both processes of the project for waivers are the life of one record, so both finders find them. In the billing project
only one of four is: an invoice that is sent is chased, and its second state field says how far that is. With Apex the
status of the invoice has a lifecycle too, and since the second part of the trial one entry tells of both fields. The
match rule gives an entry to one process, here the chasing, so the payment that it also holds counts as missed. What it
misses there, and why:

- **To enter an invoice** (P1). A new invoice gets its state from the default of the field, and what its save sets off
  fills in fields, tells the ledger or refuses it. Nothing moves a state, so there is no lifecycle to see.
- **To review an invoice** (P3). The screen writes one state, Paid, which is also what the payment writes. The lifecycle
  of the invoice has the screen as one of its starts, and the match rule gives it to one process only. The other two
  endings of the review are words in the key and no states.
- **To pay an invoice** (P4). Only Apex writes the status, so without Apex the field has no sign but its tests. With Apex
  it is in the one entry of the invoice, with both components among its starts, where the finder from flows lists it twice.
- **The variants.** Those of the key are of the two processes it misses, P1 and P3. The entry it lists has three variants
  with Apex, the ways of a decision, and the two record types without it. The key names none for its process: they are
  beyond the key.
- **One of the four endings of P2**, with Apex: Billed is a state of the lines. Without Apex, Void is missed as well, which
  is a state of the other field.

It finds no process of the two keys that the finder from flows misses with Apex. What it does better is the shape: with
Apex it lists one process in the billing project and not seven, and it is no split. This finder too was
written with both projects in view, so the table says nothing of how good it is.

### What was decided where the plan leaves room

**A deed and its entry points.** What the automation does to a record is taken from the chains of all entry points that
the finder from flows knows, housekeeping too, since a job that writes no state can still create the record that has one.
A lifecycle keeps only that part of a chain that leads to a move or to the creation of the record.

**A move** is each value that a deed sets, so a method of Apex that writes one state in one place and another state in
the next one makes two. What the code asks before is not read, so either may be what happens.

**The state a move leaves** is what a condition on the way asks of the field, now or before the change. Where the value
comes from a row of a configuration object that was looked up by the state, the row says both. Where nothing says it,
the move leaves the states a record starts in, as it has to be somewhere before. A state is left as well where the act
that sets it sets, by another field it writes, the next move off for certain.

**The first states** are the default of the field and what creates the record. Without either, they are the values that a
save of a new record brings about, and on a path the first value of the picklist. A value is no first one where what writes it
asks another picklist or a checkbox for a value that a new record does not have. A default that no file says, as that of
a standard field whose value set is not in the project, is not known, and not none: then only what listens to new
records alone gives a first state.

**What may create a record and may also save one**, an upsert or a page that saves through the controller of Salesforce,
is a move where it sets a later state, and creates the record where it sets a first one. Where nothing else says the
first state, it is the one among the values of all upserts that the picklist has first. It is a start beside the first
moves, and beside what surely creates the record only where it sets a first state too.

**Starts.** What creates the record is the start. A record of the same object that creates the next one is a start only
where nothing else is known to create one. Where a user creates the record, the start is what gives it its first state,
and where the field has a default, the first moves. If one of those is a flow, a rule or a trigger of the object
itself, the start is that a user saves the record (`record-change`). A screen, a page or a button that is seen to set
it off is a start beside that, unless another saved record of the object sets it off too: then what saves the same
record for a reason of its own is no start, and a job never is one there. What only brings the record back to a first
state, as a screen that opens it again does, is no start. What creates records of another record type is no start
either: where nothing else is left, a user saves the record or, for an approval process, submits it with the button.
Where only a path speaks for the field, the start is what a new record sets off, but for automation that asks for a
state or a kind that no new record has. Every other entry point that moves the record is a part of the chain, and its
moves are steps.

**Ends** are the states that a move leads to and none leaves. In a **circle** no state is an end, so the one is taken from
which every move leads back to a state nearer to the start. A move whose value the source does not write out (a formula, a
field, a value Apex works out) gives an outcome without a value, which the match rule cannot hold against a key.

- **It leans towards too many ends.** A move that does not say which state it leaves, as one of a screen without a
  condition and nearly every one of Apex, may leave any state. Each other end is then `probable`, and `outcomesInDoubt`
  of the process counts them. Screens that set "under assessment", "upheld" and "withdrawn" without a condition give
  three ends, though the first of them is a state in the middle. A document names few states in the middle as results,
  so a judge sees too many, and the match rule, which asks for one shared outcome, matches more easily than it should.
- **The order of the picklist takes no end away.** It was looked at whether a state is no end where the same start or a
  later step sets one that stands behind it in the picklist or on the path. It does not hold: "turned down" stands behind
  "upheld", one screen sets either, and both are ends. The rule would take the first of every pair of answers away, which
  are the outcomes a document does name. In the projects made for it nothing in the source told such a pair from two
  states in a row.
- **What the picklist says does.** Where it calls some states closed, as a standard value set can, and one of them is an
  end, a state that it does not call closed and that something may leave is none.
- **Ends that only people reach** are `probable`: the states that the picklist calls closed, with a path or without one.
  Where it calls none so, they are the states that automation waits for, unless a move may lead on from there, and the
  last state of the picklist where a path shows it and nothing else sets it. Where no file lists the values, or only a
  business process or a record type names some, the last step of a path is no end, since neither has to show every state
  or to say which ones close the record.

**States that automation waits for.** A flow, a rule or an approval process can ask for a state that no default, no
creation and no move gives. People bring the record there, so the field gives a lifecycle, `probable`, also without a
move that was read. It then has no step for what people do, since no component does it, and no start where none is seen.
Four things keep this from listing every picklist that a flow asks for. Automation that only new records set off asks
how a record begins, and does not count. The first value of the picklist does not count where nothing says the first
state. Nothing is waited for where a start writes a value that nobody can read, such as one that a user chooses. And where
another state field of the object has a move or a path, one that is only asked for is left apart beside it.

**Steps and branches.** The steps are the moves, first what creates the record, then what gives it its first state, then
the others by how many moves lead to the state they set, and at one distance as the picklist has the states. A move that
leads back stands behind the one into the state it leaves. Where a
state has moves to several states, each is a branch, "Lodged to Upheld:" with its condition. A condition of Apex is not
read, and the branch says so. Screens, emails and submissions are no moves and are not listed.

**Record types.** Each set of record types whose records are created and moved in the same ways has a lifecycle, with the
record types in its key and its name. A way is told apart by a condition on the record type, a path for one of them, or
the values that a record type allows. Three cases have no record type in the key:

- all of them, where nothing tells one from another, or where the object has fewer than two;
- those that nothing is made for beside others that something is made for;
- one that only allows fewer of the values than another. It goes through the same life and does not come to its end, so it
  is not listed beside it.

**Moves only a user makes.** A path says that people take records through the states, so a field with an active path
always gives a lifecycle. The states that no automation sets are steps of the user, with the key of the path, `probable`
as the whole lifecycle then is. The path takes no end away from automation: a state that a flow sets stays an end though
the path shows others after it, since a path puts "turned down" beside "upheld" and does not say which state is left.
Where nothing but the path speaks for the field, the lifecycle can have no start, because the source has none.

**Variants** come from the same sources as in the other finder, in the same order and over the whole chain, with those
added after the first measured run. The plan names only configuration rows for this finder. A decision that leads to
several states gives a branch for each as well. Where some record types have a lifecycle of their own, they are no
variants of another one, and a record type that is left alone in a lifecycle is not listed.

**One entry for each record and group of record types.** Two state fields of a record tell one story: how far it is, and
how it was answered. So the lifecycles that have the same object and the same record types in their keys are one entry,
with the starts, the steps, the branches, the ends and the variants of all, each once. Its key and its name are of the
state field that says the most: one with a path, then the one with the most values written. The others are in
`leftApart` as `told-with-another-field`, unless one of them has an entry of its own for other record types.

**Key and name.** The key is that of the state field, with `>` and the keys of the record types where it is for some of
them. The name is the label of the object and the one of the field, "Waiver: Waiver Stage", with the labels of the record
types in brackets.

**Tier.** As in the other finder: the weakest link on the way, and `probable` at most where it starts in Apex or a user
goes on along a path, or where no move was read.

**Housekeeping** is what the other finder calls so, and every schedule that is a part of no listed lifecycle.

### What it leaves apart

At most one listed process in five may be one that nobody recognises (mark 2), so a state field is not listed only
because it has the signs of one. The report names each that is left out in `leftApart`, with one of these reasons:

| Reason                     | When                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `no-automation`            | No automation that was read sets it, none waits for a state of it, and no path shows it. That people move it is likely, but nothing in the source says how. Or something waits for a state of it, and another state field of the object has a move or a path.                                                                                                                                                                              |
| `kind`                     | Automation only gives it to new records, or each save works it out anew: no move asks what the value was, what a new record has can come back, and no start writes it. Where the default is not known, one automation has to give a value on every way. Such a value says what kind a record is, or how it is classed at the moment. So it is as well where the moves of all record types together make a life and those of none alone do. |
| `goes-with-a-record`       | Its object only goes with others: a task, an event, an email, a note and the like, the list of the other finder.                                                                                                                                                                                                                                                                                                                           |
| `moves-with-another-field` | Whatever moves it also moves another state field of the object that says more: one with a path, else with more values written. Its last values are outcomes of that lifecycle.                                                                                                                                                                                                                                                             |
| `part-of-its-master`       | It is of a detail whose master has a state too, and each move of it is made by automation of the master or by a start that also moves the state of the master. A detail with a screen or automation of its own is worked on and has a lifecycle, also where its own automation then moves the master.                                                                                                                                      |
| `kept-by-programs`         | Only Apex creates the records and no person moves one, so far as was read, and either the name of the object says that it is a log or an error, or three or more places share the code that creates them and each start behind it writes another object as well. A log that people work through on a screen has a lifecycle.                                                                                                               |

A seventh reason, `told-with-another-field`, leaves nothing out: the lifecycle of the field is in the entry of another state
field of the same record. A field with an active path is left apart for no other reason. The name of a field plays no part here: one called a status that
automation only gives to new records, and no automation waits for, is left apart as a `kind`, where the variants take it
for a state.

### What it does not do

- A process that moves no state is not seen. That is the finder and not a fault of it.
- One lifecycle holds everything that moves a field, so two processes that a document tells apart by who does them, such
  as a review and a payment, are one here, and the match rule calls it a merge.
- Two processes of one object that a field for the kind tells apart, such as a return and a repair, are one lifecycle too,
  with a variant for each kind at best. Only record types tell lifecycles apart.
- A record type is told apart by a condition that names it. One that is ruled out (`is not`) takes part in every way.
- The creation of a record by a user is not seen, so a lifecycle whose record one odd job creates starts at that job.
- What people do is a step only where a path shows it. A lifecycle that is listed because a flow waits for a state says
  nothing of who brings the record there.
- Conditions of Apex are not read, so its moves leave any state, and the ends beside them are in doubt.
- A log is told by who writes it. One that a flow writes, or that fewer than three places share and whose name does not
  say what it is, is listed.
- The state of a parent that a child moves is a move of the parent. The state of the child is not brought together with it,
  but for a detail, which is left apart.
- Two state fields of a record are one entry, also where they are two pieces of work that have nothing to do with each
  other.
- A value that several flows give without asking for the one before, and never give back, is taken for a state. A class
  such as a rating can look like that, and then it is listed.
- The chain of each entry point is walked on its own, and that takes most of the time. A made project of 600 flows on 25
  objects, where a save sets off nearly all the others, took 36 seconds, and the finder from flows 5.

## The draft

`draftOf(report, answers)` of `src/draft/draft.ts` makes the draft of a report, and `draft.ts` writes it as a page. It is
for somebody who does not know the org, such as a consultant in the first week. It asks for nothing before it shows
something, and it says of each entry how sure it is.

| File         | What it does                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| `order.ts`   | The two signs that sort the entries.                                                                      |
| `draft.ts`   | The two parts of the draft, the groups by record, the titles, the questions, and what the answers change. |
| `answers.ts` | The file of answers, `process-answers/0-trial`.                                                           |
| `page.ts`    | The page, in Markdown.                                                                                    |
| `marks.ts`   | The marks of the plan, by the verdicts of a judge.                                                        |

**The order.** An entry gets one point where a person starts it (a screen flow, a button, a page or a component), and one
where that start changes its record: it sets a picklist or a checkbox of the record, creates one with a state by default,
or ends in a result. What something else may set off through a record is no sign. In round 1 the second point asked for a
result, and new projects hardly show one. Those with both are the first part, and all others are the second one. This is the whole rule:
the plan says what finer orders were tried. Within a part the entries stand by record, the record with the most entries
first. What the finder does not list as a process stands at the end, with its place: starts that nothing can open, starts
whose record is not known, flows that nothing starts, and upkeep.

**What an entry shows.** Its starts with the number of profiles and permission sets that may use them, its results or else
the fields that it sets, what it does to which records, what it goes different ways for, and the files of its starts with the line. What
saving a record may set off, and what was not read, is said once for each record and not in every entry. "Does" names
every record that the start itself writes, which matters more than it seems: the right main record is among them far more
often than any rule picks it.

**The questions** stand at the end, the one that settles the most entries first.

| `asks`   | The question                                                                                         | The answers         |
| -------- | ---------------------------------------------------------------------------------------------------- | ------------------- |
| `record` | Is this work that people do? For all entries of a record that has none in the first part.            | `yes`, `some`, `no` |
| `same`   | Are these one process or several? For the entries of a record in the first part.                     | `one`, `several`    |
| `entry`  | Is this work of its own, a part of other work, or no work? For the other entries of the second part. | `yes`, `part`, `no` |
| `name`   | What do people call this? For an entry of the first part that has only a technical name.             | Any text            |

**The answers** are kept in `answers.yaml`, by what starts an entry or by its record, so they hold for the next snapshot. An
answer for an entry counts more than one for its record, and one for a record is used where it was asked: `record` in the
second part, `same` in the first. A later snapshot can add entries to a record, and an answer for the record holds for
them too. `yes` puts an entry into the first part, `no` below "Left out by an answer",
`part` and `one` below the entry it belongs to. One fault is known and not mended: where the answer for a record says `one`, an entry of that record that was answered `yes` is joined below another one all the same ([results of round 2](../../docs/research/process-draft/round-2.md#the-large-org)). A question that was answered is not asked again as long as its entry stays, and an answer about something that is gone stays in the file. Where one entry becomes two, with two records or two ways, each of them is asked about anew. A file with a mistake is refused with the line of each.

**The marks** need a verdict for each entry. `judged/flows.csv` and `judged/lifecycles.csv` have those of the first part of
the trial, for the six public projects and the reference app. An entry of a changed finder takes over the verdict of the
one with the same key, or else of the one with the most starts in common, and one without any is counted as not judged.
Mark C counts a result where the key names its field and value. One that the key says in words is not counted, so the true share may be higher.

| Finder from flows, 7 projects together  | Before round 1 | Round 1       | Round 2       |
| --------------------------------------- | -------------- | ------------- | ------------- |
| A: first part, not recognised           | 1 of 19, 5%    | 1 of 21, 5%   | 3 of 29, 10%  |
| Whole list, not recognised              | 14 of 65, 22%  | 14 of 65, 22% | 14 of 65, 22% |
| Processes in the first part             | 13 of 40, 33%  | 14 of 40, 35% | 17 of 40, 43% |
| B: processes anywhere in the draft      | 33 of 40, 83%  | 33 of 40, 83% | 33 of 40, 83% |
| Main record right in the good entries   | 37 of 51, 73%  | 39 of 51, 76% | 39 of 51, 76% |
| C: results shown that belong            | 24 of 56, 43%  | 26 of 58, 45% | 26 of 58, 45% |
| The same without what is only set off   | Not told apart | 23 of 50, 46% | 23 of 50, 46% |
| Entries with a name a newcomer can read | Not counted    | 45 of 65, 69% | 45 of 65, 69% |

The rules were made with these projects in view, so the table shows that they do no harm there and nothing more. Two
fresh projects decided, and round 1 missed its marks on them
([results](../../docs/research/process-draft/README.md)). A run without the word lists gives the same marks.

**What it does not do.**

- It joins no entries by itself. It shows them side by side and asks.
- It does not read conditions of Apex, so what saving a record may set off can be long and mostly wrong. That is why it
  stands apart. A count in round 2 showed that reading them would take away 28% of the objects at best.
- It names nothing by guessing. A technical name is written in words and marked.
- It does not say whether people do what the org is built for.

### A language model beside the rules

The test of round 2 needs four things of the tool, and the model itself runs elsewhere (`src/model.ts`):

| File                    | What it does                                                                                                                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model/facts-page.ts`   | The page that the model reads beside the source: every entry with its starts and steps, in no order. With `--short` it has the records and one line of each kind, for an org whose long page no model can read as a whole. |
| `model/source-files.ts` | The files of a snapshot in a folder, for an org, of which there is no checkout.                                                                                                                                            |
| `model/claims.ts`       | The reader of what the model wrote, and the check of each claim.                                                                                                                                                           |
| `model/blind.ts`        | The sheets that show all drafts of a project in one form, and the way back from the filled sheets.                                                                                                                         |

**The check** looks up each start, record and result at the line that the model names, with six lines before and after it,
and in the path of the file.
The component, the object or the field has to exist in the snapshot, a component has to be one that starts in that way,
and the name has to stand there as a whole, for a result with its value. A name may have the prefix of a package, and an
object may stand in the plural, as in a related list. Capital letters make no difference, so the value `New` is also found
in the `new` of a line of Apex. What fails is dropped and counted, and so is an entry that loses its
record or all its starts. The check says that something stands there. It does not say that it means what the model makes of
it, so it also counts the results that stand only where their field is defined. The page of the draft (`draft.ts`) says that
a model wrote it, and marks each of those results.

```sh
node trial/process/src/model.ts facts <folder of a run> --out <facts.md> [--short]
node trial/process/src/model.ts source <manifest.yaml> --out <folder>
node trial/process/src/model.ts check <manifest.yaml> --claims <claims.json> --out <folder>
node trial/process/src/model.ts blind <folder of a run> [...] --seed <text> --out <folder> --which <which.json>
node trial/process/src/model.ts open --which <which.json> --judged <folder with the filled sheets> --out <folder>
```

What the model and the judges were told, what the model wrote and the verdicts are in `measured/round-2/`.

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

The shape of the report is that of the plan, with fourteen parts that may be left out. The example of the plan is read as it
stands there, and a test holds that.

- `labels`: the labels of the components, objects, fields and values a report names, by the key the engine writes, such
  as `CustomField:waiver__c.waiver_stage__c#value:upheld`, or `RecordType:waiver__c.courtesy` for a record type. Without
  it no name of a key could be compared by label. The engine makes no key of a name with a line end, so such a value has
  no label.
- `links`, on a process: its links by kind and tier, for the measure "Evidence that carried the finds".
- `coverage`: how many active flows, triggers, and components and pages that call Apex belong to a listed process, for
  the measure "Coverage".
- `withoutRecord`: the starts of which no main record is known. They are no processes, and nobody judges them.
- `notStarted`: the active flows that nothing in the snapshot starts, each with its place, so that a reader can see and
  count them. They are no processes, and are counted in no mark.
- `unreachable`: the starts that the snapshot proves nobody can open (see "Pages and components as starts"), each with its
  place. They are no processes, and nobody judges them.
- `nameFrom`, on a process: where its name is from (see "Pages and components as starts" of the finder from flows).
- `byName`, on a start: that it is a class which other code makes by a name (see "Apex in the finder").
- `object`, on a step: the object whose records it writes, where that is known.
- `setOff`, on a step and an outcome: that the start does not come to it itself, but only what a saved record sets off. A
  chain of flows and triggers can pass a whole org, and no condition of Apex is read, so the draft shows these apart.
- `leftApart`: the state fields that gave no entry of their own, each with its place and one of seven reasons (see "What it leaves
  apart"). Only the finder from lifecycles writes it. They are no processes, and are counted in no mark.
- `stepsLeftOut`, on a process: how many steps of a very long chain are not in `steps` (see "The time of a run").
- `outcomesInDoubt`, on a process: how many of its outcomes something may lead on from, since a move does not say which
  state it leaves (see "What was decided where the plan leaves room" of the finder from lifecycles). Only that finder
  writes it.
- `unknowns`, beside the processes: what was not read and belongs to no listed process, by kind and count, as each
  process lists its own. The file of numbers adds both up. An unknown of a flow that several processes call counts for
  each of them, also where the flow hides what it does, and so does one of an export file that could not be read, for
  each process that looks up its object.

`housekeeping` holds more than the plan says: beside the schedules that write no state field, the automation that a
record sets off and that only tidies (see "Groups" above).

`run.ts` checks what it is given before the work, and says each mistake in one sentence: a workspace that is missing or
holds no database, a key or an export file that is not there, and `--out` that names a file.

The place of a class of which nothing that was read has a place has an empty path.

A step can also be of the kind `delete` or `approve`, and names its approvers in `approvers`. Two texts can be empty: a
value in `selects`, for a row of a configuration object that holds for every value of the field, and a value that a step
writes, for a field it empties.

## The projects for development

**The waiver project** follows the section "Invented data for development" of the plan. A row of `Waiver_Rule__c` stands
for a pair of kind and amount band, and the rows of `Waiver_Step__c` below it are its chain of approvers. One chain has
its rows in the wrong order on purpose: `Step_Order__c` gives the order. The approver whose turn it is answers in
`Step_Answer__c`, and the flow `Waiver_Moves_On` hands the waiver on. The trigger `Waiver_Has_Arrived` gives a new waiver the stage `Lodged` through its class `WaiverMoves`, before it is
stored.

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
- No file of the trial is covered by the coverage gate of the repository, and none is checked by dependency-cruiser.
