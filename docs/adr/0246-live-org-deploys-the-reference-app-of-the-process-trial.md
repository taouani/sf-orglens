# 0246. Live org deploys the reference app of the process trial

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (builds the first part of the step that record 0245 decides and settles what its point 6 leaves open,
  with the choices the author made in building it, which the maintainer can strike)
- Changes: [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), whose point 6 is
  settled here; [0033](0033-the-test-org.md), whose workflow gets one more step, which prints the text of a problem with
  words masked; and [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md), whose secrets of the Dev Hub go to one
  more step

## Context

Record [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md) lets the reference app of the
trial of process discovery be deployed to a scratch org of its own by a step of "Live org". It leaves three things to
the pull request that builds the step: the definition of the scratch org, what the step prints in the public log, and
the requests it makes beside those that record
[0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md) lists.

The app is written without an org, so its first deploys may fail. Whoever mends it sees the public log and nothing else:
the org is deleted at the end of the step. The rule of record [0033](0033-the-test-org.md) shows a problem of a deploy
only where its whole text has a form the step lists, and of any other text the everyday words, without what stands in
quotes. It is made for the test org and says too little here. The app is invented and public, and a scratch org holds
nothing else than the app and what Salesforce gives every org.

The step is built in two parts. This is the first: it deploys the app and takes a snapshot. The finders and the scorer
of the trial come with the second.

## Decision

1. **A choice "process app" of "Live org"**, on its own and never part of the weekly run. A first step, which gets no
   secret and runs before any step that does, runs `scripts/fetch-process-app.mjs`: it asks GitHub for the commit of the
   branch `claude/process-trial-sealed`, fetches that commit, and writes the folder `trial/process/measured/` into the
   temporary folder of the runner, outside the checkout. It prints the full commit. Nothing is checked out: each file is
   read from the commit and written as its bytes are. A link is refused, as it could lead out of the folder. Where the
   branch, the folder or the app in it is missing, the step fails with a sentence that says which. The login to the Dev
   Hub and the step that deploys then get the four secrets of the Dev Hub and none of the test org. They run also where
   the login to the test org failed.
2. **The tool `packages/engine/test/live/deploy-process-app.ts`**, as `main` holds it, reads the folder of the app and
   nothing else of what was fetched. It takes the package folders and the API version from the project file. It sends
   nothing where the folder holds a link, and where the project file has a key with which the Salesforce library sends
   other files than those of the project: `replacements`, which can write a variable of the environment into a file, and
   the three keys that change what makes a component. What it does as the step of the codebases does is in
   `scratch-project.ts`, moved there without a change of that step.
3. **The definition of the scratch org** is `trial/process/scratch-def.json` on `main`, and none of the app: the edition
   Developer, no sample data, no feature, and the one setting that turns Lightning Experience on. An app that needs more
   comes back to a pull request on `main`.
4. **What the step prints**: how many components and files the app has, what the definition asks for, how the creation of
   the org, the deploy and the snapshot went, as the step of the codebases prints it, whether the snapshot is complete,
   the codes and metadata types of what was not read, and the names of components of the app that the snapshot lacks. A
   snapshot that is not complete and a component it lacks are warnings.
5. **Of every problem of a deploy** the step prints the type and the name of the component, the file in the zip file, the
   line, the column and the text of Salesforce, in which each word is masked as `…` that is none of these:
   - a word of the short list of everyday words of record 0033, a number of up to six digits, or a word of a form of a
     problem that the step of the fixture project lists, where the text has that form;
   - a word of the metadata of Salesforce that this repository or the Salesforce library lists: the words of Apex and of
     formulas that record 0033 lets a problem name, the names of the metadata types, and those of the standard objects,
     their fields and their relationships in the model of record
     [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md);
   - a word that stands in the files or the paths of the package folders of the app.

   An address, the name of a user, the name of a host and an id are masked by their form, whatever words they are made
   of, and so is what holds a word of the settings of a login or of the address or the id of an org. The line says how
   many words are masked. Where no word may be shown, it says that. The name of a component that is not of the app, and
   what Salesforce says of the deploy as a whole, are shown in the same way. A message of the Salesforce library or of
   OrgLens is not shown, as before.

6. **The log tells three failures apart**: the scratch org was not created, the deploy did not come to an end the step
   saw, and Salesforce refused the app. Only the last counts as one of the four failed deploys after which record 0245
   has the app read from Git only, and the last line of the step says whether the run counts.
7. **What is asked beside what record 0182 lists**: GitHub, for the commit of the branch and its files, without a login.
   The scratch org is asked for less than in the step of the codebases. The snapshot leaves out the Dependency API, whose
   rows the trial does not read, so the engine sends the org no query. No record is loaded and none is read.

## Consequences

- `CLAUDE.md` changes its rules on the log and on the secrets of the Dev Hub, and the end of the deploy rule, which said
  that the step is not built. `docs/live-org-setup.md` says how the maintainer starts it.
- A run creates one scratch org more against what the Dev Hub may create in a day (record 0182).
- The log names components and words of the app before the trial has ended. The agent that writes the finders does not
  open it (the plan of the trial, "Rules of the trial"). The code of the step, this record and the tests say nothing of
  what the app holds.
- A problem that uses a word outside the lists shows a gap there. The list of everyday words is shared with the steps of
  the test org, so a word is added to it only in a pull request that weighs both.
- A word of the app can stand in a problem as part of something else, and is shown then. That tells nothing that the
  public files of the app do not hold.
- The tests run the tool against two mock orgs, with stand-ins for the creation and the delete, hold made-up problems
  with a user name, an id and a host against the masking, and run the script against a Git repository on the disk.
- Not verified: whether the app deploys to an org with this definition, how Salesforce words the problems of the types it
  holds, and whether a snapshot of such an org is complete. The first run shows each.
