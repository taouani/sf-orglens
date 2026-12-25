# 0245. The reference app of the process trial is deployed to a scratch org of its own

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (what the maintainer confirmed on 24 December 2026 when approving the plan of the trial of process
  discovery, and in points 2 and 6 choices the author made, which the maintainer can strike; the step that deploys the
  app is built by later pull requests)
- Changes: [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md), in what is deployed to a scratch org:
  one invented project joins the two public codebases; and [0033](0033-the-test-org.md), whose workflow gets one more
  step
- Changed by: [0246](0246-live-org-deploys-the-reference-app-of-the-process-trial.md), which builds the part of the step that deploys the app and settles what point 6 leaves open: the definition of the scratch org, what the step prints and the requests it makes
- Changed by: [0249](0249-live-org-runs-the-finders-of-the-process-trial.md), which builds the part that runs the finders and the scorer, in point 2: they run once the scratch org is deleted, and not before

## Context

The trial of process discovery (record [0244](0244-the-trial-of-process-discovery-runs-beside-the-gate.md),
[plan](../plans/process-trial.md)) was to measure on stored snapshots of two real orgs. On 23 December 2026 the
maintainer said that no real org can be provided for it, and chose stand-ins: public projects read from Git, and an
invented reference app.

About forty public Salesforce repositories were counted for the plan. None of them keeps a chain of approvers as rows of
configuration objects, which is the first family of processes the work order names. So the reference app holds that
family: an invented SFDX project of 6 to 8 processes, with invented rows of configuration.

A project that no org has accepted may hold metadata that Salesforce refuses, and a project read from Git is not what an
org hands out. A deploy to an org answers both. The data rules of `CLAUDE.md` name everything that may be deployed to an
org: the fixture project to the test org, and the public codebases apex-recipes and nebula-logger to a scratch org each
(records [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md) and
[0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md)). The test org cannot take the app: it
holds only the fixture project, and the gate measures it against that fixture.

The app and its answer keys stay on a branch of their own until the last measured run of the trial, so that the agent
that writes the finders does not see them before. The environment of "Live org" hands its secrets only to a run from
`main` (record 0033), so a run cannot start from that branch.

## Decision

1. **The reference app may be deployed to an org.** It is the invented project `trial/process/measured/reference-sfdx`,
   and it goes to a scratch org of its own, created from the Dev Hub of record 0147. It is never deployed to the test
   org.
2. **A step of "Live org" does it, and the maintainer starts each run, from `main`.** Before any step gets a secret, one
   that gets none fetches the folder `trial/process/measured/` from the branch of the app, as data: no code of that
   branch runs, and the log names its commit. The step then creates the scratch org, deploys the app as that commit
   holds it, takes a snapshot of the org, runs the finders and the scorer of the trial, as `main` holds them, on the
   snapshot, and deletes the org, also after a failure. It follows the tool of the two public codebases (record 0182).
3. **No record is loaded and none is read.** The rows of the configuration objects of the app are CSV files in git,
   which the trial reads as files. The rule of `CLAUDE.md` that OrgLens reads metadata only stays as it is.
4. **The app is invented.** It holds nothing of a real org. It names roles and queues and never a user, and its names
   are made up and checked before use, as every example name of this repository is.
5. **After four failed deploys the app is read from Git only**, and the results of the trial say that no org accepted
   it.
6. **The first pull request that builds the step settles what is left**: the definition of the scratch org, what the
   step prints in the public log, and the requests it makes beside those that record 0182 lists. It changes the
   sentences of `CLAUDE.md` on the log and on the secrets of the Dev Hub then, with a record of its own.

## Consequences

- The deploy rule of `CLAUDE.md` names the app in the pull request of this record, and says that the step is not built
  yet. Nothing is deployed before the step is built and reviewed.
- The step is built in two parts. The part that deploys the app comes first, so that the app can be mended while it is
  written. The part that runs the finders and the scorer comes when those are on `main`.
- A run of the step uses one scratch org of the Dev Hub for the time of the run.
- The trial reports on the app twice, from its scratch org and read from Git, and says how the two reports differ.
- The six public projects of the trial are read from Git and are deployed to no org.
