# Plan of the process discovery trial

Status: **approved** on 24 December 2026. You took the recommended answer (a) to each of the seven questions of the
section "Questions for you", and they are written in below the questions. Two of them have decision records:
[0244](../adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md), for the trial beside the correctness gate,
and [0245](../adr/0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), for the reference app on
a scratch org. Nothing of the trial is built yet, and it starts when you say so.

- Date: 2026-12-22, changed on 2026-12-23 when you chose stand-ins because no real org can be provided for the trial,
  and on 2026-12-24 when you chose that the trial reads Apex, because the orgs you work on keep many processes there
- Work order: [issue 297](https://github.com/taouani/sf-orglens/issues/297). What its first consumer needs of a report:
  [issue 298](https://github.com/taouani/sf-orglens/issues/298)
- Beside it: [plan of the correctness gate](correctness-gate.md)

This plan is written by the AI assistant that planned the trial, addressed to the maintainer. "I" is the assistant and
"you" is the maintainer.

The trial measures on six public Salesforce projects read from Git and on an invented reference app in a scratch org,
and it reads Apex as well as flows. Agents prepare the keys, the app and the manifests, and you check a sample.

## What you approve

The trial answers one question in eight working days: can code alone, with no language model, list the business
processes of a Salesforce project so that they match what its documentation says it does? It is the work order of
[issue 297](https://github.com/taouani/sf-orglens/issues/297), with stand-ins in place of its two real orgs. It is run
as work package 9 of Phase 0 ran the Apex trial: marks set beforehand, a time box, a folder outside the engine, and
options back to you if it fails.

| Fixed by the work order | Value                                                                          |
| ----------------------- | ------------------------------------------------------------------------------ |
| Pass mark 1             | At least 80% of the processes and variants of the answer keys are found        |
| Pass mark 2             | At most one listed process in five is not recognised                           |
| Pass mark 3             | The measured run uses no language model                                        |
| Data rules              | Nothing of a real org enters the repository, an issue, a pull request or a log |

Seven things differ from the work order, each by a choice of yours.

| Changed               | Work order                                     | This plan                                                                                                |
| --------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| What is measured      | Stored snapshots of two real orgs              | Six public projects read from Git, and a reference app in a scratch org                                  |
| Who writes the keys   | You                                            | A separate agent, from documentation and from the specification of the app                               |
| What is read of Apex  | A link through Apex is kept at the lowest tier | What a snapshot stores of Apex, Apex as a start, and the literal values it writes                        |
| Time box              | 5 working days, with a hard stop at 8          | 8 working days, with a hard stop at 10                                                                   |
| Your time             | 4 to 6 hours                                   | 2 to 3 hours: a sample of the keys and of the judging, the runs of "Live org", the results (my estimate) |
| Preparation by agents | None                                           | 5 to 6 developer-days beside days 1 to 5 (my estimate)                                                   |
| What a pass proves    | An expert recognises the processes of an org   | The finders recover documented processes from metadata they were not written against                     |

This plan adds what the work order leaves open: the format of the answer key, the rule that says when a listed process
matches one of the key, the shape of the process report, the two finders, the invented data, the order of the days and
how each number is counted.

Your approval also confirms three things.

- **The trial runs beside the correctness gate.** Rule 6 of `CLAUDE.md` and record
  [0002](../adr/0002-scope-and-release-order.md) let nothing outside the plan start before the gate has passed. The
  trial is an exception, as the Apex trial ran beside Phase 0, and record
  [0244](../adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md) notes it.
- **It takes days from the gate.** You plan two streams of work at most, so the trial takes the place of one of them for
  eight to ten days, and you say when it starts.
- **One more thing is deployed to an org.** `CLAUDE.md` names what may be deployed: the fixture project, and the
  codebases apex-recipes and nebula-logger. The reference app joins them, on a scratch org of its own, with record
  [0245](../adr/0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md).

The trial changes nothing in the engine, the CLI, the store, a public contract, `fixtures/billing-sfdx` or its answer
key. It adds no command and makes no release. Outside its own folder it adds one step to the workflow "Live org" and two
sentences to `CLAUDE.md`, one in rule 6 and one in the deploy rule. It is not the process engine, which is planned after
the gate with the numbers of this trial.

## Rules of the trial

The trial is throwaway code that reads and never writes. Its measured data is public or invented, and the agent that
writes the finders does not see that data before the first measured run.

- **A folder of its own.** `trial/process/`, beside `trial/apex/`, as the private package `@sf-orglens/trial-process`.
  It is not part of the engine and is not shipped. Its README says what is there, how to run it and what its limits are.
- **Tests with the others.** The tests in `trial/process/test/` run with `pnpm run test`, which already takes every
  `trial/*/test`. One line joins the script `typecheck:tests` of the root `package.json`. No package enters the
  repository that it does not already install: the key is read with `yaml`, which the engine has.
- **It opens the workspace read-only.** A run opens the workspace database with the read-only option of the store, which
  neither creates nor migrates it, so a workspace it reads is never written. It reads the snapshot through the store
  modules of the engine, the components and references (`sqlGraph`) and the files (`snapshotTree`), imported by path as
  the tests of the engine do. It opens no login and calls no org.
- **No record is queried.** The rows of configuration objects reach the trial as files. For the reference app they are
  invented rows kept in git. The rule of `CLAUDE.md` that OrgLens reads metadata only stays as it is.
- **No language model and no network in a run.** The finders and the scorer depend on nothing that can call a model, and
  they work with the network off. Agents write keys and code, and no agent takes part in a run.
- **Invented data for development.** The finders are written and tested on two invented projects only. A fix after a
  measured run is first rebuilt as a case in one of them, and no rule of a finder names anything of a measured source.
- **Roles that do not see each other's work.** One agent writes the keys and the specification of the reference app. A
  second builds the app from the specification. A third writes the finders. The third opens no key, no specification and
  no measured source before the first measured run, and until the last run it gets numbers and kinds of misses only.
- **Sealed before the first run.** The keys, the specification and the app are committed on a branch of their own before
  the first measured run, and the results name that commit. A key does not change afterwards. An entry found wrong is
  listed in the results, not fixed silently.
- **It also runs on a snapshot you hold.** A run takes any workspace and source, with or without a key, and refuses to
  write inside the folder of the repository. You can run it on your machine on the snapshots of an org you know. Nothing
  of such a run enters the repository, and it is no part of the reported results.
- **The rules of the repository hold.** Every pull request gets a sub-agent review, and is merged once CI is green and
  every finding is answered.

## What is measured

Three sets stand in for the two orgs of the work order: four public projects built with flows, two built with Apex, and
one invented reference app. The public sets show the finders designs they have not seen, made by other people. The app
holds what no public project holds, a chain of approvers kept as rows of configuration objects.

### Six public projects

| Project                                                                                                         | Licence      | Set   | What it holds                                                                      | Its key comes from                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------ | ----- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [PSA-Fundraising-Quick-Start](https://github.com/SFDC-Assets/PSA-Fundraising-Quick-Start)                       | Apache 2.0   | Flows | 37 flows, 15 of them screen flows, 4 queues, 4 paths and 10 classes                | Its feature inventory of 15 areas and its flow descriptions                               |
| [PSA-Stakeholder-Management-Quick-Start](https://github.com/SFDC-Assets/PSA-Stakeholder-Management-Quick-Start) | Apache 2.0   | Flows | 40 flows, 9 of them screen flows, and 1 class                                      | Its README and its flow descriptions                                                      |
| [rc-employee-title-change](https://github.com/SFDC-Assets/rc-employee-title-change)                             | MIT          | Flows | 7 flows, an approval process and a workflow, all on Case, and 1 class              | A short README, so the key writer reads its files by hand                                 |
| [gps-dod-omnistudio-travel-application](https://github.com/SFDC-Assets/gps-dod-omnistudio-travel-application)   | Apache 2.0   | Flows | 2 approval processes, 2 flows, a path and 2 workflows                              | Its README, and its files by hand where the README is silent                              |
| [PMM](https://github.com/SalesforceFoundation/PMM)                                                              | BSD 3-Clause | Apex  | 56 classes, 2 triggers, 37 Lightning web components, 6 Aura components and 2 flows | Its user documentation where the key writer can reach it, and its files by hand otherwise |
| [Volunteers-for-Salesforce](https://github.com/SalesforceFoundation/Volunteers-for-Salesforce)                  | BSD 3-Clause | Apex  | 39 classes, 7 triggers, 21 Visualforce pages and 8 workflow files, with no flow    | Its file `documentation/automation.md`, and its files by hand where that is silent        |

The four projects of the flow set hold 12 classes and no trigger between them, so they cannot show how the finders fare
where processes live in Apex. The two projects of the Apex set can. The project already tracks both and reads them in
its tests, and test classes are not counted above.

Each project is pinned by its commit: the Apex set in `fixtures/corpora.toml`, where it already stands, and the flow set
in a file of the trial in the same form. All are fetched into the ignored folder `.corpora`, and nothing of a project is
copied into the repository. They are read from Git and deployed to no org, because the quick starts need Nonprofit Cloud
and the travel application needs OmniStudio. The other projects that were counted are listed under "Public projects
surveyed".

### The reference app

The reference app is an invented SFDX project with its rows of configuration, kept in
`trial/process/measured/reference-sfdx/`. This plan sets its size and not its content, so that the author of the finders
learns nothing about it here.

- It holds both families of the work order: requests that pass a chain of approvers, and customer care cases with their
  routing.
- It holds 6 to 8 processes and 12 to 20 variants in all. At least one chain of approvers is kept as rows of a
  configuration object, and at least one uses an approval process.
- At least two processes run through Apex: one where a trigger moves the state of a record, and one that starts in a
  Lightning component that calls Apex.
- At least one process starts with a change of a record and no screen. At least two things look like a process and are
  not one.
- Its business domain is neither invoices nor waivers. Its names are made up and checked before use, as every example
  name of this repository is.
- It deploys to a plain scratch org. It names roles and queues and never a user. Its configuration rows are CSV files in
  git, and no record is loaded into the org.

A new step of "Live org" creates a scratch org from the Dev Hub, deploys the app, takes a snapshot, runs the finders and
the scorer, and deletes the org. It follows the step of the two public codebases
(`packages/engine/test/live/deploy-codebase.ts`, records
[0147](../adr/0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md) and
[0182](../adr/0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md)). The deploy shows that the
metadata is valid, and the snapshot holds the app as an org returns it. The same app is also read from Git, and the two
reports are compared. The test org is not used: it holds only the fixture project, and the gate measures it against that
fixture.

### What a pass proves

The pass marks stay as the work order sets them. A pass shows that the finders recover documented processes from
metadata they were not written against. It does not show that an expert recognises the processes of a real org. A miss
stays as decisive as before. The check against a real org moves to the go or no-go of Stage 1, and you can make a
private one at any time, on a snapshot you hold.

Two effects push the first mark up. An agent that writes a key and an agent that writes a finder may share blind spots.
Documentation names what its author found worth writing down, and a quick start is tidier than an org that grew over
years.

## Inputs, and who prepares them

Four inputs feed a measured run, and agents prepare all four. Your part is a sample check and the runs of "Live org".

| Input                                                        | Form                                                                                                                | Prepared by     | Ready               |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------- |
| A workspace with a snapshot of each measured source          | The six projects and the reference app as Git sources. The app also as an org source, inside the step of "Live org" | The runner      | Day 6               |
| The answer keys, one file per source and family of processes | YAML in the format below                                                                                            | The key writer  | Sealed before day 6 |
| The export files of the configuration objects of the app     | One CSV file per object, with the API names of its fields as the header row                                         | The app builder | Sealed before day 6 |
| A manifest per measured source                               | A small YAML file: the workspace, the source, the key, and each configuration object with its export file           | The runner      | Day 6               |

### Four roles

Each role is an agent of its own, started with its own brief, and the table says what each may read.

| Role          | Reads                                                                                                     | Writes                                                                                  | Never opens                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Key writer    | The documentation of the six projects, and the files of a project by hand where its documentation is thin | The specification of the reference app, every key, and later the judging                | The code of the finders                                                                  |
| App builder   | The specification                                                                                         | The reference app and its CSV rows, until its deploy is green                           | The keys and the code of the finders                                                     |
| Finder author | This plan and the two invented projects for development                                                   | The code of the trial and its tests                                                     | The keys, the specification, the app and the six projects, before the first measured run |
| Runner        | Everything, at the time of a run                                                                          | The pins, the manifests, the step of "Live org", the measured runs and the results note | A key, to change it, or a rule of a finder                                               |

After the first measured run the runner hands the finder author the file of numbers and the kinds of misses, and nothing
else. The planning of this trial read file names and READMEs of the candidates in order to choose them, so the finder
author is a fresh agent that has not.

Each entry of a key says where it came from, `documentation` or `read by hand`, and mark 1 is also reported apart by
that source.

### Your part

Your part takes 2 to 3 hours, by my estimate.

- Read a sample of the specification and of each key before they are sealed, and say where one is wrong. About 1 to 2
  hours.
- Start "Live org" with the step of the trial: 2 to 4 times until the deploy of the app is green (my estimate), then
  once on day 6 and once on day 8. A few minutes each.
- Check one judged process in five after the last run. About half an hour.
- Read the results note.

### A measured run

A measured run is two commands with the judging between them. The runner runs them for the six projects and for the app
read from Git. The step of "Live org" runs the first one for the app in its scratch org. Every run of the first command
is made twice, with Apex and with the option that switches it off.

```sh
# 1. Find and score. Writes the process report, the judging sheet and the list of misses.
node trial/process/src/run.ts <manifest.yaml> --finder flows --out <folder>

# 2. After the judging sheet is filled in. Writes the file of numbers.
node trial/process/src/numbers.ts <folder>
```

The judging sheet is a CSV file with one row per listed process: its name, its start, its main record, its outcomes, the
match the scorer proposes, and an empty column for the verdict. The list of misses has one row per process or variant of
the key that was not found, with an empty column for its cause.

The run in the scratch org is not judged. It reports mark 1 and how its report differs from the one read from Git. On a
snapshot of your own the first command also runs without a key: it then writes the report and a judging sheet with no
proposed match.

## The answer key and the match rule

The key writer writes each key before the first measured run, and the rule that holds a report against it is fixed here,
before any run.

### Format of the key

The key is YAML, one file per measured source and family of processes, like the answer key of the fixture project. The
scorer takes its path as an argument. The keys of the measured sources are kept in `trial/process/measured/keys/`, on
the sealed branch until the last run. The example is the invented waiver process, one of the two projects for
development.

```yaml
version: 1
family: approval # approval | care
processes:
  - id: P1
    name: Waiver request
    source: documentation # documentation | read by hand
    starts:
      - who: Billing_Clerk # a role, a profile or a permission set, as the documentation names it
        where: Ask_For_A_Waiver # the flow, action, button, page or channel where it starts
        kind: screen-flow # screen-flow | component | page | record-change | quick-action | button | email | api | schedule | other
    main_record: Waiver__c
    roles: [Billing_Clerk, Billing_Lead, Billing_Controller]
    outcomes:
      - name: upheld
        proof: { object: Waiver__c, field: Waiver_Stage__c, value: Upheld }
      - name: turned down
        proof: { object: Waiver__c, field: Waiver_Stage__c, value: Turned_Down }
    variants:
      count: 4 # how many the business counts
      written_out: # a few of them, in full
        - id: P1-V1
          name: goodwill under 100
          selects: { Waiver_Kind__c: Goodwill, Amount_Band__c: Under_100 }
          path: [Billing_Lead]
        - id: P1-V2
          name: hardship from 100
          selects: { Waiver_Kind__c: Hardship, Amount_Band__c: From_100 }
          path: [Billing_Lead, Billing_Controller]
not_processes:
  - what: Waiver_Sweep # looks like a process and is not one
    why: housekeeping
```

Three notes on the fields. A start outside the org, such as an email or a call, is written in plain words under `where`.
A proof that no field holds is written as `proof: { words: ... }` and counts as an outcome that a call to the API cannot
check. Names are compared without regard to case, by API name or by label.

### When a listed process counts as one of the key

1. **A match.** A listed process matches a process of the key when both have the same main record and share a start or
   an outcome. A start is shared when the component the key names under `where` is an entry point of the listed process.
   An outcome is shared when its field and value are among the outcomes of the listed process.
2. **One for one.** A process of the key is matched by at most one listed process: the one that shares the most
   outcomes, then the most starts. A listed process matches at most one process of the key, by the same order. What is
   left over is counted as a split, two listed for one of the key, or as a merge, one listed for two of the key.
3. **A process found.** A process of the key is found when a listed process matches it.
4. **A written-out variant found.** It is found when its process is found and the report lists a variant of that process
   with the same selecting values or, where the key gives none, the same path in the same order.
5. **The other variants, by number.** The variants the report lists for a process, beyond those matched under rule 4,
   cover the variants the key does not write out, one for one, up to the count of the key.
6. **Mark 1.** The processes found plus the variants found, over the processes plus the variants of the key. The two
   shares are also reported apart, and so are the variants a report lists beyond the count of the key.
7. **Mark 2 is a judgement.** The key writer marks each listed process as recognised, partly recognised or not
   recognised, against the documentation or the specification. Mark 2 is the share marked as not recognised. Partly
   recognised counts as recognised and is reported apart. A listed process that matches an entry of `not_processes` is
   not recognised, without a question.
8. **You check a sample, and your word stands.** The judging sheet proposes the match of each listed process by rules 1
   and 2, and the key writer confirms it or changes it. You check one judged process in five. Where you disagree your
   verdict stands, and the note reports how often.

## The process report

Both finders write the same report, and the scorer reads nothing else. It is JSON, and the one made from the invented
data is the sample that [issue 298](https://github.com/taouani/sf-orglens/issues/298) builds on.

```json
{
  "schema": "process-report/0-trial",
  "finder": "flows",
  "processes": [
    {
      "key": "Flow:Ask_For_A_Waiver>CustomObject:Waiver__c",
      "name": "Ask for a waiver",
      "mainRecord": "CustomObject:Waiver__c",
      "starts": [{ "kind": "screen-flow", "component": "Flow:Ask_For_A_Waiver", "who": { "permissionSets": 1 } }],
      "steps": [
        {
          "order": 1,
          "kind": "screen",
          "label": "Waiver details",
          "fields": [{ "field": "Waiver__c.Waiver_Kind__c", "label": "Kind of waiver", "required": true }]
        },
        { "order": 2, "kind": "create", "writes": [{ "field": "Waiver__c.Waiver_Stage__c", "value": "Lodged" }] },
        { "order": 3, "kind": "update", "component": "Flow:Waiver_Moves_On", "tier": "probable" }
      ],
      "branches": [{ "at": "Flow:Waiver_Moves_On#Step_Left", "when": "a step of the rule is left" }],
      "outcomes": [{ "object": "Waiver__c", "field": "Waiver_Stage__c", "value": "Upheld", "checkable": true }],
      "variants": [
        {
          "selects": { "Waiver_Kind__c": "Goodwill", "Amount_Band__c": "Under_100" },
          "path": ["Billing_Lead"],
          "from": "rows of Waiver_Step__c"
        }
      ],
      "tier": "probable",
      "evidence": [
        { "component": "Flow:Ask_For_A_Waiver", "path": "flows/Ask_For_A_Waiver.flow-meta.xml", "line": 41 }
      ],
      "unknowns": [{ "kind": "apex-effect-not-read", "count": 0 }]
    }
  ]
}
```

| Part       | What it holds                                                                                             | Rule                                                                                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `key`      | The keys of the entry component and of the main record                                                    | Never a name or a position, so it stays the same in the next snapshot while those two stand. Steps and variants get keys the same way |
| `name`     | The label of the entry flow, component or page, or of the object and its state field                      | By rule, with no model                                                                                                                |
| `starts`   | Each entry point with its kind, and who can run it as counts of profiles and permission sets              | From the references the snapshot holds                                                                                                |
| `steps`    | Screens with their fields and labels, then what is created, updated, submitted, sent and called, in order | Order from the connectors of the flows and from the chain                                                                             |
| `branches` | A decision and its condition                                                                              | As the file writes it                                                                                                                 |
| `outcomes` | A state of the main record as object, field and value                                                     | `checkable` says that a call to the API can check it                                                                                  |
| `variants` | The selecting values and the path of each                                                                 | From configuration rows, a first decision or record types                                                                             |
| `tier`     | `confirmed`, `probable` or `possible`                                                                     | A process carries the lowest tier among its links. There is no numeric score                                                          |
| `evidence` | The component, file and line behind every item                                                            | Every item has one                                                                                                                    |
| `unknowns` | What could not be read, by kind and count                                                                 | Listed, never dropped                                                                                                                 |

## The two finders

One layer of facts feeds two finders, and both write the report above. The finder from flows is built first, as the
planning of Agent-QA decided. It keeps its name. The facts of Apex are read from day 2, and the finder takes them in on
days 4 and 5. The finder from lifecycles follows on day 7, because its numbers are what chooses the cut of Stage 1 of
the process roadmap.

### Facts the trial reads

The analysis of a snapshot already holds part of what a finder needs. The rest is in the files of the snapshot, which
the trial reads itself.

| Fact                                                                                                                                                                                                                                                              | Where it is                                                                              | Who reads it        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------- |
| Components, references with their kind, tier and record operation, the type and trigger of each flow, the kind of each flow element                                                                                                                               | The stored analysis                                                                      | The engine, already |
| Of Apex: each trigger with its object and events, the calls between methods, the fields a method reads and writes, the operation of each write of a record, and the Apex that Lightning components, Visualforce pages and flows call, each with its file and line | The stored analysis                                                                      | The engine, already |
| Order of the elements of a flow, conditions of its start and decisions, values written to fields, fields and labels of screens, filters and sort order of record lookups                                                                                          | The file of each flow                                                                    | The trial           |
| Approval processes with their entry criteria, steps, approvers and final actions, and the field updates of workflow rules with their values                                                                                                                       | Their files, which every org snapshot stores and no analyser reads yet                   | The trial           |
| Picklist values, record types, labels of objects and fields                                                                                                                                                                                                       | The files of the objects                                                                 | The trial           |
| Rows of configuration objects                                                                                                                                                                                                                                     | The export files the manifest names                                                      | The trial           |
| The value Apex writes to a field, where it is a literal, and whether a class is scheduled, a batch or open to a caller outside                                                                                                                                    | The class file, at the line the stored write names, parsed with the reader of the engine | The trial           |
| Conditions in Apex, values computed at run time, and the order of work in a transaction                                                                                                                                                                           | Not read. Such a link is kept at the tier possible and counted as an unknown             | Nobody              |

### How deep Apex is read

Apex is read in three steps, and the whole of it can be switched off for a run. First, a chain passes through Apex along
the stored references: from a trigger or a called method, over the calls it makes, to every record and field it writes.
Second, Apex is a start: a Lightning component or a Visualforce page that calls Apex which writes a record, and a
scheduled or batch class. Third, where Apex writes a literal to a state field, the trial reads that value at the place
of the write.

It stays shallow. A condition in Apex is not read, so a chain through Apex has no branch. A value built at run time
gives an outcome without a value. Reading those is Stage 2 of the process roadmap, and the numbers with Apex on and off
show how much Stage 2 matters.

### The finder from flows

1. **Entry points.** Every active screen flow, and every active flow or trigger that a record sets off. Every Lightning
   component and Visualforce page that calls Apex which writes a record. A flow, a method or a component that only
   others call or contain belongs to them. Draft and obsolete flows and test classes are left out.
2. **Main record.** For a screen flow, a component or a page, the object it creates, or else the object it updates,
   through the Apex it calls where that does the writing. For a flow or a trigger that a record sets off, its object.
3. **The chain.** Each effect, a record created or a field set to a value, is followed to the automation it sets off on
   that object: flows, approval processes and triggers. Inside Apex the chain follows the stored calls from the trigger
   or the called method to every write they reach. A link is confirmed when the value written meets the entry condition
   as written, probable when object and operation fit and no condition says otherwise, and possible where the stored
   reference is. The walk ends when nothing new is set off, or after six links.
4. **One process per human start.** A screen flow, a component or a page with its main record is one process, and the
   automation it reaches forms its later steps. Flows and triggers that a record sets off and that no human start
   reaches are grouped per object and state field into one process that starts with a change of the record. A scheduled
   flow or class joins the process whose state field it writes, and is listed apart as housekeeping when it writes none.
   This rule keeps the list from naming every automation as a process.
5. **Steps and branches.** Screens with their fields and labels in the order of the connectors, then what the flow
   creates, updates, submits, sends and calls. A decision gives a branch with its condition. For Apex, a step names the
   method and what it creates, updates and deletes, with no order inside the method and no branch.
6. **Outcomes.** The values of the state field of the main record after which the chain sets no further value, and the
   values that the final actions of an approval process set. A value that Apex writes counts where it is a literal.
   Where it is not, the outcome has no value, matches none of a key, and is counted.
7. **Variants.** Where the chain looks up a configuration object the manifest names, its rows are grouped by the fields
   the lookup filters on. Each group is a variant, and its rows in the sort order of the lookup are its path. Where Apex
   reads the rows, the manifest names the selecting fields. Without such a lookup, the variants are the branches of the
   first decision on a field of the main record, or its record types. A process takes its variants from one of these,
   never from a product of several.
8. **Name.** The label of the entry flow, component or page. For a process that starts with a change of a record, the
   labels of the object and of its state field.

### The finder from lifecycles

1. **State fields.** A picklist of an object is a state field when two of four signs hold: automation writes at least
   two of its values, a rule or a decision tests it, a path shows it, or its history is tracked. A path alone is enough.
   There is no score. Apex counts as automation here, with the literal values it writes.
2. **States and moves.** The states are the picklist values per record type. A move is an effect that sets one value, by
   a flow, an approval process, a field update or Apex, with the state it leaves where a condition on the same field
   says so.
3. **One process per lifecycle.** An object, a state field and a record type give one process. Its starts are what
   creates the record or sets its first state, found by walking the chain back to an entry point. Its outcomes are the
   states that no move leaves. Its variants come from configuration rows, as in the other finder.
4. **Same report, same key.** The scorer holds it against the same answer key.

## Invented data for development

The finders are developed on two invented projects, each with a key written by hand before any finder code.

| Project                                  | What it holds                                                                                                                                                                                                                                                                                                                                                             | What it stands for                                                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `fixtures/billing-sfdx`, as it stands    | Ten flows around the invoice and its status: two flows of the screen type, one of them with screens, five flows that a record sets off, a process of Process Builder, an autolaunched flow with no trigger and a scheduled flow that is a draft. Its Apex: three triggers with their classes, two Lightning web components, two Aura components and two Visualforce pages | Ordinary automation on one object in flows and in Apex, and things that look like a process and are not                 |
| `trial/process/fixture/waiver-sfdx`, new | The screen flow `Ask_For_A_Waiver`, the object `Waiver__c` with the state field `Waiver_Stage__c`, the configuration objects `Waiver_Rule__c` and `Waiver_Step__c`, the flow `Waiver_Moves_On` that a record sets off, the scheduled flow `Waiver_Sweep`, a permission set per role, and from day 4 a trigger on `Waiver__c` with its class                               | A request that passes a chain of approvers kept as rows, the first family of the work order, with one link through Apex |

The waiver project comes with two export files, `exports/Waiver_Rule__c.csv` and `exports/Waiver_Step__c.csv`, whose few
invented rows give four variants, and with the key shown above. The key of the billing project is written on day 1 from
its files, and the number of its processes is known then.

The waiver project is read as files and deployed to no org, so no org has accepted its flows. The tests build a
workspace in a temporary folder from both projects, take a snapshot of each, run both finders and hold the reports
against the keys.

These two projects are for development only. The finder author knows them by heart, so no number of the results comes
from them. The reference app is another project, described under "What is measured", and the finder author does not see
it.

## Work packages, day by day

Eight working days carry the finder from flows, with Apex, through two measured runs and the finder from lifecycles
through one. The preparation runs beside days 1 to 5, with other agents, and days 9 and 10 are a stretch that starts
only on your word.

Keys and app are sealed before day 6, and only numbers cross to the finder author.

| Day      | Keys, app and measured runs                                                                | Finder author, in the repository                 |
| -------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Before   | You approve the plan and say who runs the trial                                            |                                                  |
| 1        | The key writer writes the specification and the keys, from documentation                   | WP1 Ground                                       |
| 2        |                                                                                            | WP2 Facts                                        |
| 3        | The app builder has the reference app deployed, from the specification                     | WP3 Finder from flows                            |
| 4        |                                                                                            | WP4 Apex in the chain                            |
| 5        | Your sample check. Then keys, app and rows are sealed on their branch                      | WP5 Apex as a start, and its values              |
| 6        | First runs and judging, on the six projects and the app. Numbers go to the finder author   | WP6 General fixes                                |
| 7        |                                                                                            | WP7 Finder from lifecycles                       |
| 8        | Last runs and judging with both finders, then your sample. Numbers go to the finder author | WP8 Close, with the results note                 |
| 9 and 10 | You decide from both marks and the misses: stop or go on                                   | Stretch, on your word: the care cases of the app |

| Day                | Work package                                                   | What is built                                                                                                                                                                                                                                                                                                       | Done when                                                                                                                            |
| ------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Beside days 1 to 5 | Preparation, by the key writer, the app builder and the runner | The specification and the key of the reference app. The app, its CSV rows and a green deploy to a scratch org. The keys of the six projects. The pins, a first snapshot of each project, and the step of "Live org". Your sample check                                                                              | Everything is sealed on its branch before day 6                                                                                      |
| 1                  | WP1 Ground                                                     | Folder, package and README. The waiver project, its exports and both keys of the development data, by hand. The reader of a stored snapshot, opened read-only. The scorer with the match rule, the judging sheet and the file of numbers                                                                            | The scorer gives the expected numbers on reports made by hand, among them a split, a merge and an over-count of variants             |
| 2                  | WP2 Facts                                                      | Readers of flow files, approval processes, field updates, picklists and export files, and of what a snapshot stores of Apex: triggers with their events, calls, and writes with their operation                                                                                                                     | Each reader passes its tests on the invented projects, and every kind of element it does not read is counted                         |
| 3                  | WP3 Finder from flows                                          | Chain, grouping, steps, outcomes, variants, names and the report, with Apex switched off                                                                                                                                                                                                                            | On both keys of the development data every process that needs no Apex is found, and nothing is listed that a key calls not a process |
| 4                  | WP4 Apex in the chain                                          | The chain passes through Apex along the stored calls, from a trigger or a called method to every write they reach                                                                                                                                                                                                   | On the development data every process whose chain passes Apex is found                                                               |
| 5                  | WP5 Apex as a start, and its values                            | Starts in Lightning components, Visualforce pages, scheduled and batch classes. The literal value at each stored write of a state field                                                                                                                                                                             | On the development data every process that starts in Apex is found, with its outcomes                                                |
| 6                  | WP6 First measured runs                                        | The runner runs the finder from flows on the six projects and on the app read from Git, with Apex on and off. You start "Live org" for the app in its scratch org. The key writer judges. The finder author gets numbers and kinds of misses, and makes fixes that are general, each rebuilt on invented data first | The first run of each source is reported as it came                                                                                  |
| 7                  | WP7 Finder from lifecycles                                     | The finder from lifecycles on the same facts, Apex included                                                                                                                                                                                                                                                         | On both keys of the development data its report is scored                                                                            |
| 8                  | WP8 Last runs and close                                        | Both finders run once more on every source, and you check a sample of the judging. Results note, sample report, README. The sealed branch is merged                                                                                                                                                                 | The note and the sample report are in a pull request                                                                                 |
| 9 and 10           | Stretch                                                        | The care cases of the reference app with both finders, and readers of assignment and escalation rules                                                                                                                                                                                                               | Hard stop at day 10, whatever is open                                                                                                |

In days 1 to 8 the reference app is measured on its approval family, and the six projects on everything they hold. If
time runs short, the care cases go first, then the finder from lifecycles, then the starts in Visualforce pages, then
the two small projects of the flow set. The code arrives in five pull requests: the ground with the scorer, the finder
from flows, Apex, the sealed keys with the app, and the results.

## Measures and how they are counted

Every number is reported per measured source, family and finder, for the first measured run and for the last. The trial
passes when both marks are met on each of three sets, by at least one finder: the reference app, the four projects of
the flow set taken together, and the two projects of the Apex set taken together.

| Measure                            | How it is counted                                                                                                                                                  | Mark           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Processes found                    | Rule 3, over the processes of the key                                                                                                                              | Part of mark 1 |
| Variants found                     | Rules 4 and 5, over the variants of the key                                                                                                                        | Part of mark 1 |
| Mark 1                             | Rule 6                                                                                                                                                             | At least 80%   |
| Mark 2                             | The share of listed processes marked as not recognised                                                                                                             | At most 20%    |
| Language model                     | None, and the finders and the scorer work with the network off                                                                                                     | Mark 3         |
| With and without Apex              | Every measured run is made twice, with Apex read and with it switched off. The marks count the run with Apex, and the other is reported beside it                  | Reported       |
| Mark 1 by source of the key        | Mark 1 apart for entries from documentation and for entries read by hand                                                                                           | Reported       |
| Partly recognised                  | The share of listed processes marked so                                                                                                                            | Reported       |
| Splits, merges and matches changed | Counts, with the matches the key writer changed                                                                                                                    | Reported       |
| Your sample                        | The judged processes you checked, and the verdicts you changed                                                                                                     | Reported       |
| Variants beyond the key            | Variants a report lists beyond the count of the key                                                                                                                | Reported       |
| Outcomes                           | Outcomes of the key that a found process holds as a field and a value                                                                                              | Reported       |
| Starts by kind                     | Listed processes by the kind of their start: screen flow, component, page, change of a record, schedule                                                            | Reported       |
| Evidence that carried the finds    | Links of the found processes by kind and by tier: flow to flow, flow to approval process, flow to Apex, trigger to Apex, Apex to a record, from configuration rows | Reported       |
| Misses by kind                     | Each process or variant of the key that was not found, with the kind of its start and one cause of the list below                                                  | Reported       |
| Unknowns                           | Counts by kind: condition of Apex not read, value written by Apex that is no literal, managed package, kind of element not read                                    | Reported       |
| Coverage                           | The share of active flows, of triggers, and of components and pages that call Apex, which belong to a listed process                                               | Reported       |
| Org against Git                    | The differences between the report of the reference app from its scratch org and the one read from Git                                                             | Reported       |
| Time and memory                    | Wall time and peak memory of a run, with the number of components of the snapshot                                                                                  | Reported       |

The runner picks the cause of each miss from a fixed list, so that the finder author gets a kind and never a name before
the last run.

- No start was found.
- The start is a component or a page, and it was not taken as a start.
- The start was found and the chain breaks in Apex, at a condition or at a call that could not be followed.
- The chain breaks at a managed package.
- The chain breaks elsewhere.
- The outcome was not found.
- The outcome is a value that Apex sets and that is no literal.
- The variants are kept in records that were not exported.
- The variants are kept elsewhere: custom metadata, labels or code.
- It was merged into another process.
- The source holds no automation for it.
- Other.

## Outputs, risks and fallbacks

The trial leaves seven things in the repository. All of them are public or invented, so the results can name what was
found and what was missed.

| Output                                                                                                                                                                                                                                                                                  | Where                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| This plan, with your answers                                                                                                                                                                                                                                                            | `docs/plans/process-trial.md`              |
| The code, its tests, the waiver project and the keys of the development data                                                                                                                                                                                                            | `trial/process/`                           |
| The reference app, its specification, its CSV rows and the keys of every measured source                                                                                                                                                                                                | `trial/process/measured/`                  |
| The pins of the four projects of the flow set. The two of the Apex set are pinned already, in `fixtures/corpora.toml`                                                                                                                                                                   | `trial/process/measured/projects.toml`     |
| The sample process report, made from the waiver project                                                                                                                                                                                                                                 | `trial/process/sample/process-report.json` |
| The results note and the reports of the measured sources: both marks per source, with and without Apex, time and memory, the evidence that carried the finds, the misses, and what the result says for the design of the engine, for the order of the stages and for the cut of Stage 1 | `docs/research/process-trial/`             |
| Record 0244 for the trial beside the gate and record 0245 for the reference app on a scratch org, with the two changed sentences of `CLAUDE.md`                                                                                                                                         | `docs/adr/`                                |

| Risk                                                                                                                 | What the trial does about it                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A chain passes a condition of Apex or a value built at run time, which the trial does not read                       | The link is kept at the tier possible and counted, and every run is also made with Apex switched off. If most misses are of that kind, the note says so, and it weighs on the order of the stages |
| Lightning components and Visualforce pages multiply the starts, and mark 2 fails                                     | Only a component or a page whose Apex writes a record is a start, a component that others contain belongs to the outermost one, and the starts are counted by kind                                |
| The reader of Apex of the engine cannot be used from the trial                                                       | The trial keeps to the stored references. Literal values are then not read, and each such write is counted                                                                                        |
| The documentation of a project of the Apex set cannot be reached, or is thin                                         | Its key is read by hand and reported apart, as question 3 says                                                                                                                                    |
| The key writer and the finder author are agents of the same kind and may share blind spots                           | Roles that do not see each other's work, keys sealed before the first run, your sample of the keys and of the judging, and mark 1 apart by source of the key                                      |
| Documentation names only what its author found worth writing down, and a quick start is tidier than a grown org      | The note says what a pass proves and what it does not. The check against a real org stays with Stage 1                                                                                            |
| The key and the report cut processes differently                                                                     | Splits and merges are counted, and the judgement of the key writer stands unless your sample changes it                                                                                           |
| The list names every automation as a process, and mark 2 fails                                                       | The grouping rule of the finder, the entries `not_processes` of the key, and the coverage number                                                                                                  |
| The fields that select a variant cannot be read from a lookup, for instance where Apex reads the rows                | The manifest may name them. Each such hint is counted in the note                                                                                                                                 |
| The store modules cannot be used from the trial, or a snapshot lacks a type of file                                  | The trial reads the database read-only with the SQLite of Node.js. A type that the snapshot leaves out is counted                                                                                 |
| The engine cannot take a snapshot of a project of the flow set, for instance where it holds types of Nonprofit Cloud | The preparation tries each project first. One that fails is dropped or replaced by the next of the survey, and the note says so                                                                   |
| The reference app does not deploy                                                                                    | The deploy is tried through "Live org", which you start. After four failed deploys the app is read from Git only, and the note says that no org accepted it                                       |
| A name of a real org leaves your machine                                                                             | A run on your own snapshot is yours alone. It refuses to write inside the repository, and nothing of it is reported                                                                               |
| The time box                                                                                                         | The order of what is dropped is fixed above, and day 10 is the end whatever is open                                                                                                               |

If the marks are not met in the time box, the note says what was missed, by kind, and the choice returns to you. Where
only the Apex set misses, the note counts the misses that a deeper reading of Apex would turn, which is Stage 2 of the
process roadmap. The work order names two fallbacks: processes that a person names and the tool grounds in the org, or
processes taken from the Jira and Xray texts that Agent-QA reads today.

## Public projects surveyed

About forty public Salesforce repositories were counted by file name on 23 December 2026, and four of the eight below
are measured as the flow set. Nothing was deployed and no file was copied. The eight codebases the project tracks hold
23 flows in all, no approval process and no assignment or escalation rule, because their processes live in Apex. Two of
them, PMM and Volunteers for Salesforce, are measured as the Apex set since your choice of 24 December 2026. The two
largest, NPSP with about 650 classes and EDA with about 315, are too big for a key written in the preparation.

| Project                                                                                                           | Licence                | Flows (screen flows)                | Approval processes | Routing and paths                                        | A key can be written from                                            |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------- | ------------------ | -------------------------------------------------------- | -------------------------------------------------------------------- |
| [PSA-Fundraising-Quick-Start](https://github.com/SFDC-Assets/PSA-Fundraising-Quick-Start)                         | Apache 2.0             | 37 (15)                             | 0                  | 4 queues, 4 paths                                        | A feature inventory of 15 areas and flow descriptions of 1,271 lines |
| [PSA-Stakeholder-Management-Quick-Start](https://github.com/SFDC-Assets/PSA-Stakeholder-Management-Quick-Start)   | Apache 2.0             | 40 (9)                              | 0                  | none                                                     | Its README and its flow descriptions                                 |
| [incident-orchestrator-demo](https://github.com/SFDC-Assets/incident-orchestrator-demo)                           | no licence file        | 16 (6), one orchestration           | 0                  | none                                                     | Not checked                                                          |
| [PSA-Volunteer-Management](https://github.com/SFDC-Assets/PSA-Volunteer-Management)                               | Apache 2.0             | 12                                  | 0                  | 7 paths                                                  | Its README and its list of assets                                    |
| [recruiting-automation-flow-orchestrator](https://github.com/SFDC-Assets/recruiting-automation-flow-orchestrator) | licence file, not read | 10 (4), one orchestration           | 0                  | 1 workflow file                                          | Not checked                                                          |
| [rc-employee-title-change](https://github.com/SFDC-Assets/rc-employee-title-change)                               | MIT                    | 7 (1), two built in Process Builder | 1, on Case         | 1 workflow file                                          | A short README                                                       |
| [gps-dod-omnistudio-travel-application](https://github.com/SFDC-Assets/gps-dod-omnistudio-travel-application)     | Apache 2.0             | 2 (0)                               | 2                  | 1 path, 2 workflow files                                 | Its README                                                           |
| [sf-sales-cloud-declarative-demo](https://github.com/xdaybreakerx/sf-sales-cloud-declarative-demo)                | no licence file        | 7 (1)                               | 1, on Opportunity  | 2 assignment rule files, 1 escalation rule file, 1 queue | Images of its deliverables                                           |

Four findings follow from the counts.

- No public project found keeps approval chains as rows of configuration objects, which is the first family of the work
  order.
- Approval processes are rare: four in all, in three small projects.
- Two projects with 37 and 40 flows come with written descriptions, so a key can come from documentation and not from
  the metadata.
- The quick starts need Nonprofit Cloud and the travel application needs OmniStudio, so they are read from Git and not
  deployed.

Whether the engine takes a snapshot of each project of the flow set without errors has not been tried, and the
preparation tries it first. The two projects without a licence file are left out. If one of the four is dropped,
PSA-Volunteer-Management is the next to take.

## Questions for you

The plan asked seven questions, each with a recommendation.

| Question                                                                           | Options                                                                                                                                                                                                                       | Recommendation                                                                                                                                                                       |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1. Does the trial run beside the gate, as an exception to rule 6 and record 0002? | (a) Yes, with a decision record. (b) No, after the gate                                                                                                                                                                       | (a). You decided it in the planning of Agent-QA, and the work order asks this plan to have you confirm it                                                                            |
| Q2. Does the preparation by agents count in the eight days?                        | (a) No. It runs beside days 1 to 5 and is reported apart. (b) Yes                                                                                                                                                             | (a). It takes the place of your own preparation, which the work order also kept outside the days. With (b) eight days do not hold                                                    |
| Q3. How is a key written where documentation is thin?                              | (a) The key writer reads the files by hand, and such entries are reported apart. (b) Those projects count for mark 2 only. (c) They are left out                                                                              | (a). The approval processes are in the two small projects, part of the Apex set may need it too, and the answer keys of the fixture are written by hand as well                      |
| Q4. How do variants count that a key does not write out?                           | (a) By number, one for one up to the count of the key. (b) Only the written-out variants count                                                                                                                                | (a), with the over-count reported. With (b) most variants would stay outside mark 1                                                                                                  |
| Q5. What fills days 7 and 8, after Apex and the first measured runs?               | (a) The finder from lifecycles. (b) The care cases with the finder from flows                                                                                                                                                 | (a). Its numbers are what chooses the cut of Stage 1 of the process roadmap                                                                                                          |
| Q6. When does the trial pass?                                                      | (a) Both marks on each of three sets, by at least one finder: the reference app, the flow set taken together and the Apex set taken together. (b) Both marks on the app and on the flow set, with the Apex set reported apart | (a). Your orgs keep processes in Apex, so a pass should hold there too. A miss on the Apex set alone points to Stage 2 of the roadmap and not to the fallbacks, and the note says so |
| Q7. Who runs it?                                                                   | (a) A thread of its own, which starts the key writer, the app builder and the finder author as separate agents. (b) The build thread, between its work on the gate                                                            | (a). The build thread keeps its work on the gate, and the numbers of decision records are agreed with it                                                                             |

Each family is measured twice, in a first run and a last, and both are reported. Two things follow the approval and are
no question: rule 6 and the deploy rule of `CLAUDE.md` each get a sentence, for the trial beside the gate and for the
reference app, in the pull request that brings this plan into the repository.

### Your answers, 24 December 2026

You took the recommended answer to each question and approved the plan.

- **Q1 (a).** The trial runs beside the correctness gate, as an exception to rule 6 and record 0002 (record 0244). It
  starts when you say so.
- **Q2 (a).** The preparation by agents runs beside days 1 to 5, outside the eight days, and is reported apart.
- **Q3 (a).** Where documentation is thin, the key writer reads the files by hand, and such entries are reported apart.
- **Q4 (a).** Variants that a key does not write out count by number, one for one up to the count of the key.
- **Q5 (a).** The finder from lifecycles fills days 7 and 8. The care cases are the stretch.
- **Q6 (a).** The trial passes with both marks on each of the three sets, by at least one finder.
- **Q7 (a).** A thread of its own runs the trial and starts the key writer, the app builder and the finder author as
  separate agents. The numbers of decision records are agreed with the thread that builds the gate.

## Sources

The work order is [issue 297](https://github.com/taouani/sf-orglens/issues/297), and what Agent-QA needs from a report
is [issue 298](https://github.com/taouani/sf-orglens/issues/298). The process roadmap, with its stages, is a document of
the maintainer that is not in this repository yet, and the two issues say what this plan needs of it. The Apex trial is
work package 9 of `docs/plans/phase-0.md`, with its code in `trial/apex/`. The state of the repository was read on
`main` at `3aac2e0` on 22 December 2026.

The public projects were counted from their repositories on 23 December 2026, and each is linked where it is named. The
step for the reference app follows `packages/engine/test/live/deploy-codebase.ts` and the deploy rule of `CLAUDE.md`,
read on `main` at `9ea37d1`. What a snapshot stores of Apex, and the pins of the two projects of the Apex set, were read
on `main` at `a269c65` on 24 December 2026.
