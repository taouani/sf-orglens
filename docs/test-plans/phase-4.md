# Test plan for Phase 4

This is the list of checks the maintainer can run by hand to verify what Phase 4 built. It follows the nine outcomes
of the [Phase 4 plan](../plans/phase-4.md#1-outcome). The [phase report](../reports/phase-4.md) says what was built
and measured.

The plan is written by the AI assistant that built the phase, addressed to the maintainer. "I" is the assistant and
"you" is the maintainer.

- Parts A to F need no org, and no network after the install but for step A3, which opens a page of GitHub. They
  take about 45 minutes. Each answer of parts C to F is held against a golden file of the repository, which a test of
  the command line compares with what the command prints, so the check is a line that says `same`.
- **Part G is the reading of ten entries of answer key v4 by a person.** With Q9 of the plan you chose that a colleague
  with Apex and administration reads them, or you if there is nobody. It is written so that either can follow it.
  About 40 minutes.
- Part H downloads eight public codebases, about 250 MB on disk, and repeats the checks of work package 9.
- Part I reads the logs of the runs against the test org, runs 38 to 46.
- **Parts J and K are the main parts, and only you can do them:** a snapshot, `orglens access`, `--change delete`,
  `orglens compare` and a refresh on an org you know (J), and `orglens impact --base --head` and the workflow of
  [docs/ci.md](../ci.md) on a pull request of yours (K). No command of Phases 2 to 4 has run against an org of yours
  that I know of.
- Part L installs `0.1.0-next.4` from npm, where it is published since 4 December 2026.

Every expected output of parts B to F was produced on Linux x64 with Node.js 24.22.3 on 3 December 2026, as the root
user, with the code of the commit named below. Times, sizes and the ids of commits on your machine will differ.
Numbers of components, files and references must not.

At the end there is a list of what this plan cannot show, and what I ask you to decide.

## Before you start

You need Git, Node.js 24.15 or newer and pnpm 12.

```sh
git clone https://github.com/taouani/sf-orglens.git
cd sf-orglens
git checkout v0.1.0-next.4
pnpm install
pnpm run build
```

Expected: `pnpm install` ends without an error and runs no install script of a dependency. `pnpm run build` prints
`$ tsc -b` and nothing else.

The third line takes the repository to the tag of the pre-release `0.1.0-next.4`: the code of Phase 4 with the version
number of the pre-release, and this plan with its patch files as they were at the close of the phase. The workflow
"Pre-release" made the tag when it published the version on 4 December 2026. In a clone you made earlier, run
`git fetch origin --tags` first. Git says that the clone is in "detached HEAD" state, which is expected.

The steps below write `orglens` for the command line of the build, and `check` for a line that holds an answer against
its golden file. Make both work with the lines for your shell, in the root of the clone:

In bash, zsh or Git Bash:

```sh
ORGLENS_REPO="$(pwd)"
orglens() { node "$ORGLENS_REPO/packages/cli/dist/bin.js" "$@"; }
check() { if diff <(orglens "${@:2}") "$ORGLENS_REPO/packages/cli/test/golden/$1" > /dev/null; then echo "same     $1"; else echo "differs  $1"; fi; }
```

In PowerShell:

```powershell
$orglensRepo = (Get-Location).ProviderPath
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function orglens { node "$orglensRepo\packages\cli\dist\bin.js" @args }
function check($file) { if (Compare-Object (orglens @args) (Get-Content -Encoding UTF8 "$orglensRepo\packages\cli\test\golden\$file")) { "differs  $file" } else { "same     $file" } }
```

The lines hold for the terminal window they were run in. `orglens --version` prints
`sf-orglens/0.1.0-next.4 engine/0.1.0-next.4`, then your Node.js version and system. `check access-amount.txt access
Invoice__c.Amount__c` runs `orglens access Invoice__c.Amount__c` and says `same` where it prints exactly the file
`access-amount.txt` of `packages/cli/test/golden/`. The second line for PowerShell makes it read what the command
prints as UTF-8, as the golden files are written: two of them hold `…` and `↳`. `Compare-Object` compares the lines
without their order, so it is a weaker check than `diff`.

I ran the lines for bash, in bash on Linux. I have no Windows machine, so the lines for PowerShell were not run by
me. The folders `orglens-phase4` and `orglens-phase4-pr` in your home folder must not exist yet.

## A. The repository and its checks

| #   | Do                                                         | Expect                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | `pnpm run check`                                           | It ends with a table of coverage and the exit code `0`. Of 3,879 tests, 3,758 pass and 121 are skipped where I ran it, as the root user, without the public codebases. With them (part H): 3,859 and 20. As another user or on another system the split differs. No test fails. About fifteen minutes. |
| A2  | `pnpm run check:adr`                                       | `134 decision records checked: 27 plan decisions covered once each.`                                                                                                                                                                                                                                   |
| A3  | Open the page **Actions** of the repository, workflow `CI` | The latest run on `main` is green, with jobs for Linux, macOS and Windows on Node.js 24 and 26. A job on macOS was cancelled several times in this phase for want of a runner, and run again.                                                                                                          |
| A4  | Open `docs/adr/README.md`                                  | Records 0103 to 0134 are of this phase. None of them is superseded. 0103 to 0109 hold your answers to the plan, and 0134 your choice of the start-up budget. Each of the others lists the choices of its author that are yours to strike.                                                              |

## B. A snapshot reads the permissions

Outcome 4. Work on a copy of the fixture project, outside the clone, which is a Git repository of its own. The
workspace is the folder around it.

In bash, zsh or Git Bash:

```sh
mkdir ~/orglens-phase4
cp -r "$ORGLENS_REPO/fixtures/billing-sfdx" ~/orglens-phase4/project
cd ~/orglens-phase4
```

In PowerShell:

```powershell
New-Item -ItemType Directory "$HOME\orglens-phase4" | Out-Null
Copy-Item -Recurse "$orglensRepo\fixtures\billing-sfdx" "$HOME\orglens-phase4\project"
cd "$HOME\orglens-phase4"
```

Then, in either shell:

```sh
git -C project init -q
git -C project config core.autocrlf false
git -C project add -A
git -C project commit -q -m "The fixture project"
orglens init
orglens source add fixture --kind git --repo project
```

The second line keeps Git on Windows from changing the line ends of the files, whose lines and columns the answers
name. If Git asks who you are, it has no name and address of yours yet: `git config --global user.name` and
`user.email` give it one.

| #   | Do                         | Expect                                                                                                                                                                                                                                            |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `orglens snapshot fixture` | `Snapshot #1 of "fixture" is complete: 157 components in 188 files (157 KiB), commit <the first ten characters of the commit>.` and the output below. The exit code is `0`.                                                                       |
| B2  | `orglens coverage fixture` | The same, with the time the snapshot was taken in the first line.                                                                                                                                                                                 |
| B3  | `orglens status`           | The database is at `schema version 18`. The line of `fixture` ends with `by engine 0.1.0-next.4` in the column `ANALYSED`.                                                                                                                        |
| B4  | `orglens analyse fixture`  | `Snapshot #1 of "fixture" was analysed from the files it holds. It is complete: 157 components in 188 files (157 KiB), commit <the same>.` and the same tables. The source is not read: the command also works with the folder `project` renamed. |

The output of B1, below its first line:

```
TYPE                             LISTED  RETRIEVED  ANALYSED
ApexClass                        30      30         181
ApexPage                         2       2          2
ApexTrigger                      2       2          5
AuraDefinitionBundle             1       1          1
CustomApplication                1       1          0
CustomField                      59      59         59
CustomLabel                      1       1          0
CustomLabels (holds the labels)  1       1          0
CustomMetadata                   5       5          5
CustomObject                     6       6          6
CustomPermission                 1       1          0
CustomTab                        1       1          0
EmailFolder                      1       1          0
EmailTemplate                    1       1          1
ExternalCredential               1       1          0
FieldSet                         1       1          1
Flow                             7       7          64
GlobalValueSet                   1       1          0
LightningComponentBundle         2       2          2
MutingPermissionSet              1       1          1
NamedCredential                  1       1          1
PermissionSet                    2       2          2
PermissionSetGroup               1       1          1
Profile                          1       1          1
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

Analysed by engine 0.1.0-next.4: 370 components, 967 references.

ORIGIN             COMPONENTS  REFERENCES  NOT RESOLVED  PATHS NOT FOLLOWED  FILES NOT READ
parser:xml         105         151         0             0                   0
parser:formula     47          114         0             0                   0
parser:flow        64          113         0             1                   0
parser:apex        186         562         0             8                   0
parser:javascript  3           11          0             0                   0
parser:markup      5           16          0             0                   0
Names in texts of parser:apex: 16 written as one literal, 5 held by metadata, 26 in a text the code builds. Where a part of a text is not known: 7 possible references, 7 paths not followed.

SEVERITY  CODE               COUNT  THE FIRST
warning   PATH_NOT_FOLLOWED  9      force-app/main/default/classes/DynamicAccess.cls, line 10: nothing says which object "Risk_Score__c" is a field of, so it was not followed.
```

The profile, the two permission sets, the group and the muting permission set are analysed (outcome 4): `parser:xml`
has 5 components and 40 references more than in Phase 3, the 37 grants of the four files and the 3 sets the group
holds. The tab and the application are listed and not analysed: they are outside the logic tier, and are named by the
grants. `ANALYSED` of `ApexClass` is 181 where 30 are listed: the 30 classes and their 151 members. The two classes
new in this phase, `InvoiceAccess` and `InvoiceArchive`, hold the kinds of sharing and the checks of access. The 9
warnings are those of Phase 3. The line `COMMIT_UNKNOWN` of Phase 3 is gone: the project is a Git repository now.

## C. Who is given access

Outcome 5. Continue in the same folder. Each line runs a command and holds what it prints against its golden file.

```sh
check access-amount.txt access Invoice__c.Amount__c
check access-object.txt access Invoice__c
check access-rate.txt access Tax_Code__c.Rate__c
check access-class.txt access InvoiceController
```

Expected: four lines that start with `same`. Then run each command alone and read what it says:

| #   | Do                                     | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | `orglens access Invoice__c.Amount__c`  | `1 profile and 2 permission sets grant it`: `Billing_Clerk` and `Invoice_Manager` read and edit, `Invoice_Viewer` reads. The group `Billing_Team` holds both sets and mutes nothing of the field. No profile or set holds `ViewAllData` or `ModifyAllData`. `Apex reads or writes it at 25 places, in 21 members`, each with the keyword of sharing of its class, the version of its API, and in the column `RUNS` how the statement runs where the code says so: `user (security-enforced at 7:59)` in `InvoiceAccess.enforced()`, `system (system-mode at 16:102)` in `InvoiceArchive.archive`. |
| C2  | `orglens access Invoice__c`            | `The name also fits CustomTab:invoice__c, Workflow:invoice__c. The answer is about the object.` The same three grant it, `Invoice_Manager` with `create, read, edit, delete, view-all, modify-all`. The muting permission set `Invoice_No_Create` takes `create` away from `Invoice_Manager` in the group. `Apex reads or writes it at 55 places, in 45 members`, among them `checked (check at 24:44)` where the code asks `isAccessible()` before the query.                                                                                                                                    |
| C3  | `orglens access Tax_Code__c.Rate__c`   | `No profile and no permission set grants it.` Then `Invoice_Viewer` under the profiles and sets that hold `view-all-fields of the object`: OrgLens names it and decides nothing of it.                                                                                                                                                                                                                                                                                                                                                                                                            |
| C4  | `orglens access InvoiceController`     | `The answer is complete`. `Billing_Clerk` and `Invoice_Manager` give access to the class, and the group holds the set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| C5  | `orglens access Invoice_Review_Screen` | `1 permission set grants it`: `Invoice_Manager`, at line 55 of its file. The answer is complete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| C6  | `orglens access InvoiceController.pay` | On the error stream: `error: Access is given to a whole class, not to ApexClass:invoicecontroller#method:pay(id).` and `hint: Ask about ApexClass:invoicecontroller.` The exit code is `2` (`echo $?`, in PowerShell `$LASTEXITCODE`). With `--json`, the code of the error is `ACCESS_NOT_GRANTED`.                                                                                                                                                                                                                                                                                              |
| C7  | `orglens access InvoiceTrigger`        | `error: No profile or permission set grants a component of the type ApexTrigger, such as ApexTrigger:invoicetrigger.` The exit code is `2`.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Every answer says that no user is named, and that it is about permissions, not about which records a user sees.

## D. What breaks

Outcomes 3 and 7. Continue in the same folder.

```sh
check impact-amount.txt impact Invoice__c.Amount__c
check impact-amount-delete.txt impact Invoice__c.Amount__c --change delete
check impact-due-date-text.txt impact Invoice__c.Due_Date__c --change type:Text
check impact-amount-limit.txt impact Invoice__c.Amount__c --limit 10
check impact-paid-date-no-calls.txt impact Invoice__c.Paid_Date__c --no-calls
check impact-paid-date-limit-no-calls.txt impact Invoice__c.Paid_Date__c --limit 20 --no-calls
check impact-pay-outgoing-no-calls.txt impact InvoiceController.pay --outgoing --no-calls
```

Expected: seven lines that start with `same`.

| #   | Do                                                           | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | `orglens impact Invoice__c.Amount__c`                        | `98 components refer to it, 72 of them directly`, where Phase 3 had 89. The profile and the two permission sets that grant it are among them, and the group behind the sets.                                                                                                                                                                                                                                                                              |
| D2  | `orglens impact Invoice__c.Amount__c --change delete`        | `Each component is judged on the delete.` Then `Salesforce refuses the delete because of 61 of them. 7 break, 28 still work, and of 2 no rule says what the delete does.` The column `VERDICT` comes first, the results are listed by verdict, and a table `Why:` below them gives a line for each verdict and reason, with the number of results. Apex that names the field is `refused`, Apex that names it only in a text `breaks`, a grant `reached`. |
| D3  | `orglens impact Invoice__c.Due_Date__c --change type:Text`   | `Each component is judged on the change of its type from Date to Text.` and `Salesforce refuses the change of its type from Date to Text because of 18 of them. 4 break and 24 still work.`                                                                                                                                                                                                                                                               |
| D4  | The command of D2 with `--fail-on refused`                   | The same answer, with the line `--fail-on refused: 61 results have the verdict refused, so the command ends with 3.` as its seventh line. The exit code is `3`.                                                                                                                                                                                                                                                                                           |
| D5  | `orglens impact Invoice__c.Amount__c --change type:Currency` | `error: The field CustomField:invoice__c.amount__c is of the type Currency already.` and a hint. The exit code is `2`, and the code of the error `CHANGE_INVALID`.                                                                                                                                                                                                                                                                                        |
| D6  | `orglens impact Invoice__c.Amount__c --limit 10`             | 11 results by depth and key, and the line `That is 1 more than --limit 10`: a class is listed with the member whose reference it holds. A line says that the answer leaves out 87 of the 98 components it found. The answer is not complete for that.                                                                                                                                                                                                     |
| D7  | `orglens impact Invoice__c.Paid_Date__c --no-calls`          | The results that only a call leads to are left out of the text, and a line says how many. With `--json` they are all there, each with `"viaCalls":true`.                                                                                                                                                                                                                                                                                                  |

A verdict is the reading of the documentation of Salesforce by the rules of `engines/rules.ts`, held against what the
test org said of 33 validations (part I). `breaks` and `reached` are not shown by any org: a validation that is not
made cannot tell them apart.

## E. What differs

Outcome 1. Continue in the same folder. Each step changes the project with a patch file of this plan, which Git
applies, and takes a new snapshot. A patch is a list of changes to files, readable as text: open it to see what it
changes.

| #   | Do                                                                                                                                      | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1  | Apply [compare.patch](phase-4/compare.patch) as below, then `orglens snapshot fixture`                                                  | `Snapshot #2 of "fixture" is complete: 157 components in 188 files (157 KiB).` and among the issues `info WORKING_TREE_MODIFIED The snapshot names no commit: 4 files differ from the commit that is checked out, or are on one side only.` The patch gives the field `Amount__c` a new label and two elements, of which Salesforce writes `trackTrending` where a file gives nothing, makes a query of `InvoiceService` read `Late_Fee__c` where it read `Amount__c`, deletes the field `Unused_Field__c` and adds a field `Discount__c`. |
| E2  | `check compare-fixture-changed.txt compare fixture@1 fixture`                                                                           | `same`. Then the command alone: `2 changed, 1 added, 1 removed, 156 the same.` The field `Amount__c` is changed by its label and its help text, and `1 difference that the table of defaults explains` is listed below them. With `--json`, that difference names `trackTrending`. The class is changed only through its method `openInvoices`, and the reference to `Amount__c` is only in snapshot #1. The exit code is `0`, whether or not the two differ.                                                                              |
| E3  | Apply [access.patch](phase-4/access.patch) as below, then `orglens snapshot fixture`, then `orglens compare fixture@2 fixture --access` | Snapshot #3 is complete. The comparison is the file `compare-access.txt` with `#2` and `#3` where the file has `#1` and `#2`, which the lines below check. Below the components: `Billing_Clerk` loses `edit` of `Amount__c` and gains `ViewAllData`, `Invoice_Viewer` gains `read` of `Due_Date__c`, `Invoice_No_Create` takes `delete` of `Invoice__c` away as well, and the group `Billing_Team` no longer holds `Invoice_Viewer`. No user is named.                                                                                    |
| E4  | `orglens compare fixture@1 fixture@1`                                                                                                   | `0 changed, 0 added, 0 removed, 159 the same.` A snapshot held against itself differs in nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                          |

To apply the patches, in bash:

```sh
git -C project apply "$ORGLENS_REPO/docs/test-plans/phase-4/compare.patch"
git -C project apply "$ORGLENS_REPO/docs/test-plans/phase-4/access.patch"
```

In PowerShell:

```powershell
git -C project apply "$orglensRepo\docs\test-plans\phase-4\compare.patch"
git -C project apply "$orglensRepo\docs\test-plans\phase-4\access.patch"
```

Git prints nothing where a patch applies. Run the first line for E1 and the second for E3. The check of E3, in bash:

```sh
diff <(orglens compare fixture@2 fixture --access | sed -e 's/#2/#1/g' -e 's/#3/#2/g') "$ORGLENS_REPO/packages/cli/test/golden/compare-access.txt" && echo same
```

In PowerShell:

```powershell
$shown = (orglens compare fixture@2 fixture --access) -replace '#2', '#1' -replace '#3', '#2'
if (-not (Compare-Object $shown (Get-Content -Encoding UTF8 "$orglensRepo\packages\cli\test\golden\compare-access.txt"))) { 'same' }
```

The folder can be deleted after this part.

## F. What a change set affects

Outcome 2. A second workspace, so that the numbers of its snapshots are those of the golden files: the fixture project
as a Git repository with two commits. The second makes a discount of `InvoicePricing` larger and deletes the fields
`Paid_Date__c` and `Unused_Field__c` ([change-set.patch](phase-4/change-set.patch)).

In bash:

```sh
mkdir ~/orglens-phase4-pr
cp -r "$ORGLENS_REPO/fixtures/billing-sfdx" ~/orglens-phase4-pr/project
cd ~/orglens-phase4-pr
git -C project init -q
git -C project config core.autocrlf false
git -C project add -A
git -C project commit -q -m "The fixture project"
git -C project apply "$ORGLENS_REPO/docs/test-plans/phase-4/change-set.patch"
git -C project add -A
git -C project commit -q -m "A larger discount, and two fields less"
orglens init
orglens source add project --kind git --repo project
```

In PowerShell:

```powershell
New-Item -ItemType Directory "$HOME\orglens-phase4-pr" | Out-Null
Copy-Item -Recurse "$orglensRepo\fixtures\billing-sfdx" "$HOME\orglens-phase4-pr\project"
cd "$HOME\orglens-phase4-pr"
git -C project init -q
git -C project config core.autocrlf false
git -C project add -A
git -C project commit -q -m "The fixture project"
git -C project apply "$orglensRepo\docs\test-plans\phase-4\change-set.patch"
git -C project add -A
git -C project commit -q -m "A larger discount, and two fields less"
orglens init
orglens source add project --kind git --repo project
```

| #   | Do                                                                                | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | `orglens impact --base HEAD~1 --head HEAD > changes.txt`, then read `changes.txt` | The golden file `impact-changes.txt`, with the ids of your two commits where it has `<base>` and `<head>`, which the lines below check. `3 changes are asked about, and 34 components refer to them.` The method `discount(Account)` is asked in the second commit, and 5 components refer to it. The two fields are asked in the first commit and judged on their delete: `Paid_Date__c` has `12 refused, 4 breaks, 13 reached`, and nothing refers to `Unused_Field__c`. The set `Invoice_Manager` loses `read, edit` of `Paid_Date__c`. The exit code is `0`. |
| F2  | The command of F1 with `--markdown impact.md`                                     | The same text, and the file `impact.md`: a comment for a pull request, with a table of the changes, the access gained and lost, and an answer per change that opens on a click. It is the golden file `impact-changes.md` with your ids and `0.1.0-next.4` where it has `<version>`. Paste it into a comment of any pull request on GitHub, without posting it, and look at the preview.                                                                                                                                                                         |
| F3  | The command of F1 with `--fail-on refused`                                        | The line `--fail-on refused: 12 results have the verdict refused, so the command ends with 3.` as the seventh line. The exit code is `3`. With `--fail-on unknown`: `16 results have the verdict refused, breaks or unknown`.                                                                                                                                                                                                                                                                                                                                    |
| F4  | `orglens snapshot project --ref HEAD~1`                                           | A snapshot of the first commit, like any other: `is complete: 157 components in 188 files (157 KiB), commit <the first ten characters of the first commit>.`                                                                                                                                                                                                                                                                                                                                                                                                     |
| F5  | `orglens impact --base HEAD~1 --head HEAD --json`                                 | One line of JSON that starts with `{"schemaVersion":1,"command":"impact","ok":true,` and holds `"counts":{"added":0,"removed":2,"changed":1,"parts":1,"asked":3,"results":34,"verdicts":{"refused":12,"breaks":4,"unknown":0,"reached":13}}`.                                                                                                                                                                                                                                                                                                                    |

Each run of the command takes a snapshot of each commit, unless the latest snapshot of the source holds it as it is,
as F5 finds the snapshot of F4 (decision record 0215). So the numbers of the snapshots grow: only the first run of F1
names snapshots #1 and #2, as the golden file does. The check of F1, in bash:

```sh
base=$(git -C project rev-parse HEAD~1); head=$(git -C project rev-parse HEAD)
diff <(sed -e "s/$base/<base>/g" -e "s/$head/<head>/g" -e "s/${base:0:10}/<base>/g" -e "s/${head:0:10}/<head>/g" changes.txt) "$ORGLENS_REPO/packages/cli/test/golden/impact-changes.txt" && echo same
```

In PowerShell:

```powershell
$base = git -C project rev-parse HEAD~1; $head = git -C project rev-parse HEAD
$shown = (Get-Content -Encoding UTF8 changes.txt) -replace $base, '<base>' -replace $head, '<head>' -replace $base.Substring(0, 10), '<base>' -replace $head.Substring(0, 10), '<head>'
if (-not (Compare-Object $shown (Get-Content -Encoding UTF8 "$orglensRepo\packages\cli\test\golden\impact-changes.txt"))) { 'same' }
```

In PowerShell, `>` writes a file in UTF-16 in Windows PowerShell 5.1 and in UTF-8 in PowerShell 7: run the second
version, or replace `> changes.txt` with `| Out-File -Encoding utf8 changes.txt`. The folder can be deleted after this
part.

## G. The answer key, read by a person

Outcomes 4, 5 and 3, and the first half of the reading of Q9. I wrote the fixture project, the key and the readers, so
a blind spot of mine is in all three. The reading of a person is the one check of the key that is not mine. No person
has read an entry of key v4 yet. Run this part in the root of the clone.

| #   | Do                                                                                                                                                                                                                                     | Expect                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Read [fixtures/README.md](../../fixtures/README.md), the sections "The answer key", "What is keyed in the files of Phase 4" and "What is keyed in the history"                                                                         | They say what a grant is keyed with, what each value of `access` means, which entries give nothing, what `sharing` and `modes` hold, and what each verdict of the history means and by which rule.                                                                                                                                                                                     |
| G2  | For each of the components 1 to 7 of the table below, open its file, and find in `fixtures/expected/answer-key.v4.yaml` the block `from: <key>` under `references:`, the lines of its file under `negatives:`, `sharing:` and `modes:` | For 1 to 4: every element of the file that gives access has a grant with the right line, word, target and `access`, and every element that gives nothing has a negative. For 5 to 7: each class has its keyword, and each query and DML statement that runs as the user or after a check is in `modes` with the right `how` and `mark`. Nothing is in the key that is not in the file. |
| G3  | For each of the commits 8 to 10, read its entry in `fixtures/history/history.yaml` and its entry `commit: <name>` under `changes:` of the key                                                                                          | `added`, `removed`, `changed` and `same` name exactly what the commit adds, deletes and changes, and `parts` the members and elements whose lines change. Each verdict follows from the rules of the README for the way the component names what the commit takes away, and you agree with the rule.                                                                                   |

The ten, in the folder `fixtures/billing-sfdx/force-app/main/default` but for the history:

| #   | Key or commit                                                                 | File                                                                                                                                  | What it has                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `PermissionSet:invoice_manager`                                               | `permissionsets/Invoice_Manager.permissionset-meta.xml`                                                                               | A grant of each kind: an application, classes, a custom metadata type, a custom permission, fields, a flow, objects, a page, a record type and a tab, and two entries that give nothing: the class `ParserTorture` and the field `Legacy_Code__c` |
| 2   | `PermissionSet:invoice_viewer`                                                | `permissionsets/Invoice_Viewer.permissionset-meta.xml`                                                                                | A standard field and a standard object, View All Fields of an object, a tab that is only available, and the custom permission `Approve_Large_Invoices`, which is not enabled and gives nothing                                                    |
| 3   | `Profile:billing_clerk`                                                       | `profiles/Billing_Clerk.profile-meta.xml`                                                                                             | The default record type and the default tab of a profile, and five user permissions, which grant no component                                                                                                                                     |
| 4   | `MutingPermissionSet:invoice_no_create` and `PermissionSetGroup:billing_team` | `mutingpermissionsets/Invoice_No_Create.mutingpermissionset-meta.xml`, `permissionsetgroups/Billing_Team.permissionsetgroup-meta.xml` | What a muting permission set takes away, and the sets a group holds                                                                                                                                                                               |
| 5   | `ApexClass:invoiceaccess`                                                     | `classes/InvoiceAccess.cls`                                                                                                           | `WITH SECURITY_ENFORCED`, `stripInaccessible` before a query and before an update, checks of access before a query and an insert, and two checks that do not count: of another object, and in another method                                      |
| 6   | `ApexClass:invoicearchive`                                                    | `classes/InvoiceArchive.cls`                                                                                                          | A class `without sharing` with two inner classes, one that declares no keyword, and a query `WITH SYSTEM_MODE`                                                                                                                                    |
| 7   | `ApexClass:invoicecontroller`                                                 | `classes/InvoiceController.cls`                                                                                                       | `WITH USER_MODE` and `update as user`                                                                                                                                                                                                             |
| 8   | commit `change`                                                               | `fixtures/history/history.yaml`                                                                                                       | A component of each type changed, and four touched without changing what they mean                                                                                                                                                                |
| 9   | commit `change-type`                                                          | `fixtures/history/history.yaml`                                                                                                       | The due date of an invoice made a text, and the verdict of each component that refers to it                                                                                                                                                       |
| 10  | commit `delete-code`                                                          | `fixtures/history/history.yaml`                                                                                                       | A class, a trigger, a page, a Lightning web component and a named credential deleted, and the verdict of each component that refers to them                                                                                                       |

Components 5 and 9 matter more than their place in the list suggests: a check of access is counted only where it is of
the object of the statement, in its member and before it, which is my reading of record 0108, and a change of type is
where the rules rest most on my reading of the documentation.

A name you find and the key lacks, or an entry or a verdict you do not agree with, is a finding. The key is not
changed to make a reader pass, so a finding changes the key first and the reader after it.

## H. The public codebases

Outcomes 2, 4 and 5, and pass mark 6. Run this part in the root of the clone: `cd "$ORGLENS_REPO"` in bash,
`cd $orglensRepo` in PowerShell.

| #   | Do                                                                     | Expect                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | `pnpm run corpora:fetch`                                               | Eight codebases are downloaded into `.corpora`, each at the commit `fixtures/corpora.toml` names. Apex Recipes and Nebula Logger come with the 20 commits before it. In a clone where an earlier phase fetched them, the script fetches the history of those two.                                                                                                                                           |
| H2  | `pnpm exec vitest run packages/engine/test/extraction-corpora.test.ts` | 57 tests: 50 pass and 7 are skipped. They hold, among the counts of the earlier phases, every profile, permission set, group and muting permission set of the whole repositories against a second reading of their files (71 of 72 files without an error), and the keywords of sharing and the words of checks of 2,074 class files against finding 6 of the plan: 1,120, 93, 143 and 135. About a minute. |
| H3  | `pnpm run corpora:history`                                             | A line for each of the 20 commits of the two codebases, with the files Git names in the package folders in groups, and at the end a summary in JSON for each codebase. Added up, apex-recipes has 404 files, 400 listed and 4 ignored, and nebula-logger 559, 501 listed, 3 explained, 47 ignored and 8 moved. No file is `unlisted` and none `extra`: no change is missed or made up. About two minutes.   |
| H4  | `pnpm run bench:compare`                                               | It times `orglens compare` on two synthetic orgs of about 100,000 components, which differ in 1 percent of their files, and on the same with every file of an object different. On my machine the first took 10.46 to 11.85 seconds, where pass mark 6 is 10, and the second 20.8 to 24.6. About six minutes, and about 420 MiB in the temporary folder. Your times are yours: I ask for no number here.    |

[public-permissions.md](../research/phase-4/public-permissions.md),
[public-sharing.md](../research/phase-4/public-sharing.md),
[public-history.md](../research/phase-4/public-history.md) and
[compare-benchmark.md](../research/phase-4/compare-benchmark.md) hold the numbers and how they were taken. The 72nd
file of H2 is a manifest that Outbound Funds keeps under the name of a profile, which the analysis refuses: whether that
leaves pass mark 5 met is a question for you below. In H3, 40 verdicts `refused` of 5 commits of nebula-logger are
wrong, as the report says: a result whose commit removes the member it calls is judged as if it still called it.

## I. The test org

Outcomes 1, 3, 4 and 6. The workflow "Live org" logs in to the test org with the secrets you stored. Its log is
public. You started its nine runs of this phase, 38 to 46. [real-org.md](../research/phase-4/real-org.md) holds the
numbers of every run.

| #   | Do                                                                                                                                              | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | Open the log of [run 38](https://github.com/taouani/sf-orglens/actions/runs/46811989396), the step that deploys the project                     | `The deploy of the fixture project ended as Succeeded after 53 seconds.` and `Components of the fixture project: 157. Salesforce counted 157, deployed 157 and found errors in 0.` and `Of the components Salesforce accepted, 9 are new in the org, 30 were changed, and 118 were as they are.`                                                                                                                                                                                                                                             |
| I2  | Open the log of [run 39](https://github.com/taouani/sf-orglens/actions/runs/46835011052), the steps "access", "dates" and "validate"            | Retrieve 1, the access components alone, and retrieve 2, `567 members of 12 types`, which `ended as Succeeded after 45.5 s`. The profile retrieved alone did not come back with its entries. `5 dates moved`, of the five components the step changed. Of the 33 validations, the list of what Salesforce refused, by the components it names.                                                                                                                                                                                               |
| I3  | Open the log of [run 45](https://github.com/taouani/sf-orglens/actions/runs/47197175374), the step "read"                                       | `The same: 110. The same but for defaults the table of the engine explains: 77. Different only by the user of the outbound message, which the tool of the tests changes on the way: 1.` for the files, and for the components `The same: 76. … 79. … 2.` and `Changed otherwise: 0. Not in the org: 0.` (pass mark 2). Then `Rows compared: 343, which are 342 pairs of components.`, with `gives nothing on purpose for 2 to a type of Apex that holds no metadata, and missed 0.`                                                          |
| I4  | Open the log of [run 46](https://github.com/taouani/sf-orglens/actions/runs/47218038139), the step "refresh"                                    | `The refresh took over 30 components (ApexClass 29, LightningComponentBundle 1). It took 217.1 s, the whole snapshot 198.1 s.` Each of the five changes `retrieved; its file holds the change, and is the same as the whole snapshot.` `Analysis: of the refresh 5315 components and 32439 references, of the whole snapshot 5315 components and 32439 references.` A warning names 1 path outside the fixture project that the org handed out otherwise in the first and the whole snapshot, of a component of the type `CleanDataService`. |
| I5  | Search the whole log of each run for the address of the org, its id, the user name and a name of a component that is not of the fixture project | None is there. You are the only one who knows the first three, so only you can do this check.                                                                                                                                                                                                                                                                                                                                                                                                                                                |

**Pass mark 4.** The step of run 46 ends with a warning and not an error: the org changed a component outside the
project between the first and the whole snapshot of the run, so the run does not show the mark for that one. I read
the mark as met, since the refresh and the whole snapshot hold the same of everything the org did not change. Run 45
missed it for 4 components whose chunks differed, which pull request 179 corrected. Whether you read it the same way is
a question below.

## J. An org you know

Outcomes 1, 3, 4, 5 and 6. **This is the check that has not been done.** The engine read the test org through tools of
the tests, and the test org holds the fixture project and little else. An org you know shows what it cannot: whether
the grants and the verdicts hold for components whose permissions and Apex you know, how long the retrieve of the
access components takes on an org of size, and whether a refresh is faster there.

**If the org is a client's, the client's permission comes first.** The snapshot stores the metadata files of the org
in `.orglens/orglens.db` on your machine and nowhere else. OrgLens reads metadata only and writes nothing to the org.
For the cross-check it asks three objects of the Tooling API, `MetadataComponentDependency`, `FlowDefinition` and
`Flow`, and the REST API for the description of each object, which holds no value of a record. New in this phase, it
retrieves every profile, permission set, group and muting permission set of the org a second time, with every component
they can give access to. Work in a new folder outside any repository, and delete the folder afterwards if the org is
not yours to keep a copy of.

Use the build of this plan, or the version you install in part L: both are the same code. A workspace that an earlier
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

| #   | Do                                                                                                                                                                           | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| J1  | Note the time, then `orglens snapshot prod`                                                                                                                                  | Lines of progress on the error stream, now with the retrieve of the access components after the chunks. Then the table per type, with `Profile`, `PermissionSet`, `PermissionSetGroup` and `MutingPermissionSet` analysed, the issues, the analysis and the cross-check. The note `ACCESS_RETRIEVED` says what was asked for and how long it took. A warning `ACCESS_INCOMPLETE` names what did not come back, and `FLOW_ACCESS_UNKNOWN` a profile whose entries for flows may be missing. |
| J2  | `orglens coverage prod`, the lines of the cross-check                                                                                                                        | As in Phase 3: **missed should be 0.** The pairs of the profiles and the permission sets are counted with the reason `permission`, since the Dependency API reports none, and a pair to `AggregateResult` is counted apart.                                                                                                                                                                                                                                                                |
| J3  | Pick five fields whose permissions you know. For each: `orglens access <Object.Field__c>`                                                                                    | Every profile and permission set you know of that gives read or edit is there, with what it gives, and the groups that hold the sets, less what their muting permission sets take away. The profiles and sets that hold `ViewAllData` or `ModifyAllData` are named. The Apex that reads or writes the field is listed with the keyword of sharing of its class and how the statement runs. **Nothing is there that gives no access, and nothing you know of is missing.**                  |
| J4  | Pick a field you would like to delete, or one you deleted in a sandbox before: `orglens impact <Object.Field__c> --change delete`                                            | Each result has a verdict. Where you deleted it before: **did Salesforce refuse it for the components that are `refused` here, and for no other?** A `breaks` is code or configuration that names the field where Salesforce does not check it, such as a text of a query.                                                                                                                                                                                                                 |
| J5  | Change nothing in the org, then `orglens snapshot prod` again, and note its time                                                                                             | The note `SNAPSHOT_REFRESHED`: it refreshes snapshot #1, takes over the classes and Lightning web components the org did not change, and retrieves the rest. **How long did it take, against J1?** On the test org it was not faster, because the permissions are retrieved with every object each time.                                                                                                                                                                                   |
| J6  | `orglens snapshot prod --full`, then `orglens compare prod@2 prod@3`                                                                                                         | A whole snapshot, then the refresh held against it. Only what the org changed between the two should differ, and translations and settings of profiles, which come back as their chunk asks for them. A file of the type `CleanDataService` may differ too: the test org handed its file out with other bytes from one retrieve to the next (runs 45 and 46). A component of another type that differs is a finding.                                                                       |
| J7  | If you have a repository of the org: `orglens source add repo --kind git --repo <the clone> --path force-app --tracks prod`, `orglens snapshot repo`, `orglens compare repo` | The repository held against the org: what only the repository holds is `added`, what only the org holds `removed`, and what the org did not hand out `not compared`. A changed component lists what differs in its files, and a difference that the table of defaults explains says so. **Is every component that is changed changed for a reason you see?** A difference that is only a default the org writes is a finding.                                                              |
| J8  | If you have a sandbox of the org: `orglens source add uat --kind sandbox --sandbox-of prod`, a link and a snapshot as for `prod`, then `orglens compare uat`                 | The sandbox held against the org it is a sandbox of, as in J7.                                                                                                                                                                                                                                                                                                                                                                                                                             |

**Three numbers I ask for, if you are free to tell them:** how long J1 and J5 took, and the number of the line
`missed` of J2. If the org is a client's, they stay with you unless the client agrees. They are not written into the
repository either way.

**What these outputs hold, and where they must not go.** The outputs of J1 to J8 hold names of components of the org.
The repository is public and its data rules allow none of this in an issue, a pull request or a commit. If the org is
a client's, it does not belong in a chat either. To report a finding, give the number of the step, the error or issue
code, the metadata type, the kind of the reference or the verdict, and the counts. For a wrong grant or verdict, the
shape of the file or the code with the names replaced is enough for me to build a case of it in the fixture project.

## K. A pull request of yours

Outcome 2, and the second half of the reading of Q9. A repository of a Salesforce project of yours, with a pull
request whose changes you know.

| #   | Do                                                                                                                                                                                                                      | Expect                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| K1  | In a new folder beside a clone of the repository: `orglens init`, `orglens source add repo --kind git --repo <the clone>`, then `orglens impact --base <the base commit> --head <the head commit> --markdown impact.md` | The changes of the pull request: every component it adds, removes and changes, with each member or element that differs, and what refers to each. **Is every change there, and nothing it does not change?** A removed component and a field whose type changed are judged, and the access gained and lost is listed. The command takes two snapshots of the repository. |
| K2  | Read the answer about each change, a colleague with Apex and administration or you                                                                                                                                      | **Does each answer hold what you know refers to the change, and nothing else?** A verdict you do not agree with is a finding. This is the reading of a person that Q9 asks for, of one pull request.                                                                                                                                                                     |
| K3  | Copy the workflow of [docs/ci.md](../ci.md) into `.github/workflows/orglens.yml` of a repository of yours on GitHub, open a pull request, and look at the run of "OrgLens"                                              | The job posts the answer as a comment on the pull request. Each push posts a new comment, and stops a run of the same pull request that is still in progress. From a fork, the job does not post, and the summary of the job holds the answer.                                                                                                                           |

The base commit of a pull request is the commit of its target branch that it starts from: `git merge-base main
<branch>` gives it, with the name of your branch. The workflow has run only in the package smoke test of this
repository, on a repository, a fork and a shallow clone that it makes, never on GitHub. If the pull request is a
client's, its answer stays with you as in part J.

## L. The pre-release

Version `0.1.0-next.4` was published on 4 December 2026, on your word, by the workflow "Pre-release" and with your
approval (records 0050 and 0053).

| #   | Do                                                                                                                                        | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | Open the [releases](https://github.com/taouani/sf-orglens/releases) of the repository                                                     | `OrgLens 0.1.0-next.4 (pre-release)` above the four earlier ones, marked as a pre-release, with three files: two `.tgz` and `SHA256SUMS`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| L2  | In a terminal without the shell function of this plan, where `0.1.0-next.3` is installed: `npm update --global`, then `orglens --version` | `sf-orglens/0.1.0-next.4 engine/0.1.0-next.4`. Without an earlier install: `npm install --global sf-orglens@0.1.0-next.4`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| L3  | `orglens doctor` in any folder that is no workspace                                                                                       | The checks `node`, `sqlite` and `git` are `ok`. The check `workspace` is `skipped`. The last line is `OrgLens can run here.`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| L4  | `orglens --help`                                                                                                                          | The commands `compare` and `access` are listed. `orglens impact --help` names `--change`, `--fail-on`, `--base`, `--head`, `--in`, `--markdown`, `--limit` and `--no-calls`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| L5  | `orglens status` in any workspace, a few times with the compile cache and a few times without it                                          | After the first, the folder `sf-orglens/compile-cache` exists in the folder of the caches of your user: `$env:LOCALAPPDATA` on Windows, `~/Library/Caches` on macOS, `~/.cache` on Linux (record 0134). Time a run with `Measure-Command { orglens status }` in PowerShell or `time orglens status` elsewhere, then with `$env:NODE_DISABLE_COMPILE_CACHE = '1'` set (PowerShell) or `NODE_DISABLE_COMPILE_CACHE=1` before the command: without the cache it is slower by some tens of milliseconds, which a single run can hide. On my machine the median was 94 to 116 ms with the cache and 120 to 126 ms without it. Afterwards, remove the variable with `Remove-Item Env:NODE_DISABLE_COMPILE_CACHE`. |

L2 updates every global package of your machine. To leave it out, use the install line of the release notes.
**Do not run `npx orglens`.** The name `orglens` is the command, not a package of this project, and npx fetches
whatever package has that name.

## What this plan cannot show

- That the grants, the verdicts and the comparison are right on an org with many profiles and much Apex. Part J shows it
  for the fields and the components you pick.
- That the access is complete where Salesforce reports none of it: the Dependency API has no row of a profile or a
  permission set, so the key, the files the test org hands back and your knowledge of an org are the only measure.
- Which users hold a profile or a permission set, what a user permission such as "View All Data" gives, and which
  records a user sees: OrgLens reads none of it.
- A verdict `breaks` or `reached`: no org shows either without a change that is made. The test org validated only what
  it refuses.
- A removed member of a class between two commits: the result that calls it is judged as if it still called it.
- How long a snapshot, a comparison and a refresh take on an org of 100,000 components. The comparison of two synthetic
  orgs of that size missed its mark.
- A sandbox after its refresh, an org with a namespace of its own, and an edition other than the ones you run it on.
- Windows and macOS by hand. CI runs the tests there, and I ran nothing there myself.

## What I ask you to decide

1. Whether the phase is accepted, after this plan.
2. Whether `0.1.0-next.4` is published. Done: you said so on 4 December 2026, and it is published.
3. Who reads part G and the answer of part K: a colleague of yours with Apex and administration, or you (Q9).
4. Pass mark 6. Done: you chose on 3 December 2026 to report the gap and make the comparison faster in the work of the
   correctness gate.
5. Pass mark 5: whether the manifest of Outbound Funds under the name of a profile is outside the mark, as I read it.
6. Pass mark 4: whether the file the org handed out otherwise by itself in run 46 leaves the mark met, as I read it.
7. The other questions the report leaves open with you, and the draft of the plan of the correctness gate.
