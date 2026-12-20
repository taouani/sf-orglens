# Test plan for Phase 0

This is the list of checks the maintainer can run by hand to verify what Phase 0 built. It follows the six
outcomes of the [Phase 0 plan](../plans/phase-0.md#1-outcome). The [phase report](../reports/phase-0.md) says what
was built and measured.

The plan is written by the AI assistant that built the phase, addressed to the maintainer. "I" is the assistant
and "you" is the maintainer.

- Parts A to E need no org and no network after the install. They take about 30 minutes.
- Part F starts the workflow against the test org. It takes about 5 minutes, most of it waiting.
- Part G is the one check that only you can do: `orglens snapshot` against an org with a Salesforce CLI login of
  your own. That command has never been run against Salesforce. It takes 5 to 15 minutes.
- Part H repeats the measurements of the Apex trial. It downloads three public codebases, about 150 MB on disk.

Every expected output below was produced on Linux x64 with Node.js 24.22.3 on 12 and 13 November 2026, as the
root user, from the branch that closes the phase. Part F is the exception: its numbers are read from the logs of
the runs of 15 November 2026 (runs 6 and 8). Step A5 and the item about the parser at the end were changed after your choice of
13 November, and hold from the commit that records it. Times and sizes on your machine will differ. Numbers of components, files and
references must not.

At the end there is a list of what this plan cannot show, and what I ask you to decide.

## Before you start

You need Git, Node.js 24.15 or newer and pnpm 12.

```sh
git clone https://github.com/taouani/sf-orglens.git
cd sf-orglens
git checkout 84c2b2f65bb97e76863d3dc4a6a14a55cf1d29f6
pnpm install
pnpm run build
```

Expected: `pnpm install` ends without an error and runs no install script of a dependency. `pnpm run build` prints
`$ tsc -b` and nothing else.

The third line takes the repository back to the last commit before Phase 1 began to build. Phase 1 has made the
fixture project larger, from 52 to 87 components, and this plan quotes the numbers of the smaller one. Git says
`HEAD is now at 84c2b2f` and that the clone is in "detached HEAD" state, which is expected. A clone you made
before 15 November 2026 does not hold that commit yet, and Git answers the third line with
`fatal: reference is not a tree`. Run `git fetch origin` in it first, then the third line, then `pnpm install`
and `pnpm run build` again. Nothing you have run so far changes by it. Part F is the exception, and says so: its
workflow always runs on `main`.

The command line is not published, so it is started from the build. The steps below write `orglens` for it. Make
that work with the two lines for your shell. Run them in the root of the clone, where the build has just run:
they note that folder, so no path has to be typed.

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

The two lines hold for the terminal window they were run in. In a new window, go to the root of the clone and
run them again. If a terminal still has the alias `orglens` of an earlier version of this plan, run
`unalias orglens` first: bash refuses the second line while the alias exists.

Every other line of this plan can be pasted as it is, with one exception that part G names: the alias of your
login. Where bash and PowerShell differ, both are given. I ran the lines for bash, in bash on Linux. I did not
run them in zsh or in Git Bash. I have no Windows machine, so the lines for PowerShell were not run by me.

The folders `orglens-demo`, `orglens-demo-git` and `orglens-org-test` in your home folder must not exist yet.
Delete them if they are left from an earlier attempt: a copy into a folder that exists lands one level too deep.

```sh
orglens --version
```

Expected: one line of the form `sf-orglens/0.0.0 engine/0.0.0 node-v24.22.3 linux-x64`, with the version of
the two packages, your Node.js version and your system. The version is `0.0.0` at the commit of this plan and
was until the close of Phase 1. A build of `main` prints the version of the newest pre-release.
On Windows on x64 the line ends with `win32-x64`. An error `Cannot find module` means that the two lines
above were not run in the root of the clone, or that the build has not run.

## A. The repository and its checks

Outcome 6, and the base of all others.

| #   | Do                                                         | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | `pnpm run check`                                           | It ends with a table of coverage, the lines `Statements`, `Branches`, `Functions`, `Lines`, and the exit code `0`. Of 1,258 tests, 1,241 pass and 17 are skipped where I ran it, as the root user. As another user on Linux expect 1,249 and 9, as in CI on Linux. On Windows expect 1,235 and 23, as in CI on Windows. On macOS I did not note the numbers. What must hold everywhere: no test fails. On my machine it takes about five minutes. |
| A2  | `pnpm run check:adr`                                       | `34 decision records checked: 27 plan decisions covered once each.`                                                                                                                                                                                                                                                                                                                                                                               |
| A3  | `pnpm run check:startup`                                   | A line with the Node.js version and the system, three lines with medians, then on Linux `ok: "orglens status" is within the budget of 150 ms.` On Windows and macOS the budget is not enforced, and the last line is `The budget of 150 ms for "orglens status" is not enforced on this system.`                                                                                                                                                  |
| A4  | Open the page **Actions** of the repository, workflow `CI` | The latest run on `main` is green, with jobs for Linux, macOS and Windows on Node.js 24 and 26.                                                                                                                                                                                                                                                                                                                                                   |
| A5  | Open `docs/adr/README.md`                                  | Every record is `Accepted`, except those the table marks as superseded. Record 0018 names the parser you chose on 13 November 2026.                                                                                                                                                                                                                                                                                                               |

Three kinds of tests are skipped. Those of the three public codebases run when the codebases are there (part
H). Those that take the permission to read a file or a folder away cannot run as the root user or on Windows.
A few run on one kind of system only.

## B. A workspace, and a snapshot of a repository folder

Outcomes 1 and 2, for a source of the kind `git`. Work on a copy of the fixture project, outside the clone, so
that nothing is written into the repository.

In bash, zsh or Git Bash:

```sh
cp -r "$ORGLENS_REPO/fixtures/billing-sfdx" ~/orglens-demo
cd ~/orglens-demo
```

In PowerShell:

```powershell
Copy-Item -Recurse "$orglensRepo\fixtures\billing-sfdx" "$HOME\orglens-demo"
cd "$HOME\orglens-demo"
```

| #   | Do                                   | Expect                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `orglens init`                       | `Created a workspace in` and your folder, then three lines: `created orglens.toml`, `created .orglens/.gitignore`, `created .orglens/orglens.db`.                                                                                                                            |
| B2  | `orglens init` a second time         | `The workspace in` your folder `is complete. Nothing was changed.`                                                                                                                                                                                                           |
| B3  | `orglens source add repo --kind git` | `Added the source "repo" (git) to orglens.toml.` Open `orglens.toml`: the comments at the top are still there, and a table `[sources.repo]` was added.                                                                                                                       |
| B4  | `orglens source list`                | One line for `repo`, of the kind `git`, that points at `repo .`.                                                                                                                                                                                                             |
| B5  | `orglens source check repo`          | `The source "repo" can be read: 52 components in 65 files (36 KiB). Nothing was stored.` and one line `info COMMIT_UNKNOWN`, because the folder is not in a Git repository.                                                                                                  |
| B6  | `orglens snapshot repo`              | `Snapshot #1 of "repo" is complete: 52 components in 65 files (36 KiB).` and the table below.                                                                                                                                                                                |
| B7  | `orglens coverage repo`              | The same table, with the time the snapshot was taken.                                                                                                                                                                                                                        |
| B8  | `orglens status`                     | The workspace, `orglens.toml`, the database with `schema version 2`, and the line `repo  git  1  #1 complete, finished` with a time.                                                                                                                                         |
| B9  | `orglens doctor`                     | Eight checks, all `ok`: `node`, `sqlite`, `sqlite-fallback`, `git`, `workspace`, `config`, `store`, `logins`. The last line is `OrgLens can run here.` The check `git` is a warning, not a failure, on a machine without Git. The check `logins` names no login and no user. |

The table of B6:

```
TYPE            LISTED  RETRIEVED  ANALYSED
ApexClass       12      12         0
ApexTrigger     1       1          0
CustomField     31      31         0
CustomObject    2       2          0
ValidationRule  6       6          0
```

`ANALYSED` is `0` everywhere. Phase 0 stores files and analyses nothing.

Part C goes on in this folder. Three more checks of the commands are in part D, where they disturb nothing.

## C. Snapshots are immutable, and an incomplete one says so

Outcome 2. Continue in the same folder.

| #   | Do                                                                                                                                                               | Expect                                                                                                                                                                                                                                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Note the size of `.orglens/orglens.db`. Add a line `// a change` at the end of `force-app/main/default/classes/InvoiceService.cls`, then `orglens snapshot repo` | `Snapshot #2 of "repo" is complete: 52 components in 65 files (36 KiB).`                                                                                                                                                                                                                                                           |
| C2  | `orglens coverage repo --snapshot 1`                                                                                                                             | Snapshot #1 as it was, with its own time. The second snapshot did not change the first.                                                                                                                                                                                                                                            |
| C3  | Compare the size of `.orglens/orglens.db` with the size you noted before C1                                                                                      | It grew by 12 KiB on my machine, a third of the 36 KiB of the project: the 64 files that did not change are stored once. SQLite grows a file in pages of 4 KiB, so your number can differ a little.                                                                                                                                |
| C4  | Delete `force-app/main/default/classes/InvoiceService.cls-meta.xml`, then `orglens snapshot repo`                                                                | `Snapshot #3 of "repo" is partial, something is missing: 51 components in 63 files (34 KiB).` `ApexClass` shows 11. One line `error APEX_FILE_UNRESOLVED`. The exit code is `5` (`echo $?`, in PowerShell `$LASTEXITCODE`).                                                                                                        |
| C5  | `orglens snapshot repo --json`                                                                                                                                   | Exactly one line of JSON. It starts with `{"schemaVersion":1,"command":"snapshot","ok":true,` and holds `"status":"partial"`, the path of the class under `"paths"` and `"unchanged":true`: nothing changed since C4, so no snapshot was taken, and snapshot #3 is shown again (decision record 0215). The exit code is `5` again. |
| C6  | `orglens snapshot nope`                                                                                                                                          | On the error stream: `error: No source "nope" is declared in orglens.toml.` and a hint. The exit code is `2`.                                                                                                                                                                                                                      |
| C7  | `orglens snapshot nope --json`                                                                                                                                   | One line of JSON with `"ok":false`, `"data":null` and `"code":"SOURCE_NOT_FOUND"`. Nothing on the error stream. The exit code is `2`.                                                                                                                                                                                              |
| C8  | `orglens status`                                                                                                                                                 | `repo  git  3  #3 partial`. Three snapshots, and none was overwritten.                                                                                                                                                                                                                                                             |

[docs/cli.md](../cli.md) holds the contract these outputs follow: the envelope, the exit codes and the error
codes.

## D. A snapshot knows its commit

Outcome 2, for a folder that is in a Git repository. Use a second copy.

In bash, zsh or Git Bash:

```sh
cp -r "$ORGLENS_REPO/fixtures/billing-sfdx" ~/orglens-demo-git
cd ~/orglens-demo-git
```

In PowerShell:

```powershell
Copy-Item -Recurse "$orglensRepo\fixtures\billing-sfdx" "$HOME\orglens-demo-git"
cd "$HOME\orglens-demo-git"
```

Then, in either shell:

```sh
orglens init
orglens source add repo --kind git
git init
git add -A
git commit -m "first"
```

`git commit` needs a name and an e-mail address in your Git settings, as for any commit.

| #   | Do                                                                                                                                                    | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | `orglens snapshot repo`                                                                                                                               | `Snapshot #1 of "repo" is complete: 52 components in 65 files (36 KiB), commit` and the first ten characters of the id that `git rev-parse HEAD` prints.                                                                                                                                                                                                                                                                                                                                                                         |
| D2  | Add a line to a class without a commit, then `orglens snapshot repo`                                                                                  | The snapshot is complete and names no commit. One line `info WORKING_TREE_MODIFIED` says that 1 file differs from the commit.                                                                                                                                                                                                                                                                                                                                                                                                    |
| D3  | `git status` and `git log`                                                                                                                            | OrgLens changed nothing in the repository: no new commit, no file but yours modified. `.orglens` ignores itself.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| D4  | On Windows with the Git setting `core.autocrlf=true`, which the installer of Git for Windows sets: look at the output of `git add -A` above and at D1 | `git add -A` prints a warning for each text file, 67 lines of the form `LF will be replaced by CRLF the next time Git touches it`. D1 still names the commit, because the files were copied and not checked out by Git. Once Git has written a file again, for example after `git checkout` of it, the file has other line ends than the commit, and the snapshot names no commit and says in `WORKING_TREE_MODIFIED` that only the line ends differ. That is by design. I tried this on Linux with the setting, not on Windows. |
| D5  | `orglens source add at-first --kind git --ref HEAD`, then `orglens snapshot at-first`                                                                 | `Added the source "at-first" (git) to orglens.toml.` Then `Snapshot #3 of "at-first" is complete: 52 components in 65 files (36 KiB), commit` and the id of D1. The source reads the commit, not the folder, so the line you added in D2 is not in it and there is no `WORKING_TREE_MODIFIED`.                                                                                                                                                                                                                                   |
| D6  | `orglens source remove at-first`, then `orglens source list` and `orglens status`                                                                     | `Removed the source "at-first" from orglens.toml. Snapshots of it stay in the database.` The list and the status show `repo` only.                                                                                                                                                                                                                                                                                                                                                                                               |
| D7  | Add a line `colour = "blue"` at the end of `orglens.toml`, run `orglens status` and `orglens doctor`, and take the line out again                     | `status` ends with `error: orglens.toml:` and the place, then `sources.repo.colour: Unknown key "colour". Known keys: kind, description, repo, ref, paths, tracks.` The exit code is `2`. `doctor` shows the check `config` as `failed` with the same sentence, the check `store` as `skipped`, and ends with `1 check failed.` and the exit code `1`.                                                                                                                                                                           |

## E. The fixture project and its answer key

Outcome 3.

Run E1 in the root of the clone: `cd "$ORGLENS_REPO"` in bash, `cd $orglensRepo` in PowerShell.

| #   | Do                                                                                                                            | Expect                                                                                                                                                                                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | `pnpm exec vitest run packages/engine/test/fixture-key.test.ts`                                                               | All tests pass. They check that the key and the project list the same components, that every place the key names exists and holds the word the entry names, and that the key follows its own rules.                     |
| E2  | Read `fixtures/README.md` and a class of your choice next to its entries in `fixtures/expected/answer-key.v0.yaml`            | Each reference you find in the class is in the key, with the right line, word and kind (`reads`, `writes`), or the README says why it is left out. This is the check no tool can do: the key is written by hand, by me. |
| E3  | In one entry of the key, change the word after `match:` to a word that is not on that line, run E1 again, and undo the change | The run fails with `The answer key has 1 problem(s):` and names the file, the component and the line.                                                                                                                   |

## F. The test org

Outcomes 2 and 5. The workflow logs in with the secrets you stored. Its log is public.

The workflow runs on `main`, which holds the larger fixture project of Phase 1, and the test org holds that
project since 15 November. So the numbers of the fixture project in F2 and F3 are those of the runs of that day: 87
components and 189 pairs. On 12 November, with the project of Phase 0, they were 52 components in 65 files, and
100 of 137 pairs. A first deploy on 15 November was refused for two components and changed nothing in the org. Two
files were corrected, and Salesforce accepted the second deploy.

| #   | Do                                                                                                                                  | Expect                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | **Actions**, workflow **Live org**, **Run workflow** on `main` with the choice `read and probe`                                     | The run is green after two and a half to five minutes. Salesforce decides how long the read takes: two minutes on 12 November, three and a half on 15 November. The probe takes a few seconds. A run of this choice was last made on 12 November. On 15 November the read and the probe ran in runs of their own. The step that reads the org ends with a warning for a partial snapshot, which is expected for this org. |
| F2  | Read the log of the step that reads the org                                                                                         | The org lists 1,710 components or a number near it, of which about 1,488 are retrieved. All 87 components of the fixture project are listed and came back, in 99 files. The numbers of the org itself can move when Salesforce changes the org.                                                                                                                                                                           |
| F3  | Read the log of the step that asks Salesforce about references                                                                      | The Dependency API reports 129 of the 189 pairs of the answer key. It reports 20 pairs between two components of the fixture project that the key does not hold, and none of them is wrong: the note of Phase 1 says which they are. No symbol table holds a reference.                                                                                                                                                   |
| F4  | Search the whole log for the address of the org, its id, the user name and a name of a component that is not of the fixture project | None is there. You are the only one who knows the first three, so only you can do this check.                                                                                                                                                                                                                                                                                                                             |
| F5  | Look at the list of runs of the workflow, on or after Monday 16 November 2026                                                       | A run that the schedule started, every Monday shortly after 05:17 UTC, that logs in and does nothing else. Before that day there is none: every run so far was started by hand, so the schedule itself is not verified yet.                                                                                                                                                                                               |

[real-org.md](../research/phase-0/real-org.md) holds the numbers of the first runs, section by section, and
[the note of Phase 1](../research/phase-1/real-org.md) those of 15 November.

## G. `orglens snapshot` against an org, with your own login

Outcome 2. **This is the check that has not been done.** The code that reads an org ran against the test org in
part F, started by a tool of the tests. The command `orglens snapshot`, with a login of the Salesforce CLI, ran
against a mock org only. I have no org and no login.

Use an org you are free to read: a Developer Edition org or a sandbox of your own. The snapshot stores the
metadata files of that org in `.orglens/orglens.db` on your machine and nowhere else. OrgLens reads metadata only
and writes nothing to the org. Do this in a new folder outside any repository, and delete the folder afterwards if
the org is not yours to keep a copy of.

You need a login of the Salesforce CLI for the org (`sf org login web --alias my-org`).

In bash, zsh or Git Bash:

```sh
mkdir ~/orglens-org-test
cd ~/orglens-org-test
```

In PowerShell:

```powershell
New-Item -ItemType Directory "$HOME\orglens-org-test"
cd "$HOME\orglens-org-test"
```

Then, in either shell:

```sh
orglens init
orglens source add dev --kind org
```

Run G0 now. Then link the source to your login, with the alias of your login in place of `my-org`:

```sh
orglens source link dev my-org
```

| #   | Do                                                                                                                                   | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G0  | Before the line `orglens source link`: `orglens source check dev`                                                                    | `error: Nothing says which login the source "dev" uses.` and a hint. The exit code is `4`. This step needs no org.                                                                                                                                                                                                                                                                                                                                                  |
| G1  | `orglens doctor`                                                                                                                     | The check `logins` is `ok`. It says how many logins the Salesforce CLI has on the machine and by which route `dev` would be logged in. It names no login and no user.                                                                                                                                                                                                                                                                                               |
| G2  | `orglens source check dev`                                                                                                           | `The source "dev" can be reached.` Then three lines: the route of the login, with the alias and the user name of your login in brackets, the id of the org with its address, and the API version. It says which `org_id` to add to `orglens.toml`.                                                                                                                                                                                                                  |
| G3  | `orglens snapshot dev`                                                                                                               | Lines of progress on the error stream: the login, the requests that ask the org what it holds, the number of components and chunks, each chunk as it is stored. Then the table per metadata type and the issues. For a type of which something did not come back, the issue `NOT_RETRIEVED` gives the number and names the first missing component. A Developer Edition org took two to three minutes in part F. Expect `partial` and the exit code `5`: see below. |
| G4  | `orglens coverage dev`                                                                                                               | The same table. For each type, `LISTED` is what the org said it has and `RETRIEVED` what came back.                                                                                                                                                                                                                                                                                                                                                                 |
| G5  | Stop a second `orglens snapshot dev` with Ctrl+C while a chunk is retrieved, run `orglens status`, then `orglens snapshot dev` again | `status` shows an unfinished snapshot with the chunks that are done. The next run continues it and does not ask again what the org holds. The finished snapshot has a note `SNAPSHOT_RESUMED`. This only shows on an org with more than one chunk, which is about 3,000 files.                                                                                                                                                                                      |
| G7  | Only if G5 left an unfinished snapshot that you do not want to continue: `orglens snapshot dev --restart`                            | The unfinished snapshot is given up, and a new one starts by asking the org what it holds. This option ran against a mock org only.                                                                                                                                                                                                                                                                                                                                 |
| G6  | Compare the table with what you know of the org                                                                                      | The counts of classes, triggers, custom objects and flows are the ones you expect. If a type you know is missing from the table, that is a finding.                                                                                                                                                                                                                                                                                                                 |

What I expect and cannot promise: the snapshot will most likely be `partial`. The test org lists 222 components
that Salesforce does not hand out, most of them list views. What "complete" should mean was a question of the
Phase 1 plan and is answered in decision record 0038. Anything else that looks wrong here is a finding, because this is the first run of its
kind: an error code, a type that is refused, a retrieve that fails.

**What these outputs hold, and where they must not go.** The line that `orglens source link` prints and the
output of G2 hold the id of the org, G2 also its address and your user name. The outputs of G3 and G4 hold
names of components of the org, one for each type that is incomplete. The repository is public and its data
rules allow none of this in an issue, a pull request or a commit. If the org is a client's, it does not belong
in a chat either. To report a finding, give the number of the step, the error code, the metadata type and the
counts. That is enough for me to work with. `orglens doctor` names no login, no user and no org and is safe
to paste.

**What is written on your machine.** OrgLens writes into the folder of the workspace only. One thing is done by
the Salesforce library and not by OrgLens: if the session of your login has expired, the library renews it and
rewrites the file of that login in `.sfdx` in your home folder, as the Salesforce CLI itself would on its next
command (record 0031). Every test of this ran with the file-based key store of the library. On
Windows the library keeps the key of the Salesforce CLI in such a file too, `key.json` in `.sfdx` in your home
folder. I read that in the code of the library and did not run it on Windows. On macOS, and on Linux with a
keyring, the key is in the keychain of the system, which no test and no run of mine has used. If G2 fails to
read your login, the key store is the likely place, and the error code tells me.

## H. The Apex trial

Outcome 4. The trial is in `trial/apex` and is not part of OrgLens.

Go back to the root of the clone: `cd "$ORGLENS_REPO"` in bash, `cd $orglensRepo` in PowerShell. The lines of
this part are the same in both shells.

```sh
node trial/apex/src/run-fixture.ts tree-sitter
node trial/apex/src/run-fixture.ts apex-parser
```

| #   | Do                                                                                                                                                                                                            | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | The two commands above                                                                                                                                                                                        | For each parser: `recall 181 of 181`, `precision 181 of 181`, `kind 181 of 181`, `stretch 3 found`, `negatives 0 hit of 16`, `unknowns 5 of 5, 0 more`, and no line that names a difference.                                                                                                                                                                                                                                                                                                          |
| H2  | `pnpm run corpora:fetch`                                                                                                                                                                                      | Three public codebases are downloaded into `.corpora`, each at the commit `fixtures/corpora.toml` pins. This needs the network.                                                                                                                                                                                                                                                                                                                                                                       |
| H3  | `node trial/apex/src/run-corpus.ts tree-sitter .corpora/npsp`                                                                                                                                                 | A JSON summary with `"files": 1070`, `"lines": 319835`, `"references": 45488`, `"unknowns": 1293`, `"calls": 30037`. `totalMs` was 3,600 to 4,100 and `peakMemoryMb`, which is in MiB, 430 to 436 in the runs of the report.                                                                                                                                                                                                                                                                          |
| H4  | `node trial/apex/src/run-corpus.ts apex-parser .corpora/npsp`                                                                                                                                                 | The same five numbers. `totalMs` was 19,400 to 21,800 and `peakMemoryMb` 1,490 to 1,546 in the runs of the report. The plan's mark is 60 seconds and 1.5 GB.                                                                                                                                                                                                                                                                                                                                          |
| H5  | `node --max-old-space-size=1024 trial/apex/src/run-corpus.ts apex-parser .corpora/npsp`                                                                                                                       | The same five numbers at about the same time, and `peakMemoryMb` 1,047 to 1,108 in the runs of the report. This is why the memory mark does not separate the two parsers.                                                                                                                                                                                                                                                                                                                             |
| H6  | `node trial/apex/src/run-recovery.ts .corpora/apex-recipes 200 1`                                                                                                                                             | The first line is `files that take part 52, files in the sample 52`. Near the end, the line that starts with `all \| apex-parser` has `kept 3438 of 4636 (74.2%)` and the one that starts with `all \| tree-sitter` has `kept 3561 of 4636 (76.8%)`. The lines say `cases 258`: each of the 52 files was damaged in up to five ways, and two files have no quote to take away. `resolver stopped 0` says that neither parser made the resolver stop. The report has the same measure for 1,781 cases. |
| H7  | `pnpm run test` with the codebases in place                                                                                                                                                                   | Six tests that were skipped in A1 now run and pass: those that read the public codebases. Where I ran it, the others were still skipped, for the reasons A1 gives.                                                                                                                                                                                                                                                                                                                                    |
| H9  | `pnpm run bench`                                                                                                                                                                                              | After about 15 seconds, one JSON document. It holds `"snapshots": 2`, `"edges": 602870` under `mem_adjacency`, and a size `db_mb_final` near 111. This is the benchmark of the storage layout, on a synthetic org, with tables of its own. It does not go through the store of the engine.                                                                                                                                                                                                            |
| H8  | Read ten entries of the sample in [sample-apex-recipes.txt](../research/phase-0/apex-trial/sample-apex-recipes.txt) against the source in `.corpora/apex-recipes`. Each entry has its line of source under it | Each reference is in the source at the line it names, and reads or writes the field it names. I checked 100 and found all right. No second person has checked them, so ten of yours are worth more than my hundred. The sample holds few references of the hard kinds, such as names in a text.                                                                                                                                                                                                       |

## What this plan cannot show

- **Windows and macOS by hand.** CI runs every test on both, on every pull request. I ran nothing by hand on
  either. If you are on one of them, parts A to D are that check.
- **`orglens snapshot` against a real org.** Part G is the first time. An org with a namespace, a sandbox, an org
  of 10,000 components or more, a login kept in the keychain of a system, and a login with a key from your own
  machine were never tried.
- **Two commands at the same moment on a Windows machine of yours.** A test starts eight `source add` commands
  at once. It failed once in CI on Windows. The correction (pull request 17) is tested in CI on Windows, with a
  file that is held open on purpose. Nothing was run by hand on a Windows machine.
- **That the answer key is right.** I wrote the fixture project, the key and the resolver of the trial. The
  Dependency API contradicts no entry of the key, for the 100 pairs it can see. Step E2 is the only check by
  another person.
- **Anything about impact.** Phase 0 parses nothing. No command answers a question about an org yet.
- **A release.** Nothing is published to npm. CI packs the packages and installs them from the files, on three
  systems.

## What I ask you to decide

1. **Approve or reject Phase 0.** If a step above fails, tell me its number and what you saw.
2. **The parser: done.** The trial did not select one: both pass every mark of the plan, and the tie-break
   needs a judgment. You chose `web-tree-sitter-sfapex` on 13 November 2026, and record 0018 is `Accepted`. The
   [report of the trial](../research/phase-0/apex-trial.md) sets out what speaks for each parser, in its section
   "The rule of the plan, applied".
3. **The [Phase 1 plan](../plans/phase-1.md).** You answered the eight questions of its section 4 on 15 November
   2026, and the plan follows your answers. Added later: you approved it with one change on the same day.
