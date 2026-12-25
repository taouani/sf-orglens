# 0181. The live-org workflow logs in to the Dev Hub

- Status: Accepted
- Date: 2026-12-12
- Decisions: none (builds the first step of work package 3 of the plan of the correctness gate, which the maintainer
  approved on 9 December 2026, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md), where it says that the four data
  rules change in the pull request that builds the step that creates scratch orgs: the rule on credentials changes in
  the pull request that first uses the credentials of the Dev Hub, which is the one of this record; and
  [0033](0033-the-test-org.md), whose workflow logs in to a second org
- Changed by: [0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md), which gives the secrets of the Dev Hub to the two steps that create scratch orgs too
- Changed by: [0186](0186-the-standard-model-is-taken-from-a-scratch-org.md), which gives the secrets of the Dev Hub to the step "standard" too
- Changed by: [0246](0246-live-org-deploys-the-reference-app-of-the-process-trial.md), which gives the secrets of the Dev Hub to the step "process app" too

## Context

Record [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md) has two public codebases deployed to a
scratch org each, created from a Dev Hub in an org the maintainer owns, and keeps the login of the Dev Hub as secrets of
GitHub Actions, as the login of the test org is kept. It leaves the rules of `CLAUDE.md` as they are until the pull
request that builds the step.

The maintainer was sent the steps to set the Dev Hub up on 12 December 2026: a Developer Edition org of its own, Dev Hub
turned on, a key and a certificate of its own, an external client app as the test org has, and four secrets in the
environment `live-org`. The maintainer said the same day that the secrets are set. Before anything creates a scratch
org, the workflow has to show that it can log in to the Dev Hub with them, as it does for the test org.

The Salesforce DX guide asks for a connected app, not an external client app, in a Dev Hub that creates scratch orgs,
and the creation of connected apps is off by default since Spring '26
([corpora-and-proof.md](../research/phase-0/corpora-and-proof.md)). The library this repository pins,
`@salesforce/core` 9.6.0, names a way for a Dev Hub that logs in through an external client app: the variable
`SF_SCRATCH_SIGNUP_CONNECTED_APP` set to `PlatformCLI`, Salesforce's own connected app, with its callback, makes the
signup use that app, and the scratch org is logged in to by the code the signup gives, not with the key (the action of
its error `C-1016` and `buildOAuth2Options` of `lib/org/scratchOrgInfoApi.js`).

## Decision

1. **The login script takes the org it logs in to.** `scripts/live-org-login.mjs` logs in to the test org, as before,
   or with the argument `dev-hub` to the Dev Hub, as the source `dev-hub`. Its variables are `ORGLENS_JWT_DEV_HUB_…` and
   its secrets `ORGLENS_DEV_HUB_LOGIN_URL`, `ORGLENS_DEV_HUB_USERNAME`, `ORGLENS_DEV_HUB_CLIENT_ID` and
   `ORGLENS_DEV_HUB_JWT_KEY`. It prints the lines it prints for the test org, with the name of the Dev Hub, and nothing
   else. Any other argument tries nothing.
2. **A step of its own logs in to the Dev Hub**, "Log in to the Dev Hub", and only that step gets its secrets, as only
   the steps of the test org get the secrets of the test org. It runs with the choice "dev hub login", and does nothing
   in the Dev Hub.
3. **The weekly run logs in to the Dev Hub too**, for the reasons it logs in to the test org: a Developer Edition org
   that nobody logs in to can be deactivated, and a key that stopped working shows within a week. It runs also where the
   login to the test org failed, so that each org keeps its weekly login.
4. **The rule on credentials changes now.** `CLAUDE.md` names the Dev Hub beside the test org: its credentials exist
   only as secrets of GitHub Actions, used only by the live-org workflow, and a step that logs in to one org gets the
   secrets of that one only. The other three rules of record 0147, what is deployed where, what the log prints, and the
   records a scratch org writes in the Dev Hub, change with the pull request that creates scratch orgs, as that record
   says.
5. **The external client app stays.** The step that creates scratch orgs signs up through Salesforce's own connected
   app, as `@salesforce/core` names it. Should that fail, the ways left are a connected app that Salesforce Support lets
   the Dev Hub create, or a stored login of the Salesforce CLI in a secret, each brought to the maintainer first.

## Consequences

- `docs/live-org-setup.md` has a section of its own for the Dev Hub, and the test of the login script holds the Dev Hub
  against the mock org, and the workflow file against the rule that a step gets the secrets of its org only.
- A weekly run fails where the secrets of the Dev Hub are missing or stopped working, as it does for the test org.
- Whether a scratch org signs up through `PlatformCLI` from a Dev Hub that logs in through an external client app is
  not verified: the library names the way, and no run of this project tried it.
- Records 0147 and 0033 get a line that points here.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
