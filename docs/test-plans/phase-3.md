# Test plan for Phase 3

This is the list of checks the maintainer can run by hand to verify what Phase 3 built. It follows the seven outcomes
of the [Phase 3 plan](../plans/phase-3.md#1-outcome). The [phase report](../reports/phase-3.md) says what was built
and measured.

The plan is written by the AI assistant that built the phase, addressed to the maintainer. "I" is the assistant and
"you" is the maintainer.

- Parts A to D need no org, and no network after the install but for step A3, which opens a page of GitHub. They
  take about 40 minutes.
- **Part E is the reading of the entries of ten components of the answer key by a person, and part F4 the reading of 20
  references of the sample of the public codebases.** With Q5 of the plan you chose that a colleague with Apex in their
  daily work reads them, or you if there is nobody. The two parts are written so that either can follow them. About 45
  minutes together.
- Part F downloads eight public codebases, about 250 MB on disk, and repeats the checks of work package 9.
- Part G reads the logs of the runs against the test org, and the two pairs the analysis misses there.
- **Part H is the main part, and only you can do it:** `orglens snapshot`, `coverage` and `impact` on an org you
  know, for fields and classes whose Apex you know. No command of this version has run against an org.
- Part I installs `0.1.0-next.3` from npm, where it is published since 1 December 2026.

Every expected output of parts B to D was produced on Linux x64 with Node.js 24.22.3 on 1 December 2026, as the root
user, with the code of the commit named below. Times and sizes on your machine will differ. Numbers of components,
files and references must not.

At the end there is a list of what this plan cannot show, and what I ask you to decide.

## Before you start

You need Git, Node.js 24.15 or newer and pnpm 12.

```sh
git clone https://github.com/taouani/sf-orglens.git
cd sf-orglens
git checkout 357129b
pnpm install
pnpm run build
```

Expected: `pnpm install` ends without an error and runs no install script of a dependency. `pnpm run build` prints
`$ tsc -b` and nothing else.

The third line takes the repository to the commit of the version `0.1.0-next.3`: the code of Phase 3 with the version
number of the pre-release. What came after it on `main` are documents. In a clone you made earlier, run
`git fetch origin` first. Git says that the clone is in "detached HEAD" state, which is expected.

The steps below write `orglens` for the command line of the build. Make that work with the two lines for your shell,
in the root of the clone:

In bash, zsh or Git Bash:

```sh
ORGLENS_REPO="$(pwd)"
orglens() { node "$ORGLENS_REPO/packages/cli/dist/bin.js" "$@"; }
```

In PowerShell:

```powershell
$orglensRepo = (Get-Location).ProviderPath
function orglens { node "$orglensRepo\packages\cli\dist\bin.js" @args }
```

The two lines hold for the terminal window they were run in. `orglens --version` prints
`sf-orglens/0.1.0-next.3 engine/0.1.0-next.3`, then your Node.js version and system.

I ran the lines for bash, in bash on Linux. I have no Windows machine, so the lines for PowerShell were not run by
me. The folder `orglens-phase3` in your home folder must not exist yet.

## A. The repository and its checks

| #   | Do                                                         | Expect                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | `pnpm run check`                                           | It ends with a table of coverage and the exit code `0`. Of 3,079 tests, 2,974 pass and 105 are skipped where I ran it, as the root user, without the public codebases. With them (part F): 3,059 and 20. As another user or on another system the split differs. No test fails. About fifteen minutes. |
| A2  | `pnpm run check:adr`                                       | `102 decision records checked: 27 plan decisions covered once each.`                                                                                                                                                                                                                                   |
| A3  | Open the page **Actions** of the repository, workflow `CI` | The latest run on `main` is green, with jobs for Linux, macOS and Windows on Node.js 24 and 26. A job on macOS was cancelled several times in this phase for want of a runner, and run again.                                                                                                          |
| A4  | Open `docs/adr/README.md`                                  | Records 0079 to 0102 are of this phase. None of them is superseded. 0079 to 0082 hold your answers to the plan. Each of the others lists the choices of its author that are yours to strike.                                                                                                           |

## B. A snapshot is analysed

Outcomes 1, 2 and 4. Work on a copy of the fixture project, outside the clone.

In bash, zsh or Git Bash:

```sh
cp -r "$ORGLENS_REPO/fixtures/billing-sfdx" ~/orglens-phase3
cd ~/orglens-phase3
```

In PowerShell:

```powershell
Copy-Item -Recurse "$orglensRepo\fixtures\billing-sfdx" "$HOME\orglens-phase3"
cd "$HOME\orglens-phase3"
```

Then, in either shell:

```sh
orglens init
orglens source add repo --kind git
```

| #   | Do                      | Expect                                                                                                                                                                                                                           |
| --- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `orglens snapshot repo` | `Snapshot #1 of "repo" is complete: 148 components in 177 files (144 KiB).` and the output below. The exit code is `0`.                                                                                                          |
| B2  | `orglens coverage repo` | The same, with the time the snapshot was taken in the first line.                                                                                                                                                                |
| B3  | `orglens status`        | The database is at `schema version 15`. The line of `repo` ends with `by engine 0.1.0-next.3` in the column `ANALYSED`.                                                                                                          |
| B4  | `orglens analyse repo`  | `Snapshot #1 of "repo" was analysed from the files it holds. It is complete: 148 components in 177 files (144 KiB).` and the same tables. The source is not read: the command also works when the folder `force-app` is renamed. |

The output of B1, below its first line:

```
TYPE                             LISTED  RETRIEVED  ANALYSED
ApexClass                        28      28         163
ApexPage                         2       2          2
ApexTrigger                      2       2          5
AuraDefinitionBundle             1       1          1
CustomField                      59      59         59
CustomLabel                      1       1          0
CustomLabels (holds the labels)  1       1          0
CustomMetadata                   5       5          5
CustomObject                     6       6          6
CustomPermission                 1       1          0
EmailFolder                      1       1          0
EmailTemplate                    1       1          1
ExternalCredential               1       1          0
FieldSet                         1       1          1
Flow                             7       7          64
GlobalValueSet                   1       1          0
LightningComponentBundle         2       2          2
NamedCredential                  1       1          1
QuickAction                      1       1          1
RecordType                       2       2          2
ReportType                       1       1          1
ValidationRule                   11      11         11
Workflow                         2       2          2
WorkflowAlert                    1       1          1
WorkflowFieldUpdate              3       3          3
WorkflowOutboundMessage          1       1          1
WorkflowRule                     4       4          4
WorkflowTask                     1       1          1

SEVERITY  CODE            WHAT
info      COMMIT_UNKNOWN  The snapshot names no commit: the folder is not in a Git repository.

Analysed by engine 0.1.0-next.3: 345 components, 883 references.

ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ
parser:xml         100         111         0             0                   0
parser:formula     47          114         0             0                   0
parser:flow        64          113         0             1                   0
parser:apex        168         518         0             8                   0
parser:javascript  3           11          0             0                   0
parser:markup      5           16          0             0                   0
Names in texts of parser:apex: 16 written as one literal, 5 held by metadata, 26 in a text the code builds. Where a part of a text is not known: 7 possible references, 7 paths not followed.

SEVERITY  CODE               COUNT  THE FIRST
warning   PATH_NOT_FOLLOWED  9      force-app/main/default/classes/DynamicAccess.cls, line 10: nothing says which object "Risk_Score__c" is a field of, so it was not followed.
```

`ANALYSED` of `ApexClass` is 163 where 28 are listed: the 28 classes and their 135 methods, constructors, properties,
variables, initialisers and inner classes, each a component of its own (outcome 1). The 2 triggers have 3 more, the
inner class one of them declares and what it holds. A Lightning web component, an Aura component and a page count as
analysed: they are read in part, and the answers say what is not read of them (outcome 6). The label, the file of
labels, the custom permission, the folder of templates, the global value set and the external credential are not
analysed. The 9 warnings are the 9 places of the key under `unknowns`, 8 in Apex and 1 in a flow that Phase 2 has: where
the code reads a field of a record whose object nothing says, and where a part of a text is not known (outcome 2).

## C. Impact answers

Outcomes 3 and 4. Continue in the same folder. The command line has a golden file for C1, `impact-amount.txt` in
`packages/cli/test/golden/` of the clone, which a test compares with what the command prints. Your output must be
that file, with the name of your source, `repo`, where the file has `fixture`: in quotes, and after
`orglens coverage`. The engine has a golden file in JSON for each of C2 to C9 in `packages/engine/test/golden/impact/`,
named in the column "Expect".

Every answer of this part but C9 and C12 says near its top that it is not complete: 1 type is not analysed (the
external credential), 3 are read only in part, and 4 or 5 warnings of the analysis bear on it. Their exit code is `0`.
C9 is complete, and C12 is an error.

| #   | Do                                                                                 | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | `orglens impact Invoice__c.Amount__c`                                              | `impact-amount.txt`: 89 components, 65 of them directly, where Phase 2 had 33. `5 of them are tests, in 2 test classes, and TEST marks them.` The column `TEST` says `yes` or `no` for each result. A class is listed with the reference of one of its members, and the member after it.                                                                                                                                                                                                                                |
| C2  | `orglens impact Invoice__c.Paid_Date__c`                                           | `paid-date.json`: 25 components, 14 of them directly. `InvoiceTriggerHandler.beforeUpdate` writes the field. `InvoiceService.markPaid` reads it in its query at line 21 of `InvoiceService.cls`, and also writes it at line 26: a result holds one reference, the first by confidence, key and place. At depth 2 and 3, what calls these methods: the controller, the invocable action, the trigger through `TriggerHandler.run`, the flow `Invoice_Review_Screen`, the Aura component and the Lightning web component. |
| C3  | `orglens impact Invoice__c.Late_Fee__c`                                            | `late-fee.json`: 4 components, all directly: the class `InvoiceQueries`, two of its methods and the record `Billing_Rule.Invoice_Late_Fee`. `InvoiceQueries.dueBefore` reads it at line 7, where the code adds `, Late_Fee__c` to the text of a query in steps, and `InvoiceQueries.lateFees` at line 50, where the name comes from the field `Field_Name__c` of the record `Billing_Rule.Invoice_Late_Fee` of a custom metadata type. Both are `probable`: names in a text, not names Salesforce checks.               |
| C4  | `orglens impact EmailNotifier.send`                                                | `interface-method.json`: the method is `EmailNotifier.send(Invoice__c)`. 4 components, 2 directly: `InvoiceNotifications.sendAll` calls `send` of the interface `InvoiceNotifier` at line 18, which can run this method, so the call is `probable`. At depth 2 the queueable `InvoiceReminderJob`.                                                                                                                                                                                                                      |
| C5  | `orglens impact InvoicePricing.round`                                              | `overloads.json`: `The name also fits ApexClass:invoicepricing#method:round(integer), of the same name. The answer is about it too.` 5 components, 3 directly, 2 of them tests. `orglens impact "InvoicePricing.round(Integer)"` names one overload and has 2 components.                                                                                                                                                                                                                                               |
| C6  | `orglens impact InvoiceService`                                                    | `class.json`: `It contains 7 components of the snapshot. The answer is about them too.` 14 components, 8 directly, 2 of them tests, in 1 test class. A member runs alone: what refers to the class itself is not followed.                                                                                                                                                                                                                                                                                              |
| C7  | `orglens impact InvoiceTrigger`                                                    | `trigger.json`: `Nothing that was analysed refers to it.` A page is read only in part, and stays on the list of what the answer does not cover.                                                                                                                                                                                                                                                                                                                                                                         |
| C8  | `orglens impact InvoiceController.recentInvoices`                                  | `component-call.json`: 2 components, directly: the Lightning web component `invoiceSummary`, which imports the method (`confirmed`), and the Aura component `invoicePanel`, whose helper names `c.recentInvoices` in a text (`probable`).                                                                                                                                                                                                                                                                               |
| C9  | `orglens impact InvoiceService.markPaid --outgoing`                                | `mark-paid-outgoing.json`: `The answer is complete` and 5 components, directly: the constant `STATUS_PAID`, the inner class `InvoiceException`, which it makes with `new`, the fields `Paid_Date__c` and `Status__c`, and the object `Invoice__c`.                                                                                                                                                                                                                                                                      |
| C10 | `orglens impact Billing_Gateway`                                                   | 2 components: the class `InvoiceCalloutService` and its method `send`, at line 7, `probable`: the address of the request begins with `callout:Billing_Gateway`.                                                                                                                                                                                                                                                                                                                                                         |
| C11 | `orglens impact InvoicePageExtension`                                              | `It contains 5 components of the snapshot.` 2 components: the pages `InvoiceDetail` and `InvoiceList`, which name the class as an extension in their first line.                                                                                                                                                                                                                                                                                                                                                        |
| C12 | `orglens impact InvoiceNope.markPaid`                                              | On the error stream: `error: The snapshot knows no component "InvoiceNope.markPaid".` and a hint. The exit code is `2` (`echo $?`, in PowerShell `$LASTEXITCODE`).                                                                                                                                                                                                                                                                                                                                                      |
| C13 | `orglens impact InvoicePricing.round --json`                                       | Exactly one line of JSON. It starts with `{"schemaVersion":1,"command":"impact","ok":true,` and holds `"overloads":["ApexClass:invoicepricing#method:round(integer)"]`, `"testClasses":1` and, for each result, `"test":false` or `"test":true`.                                                                                                                                                                                                                                                                        |
| C14 | Pick three methods of the fixture project and ask for each, then with `--outgoing` | What you expect from the files. `fixtures/expected/answer-key.v3.yaml` holds every reference, and a test works out the answer for every component from the key alone. This step is your own look at it.                                                                                                                                                                                                                                                                                                                 |

In bash you can compare C1 with its golden file in one line:

```sh
diff <(orglens impact Invoice__c.Amount__c) <(sed -e 's/"fixture"/"repo"/' -e 's/coverage fixture/coverage repo/' "$ORGLENS_REPO/packages/cli/test/golden/impact-amount.txt") && echo same
```

In PowerShell, which I could not try, `Compare-Object` compares the lines, without their order, and prints nothing
but `same` where none differs:

```powershell
$golden = (Get-Content "$orglensRepo\packages\cli\test\golden\impact-amount.txt") -replace '"fixture"', '"repo"' -replace 'coverage fixture', 'coverage repo'
if (-not (Compare-Object (orglens impact Invoice__c.Amount__c) $golden)) { 'same' }
```

## D. An answer follows the files

Outcomes 1 and 3. Each step changes one line of one class and takes a new snapshot. Continue in the same folder. The
file is `force-app/main/default/classes/InvoiceService.cls`. Its line 20 is
`public static void markPaid(Id invoiceId) {`, and its line 26 is `invoice.Paid_Date__c = Date.today();`.

| #   | Do                                                                                                                                  | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Change `Paid_Date__c` in line 26 to `Unused_Field__c`, then `orglens snapshot repo` and `orglens impact Invoice__c.Unused_Field__c` | Snapshot #2 is complete. The answer has 12 components, 2 of them directly: the class and its method `markPaid`, which write the field at line 26, then what calls the method, at depth 2 and 3, as in C2. `orglens impact Invoice__c.Paid_Date__c` still has 25 components: the method still reads the field in its query at line 21.                                                                                                                                                                               |
| D2  | Change `Unused_Field__c` in the same line to `Paid_Dat__c`, a field that no file defines, then `orglens snapshot repo`              | Snapshot #3 is complete. In the table of origins, `parser:apex` has `1` in the column `NOT RESOLVED`: in a repository a name that no file defines is kept, at `probable`, and has no component, so no answer about a component holds it. `orglens impact InvoiceService.markPaid --outgoing` counts it: `1 reference names something that has no component`.                                                                                                                                                        |
| D3  | Change it back to `Paid_Date__c`, and remove the `)` after `invoiceId` in line 20, then `orglens snapshot repo`                     | Snapshot #4: `The analysis is incomplete: the errors below say what was not analysed.` and one line `error APEX_MALFORMED` for the file: `line 20, column 45: The parser expected ")" here. The parser of Apex cannot read the file, and nothing of it is analysed.` The analysis has 338 components and 833 references: the class and its 7 members are not analysed. The exit code is `5`. `orglens impact Invoice__c.Paid_Date__c` has 15 components, says that the analysis had 1 error, and ends with `5` too. |

The folder can be deleted after this part.

## E. The answer key, read by a person

Outcome 7, and the first half of Q5. I wrote the fixture project, the key and the analysers, so a blind spot of mine
is in all three. The reading of a person is the one check of the key that is not mine. No person has read an entry of
key v3 yet. Run this part in the root of the clone.

| #   | Do                                                                                                                                                                                                | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Read [fixtures/README.md](../../fixtures/README.md), the sections "The answer key", "What is keyed", "What is not keyed", "What is keyed in the files of Phase 3" and "What is marked as stretch" | They say what an entry holds, what each value of `via` means, what `tier` an entry of Apex has, and which names give no reference by a rule.                                                                                                                                                                                                                                                                                                |
| E2  | For each of the ten components in the table below, find every line `from: <key>` in `fixtures/expected/answer-key.v3.yaml` (an entry stands on one line), and open its file                       | The entries hold every name of a field, an object, a class, a method, a variable, a label, a component or a named credential that you find in the part of the file the component is, with the right line, word, kind, tier and target (`line`, `match`, `kind`, `tier`, `to`). Nothing is in the key that is not in the file. A name in a comment, or in a text that no query and no method of the list of `via: text` takes, has no entry. |
| E3  | Read the entries of Apex marked with `stretch: true`, the entries added in version 3 below the line `unknowns:`, and those of Apex below the line `negatives:`                                    | You agree that each of the first is a reference that an analyser may miss, that the place of each of the second cannot be resolved from the files, and that each of the third is none.                                                                                                                                                                                                                                                      |

The ten components of E2, in the folder `fixtures/billing-sfdx/force-app/main/default`:

| #   | Key in the answer key                                                 | File                                          | What it has                                                                                           |
| --- | --------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1   | `ApexClass:invoiceservice#method:openinvoices(id)`                    | `classes/InvoiceService.cls`                  | A query with a path across a lookup, a subquery through a child relationship, a bind variable         |
| 2   | `ApexClass:invoicequeries#method:duebefore(date,boolean)`             | `classes/InvoiceQueries.cls`                  | The text of a query built in steps with `+=`, run by `Database.query`                                 |
| 3   | `ApexClass:invoicequeries#method:latefees()`                          | `classes/InvoiceQueries.cls`                  | A field name read from a record of a custom metadata type and put in a query                          |
| 4   | `ApexClass:accountinvoices#method:contactnames(account)`              | `classes/AccountInvoices.cls`                 | Child relationships of a standard and of a custom lookup, and a path back across a standard lookup    |
| 5   | `ApexClass:invoicenotifications#method:sendall(invoice__c)`           | `classes/InvoiceNotifications.cls`            | A call through an interface with two implementations                                                  |
| 6   | `ApexClass:invoicepricingtest#method:pricesthelineslessthediscount()` | `classes/InvoicePricingTest.cls`              | A test method: overloads chosen by the type of their argument, an abstract method and its override    |
| 7   | `ApexClass:dynamicaccess#method:setamountbytoken(invoice__c,decimal)` | `classes/DynamicAccess.cls`                   | A write by `put` with the token of a field                                                            |
| 8   | `ApexTrigger:invoicetrigger`                                          | `triggers/InvoiceTrigger.trigger`             | A trigger: its object, its events and the handler it runs                                             |
| 9   | `LightningComponentBundle:invoicesummary`                             | `lwc/invoiceSummary/` (the `.js` and `.html`) | Imports of Apex methods, fields, an object, a label and a custom permission, and a component it holds |
| 10  | `ApexClass:invoicecalloutservice#method:send(invoice__c)`             | `classes/InvoiceCalloutService.cls`           | A callout to `callout:Billing_Gateway`, and the fields it reads for the body of the request           |

Components 2, 3 and 7 matter more than their place in the list suggests: a name in a text is where I am most likely to
key what the analyser does rather than what the code does.

A name you find and the key lacks, or a reference of the key you do not agree with, is a finding. The key is not
changed to make an analyser pass, so a finding changes the key first and the analyser after it.

## F. The public codebases

Outcome 7. Run this part in the root of the clone: `cd "$ORGLENS_REPO"` in bash, `cd $orglensRepo` in PowerShell.

| #   | Do                                                                                                                                                                                                          | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | `pnpm run corpora:fetch`                                                                                                                                                                                    | Eight codebases are downloaded into `.corpora`, each at the commit `fixtures/corpora.toml` names: Apex Recipes, Nebula Logger, NPSP, PMM, Volunteers for Salesforce, Outbound Funds, Coral Cloud and EDA.                                                                                                                                                                                                                                                                                                                     |
| F2  | `pnpm exec vitest run packages/engine/test/extraction-corpora.test.ts packages/engine/test/extraction-corpora-checked.test.ts packages/engine/test/extraction-corpora-sample.test.ts`                       | 61 tests pass and 7 are skipped, the tests of a kind of folder that a codebase does not have. They hold the counts and the digests of the analysis of every codebase, what was checked by hand in Phases 1 and 2, and the 400 references of the sample with their places: when the analysis reports something else for one of them, a test fails. About five minutes.                                                                                                                                                         |
| F3  | `pnpm run corpora:proof counts`                                                                                                                                                                             | Per codebase, the classes and triggers, the lines of Apex, the time of the analysis and the references of Phase 3 by kind and tier. One line of JSON per codebase, and no totals: compare each line with its row in the tables of [public-codebases.md](../research/phase-3/public-codebases.md). Added up, they give 2,155 classes and triggers and 575,425 lines. Times differ.                                                                                                                                             |
| F4  | `pnpm run corpora:proof show docs/research/phase-3/reference-sample.tsv > ~/sample-shown.txt` in bash, `> $HOME\sample-shown.txt` in PowerShell, then read the 20 references of the table below in the file | It takes about a minute and writes 400 references. Each reference starts with a line `## <number> <codebase> <file>:<line>:<column>`, then its two ends, kind, tier, reader and way, the line where its member is declared, the lines around its place with `^` under its column, and the place where its target is declared. For each: the source does what the reference says, at that place, to that target, and the tier is one the decision records give it. Delete the file afterwards: it holds code of the codebases. |
| F5  | `pnpm run bench:corpora npsp --runs 3`                                                                                                                                                                      | A table of times for `snapshot`, `analyse`, `coverage` and `impact` on NPSP, with the most memory each took. On my machine a snapshot took 17.0 to 20.2 seconds and at most 692 MiB. Your times are yours: I ask for no number here.                                                                                                                                                                                                                                                                                          |

The 20 references of F4, by their number in the file of the sample. They cover each kind, each tier and each reader, in
four of the codebases. My verdict is in the column `verdict` of `reference-sample.tsv`: read the reference first.

| #   | Codebase      | Kind          | Tier        | Reader              | What to look at                                                      |
| --- | ------------- | ------------- | ----------- | ------------------- | -------------------------------------------------------------------- |
| 21  | EDA           | `reads`       | `probable`  | Apex, query         | A standard field in a query, which no file of EDA defines            |
| 40  | EDA           | `calls`       | `probable`  | Apex, call          | A call that can reach an override in a stub of a test                |
| 58  | EDA           | `writes`      | `possible`  | Apex, text          | A write by a name in a text that is not known, to the object         |
| 61  | EDA           | `extends`     | `confirmed` | Apex, declaration   | An inner class of a test that extends a class                        |
| 62  | EDA           | `uses-type`   | `confirmed` | Apex, type          | A class used as a type in a test                                     |
| 74  | EDA           | `calls`       | `confirmed` | Apex, `new`         | A constructor chosen by its argument                                 |
| 100 | Nebula Logger | `writes`      | `confirmed` | Apex, field         | A field of a platform event                                          |
| 142 | Nebula Logger | `writes`      | `confirmed` | flow, parameter     | A parameter of an Apex action that writes an invocable variable      |
| 181 | NPSP          | `implements`  | `confirmed` | Apex, declaration   | An inner class that implements an interface                          |
| 185 | NPSP          | `references`  | `confirmed` | markup, merge field | A label in an expression of an Aura component                        |
| 199 | NPSP          | `writes`      | `probable`  | Apex, field         | A standard field, `Contact.AccountId`, which no file of NPSP defines |
| 211 | NPSP          | `reads`       | `possible`  | Apex, text          | A query whose fields are not known, to its object                    |
| 253 | NPSP          | `reads`       | `confirmed` | Apex, query         | A custom field of the package in a query                             |
| 254 | NPSP          | `reads`       | `probable`  | Apex, field         | A custom field with the prefix of the package                        |
| 261 | NPSP          | `writes`      | `confirmed` | Apex, DML           | DML on records of a standard object                                  |
| 271 | NPSP          | `references`  | `confirmed` | Apex, token         | The token of an object in a property                                 |
| 286 | NPSP          | `calls`       | `confirmed` | Apex, call          | A call of a method of a builder, chosen by the type of its argument  |
| 343 | NPSP          | `references`  | `confirmed` | JavaScript, import  | A label imported by a Lightning web component                        |
| 361 | NPSP          | `triggers-on` | `confirmed` | Apex, declaration   | A trigger on the standard object `User`                              |
| 383 | PMM           | `reads`       | `confirmed` | Apex, field         | A member variable of a class                                         |

[public-codebases.md](../research/phase-3/public-codebases.md) has the numbers of the check, how the sample was drawn,
the search for missed names and what none of them shows. F4 matters more than its 20 references suggest: no person
has read one yet. The first reader of all 400 was me, and the second, of 40 of them, an AI reviewer of the same kind.

## G. The test org

Outcome 7. The workflow "Live org" logs in to the test org with the secrets you stored. Its log is public. You start
its runs. The runs of this phase are 31 (deploy and read), 32 (read, with the descriptions of the objects), 34, 36
and 37 (read). The last is [run 37](https://github.com/taouani/sf-orglens/actions/runs/46697614906), of 1 December
2026, on `main` with work package 8.

| #   | Do                                                                                                                                  | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1  | Open the log of run 31, the step that deploys the project                                                                           | Salesforce accepted the deploy of all 148 components at the first attempt. Every class compiled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| G2  | Open the log of run 37, the step that reads the org, the lines of the cross-check near its end                                      | `Rows: 545, read with 26 requests. No answer shows that a row is missing.` Then `Rows compared: 331, which are 330 pairs of components. The analysis has 319 of them, has 6 as a reference to a part of the object Salesforce names, does not read 3 that an expression of a Visualforce page or an Aura component names, and missed 2.` The step fails, on purpose: a missed pair is an error.                                                                                                                                                                                                                                                                                                                          |
| G3  | In the same step, the lines below `missed 2`                                                                                        | `2 pairs have a component that is not of the fixture project`, `ApexClass to CustomObject (2)`, then two lines that start `ApexClass of the org itself, whose file has 61 lines` and `… 97 lines`. The end that is not of the project is the object, a standard object that the snapshot does not hold. The classes are of the project. The log describes each by its form only: the lines of its file, its members, and that the name of the object stands once in the file as a word of its own, not in quotes, not before a dot and not after `FROM`. Runs 34 and 36 show the same 2 pairs by the types of their ends only, ApexClass to CustomObject: the description by form came with pull request 131, in run 37. |
| G4  | In the same step, the lines that start with `- not read` and `- only OrgLens`                                                       | The 3 pairs that are not read are from the page `InvoiceList` and the Aura component `invoicePanel`, to two fields and an object their expressions name. 4 references of the analysis have no row: 2 of the fixture project, a field through the token of another class and an object that stands only as the type of a `when`, and 2 of email templates of the org, which are not named.                                                                                                                                                                                                                                                                                                                                |
| G5  | Search the whole log for the address of the org, its id, the user name and a name of a component that is not of the fixture project | None is there. You are the only one who knows the first three, so only you can do this check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

**The 2 missed pairs.** As I read the log, they are from `InvoiceTriggerHandler` and `ParserTorture`, two classes of the
fixture project, to `AggregateResult`, which each names once as the type of the rows of a query with an aggregate
function. The analysis gives nothing for it on purpose, and Salesforce reports it as an object. I first read the log as
naming two classes of the org outside the project, and asked you to look them up: you did on 1 December 2026, and all
four classes of the org outside the project are of the installed package. Work package 1 of the Phase 4 plan, which you
approved on 1 December 2026, counts such a pair apart. Until then, the analysis of a snapshot of the test org has the
error `REFERENCE_MISSED`. The snapshot ends with the exit code `5` anyway, because it is partial for the six components
outside the project that do not come back. [real-org.md](../research/phase-3/real-org.md) holds the numbers of every run
of the phase.

## H. An org you know

Outcome 7. **This is the check that has not been done.** The engine read the test org through a tool of the tests,
and the test org holds 32 classes, 28 of them of the fixture project. No impact question of this phase was asked
about a snapshot of an org. An org you know shows what neither can: whether the answers hold for fields, classes and
methods whose Apex you know, on code that neither of us wrote, how long a snapshot with much Apex takes, and whether
the cross-check misses a pair.

**If the org is a client's, the client's permission comes first.** The snapshot stores the metadata files of the org
in `.orglens/orglens.db` on your machine and nowhere else. OrgLens reads metadata only and writes nothing to the
org. For the cross-check it asks three objects of the Tooling API: `MetadataComponentDependency`, `FlowDefinition` and
`Flow`. New in this phase, it asks the REST API of the org for the description of each object the snapshot holds a
file of: the fields, their types, what a lookup points at and the child relationships, and no value of a record. Work
in a new folder outside any repository, and delete the folder afterwards if the org is not yours to keep a copy of.

Use the build of this plan, or the version you install in part I: both are the same code. A workspace that an earlier
version made is migrated by the first command that writes to it, and then an earlier version refuses it: start in a
new folder.

You need a login of the Salesforce CLI for the org (`sf org login web --alias my-org`). Then, in a new folder, with
the alias of your login in place of `my-org`:

```sh
orglens init
orglens source add prod --kind org
orglens source link prod my-org
orglens source check prod
```

| #   | Do                                                                                                                                           | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Note the time, then `orglens snapshot prod`                                                                                                  | Lines of progress on the error stream: the retrieves, the rows of the Dependency API, the versions of flows, and the descriptions of the objects. Then the table per type, with `ApexClass` and `ApexTrigger` analysed with their members, and `ApexPage`, `AuraDefinitionBundle` and `LightningComponentBundle` analysed in part, the issues, the analysis with its table of origins and the line of the names in texts, and the cross-check.                                                      |
| H2  | Read the issues of H1                                                                                                                        | `APEX_NO_CODE`, a warning, for each class or trigger of a managed package whose code the org hides. `DESCRIPTIONS_PARTIAL`, a warning, where the org did not describe some objects: the test org did not know 47 of 397. `APEX_MALFORMED` is an error: for each one, what is at the line and column it names? A class that compiles in your org and that the parser cannot read is a finding. `FIELD_NOT_DESCRIBED`, `RELATIONSHIP_GUESSED` and `PATH_NOT_FOLLOWED` are warnings: how many of each? |
| H3  | `orglens coverage prod`, the lines that start with `Cross-check:`, before the line `Descriptions:`                                           | A line `N rows were compared. They are N pairs of components: the analysis has N of them, has N as a reference to a part of the object Salesforce names, missed N, and does not read N.` The last part is there only where a pair is not read. **Missed should be 0.** A missed pair is listed with both components, and is an error of the analysis I have to correct. If one is from a class to a standard object, it may be the cause of the 2 pairs of the test org (part G).                   |
| H4  | Pick five fields whose uses in Apex you know. For each: `orglens impact <Object.Field__c>`                                                   | Every class and trigger you know of that reads or writes the field is in the answer, with the method that does it, the line, and what calls the method. Flows, rules and the other types of Phases 1 and 2 are there as before. Tests are marked. Nothing is in it that does not name the field. A name only in a text you know the code builds is there as `probable` or `possible`, or a warning says that a text was not known.                                                                  |
| H5  | Pick a class you know. `orglens impact <Its_Name>`, then `orglens impact <Its_Name>.<method>`, then the same with `--outgoing`               | The first names what refers to the class or to any of its members, the second what calls the method, with all its overloads. With `--outgoing`, what the method reads, writes and calls. **Is the answer about the class readable?** In NPSP the answers about classes had a median of 27 results and up to 4,551. The plan promised a limit and a mark of what comes only through calls. Neither is built (open with you, in the report).                                                          |
| H6  | Pick a trigger you know: `orglens impact <Its_Name> --outgoing`                                                                              | Its object with its events, the handler it runs, and through the handler what the trigger reaches.                                                                                                                                                                                                                                                                                                                                                                                                  |
| H7  | Only if the org has managed packages with Apex: `orglens coverage prod`, and an answer about a field of yours that a class of a package uses | The classes of packages count in the column `OF PACKAGES`, and those whose code is hidden have `APEX_NO_CODE`. A call of yours into such a class refers to the class with the method by name. The answer about the field says how many components of packages are left out, and `--packages` keeps them.                                                                                                                                                                                            |
| H8  | Pick a Lightning web component and a Visualforce page you know: `orglens impact <Its_Name> --outgoing`                                       | The component names the Apex methods, fields and labels it imports and the components it holds. The page names its controller, its extensions or its standard controller, and nothing else: its merge fields are not read in this version.                                                                                                                                                                                                                                                          |

**Three numbers I ask for, if you are free to tell them:** how long the first snapshot took (H1), how many classes and
triggers the org has (the table of H1), and the number of the line `missed` of H3. If the org is a client's, they stay
with you unless the client agrees. They are not written into the repository either way.

**What these outputs hold, and where they must not go.** The outputs of H1 to H8 hold names of components of the org.
The repository is public and its data rules allow none of this in an issue, a pull request or a commit. If the org is
a client's, it does not belong in a chat either. To report a finding, give the number of the step, the error or issue
code, the metadata type, the kind of the reference, and the counts. For a missed or a wrong reference in Apex, the
shape of the code with the names replaced is enough for me to build a case of it in the fixture project.

## I. The pre-release

Version `0.1.0-next.3` was published on 1 December 2026, on your word, by the workflow "Pre-release" and with your
approval (records 0050 and 0053).

| #   | Do                                                                                                                                        | Expect                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | Open the [releases](https://github.com/taouani/sf-orglens/releases) of the repository                                                     | `OrgLens 0.1.0-next.3 (pre-release)` above the three earlier ones, marked as a pre-release, with three files: two `.tgz` and `SHA256SUMS`.                                   |
| I2  | In a terminal without the shell function of this plan, where `0.1.0-next.2` is installed: `npm update --global`, then `orglens --version` | `sf-orglens/0.1.0-next.3 engine/0.1.0-next.3`. Without an earlier install: `npm install --global sf-orglens@0.1.0-next.3`.                                                   |
| I3  | `orglens doctor` in any folder that is no workspace                                                                                       | The checks `node`, `sqlite` and `git` are `ok`. The check `workspace` is `skipped`. The last line is `OrgLens can run here.`                                                 |
| I4  | `orglens --help`                                                                                                                          | The note at the end names Apex classes and triggers and named credentials among the types analysed, and Lightning web components, Aura components and pages as read in part. |

I2 updates every global package of your machine. To leave it out, use the install line of the release notes.
**Do not run `npx orglens`.** The name `orglens` is the command, not a package of this project, and npx fetches
whatever package has that name.

## What this plan cannot show

- That the answers are right on an org with much Apex. Part H shows it for the fields, classes and methods you pick.
- That nothing is missed where Salesforce confirms nothing: standard fields, names in texts, calls, and the types
  the Dependency API does not report from Apex. For those the answer key, the public codebases and your own knowledge
  of an org are the only measure.
- What the describe helpers of a codebase hide. NPSP and EDA keep the global describe in a static variable and hand
  names to their own methods. The analysis misses such names without a warning, at 91 places of NPSP and 46 of EDA at
  least ([public-codebases.md](../research/phase-3/public-codebases.md)).
- How long a snapshot of an org of 100,000 components takes, and how much memory a source of more than 1.6 million
  lines of Apex needs.
- The merge fields of a page, the expressions of an Aura component, the fields a Lightning web component names
  outside its imports, permissions, layouts, Lightning pages and reports. They are not read.
- A sandbox, an org with a namespace of its own, and an edition other than the ones you run it on.
- Windows and macOS by hand. CI runs the tests there, and I ran nothing there myself.

## What I ask you to decide

1. Whether the phase is accepted, after this plan.
2. Whether `0.1.0-next.3` is published. Done: you said so on 1 December 2026, and it is published.
3. Who reads part E and F4: a colleague of yours with Apex, or you (Q5).
4. The 2 pairs the analysis misses on the test org (part G). Done: you looked in Setup on 1 December 2026, and the
   pairs are read now as pairs of two classes of the project to `AggregateResult`.
5. The four questions the report leaves open with you: the made-up source of 1.6 million lines above both limits of pass
   mark 6, the long answers about classes, the describe helpers, and how the 100,000 components of your performance
   targets are counted (record 0037), asked on 15 November 2026. The first three are answered with the Phase 4 plan
   on 1 December 2026 (Q8), the first of them in part.
6. The draft of the Phase 4 plan and its questions. Done: you approved it on 1 December 2026.
