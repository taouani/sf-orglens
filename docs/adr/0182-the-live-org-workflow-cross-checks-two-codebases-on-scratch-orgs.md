# 0182. The live-org workflow cross-checks two codebases on scratch orgs

- Status: Accepted
- Date: 2026-12-12
- Decisions: none (builds work package 3 of the plan of the correctness gate, which the maintainer approved on 9
  December 2026, with an answer of the maintainer on 12 December 2026 to point 2 and the choices the author made in
  building it, which the maintainer can strike)
- Changes: [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md), whose three data rules that were left
  to the pull request that creates scratch orgs change here; [0033](0033-the-test-org.md), whose workflow deploys to
  orgs that are not the test org and prints names of their components; and
  [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md), whose secrets of the Dev Hub go to two more steps
- Changed by: [0186](0186-the-standard-model-is-taken-from-a-scratch-org.md), which moves the creation and the delete of a scratch org to `scratch-org.ts`, for the step "standard" as well, and creates one more scratch org with a definition of this repository

## Context

Record [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md) has apex-recipes and nebula-logger
deployed to a scratch org each, created from a Dev Hub the maintainer owns, cross-checked with the Dependency API and
deleted. It names four data rules of `CLAUDE.md` that change. Record [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md)
changed the rule on credentials, and run 68 of "Live org" logged in to the Dev Hub with its secrets on 12 December 2026.
The other three rules, what is deployed where, what the log prints, and what is asked of the orgs, change with the step
that creates scratch orgs, which this record builds.

Before the step was built the maintainer asked why the tool does not create the scratch orgs with the Salesforce CLI.
Two ways were put on a card: the library call, which the tool makes, and `sf org create scratch` and
`sf org delete scratch` as steps of the workflow, with their output kept out of the log.

## Decision

1. **A choice "codebases" of "Live org"** fetches the two codebases with `scripts/fetch-corpora.mjs`, at the commits of
   `fixtures/corpora.toml`, in a step before any step gets a secret, logs in to the Dev Hub, and runs
   `packages/engine/test/live/deploy-codebase.ts` once for each codebase, in a step of its own. Those two steps get the
   four secrets of the Dev Hub and no secret of the test org. They need the codebases and the Dev Hub, not the test org,
   and the second runs also where the first failed, so that one run measures both.
2. **The tool creates and deletes the scratch org through the Salesforce library**, with `scratchOrgCreate` of
   `@salesforce/core`, the function `sf org create scratch` runs, and not through the Salesforce CLI. The maintainer
   chose it: the CLI prints the user name and the id of the org and its messages can hold them, while every line the
   tool prints passes the filter of the public log, and the CLI would be one more install in a job that holds the key of
   the Dev Hub. The signup goes through `PlatformCLI`, as record 0181 says. The org is asked for one day, without a
   namespace and without ancestors of packages, with the definition the codebase holds for a scratch org: the
   `definitionFile` of the folder that is deployed, in `sfdx-project.json`, else `config/project-scratch-def.json`. It is
   sent as it is: apex-recipes asks for the Developer edition, three features and the settings of three kinds, and
   nebula-logger for the Enterprise edition, the settings of five kinds and the sample data of Salesforce. The library
   keeps its logins in a home folder of the tool's own, which is deleted at the end: that of the Dev Hub, with the
   session of its key, and that of the scratch org.
3. **The codebase is deployed as it is pinned**: the folders `fixtures/corpora.toml` names, converted into one zip file
   by `@salesforce/source-deploy-retrieve` at the API version of the codebase, without running Apex tests. The tool
   refuses a codebase that is not at its commit or that has a changed file, and sends nothing then. A codebase that does
   not deploy fails the step with what Salesforce says, as a deploy of the fixture project does. Nothing of it is
   changed before the maintainer has seen that (record 0147).
4. **The snapshot and the cross-check are those of the step "read"**: a snapshot of the scratch org by the engine, which
   logs in with the login the library wrote, in a folder that is deleted at the end. The tool prints what the snapshot
   holds, how many components of the codebase the org listed and handed out, and the cross-check as the step "read"
   prints it. It fails where nothing was compared or a pair is missed. A component of the codebase that the snapshot
   lacks, and a snapshot that is not complete, are warnings. Nothing of the org is kept. The tool waits 30 minutes at
   most for the snapshot, after 20 at most for the org and 20 for the deploy, so that the org is deleted before the
   workflow stops the step at 90 minutes: a snapshot that takes longer fails the step, says nothing more, and is waited
   for a minute at most after the delete, before its folder goes.
5. **The tool deletes the org at the end, also after a failure.** It asks the Dev Hub for the record `ActiveScratchOrg`
   of the user name the signup gave, and deletes it. It logs in to the Dev Hub again for that, from a home folder that
   holds no login, since the session of the first login can have expired, and uses that session where the new login
   fails. Where the Dev Hub named no user, nothing is deleted. A delete that fails fails the step. An org that a run
   leaves behind, when the run is cancelled, ends with its day.
6. **The log names a component where every word of its name stands in the files and the paths of the codebase**
   (`codebaseNames`), and no word of a login. A scratch org holds the codebase and what Salesforce gives every org, which
   are both public. Of any other name only how it is built is shown, as for the test org.
7. **What the two orgs are asked**, beside the deploy and the snapshot of the engine, which are those of the test org:
   - the Dev Hub: two logins of the engine with the key, one at the start and one before the delete, since the session
     of the first can have expired by then; by the library, one query of `Organization`, as a login of the library
     makes (record [0031](0031-logins-and-the-home-folder.md)), with the version of the API the login found, so that it
     does not ask for the list of versions again, and the record `ScratchOrgInfo` it writes and then reads by its id
     every second until the org is active or failed; by the tool at the end, one query of `ActiveScratchOrg` by
     `SignupUsername` and the delete of that record;
   - the scratch org: by the library, the exchange of the code of the signup for a login, sent once more to the address
     the signup names where the first fails; one query of `ScratchOrgInfo`, which tells it whether the org is a Dev Hub
     and fails in a scratch org; a look-up of the address of the org in DNS and the list of the versions of the API
     (`/services/data`) before one query of `Organization`; look-ups in DNS until the address of the org answers; the
     deploy of the settings of the definition, whose state it asks every second; and one query of the Tooling API for
     the records `SourceMember` whose `RevisionCounter` is above 0, each of which it then sets to 0, as the library
     resets the tracking of changes that the settings can start. The login the library saves has a token to renew it,
     and a renewal asks what record 0031 lists.

   No record of an object of a codebase, and none of the sample data, is read.

## Consequences

- `CLAUDE.md` changes the three rules: two codebases are deployed to scratch orgs of their own, the log of the step
  names components as point 6 says, and the rule on record data names what point 7 lists.
- `docs/live-org-setup.md` names the choice and what a run takes of the scratch orgs a Dev Hub may hold, and
  `fixtures/corpora.toml` says what the two codebases are used for.
- The test of the tool runs it against two mock orgs, with stand-ins for the creation and the delete, and the test of
  the workflow holds which steps get the secrets of the Dev Hub.
- Not verified: whether the signup through `PlatformCLI` works from this Dev Hub, whether both codebases deploy as they
  are pinned, and how many scratch orgs this Dev Hub may create. As far as the author knows, a Dev Hub in a Developer
  Edition org may hold 3 active scratch orgs and create 6 a day `[unverified]`, and a run creates 2.
- The numbers of the first run go into a note in `docs/research/gate/`, and each missed pair is corrected or named by a
  reason of the cross-check (record 0147).
