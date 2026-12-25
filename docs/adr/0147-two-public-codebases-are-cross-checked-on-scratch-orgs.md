# 0147. Two public codebases are cross-checked on scratch orgs

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (an answer of the maintainer to the plan of the correctness gate)
- Changed by: [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md), which changes the rule on credentials in the pull request that first uses the credentials of the Dev Hub, before the step that creates scratch orgs
- Changed by: [0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md), which builds the step and changes the other three data rules, and adds to the records the Dev Hub is asked for those it reads and those the Salesforce library writes and reads on the way
- Changed by: [0186](0186-the-standard-model-is-taken-from-a-scratch-org.md), which creates one more scratch org from the Dev Hub, for the model of the standard objects, with a definition of this repository
- Changed by: [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), which lets one invented project, the reference app of the trial of process discovery, be deployed to a scratch org of its own, by a step that a later pull request builds

## Context

Record [0021](0021-correctness-proof.md) asks that the public codebases be cross-checked with the Dependency API where
an org is available, as level 2 of its proof. None has been. The data rules of `CLAUDE.md` let only the fixture project
be deployed, and only to the test org (record [0033](0033-the-test-org.md)), so level 2 rests on references read by
hand.

The question was put to the maintainer as Q3 of the [plan of the correctness gate](../plans/correctness-gate.md), with
three options: (a) to scratch orgs, created from a Dev Hub in an org the maintainer owns, (b) to a Developer Edition org
of the codebases' own, deployed once and kept, and (c) not at all, so that level 2 stays proven by hand. Option (a)
named four data rules it changes, each the maintainer's to decide. The maintainer chose (a) on 9 December 2026, with the
recommended answers to the other six questions of the plan.

## Decision

1. **apex-recipes and nebula-logger are deployed to a scratch org each**, at the commit `fixtures/corpora.toml` pins
   and from the folders it names, by a step of "Live org" that the maintainer starts. The step takes a snapshot of the
   org, cross-checks it and deletes the org. Nothing of the org is kept.
2. **The scratch orgs are created from a Dev Hub in an org the maintainer owns**, which is not the test org.
3. **Four data rules of `CLAUDE.md` change**, as option (a) named them:
   - what is deployed and where: the fixture project to the test org, as before, and these two codebases to scratch
     orgs of their own;
   - what the public log prints: the step prints names of components of the two codebases, which are public, beside
     what the step "read" prints of the fixture project (record 0033);
   - record data: creating a scratch org writes a record `ScratchOrgInfo` in the Dev Hub, and deleting it removes a
     record `ActiveScratchOrg`. OrgLens itself still reads no record;
   - credentials: the login of the Dev Hub is kept as secrets of GitHub Actions, as the test org's are. The maintainer
     sets them.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 3 of the
plan. The maintainer can strike any of them.

- **The rules change in the pull request that builds the step**, as those of records 0106 and 0107 did, with a record of
  the choices made in building it. Until then `CLAUDE.md` says what it says now.
- **A tool of the tests creates, deploys and deletes** (`packages/engine/test/live/deploy-codebase.ts`), and deletes
  the org also after a failure.
- **A codebase that does not deploy as it is pinned is brought to the maintainer** with what Salesforce says, before
  anything of it is changed. Whether both deploy without a change is not known `[unverified]`.
- **What the API reports there and the analysis lacks** is corrected or named by a reason of the cross-check, and a note
  in `docs/research/gate/` holds the numbers.
- **Only the live-org workflow uses the secrets of the Dev Hub**, as only it uses those of the test org.
- **Why not the test org**: as far as the author knows, Dev Hub cannot be turned off in an org once it is on
  `[unverified]`.

## Consequences

- Level 2 is cross-checked by Salesforce on code the author of the analysers did not write.
- Work package 3 waits for the Dev Hub and its secrets. The other work packages do not.
- It changes record 0033, what the live-org workflow may do and print, in the pull request that builds the step.
