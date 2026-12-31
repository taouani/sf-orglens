# Plan of the process discovery trial

Status: **approved** on 24 December 2026. You took the recommended answer (a) to each of the seven questions of the
section "Questions for you", and they are written in below the questions. The review of the pull request that brought
this plan into the repository led to corrections, which the section "What the review changed" lists. Some of them are
choices of mine that you can strike. Two decision records go with the plan:
[0244](../adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md), for the trial beside the correctness gate,
and [0245](../adr/0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), for the reference app on
a scratch org. You started the trial on 25 December 2026.

The trial **has ended, and it does not pass**. You decided on 25 December 2026 to stop it after its eight days of work,
without the stretch. The section "How the trial ended" says what came of it, and the
[results](../research/process-trial/README.md) have the numbers.

A second part was approved on 30 December 2026. It has a [plan of its own](process-draft.md), with
marks and rules of its own. Its first round missed them
([results](../research/process-draft/README.md)), and the maintainer chose to go on with the second one. This plan stays as it is for the first part.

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

Ten things differ from the work order. They follow from three choices of yours: stand-ins for the real orgs, agents that
prepare the keys and the app, and Apex in the trial.

| Changed                 | Work order                                                       | This plan                                                                                                |
| ----------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| What is measured        | Stored snapshots of two real orgs                                | Six public projects read from Git, and a reference app in a scratch org                                  |
| Who writes the keys     | You                                                              | A separate agent, from documentation and from the specification of the app                               |
| Who judges mark 2       | You, each listed process                                         | The agent that wrote the keys, and you check one judged process in five                                  |
| Where the keys are kept | On your machine, never in git                                    | In git, on a branch that the finder author does not open, until the last measured run                    |
| What the results name   | Numbers only                                                     | Processes and components too, since every measured source is public or invented                          |
| What is read of Apex    | Not named. A finder follows what a flow reads, writes and starts | What a snapshot stores of Apex, Apex as a start, and the literal values it writes                        |
| Time box                | 5 working days, with a hard stop at 8                            | 8 working days, with a hard stop at 10                                                                   |
| Your time               | 4 to 6 hours                                                     | 2 to 3 hours: a sample of the keys and of the judging, the runs of "Live org", the results (my estimate) |
| Preparation by agents   | None                                                             | 5 to 6 developer-days beside days 1 to 5 (my estimate)                                                   |
| What a pass proves      | An expert recognises the processes of an org                     | The finders recover documented processes from metadata they were not written against                     |

This plan adds what the work order leaves open: the format of the answer key, the rule that says when a listed process
matches one of the key, the shape of the process report, the two finders, the invented data, the order of the days and
how each number is counted.

Your approval also confirms three things.

- **The trial runs beside the correctness gate.** Rule 6 of `CLAUDE.md` lets no feature of a later phase start early,
  and record [0002](../adr/0002-scope-and-release-order.md) lets no rider start before the gate has passed. The trial
  belongs to no phase, so it is written down as an exception, in the form of the Apex trial, which record 0002 let run
  alongside the first phases. Record [0244](../adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md) notes
  it.
- **It takes days from the gate.** You plan two streams of work at most, so the trial takes the place of one of them for
  eight to ten days, and you say when it starts.
- **One more thing is deployed to an org.** `CLAUDE.md` names what may be deployed: the fixture project, and the
  codebases apex-recipes and nebula-logger. The reference app joins them, on a scratch org of its own, with record
  [0245](../adr/0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md).

The trial changes nothing in the engine, the CLI, the store, a public contract, `fixtures/billing-sfdx` or its answer
key. It adds no command and makes no release. It is not the process engine, which is planned after the gate with the
numbers of this trial.

Outside its own folder it touches what a new package and a new step need, and nothing else:

- for the package: a line in the script `typecheck:tests` of the root `package.json`, the lock file, an entry in
  `knip.json`, and the invented projects among what ESLint and Prettier leave out;
- for the public projects: an option of `scripts/fetch-corpora.mjs` that names another file of pins;
- for the step of "Live org": the workflow, `docs/live-org-setup.md`, and the test that holds which steps get the
  secrets of the Dev Hub (`packages/cli/test/live-org-login.test.ts`);
- for `CLAUDE.md`: two sentences with this plan, one in rule 6 and one in the deploy rule, a note on the folder with its
  first code, and the sentences on the log and on the secrets with the step.

## Rules of the trial

The trial is throwaway code that reads a workspace and changes nothing in it. Its measured data is public or invented,
and the agent that writes the finders does not see that data before the last measured run.

- **A folder of its own.** `trial/process/`, beside `trial/apex/`, as the private package `@sf-orglens/trial-process`
  with its own `tsconfig.json`. It is not part of the engine and is not shipped. Its README says what is there, how to
  run it and what its limits are.
- **Tests with the others.** The tests in `trial/process/test/` run with `pnpm run test`, which already takes every
  `trial/*/test`. No package enters the repository that it does not already install: the trial declares `yaml`, at the
  version the engine tests with, to read the keys and the manifests.
- **It opens the workspace read-only.** A run opens the workspace database with the read-only option of the store, which
  neither creates nor migrates it, so nothing in it changes. SQLite may leave its two side files beside it. A workspace
  that an older version of OrgLens wrote is refused, until `orglens analyse` of the version the trial uses has brought
  it up to date. A run reads the snapshot through the store modules of the engine, the components and references
  (`sqlGraph`) and the files (`snapshotTree`), imported by path as the tests of the engine do. It opens no login and
  calls no org.
- **No record is queried.** The rows of configuration objects reach the trial as files. For the reference app they are
  invented rows kept in git. The rule of `CLAUDE.md` that OrgLens reads metadata only stays as it is.
- **No language model and no network in a run.** The finders and the scorer depend on nothing that can call a model, and
  they work with the network off. Agents write the keys and the code. After a run an agent also judges the listed
  processes for mark 2, and it changes no report.
- **Invented data for development.** The finders are written and tested on two invented projects only. A fix after a
  measured run is first rebuilt as a case in one of them, and no rule of a finder names anything of a measured source.
- **Roles that do not see each other's work.** One agent writes the keys and the specification of the reference app. A
  second builds the app from the specification. A third writes the finders. Until the last measured run the third opens
  no key, no specification, nothing of the app and no file of the six projects, also not in `.corpora`. It opens no log
  of the step of "Live org" that deploys the app, and none of the notes, records and tests of this repository that quote
  PMM or Volunteers for Salesforce, which its brief lists by path. It gets numbers and kinds of misses only.
- **Sealed until the last run.** The keys, the specification and the app are committed on a branch of their own before
  the first measured run, and the results name that commit. The branch is merged after the last measured run, which is
  on day 8, or on day 10 where you take the stretch. It is kept after that, because a merge as one commit does not keep
  the sealed commit. A key does not change once it is sealed. An entry found wrong is listed in the results, not fixed
  silently.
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

| Project                                                                                                         | Licence      | Set   | What it holds                                                                                                      | Its key comes from                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------ | ----- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| [PSA-Fundraising-Quick-Start](https://github.com/SFDC-Assets/PSA-Fundraising-Quick-Start)                       | Apache 2.0   | Flows | 36 flows, 14 of them screen flows, 4 queues, 4 paths and 3 classes                                                 | Its feature inventory of 15 areas and its flow descriptions                               |
| [PSA-Stakeholder-Management-Quick-Start](https://github.com/SFDC-Assets/PSA-Stakeholder-Management-Quick-Start) | Apache 2.0   | Flows | 40 flows, 9 of them screen flows, and 1 class                                                                      | Its README and its flow descriptions                                                      |
| [rc-employee-title-change](https://github.com/SFDC-Assets/rc-employee-title-change)                             | MIT          | Flows | 7 flows, an approval process and a workflow, all on Case, and 1 class                                              | A short README, so the key writer reads its files by hand                                 |
| [gps-dod-omnistudio-travel-application](https://github.com/SFDC-Assets/gps-dod-omnistudio-travel-application)   | Apache 2.0   | Flows | 2 approval processes, 2 flows, a path and 2 workflows                                                              | Its README, and its files by hand where the README is silent                              |
| [PMM](https://github.com/SalesforceFoundation/PMM)                                                              | BSD 3-Clause | Apex  | 54 classes, 2 triggers, 36 Lightning web components and 6 Aura components, with no flow in the folder that is read | Its user documentation where the key writer can reach it, and its files by hand otherwise |
| [Volunteers-for-Salesforce](https://github.com/SalesforceFoundation/Volunteers-for-Salesforce)                  | BSD 3-Clause | Apex  | 38 classes, 7 triggers, 21 Visualforce pages and workflow rules on 3 objects, with no flow                         | Its file `documentation/automation.md`, and its files by hand where that is silent        |

The four projects of the flow set hold 5 classes and no trigger between them, so they cannot show how the finders fare
where processes live in Apex. The two projects of the Apex set can. OrgLens already reads both in its tests, and test
classes are not counted above. The counts are those of the folder that is read.

Each project is pinned by its commit: the Apex set in `fixtures/corpora.toml`, where it already stands, and the flow set
in a file of the trial in the same form. All are fetched into the ignored folder `.corpora` by
`scripts/fetch-corpora.mjs`, which gets an option that names the file of the trial. No file of a project is copied into
the repository. They are read from Git and deployed to no org, because the quick starts need Nonprofit Cloud and the
travel application needs OmniStudio. The other projects that were counted are listed under "Public projects surveyed".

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
- Its business domain is none of those of the development data: no invoices, no waivers and no disputes. Its names are
  made up and checked before use, as every example name of this repository is.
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

GitHub gives the secrets of "Live org" to a run from `main` only, and the app stays on its sealed branch until the last
run. So the step runs from `main`, and a step before it, which gets no secret, fetches the folder
`trial/process/measured/` of that branch as data. No code of the branch runs, and the log names its commit. The step is
built in two parts: the one that deploys the app is on `main` before day 3, and the one that runs the finders and the
scorer, as `main` holds them, before day 6.

### What a pass proves

The pass marks stay as the work order sets them. A pass shows that the finders recover documented processes from
metadata they were not written against. It does not show that an expert recognises the processes of a real org. A miss
stays as decisive as before. The check against a real org moves to the go or no-go of Stage 1, and you can make a
private one at any time, on a snapshot you hold.

Two effects push the first mark up. An agent that writes a key and an agent that writes a finder may share blind spots.
Documentation names what its author found worth writing down, and a quick start is tidier than an org that grew over
years. The second mark is judged by an agent that knows the documentation and not the business, and your sample is the
check on it.

## Inputs, and who prepares them

Four inputs feed a measured run, and agents prepare all four. Your part is a sample check and the runs of "Live org".

| Input                                                    | Form                                                                                                                                                                                                              | Prepared by     | Ready               |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------- |
| A workspace with a snapshot of each measured source      | The six projects and the reference app as Git sources. The app also as an org source, inside the step of "Live org"                                                                                               | The runner      | Day 6               |
| The answer keys, one file per source                     | YAML in the format below                                                                                                                                                                                          | The key writer  | Sealed before day 6 |
| The export files of the configuration objects of the app | One CSV file per object, with the API names of its fields as the header row                                                                                                                                       | The app builder | Sealed before day 6 |
| A manifest per measured source                           | A small YAML file: the workspace, the source, the key, the families of processes the run measures, each configuration object with its export file, and the fields that select a variant where Apex reads the rows | The runner      | Day 6               |

### Four roles

Each role is an agent of its own, started with its own brief, and the table says what each may read.

| Role          | Reads                                                                                                                       | Writes                                                                                  | Never opens                                                                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Key writer    | The documentation of the six projects, and the files of a project by hand where its documentation is thin                   | The specification of the reference app, every key, and later the judging                | The code of the finders                                                                                                                            |
| App builder   | The specification                                                                                                           | The reference app and its CSV rows, until its deploy is green                           | The keys and the code of the finders                                                                                                               |
| Finder author | This plan, the two invented projects for development, and the engine with its tests, but for the files its brief leaves out | The code of the trial and its tests, the README and the sample report                   | The keys, the specification, the app, the six projects, the log of the step, and what quotes them in this repository, before the last measured run |
| Runner        | Everything, at the time of a run                                                                                            | The pins, the manifests, the step of "Live org", the measured runs and the results note | A key, to change it, or a rule of a finder                                                                                                         |

After the first measured run the runner hands the finder author the file of numbers and the kinds of misses, and nothing
else. The planning of this trial read file names and READMEs of the candidates in order to choose them. After the review
it also counted in which general forms the pages and classes of the Apex set reach Apex, and in which of the small
projects a flow submits a record for approval. So the finder author is a fresh agent that has not seen them, and no rule
below names anything of a measured project.

Each entry of a key says where it came from, `documentation` or `read by hand`, and mark 1 is also reported apart by
that source.

### Your part

Your part takes 2 to 3 hours, by my estimate.

- Read a sample of the specification on day 2, before the app is built, and a sample of each key on day 5, before they
  are sealed, and say where one is wrong. About 1 to 2 hours together.
- Start "Live org" with the step of the trial: 2 to 4 times until the deploy of the app is green (my estimate), then
  once on day 6 and once on day 8. A few minutes each.
- Check one judged process in five after the last run. A rule draws them, so that no one picks them. About half an hour.
- Read the results note.

### A measured run

A measured run is two commands with the judging between them. The runner runs them for the six projects and for the app
read from Git. The step of "Live org" runs the first one for the app in its scratch org. Every run of the first command
is made twice, with Apex and with the option `--no-apex`, which switches it off.

```sh
# 1. Find and score. Writes the process report, the judging sheet and the list of misses.
node trial/process/src/run.ts <manifest.yaml> --finder flows --out <folder>

# 2. After the judging sheet is filled in. Writes the file of numbers.
node trial/process/src/numbers.ts <folder>
```

The judging sheet is a CSV file with one row per listed process: its name, its start, its main record, its outcomes, the
match the scorer proposes, and an empty column for the verdict. The list of misses has one row per process or variant of
the key that was not found, with an empty column for its cause.

A run writes into a folder outside the repository. After the last run the runner copies the reports of the measured
sources into `docs/research/process-trial/`.

The run in the scratch org is not judged. It reports mark 1 and how its report differs from the one read from Git. On a
snapshot of your own the first command also runs without a key: it then writes the report and a judging sheet with no
proposed match.

## The answer key and the match rule

The key writer writes each key before the first measured run, and the rule that holds a report against it is fixed here,
before any run.

### Format of the key

The key is YAML, one file per measured source, like the answer key of the fixture project. The scorer takes its path as
an argument. The keys of the measured sources are kept in `trial/process/measured/keys/`, on the sealed branch until the
last run. The example is the first process of the waiver project, one of the two projects for development.

```yaml
version: 1
project: waiver-sfdx
processes:
  - id: P1
    family: approval # approval | care | other
    name: Waiver request
    source: documentation # documentation | read by hand
    starts:
      - who: Billing_Clerk # a role, a profile or a permission set, as the documentation names it
        where: Ask_For_A_Waiver # the component where it starts, or plain words for a start outside the org
        kind: screen-flow # screen-flow | component | page | api | record-change | button | schedule | outside
    main_record: Waiver__c
    roles: [Billing_Clerk, Billing_Lead, Billing_Controller]
    outcomes:
      - name: upheld
        proof: { object: Waiver__c, field: Waiver_Stage__c, value: Upheld }
      - name: turned down
        proof: { object: Waiver__c, field: Waiver_Stage__c, value: Turned_Down }
    variants:
      count: 4 # how many the business counts, or 0 where the process has one path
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

Five notes on the fields.

- Where a button or a quick action opens a flow, a component or a page, `where` names what it opens. For the button of
  Salesforce that submits a record for approval, `kind` is `button` and `where` names the approval process. The kind
  `api` is a class that a caller outside the org can call, and `where` names the class.
- A start outside the org, such as an email or a call, has the kind `outside` and is written in plain words. No listed
  process shares it, so such a process is matched by its outcomes.
- A proof that no field holds is written as `proof: { words: ... }` and counts as an outcome that a call to the API
  cannot check.
- A field in `selects` is one of the main record. A field of another object is written `Object.Field`.
- Names are compared without regard to case, by API name or by label.

### When a listed process counts as one of the key

1. **A match.** A listed process matches a process of the key when both have the same main record and share a start or
   an outcome. A start is shared when the component the key names under `where` is an entry point of the listed process.
   An outcome is shared when its field and value are among the outcomes of the listed process.
2. **One for one.** A process of the key is matched by at most one listed process: the one that shares the most
   outcomes, then the most starts, then the one whose key sorts first. A listed process matches at most one process of
   the key, by the same order. What is left over is counted as a split, two listed for one of the key, or as a merge,
   one listed for two of the key.
3. **A process found.** A process of the key is found when a listed process matches it.
4. **A written-out variant found.** It is found when its process is found and the report lists a variant of that process
   with the same selecting values or, where the key gives none, the same path in the same order.
5. **The other variants, by number.** The variants the report lists for a process, beyond those matched under rule 4,
   cover the variants the key does not write out, one for one, up to the count of the key. A process with the count 0
   adds itself alone to mark 1.
6. **Mark 1.** The processes found plus the variants found, over the processes plus the variants of the key, of the
   families the run measures. It counts the matches that rules 1 and 2 give. The two shares are also reported apart, and
   so are the variants a report lists beyond the count of the key.
7. **Mark 2 is a judgement.** The key writer marks each listed process as recognised, partly recognised or not
   recognised, against the documentation or the specification. Mark 2 is the share marked as not recognised. Partly
   recognised counts as recognised and is reported apart. A listed process that starts at what an entry of
   `not_processes` names is not recognised, without a question. What a finder lists apart as housekeeping is no listed
   process.
8. **You check a sample, and your word stands.** The judging sheet proposes the match of each listed process by rules 1
   and 2, and the key writer confirms it or changes it. A change is reported, with mark 1 as it would be after it, and
   mark 1 itself stays as the rules give it. You check one judged process in five, and a rule draws them: for each set
   and finder, the listed processes stand in the order of the SHA-256 of their keys, and the first fifth of them,
   rounded up, is the sample. Where you disagree your verdict stands, and the note reports how often.

## The process report

Both finders write the same report, and the scorer reads nothing else. It is JSON, and the one made from the invented
data is the sample that [issue 298](https://github.com/taouani/sf-orglens/issues/298) builds on. The example is
shortened, and its line numbers are made up.

```json
{
  "schema": "process-report/0-trial",
  "finder": "flows",
  "apex": true,
  "processes": [
    {
      "key": "Flow:ask_for_a_waiver>CustomObject:waiver__c",
      "name": "Ask for a waiver",
      "mainRecord": "Waiver__c",
      "starts": [
        { "kind": "screen-flow", "component": "Flow:ask_for_a_waiver", "who": { "permissionSets": 1 }, "at": [0] }
      ],
      "steps": [
        {
          "key": "Flow:ask_for_a_waiver#element:waiver_details",
          "kind": "screen",
          "label": "Waiver details",
          "fields": [{ "field": "Waiver__c.Waiver_Kind__c", "label": "Kind of waiver", "required": true }],
          "tier": "confirmed",
          "at": [1]
        },
        {
          "key": "Flow:ask_for_a_waiver#element:lodge_the_waiver",
          "kind": "create",
          "writes": [{ "field": "Waiver__c.Waiver_Stage__c", "value": "Lodged" }],
          "tier": "confirmed",
          "at": [2]
        },
        { "key": "Flow:waiver_moves_on", "kind": "update", "tier": "probable", "at": [3] }
      ],
      "branches": [
        { "key": "Flow:waiver_moves_on#element:step_left", "when": "Waiver_Step_Ahead.Id IsNull false", "at": [4] }
      ],
      "outcomes": [
        {
          "object": "Waiver__c",
          "field": "Waiver_Stage__c",
          "value": "Upheld",
          "checkable": true,
          "tier": "probable",
          "at": [5]
        }
      ],
      "variants": [
        {
          "key": "waiver_kind__c=goodwill;amount_band__c=under_100",
          "selects": { "Waiver_Kind__c": "Goodwill", "Amount_Band__c": "Under_100" },
          "path": ["Billing_Lead"],
          "from": "rows of Waiver_Step__c",
          "at": [6]
        }
      ],
      "tier": "probable",
      "evidence": [
        { "component": "Flow:ask_for_a_waiver", "path": "flows/Ask_For_A_Waiver.flow-meta.xml", "line": 3 },
        { "component": "Flow:ask_for_a_waiver", "path": "flows/Ask_For_A_Waiver.flow-meta.xml", "line": 41 },
        { "component": "Flow:ask_for_a_waiver", "path": "flows/Ask_For_A_Waiver.flow-meta.xml", "line": 88 },
        { "component": "Flow:waiver_moves_on", "path": "flows/Waiver_Moves_On.flow-meta.xml", "line": 3 },
        { "component": "Flow:waiver_moves_on", "path": "flows/Waiver_Moves_On.flow-meta.xml", "line": 27 },
        { "component": "Flow:waiver_moves_on", "path": "flows/Waiver_Moves_On.flow-meta.xml", "line": 64 },
        { "component": "CustomObject:waiver_step__c", "path": "exports/Waiver_Step__c.csv", "line": 2 }
      ],
      "unknowns": [{ "kind": "apex-condition-not-read", "count": 1 }]
    }
  ],
  "housekeeping": [{ "component": "Flow:waiver_sweep", "path": "flows/Waiver_Sweep.flow-meta.xml", "line": 3 }]
}
```

| Part           | What it holds                                                                                                                                                                                                                                                       | Rule                                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`          | The keys of the entry component and of the main record, in the form the engine writes a key, folded to small letters. For a lifecycle, and for a process that starts with a change of a record, the key of the state field, with the record type where there is one | Never a name or a position, so it stays the same in the next snapshot while those stand. A step and a branch have the key of their element or component, and a variant its selecting values |
| `name`         | The label of the entry flow, component or page, or of the object and its state field                                                                                                                                                                                | By rule, with no model                                                                                                                                                                      |
| `starts`       | Each entry point with its kind, and who can run it as counts of profiles and permission sets                                                                                                                                                                        | From the references the snapshot holds                                                                                                                                                      |
| `steps`        | Screens with their fields and labels, then what is created, updated, submitted, sent and called, in order                                                                                                                                                           | Order from the connectors of the flows and from the chain. An approver is a role, a queue or a field, and a user is counted and not named                                                   |
| `branches`     | A decision and its condition                                                                                                                                                                                                                                        | As the file writes it                                                                                                                                                                       |
| `outcomes`     | A state of the main record as object, field and value                                                                                                                                                                                                               | `checkable` says that a call to the API can check it                                                                                                                                        |
| `variants`     | The selecting values and the path of each                                                                                                                                                                                                                           | From configuration rows, a first decision or record types                                                                                                                                   |
| `tier`         | `confirmed`, `probable` or `possible`, by the rule under "State fields and tiers"                                                                                                                                                                                   | Every step and outcome has one, and a process carries the lowest among its links. There is no numeric score                                                                                 |
| `evidence`     | The component, file and line of each place a process rests on                                                                                                                                                                                                       | Every start, step, branch, outcome and variant names its places in `at`, by their number in this list                                                                                       |
| `unknowns`     | What could not be read, by kind and count: `apex-condition-not-read`, `apex-value-no-literal`, `page-script-not-read`, `managed-package`, `element-not-read`                                                                                                        | Listed, never dropped                                                                                                                                                                       |
| `housekeeping` | Scheduled automation that writes no state field                                                                                                                                                                                                                     | No listed process, and counted in no mark                                                                                                                                                   |

## The two finders

One layer of facts feeds two finders, and both write the report above. The finder from flows is built first, as the
planning of Agent-QA decided. It keeps its name. The facts of Apex are read from day 2, and the finder takes them in on
days 4 and 5. The finder from lifecycles follows on day 7, because its numbers are what chooses the cut of Stage 1 of
the process roadmap.

### Facts the trial reads

The analysis of a snapshot already holds part of what a finder needs. The rest is in the files of the snapshot, which
the trial reads itself.

| Fact                                                                                                                                                                                                                                                                                                                         | Where it is                                                                                                                    | Who reads it        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Components, references with their kind, tier and record operation, the type and trigger of each flow, the kind of each flow element                                                                                                                                                                                          | The stored analysis                                                                                                            | The engine, already |
| Of Apex: each trigger with its object and events, the calls between methods, the fields a method reads and writes, the operation of each write of a record, and the methods that Lightning components and flows call, each with its file and line. Of a Visualforce page the classes behind it, and not the methods it calls | The stored analysis                                                                                                            | The engine, already |
| Of workflow rules: whether a rule is active, the fields of its criteria, the actions it starts, and the field each field update writes                                                                                                                                                                                       | The stored analysis                                                                                                            | The engine, already |
| Order of the elements of a flow, conditions of its start and decisions, values written to fields, fields and labels of screens, filters and sort order of record lookups, and the records it submits for approval                                                                                                            | The file of each flow                                                                                                          | The trial           |
| Approval processes with their entry criteria, steps, approvers and final actions                                                                                                                                                                                                                                             | Their files. No analyser reads them yet, and a snapshot holds them unless `exclude_types` of an org source leaves the type out | The trial           |
| The values in the criteria of workflow rules and in their field updates                                                                                                                                                                                                                                                      | The file of the workflow rules of each object                                                                                  | The trial           |
| Picklist values, record types, paths, whether the history of a field is tracked, and the labels of objects and fields                                                                                                                                                                                                        | The files of the objects and of the paths                                                                                      | The trial           |
| The methods a Visualforce page calls in its attributes `action`, and whether it saves through its standard controller                                                                                                                                                                                                        | The file of the page, read with the reader of markup of the engine                                                             | The trial           |
| Rows of configuration objects                                                                                                                                                                                                                                                                                                | The export files the manifest names                                                                                            | The trial           |
| The value Apex writes to a field, where it is a literal, the records it submits for approval, and whether a class is scheduled, queued, run as a batch or open to a caller outside                                                                                                                                           | The class file, parsed with the reader of the engine                                                                           | The trial           |
| Conditions in Apex, values computed at run time, the order of work in a transaction, and what a script of a page calls                                                                                                                                                                                                       | Not read. What rests on them is `probable` at most and counted as an unknown                                                   | Nobody              |

### State fields and tiers

Both finders use two notions, which are worked out with the facts on day 2.

**A state field.** A picklist of an object is a state field when two of four signs hold: automation writes at least two
of its values, a rule or a decision tests it, a path shows it, or its history is tracked. A path alone is enough. There
is no score. An object can have several, and each counts. From day 5 Apex counts as automation here, with the literal
values it writes.

**The tier of a link.** A link leads from an effect, such as a value written to a field, to the automation it sets off.

- It is `confirmed` when the value written meets the entry condition as written.
- It is `probable` when object and operation fit and a part of the condition cannot be decided. So is every link through
  Apex, whose conditions are not read, and every step that is left to a user, such as a submit for approval.
- It is `possible` when a stored reference it rests on is `possible`.
- There is no link where the condition is known not to hold.

### How deep Apex is read

Apex is read in three steps, and the whole of it can be switched off for a run. First, a chain passes through Apex along
the stored references: from a trigger or a called method, over the calls it makes, to every record and field it writes.
Where the code makes an instance of a class that is queued, scheduled or run as a batch, the chain goes on to the
methods that Salesforce runs of it, which no stored call shows. Second, Apex is a start: a Lightning component or a
Visualforce page that calls Apex which writes a record, a class that a caller outside the org can call, and a scheduled
or batch class. Third, where Apex writes a literal to a state field, the trial reads that value at the place of the
write.

It stays shallow. A condition in Apex is not read, so a chain through Apex has no branch. A value built at run time
gives an outcome without a value. Reading those is Stage 2 of the process roadmap, and the numbers with Apex on and off
show how much Stage 2 matters.

### The finder from flows

1. **Entry points.** Every active screen flow, and every active flow, workflow rule or trigger that a record sets off.
   Every Lightning component and Visualforce page that calls Apex which writes a record, every page that saves through
   its standard controller, and every class that a caller outside the org can call and that writes a record. Every
   active approval process that no chain reaches. A flow, a method or a component that only others call or contain
   belongs to them. Draft and obsolete flows, rules that are not active and test classes are left out.
2. **Main record.** For a screen flow, a component, a page or a class called from outside, the object it creates, or
   else the object it updates, through the Apex it calls where that does the writing. Where it creates records of
   several objects, the first of these that decides: the one with a state field, the one that is not the detail of
   another it creates, the one it creates last. For automation that a record sets off and for an approval process, its
   object.
3. **The chain.** Each effect, a record created or a field set to a value, is followed to the automation it sets off on
   that object: flows, workflow rules and triggers. A change does not set off an approval process. The chain reaches one
   where a flow or Apex submits the record, and otherwise as a step of the user, who submits the record with the button
   of Salesforce. Its entry criteria are its entry condition. Inside Apex the chain follows the stored calls from the
   trigger or the called method to every write they reach. The walk ends when nothing new is set off, or after six
   links.
4. **One process per human start.** A screen flow, a component or a page with its main record is one process, and the
   automation it reaches forms its later steps. A class called from outside the org counts as such a start. An approval
   process that no chain reaches is a process that starts with the button. Flows, workflow rules and triggers that a
   record sets off and that no such start reaches are grouped per object and state field into one process that starts
   with a change of the record. A scheduled flow or class joins the process whose state field it writes, and is listed
   apart as housekeeping when it writes none. This rule keeps the list from naming every automation as a process.
5. **Steps and branches.** Screens with their fields and labels in the order of the connectors, then what the flow
   creates, updates, submits, sends and calls. A decision gives a branch with its condition. For Apex, a step names the
   method and what it creates, updates and deletes, with no order inside the method and no branch.
6. **Outcomes.** The values of a state field of the main record after which the chain sets no further value, and the
   values that the final actions of an approval process set. A value that Apex writes counts where it is a literal.
   Where it is not, the outcome has no value, matches none of a key, and is counted.
7. **Variants.** Where the chain looks up a configuration object the manifest names, its rows are grouped by the fields
   the lookup filters on. Each group is a variant, and its rows in the sort order of the lookup are its path. Where Apex
   reads the rows, the manifest names the selecting fields. Without such a lookup, the variants are the branches of the
   first decision on a field of the main record, or its record types. A process takes its variants from one of these,
   never from a product of several.
8. **Name.** The label of the entry flow, component, page or approval process, and the name of a class. For a process
   that starts with a change of a record, the labels of the object and of its state field.

### The finder from lifecycles

1. **State fields.** Each state field of an object, by the rule above.
2. **States and moves.** The states are the picklist values per record type. A move is an effect that sets one value, by
   a flow, a workflow rule, an approval process or Apex, with the state it leaves where a condition on the same field
   says so.
3. **One process per lifecycle.** An object, a state field and a record type give one process. Its starts are what
   creates the record or sets its first state, found by walking the chain back to an entry point. Its outcomes are the
   states that no move leaves. Its variants come from configuration rows, as in the other finder.
4. **Same report, same key.** The scorer holds it against the same answer key.

## Invented data for development

The finders are developed on two invented projects, each with a key written by hand before any finder code.

| Project                                  | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | What it stands for                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fixtures/billing-sfdx`, as it stands    | Ten flows around the invoice and its status: two flows of the screen type, one of them with screens, five flows that a record sets off, a process of Process Builder, an autolaunched flow with no trigger and a scheduled flow that is a draft. Four workflow rules on two objects, with field updates. Its Apex: three triggers with their classes, two Lightning web components, two Aura components and two Visualforce pages                                                                                                                                                                                                            | Ordinary automation on one object in flows, workflow rules and Apex, and things that look like a process and are not                                                                                                                                                                                     |
| `trial/process/fixture/waiver-sfdx`, new | Two processes. A waiver request: the screen flow `Ask_For_A_Waiver`, the object `Waiver__c` with the state field `Waiver_Stage__c`, the configuration objects `Waiver_Rule__c` and `Waiver_Step__c`, the flow `Waiver_Moves_On` that a record sets off, the scheduled flow `Waiver_Sweep`, a permission set per role, and from day 4 a trigger on `Waiver__c` with its class. A dispute: the Visualforce page `Lodge_A_Dispute`, whose controller creates a `Dispute__c`, the state field `Dispute_Status__c` with a path and a tracked history, and the approval process `Dispute_Desk`, which a user submits with the button of Salesforce | A request that passes a chain of approvers kept as rows, the first family of the work order, with one link through Apex. And a process of the older forms, for what the billing project does not hold: a page whose Apex writes a record, an approval process, a path and a field with a tracked history |

The waiver project comes with two export files, `exports/Waiver_Rule__c.csv` and `exports/Waiver_Step__c.csv`, whose few
invented rows give four variants, and with a key of both processes, the first of which is shown above. The key of the
billing project is written on day 1 from its files, and the number of its processes is known then.

The waiver project is read as files and deployed to no org, so no org has accepted its metadata. The tests build a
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

| Day      | Keys, app and measured runs                                                                                                                                    | Finder author, in the repository                               |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Before   | You say when the trial starts                                                                                                                                  |                                                                |
| 1        | The key writer writes the specification and begins the keys, from documentation. The runner pins the projects and takes a first snapshot of each               | WP1 Ground                                                     |
| 2        | Your sample check of the specification. The part of the step that deploys the app is merged                                                                    | WP2 Facts                                                      |
| 3        | The app builder has the reference app deployed, from the specification                                                                                         | WP3 Finder from flows                                          |
| 4        | The key writer ends the keys                                                                                                                                   | WP4 Apex in the chain                                          |
| 5        | Your sample check of the keys. Then keys, app and rows are sealed on their branch. The part of the step that runs the finders is merged                        | WP5 Apex as a start, and its values                            |
| 6        | First runs and judging with the finder from flows, on the six projects and the app. Numbers go to the finder author                                            | WP6 First measured runs and general fixes                      |
| 7        |                                                                                                                                                                | WP7 Finder from lifecycles                                     |
| 8        | Last runs and judging with both finders, then your sample. The runner writes the results note                                                                  | WP8 Last runs and close, with the README and the sample report |
| 9 and 10 | You decide from both marks and the misses: stop or go on. Where you go on, the care cases are run and judged on day 10, and the branch stays sealed until then | Stretch, on your word: the care cases                          |

| Day                | Work package                                                   | What is built                                                                                                                                                                                                                                                                                                       | Done when                                                                                                                            |
| ------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Beside days 1 to 5 | Preparation, by the key writer, the app builder and the runner | The specification and the key of the reference app. The app, its CSV rows and a green deploy to a scratch org. The keys of the six projects. The pins, a first snapshot of each project, and the step of "Live org" in its two parts. Your two sample checks                                                        | Everything is sealed on its branch before day 6, and the step is on `main`                                                           |
| 1                  | WP1 Ground                                                     | Folder, package and README. The waiver project with its two processes, its exports, and both keys of the development data, by hand. The reader of a stored snapshot, opened read-only. The scorer with the match rule, the judging sheet and the file of numbers                                                    | The scorer gives the expected numbers on reports made by hand, among them a split, a merge and an over-count of variants             |
| 2                  | WP2 Facts                                                      | Readers of flow files, workflow rules, approval processes, picklists, paths, tracked history and export files, and of what a snapshot stores of Apex: triggers with their events, calls, and writes with their operation. The state fields and the tiers of links                                                   | Each reader passes its tests on the invented projects, and every kind of element it does not read is counted                         |
| 3                  | WP3 Finder from flows                                          | Chain, grouping, steps, outcomes, variants, names and the report, over flows, workflow rules and approval processes, with Apex switched off                                                                                                                                                                         | On both keys of the development data every process that needs no Apex is found, and nothing is listed that a key calls not a process |
| 4                  | WP4 Apex in the chain                                          | The chain passes through Apex along the stored calls, from a trigger or a called method to every write they reach, and on to the methods Salesforce runs of a class that is queued, scheduled or run as a batch                                                                                                     | On the development data every process whose chain passes Apex is found                                                               |
| 5                  | WP5 Apex as a start, and its values                            | Starts in Lightning components, Visualforce pages with the methods their actions name, classes called from outside, and scheduled and batch classes. The literal value at each stored write of a state field                                                                                                        | On the development data every process that starts in Apex is found, with its outcomes                                                |
| 6                  | WP6 First measured runs and general fixes                      | The runner runs the finder from flows on the six projects and on the app read from Git, with Apex on and off. You start "Live org" for the app in its scratch org. The key writer judges. The finder author gets numbers and kinds of misses, and makes fixes that are general, each rebuilt on invented data first | The first run of each source is reported as it came                                                                                  |
| 7                  | WP7 Finder from lifecycles                                     | The finder from lifecycles on the same facts, Apex included                                                                                                                                                                                                                                                         | On both keys of the development data its report is scored                                                                            |
| 8                  | WP8 Last runs and close                                        | Both finders run on every source, the finder from flows for the second time, and you check a sample of the judging. The runner writes the results note, and the finder author the README and the sample report. The sealed branch is merged, unless you take the stretch                                            | The note and the sample report are in a pull request                                                                                 |
| 9 and 10           | Stretch                                                        | The care cases of the reference app with both finders, and readers of assignment and escalation rules. They are run and judged on day 10, then the note is completed and the sealed branch merged                                                                                                                   | Hard stop at day 10, whatever is open                                                                                                |

In days 1 to 8 the reference app is measured on its approval family, and the six projects on everything they hold. If
time runs short, the care cases go first, then the finder from lifecycles, then the starts in Visualforce pages, and
with them Volunteers for Salesforce, which has 21 pages and no flow, then the two small projects of the flow set.

Where you take the stretch, the results note waits for its last run, since the note names what was missed. You decide
from the file of numbers and from the list of misses, which the runner shows to you and not to the finder author.

The work arrives in eight pull requests: the ground with the scorer, the facts, the part of the step that deploys the
app, the finder from flows, Apex, the part of the step that runs the finders, the finder from lifecycles with the
general fixes, and the results with the sealed branch.

## Measures and how they are counted

Every number is reported per measured source, family and finder. The finder from flows has a first measured run on day 6
and a last on day 8. The finder from lifecycles has one, on day 8, and the care cases have one, on day 10, where you
take the stretch.

The trial passes when both marks are met on each of three sets, by at least one finder: the reference app, the four
projects of the flow set taken together, and the two projects of the Apex set taken together. Five points say how that
is read.

- **The last run counts**, because the work order gives the time box to meet the marks. The first run is reported beside
  it, since it shows the finder on sources it never met.
- **One finder has to meet both marks on a set.** On another set it may be the other finder, and the note then says so.
- **Taken together** means that the processes and variants of the projects of a set are added up, and so are their
  listed processes. Each project is also reported apart.
- **Mark 1 counts the matches that the rules give.** The matches the key writer changes are reported beside it.
- **A project that is dropped**, because the engine cannot read it or for lack of time, leaves its set in every run, and
  the note names it. A set that keeps no project is not met.

| Measure                            | How it is counted                                                                                                                                                                         | Mark           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Processes found                    | Rule 3, over the processes of the key                                                                                                                                                     | Part of mark 1 |
| Variants found                     | Rules 4 and 5, over the variants of the key                                                                                                                                               | Part of mark 1 |
| Mark 1                             | Rule 6                                                                                                                                                                                    | At least 80%   |
| Mark 2                             | The share of listed processes marked as not recognised                                                                                                                                    | At most 20%    |
| Language model                     | None in the finders and the scorer, which work with the network off. The judging for mark 2, after a run, is the work of an agent                                                         | Mark 3         |
| With and without Apex              | Every measured run is made twice, with Apex read and with `--no-apex`. The marks count the run with Apex, and the other is reported beside it                                             | Reported       |
| Mark 1 by source of the key        | Mark 1 apart for entries from documentation and for entries read by hand                                                                                                                  | Reported       |
| Partly recognised                  | The share of listed processes marked so                                                                                                                                                   | Reported       |
| Splits, merges and matches changed | Counts, with the matches the key writer changed and mark 1 as it would be after them                                                                                                      | Reported       |
| Your sample                        | The judged processes you checked, and the verdicts you changed                                                                                                                            | Reported       |
| Variants beyond the key            | Variants a report lists beyond the count of the key                                                                                                                                       | Reported       |
| Outcomes                           | Outcomes of the key that a found process holds as a field and a value                                                                                                                     | Reported       |
| Starts by kind                     | Listed processes by the kind of their start: screen flow, component, page, class called from outside, button, change of a record, schedule                                                | Reported       |
| Evidence that carried the finds    | Links of the found processes by kind and by tier: flow to flow, flow to approval process, flow to Apex, trigger to Apex, Apex to a record, a step left to a user, from configuration rows | Reported       |
| Misses by kind                     | Each process or variant of the key that was not found, with the kind of its start and one cause of the list below                                                                         | Reported       |
| Unknowns                           | Counts by kind: condition of Apex not read, value written by Apex that is no literal, script of a page not read, managed package, kind of element not read                                | Reported       |
| Coverage                           | The share of active flows, of triggers, and of components and pages that call Apex, which belong to a listed process, and the number listed apart as housekeeping                         | Reported       |
| Org against Git                    | The differences between the report of the reference app from its scratch org and the one read from Git                                                                                    | Reported       |
| Time and memory                    | Wall time and peak memory of a run, with the number of components of the snapshot                                                                                                         | Reported       |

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
- It was listed apart as housekeeping.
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
| Record 0244 for the trial beside the gate, record 0245 for the reference app on a scratch org, and the record of the step that deploys it, with the changed sentences of `CLAUDE.md`                                                                                                    | `docs/adr/`                                |

| Risk                                                                                                                 | What the trial does about it                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A chain passes a condition of Apex or a value built at run time, which the trial does not read                       | The link is `probable` at most, what rests on the condition or the value is counted, and every run is also made with Apex switched off. If most misses are of that kind, the note says so, and it weighs on the order of the stages |
| Lightning components and Visualforce pages multiply the starts, and mark 2 fails                                     | Only a component or a page whose Apex writes a record is a start, a component that others contain belongs to the outermost one, and the starts are counted by kind                                                                  |
| The reader of Apex of the engine cannot be used from the trial                                                       | The trial keeps to the stored references. Literal values are then not read, and each such write is counted                                                                                                                          |
| The documentation of a project of the Apex set cannot be reached, or is thin                                         | Its key is read by hand and reported apart, as question 3 says                                                                                                                                                                      |
| The key writer and the finder author are agents of the same kind and may share blind spots                           | Roles that do not see each other's work, keys sealed before the first run, your sample of the keys and of the judging, and mark 1 apart by source of the key                                                                        |
| Documentation names only what its author found worth writing down, and a quick start is tidier than a grown org      | The note says what a pass proves and what it does not. The check against a real org stays with Stage 1                                                                                                                              |
| The key and the report cut processes differently                                                                     | Splits and merges are counted. The key writer can change a match, and mark 1 is then reported both ways                                                                                                                             |
| The list names every automation as a process, and mark 2 fails                                                       | The grouping rule of the finder, the entries `not_processes` of the key, and the coverage number                                                                                                                                    |
| The fields that select a variant cannot be read from a lookup, for instance where Apex reads the rows                | The manifest may name them. Each such hint is counted in the note                                                                                                                                                                   |
| The store modules cannot be used from the trial, or a snapshot lacks a type of file                                  | The trial reads the database read-only with the SQLite of Node.js. A type that the snapshot leaves out is counted                                                                                                                   |
| The engine cannot take a snapshot of a project of the flow set, for instance where it holds types of Nonprofit Cloud | The preparation tries each project first. One that fails is dropped or replaced by the next of the survey, and the note says so                                                                                                     |
| The reference app does not deploy                                                                                    | The deploy is tried through "Live org", which you start. After four failed deploys the app is read from Git only, and the note says that no org accepted it                                                                         |
| A pull request waits long for a runner of macOS, as one did for more than an hour on 24 December 2026                | The finder author goes on in a branch on top of it. A part of the step of "Live org" that is not on `main` in time leaves the app read from Git for that run, and the note says so                                                  |
| A name of a real org leaves your machine                                                                             | A run on your own snapshot is yours alone. It refuses to write inside the repository, and nothing of it is reported                                                                                                                 |
| The time box                                                                                                         | The order of what is dropped is fixed above, and day 10 is the end whatever is open                                                                                                                                                 |

If the marks are not met in the time box, the note says what was missed, by kind, and the choice returns to you. Where
only the Apex set misses, the note counts the misses that a deeper reading of Apex would turn, which is Stage 2 of the
process roadmap. The work order names two fallbacks: processes that a person names and the tool grounds in the org, or
processes taken from the Jira and Xray texts that Agent-QA reads today.

## Public projects surveyed

About forty public Salesforce repositories were counted by file name on 23 December 2026, and four of the eight below
are measured as the flow set. The table counts the whole repository, so it says more of the first project than the
folder that is read holds. Nothing was deployed and no file was copied. The eight codebases that OrgLens is tested
against hold 23 flows in all, no approval process and no assignment or escalation rule, because their processes live in
Apex. Two of them, PMM and Volunteers for Salesforce, are measured as the Apex set since your choice of 24
December 2026. The two largest, NPSP with about 650 classes and EDA with about 315, are too big for a key written in the
preparation.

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

Two things follow the approval and are no question: rule 6 and the deploy rule of `CLAUDE.md` each get a sentence, for
the trial beside the gate and for the reference app, in the pull request that brings this plan into the repository.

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

### What the review changed

The pull request that brought this plan here was reviewed by a separate agent on 24 December 2026, which found 23
points. The ones that change what you approved, or say more than it did, are in this table. The marks, the time box, the
three sets and your seven answers stay as they were. The added readers are small, and they take slack from days 2 and 5.

| Point                                  | As you approved it                                                  | Now                                                                                                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How a pass is read                     | Both marks on each set, by at least one finder                      | The same, with five points that were open: the last run counts, one finder has to meet both marks on a set, counts are added up over a set, mark 1 goes by the rules alone, and a dropped project leaves its set |
| Differences from the work order        | Seven                                                               | Ten. The plan already had an agent judge mark 2, the keys in git and names in the results, and did not list them as differences                                                                                  |
| When the seal ends                     | Before the first run in one place, after the last in another        | After the last run everywhere, and what the finder author never opens is named                                                                                                                                   |
| How "Live org" gets the app            | Not said, and the secrets reach a run from `main` only              | The step runs from `main` and fetches the app from its sealed branch as data                                                                                                                                     |
| Approval processes that a user submits | No rule reached them                                                | They are a step of the user, or a start of their own                                                                                                                                                             |
| Workflow rules                         | Read, and left out of the rules of the finders                      | Taken in like a flow that a record sets off                                                                                                                                                                      |
| Visualforce pages                      | Taken as a start by what they call, which a snapshot does not store | The trial reads the methods that their actions name                                                                                                                                                              |
| Apex that Salesforce runs later        | Not reached by the stored calls                                     | Followed where the code makes an instance of the class                                                                                                                                                           |
| Development data                       | No approval process, no path and no page whose Apex writes          | A second small process in the waiver project holds them                                                                                                                                                          |
| The key and the report                 | A key per family, and a sample that did not follow its own table    | One key per source with the family on each process, and a sample with keys and places on every item                                                                                                              |
| Your sample                            | The specification and the keys together on day 5                    | The specification on day 2, before the app is built, and the keys on day 5. A rule draws the judged processes you check                                                                                          |
| What changes outside the folder        | One step and two sentences, in five pull requests                   | Every file is named, and the work comes in eight pull requests                                                                                                                                                   |
| Counts of the Apex set                 | 56 and 39 classes, 2 flows and 8 workflow files                     | 54 and 38 classes without the test classes, no flow in the folder that is read, and workflow rules on 3 objects                                                                                                  |

These are choices of mine that you can strike, up to the day the trial starts: the five points on the pass, the rules on
approval processes, on pages and on the main record where a start creates several objects, how "Live org" gets the app
(points 2 and 6 of record 0245), and the sentence in rule 6 of `CLAUDE.md`. The plan you approved named only the
sentence in the deploy rule. Without the other one, rule 6 and record 0244 would contradict each other.

### What the first day corrected

The runner took a snapshot of each of the six projects on 25 December 2026, before any finder was written. The engine
read all six without an error, the approval process whose file lacks the ending `-meta.xml` too, so no project is
dropped. Three counts of this plan were wrong and are corrected above.

- PSA-Fundraising-Quick-Start holds 36 flows, 14 of them screen flows, and 3 classes in the folder `force-app`. The plan
  had counted the whole repository: one obsolete screen flow and 7 classes that are no tests stand outside that folder.
- The flow set therefore holds 5 classes, not 12. One of them is left out of the snapshot by the file `.forceignore` of
  its project, which the engine follows, so 4 are read.
- PMM holds 36 Lightning web components, not 37.

### How the trial ended

The eight days of work were done on 25 December 2026, by agents, and the last run in an org on the day after. Your part
was the start of the trial, three samples and the starts of "Live org".

- **Your samples.** You read a sample of the specification of the reference app and a sample of the keys of the six projects, and
  accepted both as they stood, before any finder ran on a measured project. After the last runs you agreed with all 18 verdicts of the sample.
- **The marks.** Neither finder meets both marks on any set. The better one, from flows, finds 35% of the entries on the
  flow projects, 26% on the Apex projects and 50% on the reference app, and the plan asks for 80% on each. On mark 2 it
  is within the limit on the Apex projects and on the reference app, and not on the flow projects. No run used a
  language model.
- **The reference app in an org.** You started "Live org" for it. In a scratch org both finders list the same processes
  as from Git, with the same mark 1 (run 87, 26 December 2026).
- **Your decision.** You were shown both marks and the misses, and you chose to stop. The care cases of the reference app
  were not measured. The numbers go into the plan of Stage 1 of the process roadmap, which is a decision of its own.
- **What was done otherwise than planned.** The work came in five pull requests and not in eight: the facts, both
  finders, Apex and the general fixes are one of them. The finders ran in an org once, after you had chosen to stop, and
  not on days 6 and 8.

## Sources

The work order is [issue 297](https://github.com/taouani/sf-orglens/issues/297), and what Agent-QA needs from a report
is [issue 298](https://github.com/taouani/sf-orglens/issues/298). The process roadmap, with its stages, is a document of
the maintainer that is not in this repository yet, and the two issues say what this plan needs of it. The Apex trial is
work package 9 of `docs/plans/phase-0.md`, with its code in `trial/apex/`. The state of the repository was read on
`main` at `3aac2e0` on 22 December 2026.

The public projects were counted from their repositories on 23 December 2026, and each is linked where it is named. The
step for the reference app follows `packages/engine/test/live/deploy-codebase.ts` and the deploy rule of `CLAUDE.md`,
read on `main` at `9ea37d1`. What a snapshot stores of Apex, of flows, of workflow rules and of Visualforce pages, how
"Live org" gets its secrets, and the pins and the counts of the two projects of the Apex set, were read on `main` at
`a269c65` and at the pinned commits on 24 December 2026.
