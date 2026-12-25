# 0247. Live org runs the finders of the process trial on the reference app

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (builds the second part of the step that record 0245 decides, with the choices the author made in
  building it, which the maintainer can strike)
- Changes: [0246](0246-live-org-deploys-the-reference-app-of-the-process-trial.md), in points 1 and 2, what the step
  takes of the folder that was fetched and reads of it; in point 4, what it prints; and in point 6, which line says
  whether a run counts as a failed deploy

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
   other projects are never read. So is a path that leads out of the folder, also through a link. The workspace and the
   source that the manifest names stand for nothing, and each run gets those of the step. No code of the folder runs.
   All of it is checked before a scratch org is created, with the readers of the trial. A sentence says which file is
   wrong and in which lines, and nothing else of what is in it.
3. **The runs start when the scratch org is deleted**, or when the Dev Hub said that it could not delete it. The
   snapshot is kept for them in a folder of the step's own, which goes when the step ends. Where the deploy or the
   snapshot does not end well, no finder runs, and what counts as a failed deploy stays as record 0246 has it. The line
   that says so is the last one of a run whose deploy failed. In a run that goes on to the finders their lines follow it.
4. **Four runs of each finder**: with Apex and with `--no-apex`, on the snapshot of the scratch org and on one of the
   app as Git holds it, a second source of the same workspace. The finders are a list in
   `packages/engine/test/live/process-runs.ts`, and a second one is a second name in it. Then the command for the numbers
   counts each run, and with `--against` it holds the report of the scratch org against the one of Git, once with Apex
   and once without it.
5. **Each command runs in a process of its own**, as a person would start it. It gets the variables that say where
   programs and temporary files are and no other, so none of a login. A run is stopped after 3 minutes. One that throws,
   is stopped or ends badly fails the step, with a sentence that says which finder it was, with or without Apex, and on
   which of the two. The other runs are made all the same.
6. **What is printed of a run**: how many processes, variants and components of housekeeping it lists; mark 1 with its
   counts, and those of the processes and of the variants of the key; the ids of the processes of the key that were found
   and of those that were not, where an id has the form of `P1`; how many outcomes of the key with a field and a value
   were found; the listed processes and the links of those that match the key, by tier; the unknowns by kind; the
   coverage; the time, the memory and the number of components of the snapshot. Nothing is judged in the step, so mark 2
   is left open, and the last line says so.
7. **What is printed of a comparison**: how many processes of each report the other holds, how many are the same, in how
   many each part differs, and for each process that differs or that only one side lists the components it starts at. A
   component is named only where the snapshot of Git holds a file that defines it, so where it is one of the app. Any
   other is counted, since the org holds automation of Salesforce of its own.
8. **Of an error of a finder** the step prints its name and the first place in its stack that is a file of this
   repository, as `TypeError, at trial/process/src/run.ts, line 60`. Of a report that the trial cannot read again it
   prints the number of its problems. The message is never shown.
9. **No file of a run is kept or uploaded.** Whoever needs the report of the app reads it from a run on Git, which
   needs no org.

## Consequences

- A finder that hangs or throws costs its own run, and no org and no login is open while it works.
- A run of the step fails before it costs a scratch org where the key or the manifest is missing or wrong. So the app
  alone can no longer be deployed by this step: its branch needs all three.
- The processes of a finder run as the same user as the step, and nothing but the variables is kept from them. They are
  code of `main`, as the step is.
- `CLAUDE.md` changes its rules on the log and on the deploys, and `docs/live-org-setup.md` says what the new lines mean.
- The log says how well the finders do on the app before the trial has ended. The agent that writes them does not open
  it (the plan of the trial, "Rules of the trial"). The code, this record and the tests say nothing of what the app
  holds.
- The tests run the whole step against the two mock orgs, with the invented project of the trial for development in the
  place of the app: the four runs and the two comparisons, an org that holds a flow the app does not, a finder that
  throws, one that does not end, and manifests with a path that leads out of the folder.
- Not verified: how long a finder takes on the snapshot of a real scratch org, how much automation of its own such an
  org holds, and how the report of the org differs from the one of Git. The first run shows each.
