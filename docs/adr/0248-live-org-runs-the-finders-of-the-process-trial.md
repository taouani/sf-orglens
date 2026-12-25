# 0248. Live org runs the finders of the process trial on the reference app

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (builds the second part of the step that record 0245 decides, with the choices the author made in
  building it, which the maintainer can strike)
- Changes: [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), in point 2: the scratch
  org is deleted before the finders and the scorer run, and not after them; and
  [0246](0246-live-org-deploys-the-reference-app-of-the-process-trial.md), in points 1 and 2, what the step takes of the
  folder that was fetched and reads of it; in point 4, what it prints; and in point 6, which line says whether a run
  counts as a failed deploy

## Context

Record [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md) has a step of "Live org"
deploy the reference app of the trial of process discovery to a scratch org, take a snapshot of it, and run the finders
and the scorer of the trial on it, as `main` holds them. Record
[0246](0246-live-org-deploys-the-reference-app-of-the-process-trial.md) built the first part. In run 86 Salesforce took
the app whole.

The second part has to settle four things: when the runs are made, since a scratch org and a login are open while the
step works; what is read of the folder that a step before it fetched from the branch of the app; what a public log may
say of a run; and what becomes of a finder that fails. The [plan of the trial](../plans/process-trial.md) wants every
run made twice, with Apex and without it, and the report of the app in its org held against the one of the app read from
Git.

## Decision

1. **The choice, the click and the secrets stay the same.** The step gets the whole fetched folder instead of the folder
   of the app in it, and 120 minutes instead of 90.
2. **Three things are read of the fetched folder, as data**: the app `reference-sfdx/`, the manifest
   `manifests/reference-app.yaml`, and what the manifest names, which is the key and the rows of the configuration
   objects. The key can only be `keys/reference-app.yaml`: a manifest that names another is refused, so the keys of the
   other projects are never read. The rows can only lie below `manifests/rows/`, with every link on the way followed. The
   app, the manifest and the key are refused where one of them, or a folder above it within the fetched one, is a link.
   The workspace and the source that the manifest names stand for nothing, and each run gets those of the step. No code
   of the folder runs. All of it is checked before a scratch org is created, with the readers of the trial. A sentence
   says which file is wrong and in which lines, and nothing else of what is in it.
3. **The runs start when the scratch org is deleted**, or when the Dev Hub said that it could not delete it. The
   snapshot is kept for them in a folder of the step's own, which goes when the step ends. Where the deploy or the
   snapshot does not end well, or the snapshot does not end in time, no finder runs, and what counts as a failed deploy
   stays as record 0246 has it. The line that says so is the last one of a run whose deploy failed. In a run that goes on
   to the finders their lines follow it.
4. **Four runs of each finder**: with Apex and with `--no-apex`, on the snapshot of the scratch org and on one of the
   app as Git holds it, a second source of the same workspace. The finders are a list in
   `packages/engine/test/live/process-runs.ts`, which holds both of the trial, `flows` and `lifecycles`: eight runs and
   four comparisons. The command for the numbers counts each run, and with `--against` it holds the report of the scratch
   org against the one of Git, for each finder once with Apex and once without it.
5. **The runs on the snapshot of the scratch org come first.** Only then is the snapshot of the app from Git taken, by
   the command line of OrgLens from the sources of this repository, in a process of its own that is stopped after 5
   minutes. Where it is not taken, the step has failed, says why by a code of OrgLens or as of any other command, and
   has said by then all that the runs on the scratch org gave. Nothing is compared then.
6. **Each command runs in a process of its own**, as a person would start it. It gets the variables that say where
   programs and temporary files are, a home folder of the step's own that holds no login, and no other variable. Before
   the first command starts, every other variable is taken out of the process of the step as well, those of the login to
   the Dev Hub among them. A run is stopped after 3 minutes, and its numbers after 30 seconds. A command has ended when
   its process has: a process that it started and left behind, and that holds its streams open, is not waited for. One
   that throws, is stopped or ends badly fails the step, with a sentence that says which finder it was, with or without
   Apex, and on which of the two. The other runs are made all the same. All limits together are 35 minutes, and a test
   holds them against the 120 of the step.
7. **What is printed of a run**: how many processes, variants and components of housekeeping it lists; mark 1 over the
   families of processes that the run measures, which are named, with its counts and those of the processes and of the
   variants of the key; mark 1 of each family where there are several; the ids of the processes of the key that were
   found and of those that were not, where an id has the form of `P1`; how many of the outcomes with a field and a value
   were found, of those of the processes that were found, as the trial counts them, and beside it how many the whole key
   has; the listed processes and the links of those that match the key, by tier; the unknowns by kind; the coverage; the
   time, the memory and the number of components of the snapshot. Of a run on Git the lines that are the same as on the
   scratch org are left out, and a line says so. At the end mark 1 of every run stands in one list.
8. **The marks of the trial count the runs with Apex**, and the runs without it stand beside them, as the plan has it.
   No run of this step is judged, so mark 2 is left open. The first line about the finders and the last one say both.
9. **What is printed of a comparison**: how many processes of each report the other holds, how many are the same, in how
   many each part differs, and for each process that differs or that only one side lists the components it starts at,
   those of both sides where they differ. A component is named only where the snapshot of Git holds a file that defines
   it, so where it is one of the app. Any other is counted, since the org holds automation of Salesforce of its own. A
   name that holds a word of a login or the id of an org is not shown. Where the processes that differ without Apex are
   those that differ with it, in the same parts, a line says so in their place.
10. **Of a command that failed** the step prints the name of the error or of the signal where it is one of a fixed list,
    and `unknown` otherwise, and the first place in its stack that is a file of this repository, such as
    `TypeError, at trial/process/src/run.ts, line 60`. Of a report that the trial cannot read again it prints the number
    of its problems, and of a command that ended badly in another way its exit code. The message is never shown.
11. **No file of a run is kept or uploaded.** Whoever needs the report of the app reads it from a run on Git, which
    needs no org.

## Consequences

- A finder that hangs or throws costs its own run. While it works no org is open, unless the Dev Hub could not delete the
  scratch org: that one is open until its day ends, and the step has failed.
- A run of the step fails before it costs a scratch org where the key or the manifest is missing or wrong. So the app
  alone can no longer be deployed by this step: its branch needs all three.
- The commands run as the same user as the step, in the same job. What is kept from them is the variables: none of a
  login is in their own, nor in those of the process that starts them. That is a guard against a mistake and not against
  code that looks for a login. Linux still shows a program of the same user the variables that another process was
  started with (`/proc/<id>/environ`), of the process of the step and of the ones that started it, also after they were
  taken away. The finders are code of `main`, as the step is.
- `CLAUDE.md` changes its rules on the log and on the deploys, and `docs/live-org-setup.md` says what the new lines mean.
- The log says how well the finders do on the app before the trial has ended. The agent that writes them does not open
  it (the plan of the trial, "Rules of the trial"). The code, this record and the tests say nothing of what the app
  holds.
- The tests run the whole step against the two mock orgs, with the invented project of the trial for development in the
  place of the app: the runs and the comparison of each finder, with a flow that only the org holds and one that only Git
  holds, and every number held against the files of the same run; commands that throw, do not end, leave a process behind
  or leave nothing; a snapshot of the scratch org that comes too late or not at all, one of Git that fails, and an org
  that is not deleted; and manifests with a path that leads elsewhere.
- Not verified: how long a finder takes on the snapshot of a real scratch org, how much automation of its own such an
  org holds, and how the report of the org differs from the one of Git. The first run shows each.
