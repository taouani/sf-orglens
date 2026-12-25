# 0246. Live org deploys the reference app of the process trial

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (builds the first part of the step that record 0245 decides and settles what its point 6 leaves open,
  with the choices the author made in building it, which the maintainer can strike)
- Changes: [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), whose point 6 is
  settled here; [0033](0033-the-test-org.md), whose workflow gets one more step, which prints the text of a problem with
  words masked, and of which every step now makes each line safe for the runner before it prints it; and
  [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md), whose secrets of the Dev Hub go to one more step
- Changed by: [0247](0247-live-org-runs-the-finders-of-the-process-trial.md), which builds the second part of the step: in points 1 and 2, what is taken and read of the fetched folder, in point 4, what is printed, and in point 6, which line says whether a run counts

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
   temporary folder of the runner, outside the checkout. It prints the full commit, and fetches that commit by its id,
   so that the files it writes are those of the commit it prints, also where the branch moves meanwhile. Nothing is
   checked out: each file is read from the commit and written as its bytes are. A link is refused, as it could lead out
   of the folder, and so is a path that does. Where the branch, the folder or the app in it is missing, the step fails
   with a sentence that says which. The login to the Dev Hub and the step that deploys then get the four secrets of the
   Dev Hub and none of the test org. They run also where the login to the test org failed.
2. **The tool `packages/engine/test/live/deploy-process-app.ts`**, as `main` holds it, reads the folder of the app and
   nothing else of what was fetched. It takes the package folders and the API version from the project file. It sends
   nothing where the folder holds a link, and where the project file has a key with which the Salesforce library sends
   other files than those of the project: `replacements`, which can write a variable of the environment into a file, and
   the three keys that change what makes a component. What it does as the step of the codebases does is in
   `scratch-project.ts`, moved there without a change of that step.

   **Nothing of a package folder is left out without a word.** The Salesforce library takes only the files it knows a
   component for, and leaves out what a `.forceignore` names, which it looks for from a package folder up to the root
   of the disk. So the tool refuses a `.forceignore` in the folder of the app and in every folder above it, holds the
   files of the package folders on the disk against those the library takes for the zip file, and sends nothing where
   one is not among them, such as a class without its `-meta.xml`, or where two files define one component, of which
   the library sends one. It names up to 20 of them, by their paths below the folder of the app. The files outside the
   package folders, such as the project file, are not sent, and a line names up to 20 of them. Where the library cannot
   convert the files, the tool prints which file of the app the message of the library names, with the line where it
   says one, and nothing else of the message.

3. **The definition of the scratch org** is `trial/process/scratch-def.json` on `main`, and none of the app: the edition
   Developer, the country `US` and the language `en_US`, no sample data, no feature, and the one setting that turns
   Lightning Experience on. Without a country and a language a scratch org takes those of the Dev Hub, and Salesforce
   words the problems of a deploy in the language of the org, while every form and every word of the lists below is
   English. An app that needs more comes back to a pull request on `main`.
4. **What the step prints**: how many components and files the app has, the files that are not sent, what the definition
   asks for, how the creation of the org, the deploy and the snapshot went, as the step of the codebases prints it,
   whether the snapshot is complete, the codes and metadata types of what was not read, and the names of components of
   the app that the snapshot lacks. A snapshot that is not complete and a component it lacks are warnings.
5. **Of every problem of a deploy** the step prints the type and the name of the component, the file in the zip file, the
   line, the column and the text of Salesforce, in which each word is masked as `…` that is none of these:
   - a word of the short list of everyday words of record 0033, a number of up to six digits, or a word of a form of a
     problem that the step of the fixture project lists, where the text has that form;
   - a word of the list of this step, `packages/engine/test/live/deploy-words.ts`: the ordinary English of the problems
     of a deploy, and words of Apex, of queries, of Lightning components and of files. The step hands it in. The short
     list and the steps of the test org, which read an org the maintainer keeps, stay as they are;
   - a word of the metadata of Salesforce that this repository or the Salesforce library lists: the words of Apex and of
     formulas that record 0033 lets a problem name, the names of the metadata types, the names of the types, of their
     elements and of the enums of the Metadata API as the Salesforce library declares them, with the values of the enums
     from four letters on, the names of the standard objects, their fields and their relationships in the model of
     record [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md), and the user permissions, which that
     model holds as fields of a profile and a permission set;
   - a word that stands in the files or the paths of the package folders of the app.

   **What is masked by its form, whatever words it is made of**: between two spaces, whatever holds an `@`, also the
   one of full width and `%40`, whatever holds `://`, the name of a host that ends in one of ten endings (`com`, `net`,
   `org`, `edu`, `gov`, `mil`, `io`, `example`, `invalid`, `localhost`), an address of numbers, an id written in groups
   and a number of five digits or more before a hyphen. So is what holds a word of the settings of a login or of the
   address or the id of an org. **What is masked by its words only**: an id of 15 or 18 characters, which is a word of
   no list, a number of more than six digits, and the name of a host with another ending. A name with dots is the
   form of a field in Apex as well, so such a host is shown where every word of it is of a list, as one made only of
   words of the app is. The namespace of the Metadata API, `{http://soap.sforce.com/2006/04/metadata}`, which Salesforce
   glues to the name of an element, and the schemes `markup://` and `apex://` before a component are the same in every
   org and are taken out before the masking, so that the name behind them is read as any other.

   The line says how many words are masked. Where no word may be shown, it says that. The name of a component that is
   not of the app, and what Salesforce says of the deploy as a whole, are shown in the same way. A message of the
   Salesforce library or of OrgLens is not shown, as before.

6. **The log tells the failures apart, and only one counts.** Record 0245 has the app read from Git only after four
   failed deploys. A failed deploy is one that Salesforce refused with at least one problem of a component that is no
   warning. These do not count: a run whose files were not sent, a scratch org that was not created, a deploy of which
   the step saw no end, a deploy that was cancelled, and a deploy that ended with an error of Salesforce itself and no
   problem of a component. The first line of the failure says which it is, and the last line of the step says whether
   the run counts.
7. **Every line of every step is made safe for the runner** before it is printed (`say` in `public-log.ts`). The name
   of a file or of a component can be anything, and the runner of GitHub Actions takes `##[` anywhere in a line, and
   `::` at the start of one, for a command. So `##[` is written `#[`, a `::` at the start of a line `: :`, a line end
   and a tab a space, and any other control or format character, such as the one a colour begins with, the sign
   U+FFFD. The two commands a tool writes itself, `::error::` and `::warning::` at the start of a line, stay, and in
   such a line a `%` before `0A`, `0D` or `25` is written `%25`, so that the runner makes no line end of a name.
8. **What is asked beside what record 0182 lists**: GitHub, for the commit of the branch and its files, without a login.
   The scratch org is asked for less than in the step of the codebases. The snapshot leaves out the Dependency API, whose
   rows the trial does not read, so the engine sends the org no query. No record is loaded and none is read.

## Consequences

- `CLAUDE.md` changes its rules on the log and on the secrets of the Dev Hub, and the end of the deploy rule, which said
  that the step is not built. `docs/live-org-setup.md` says how the maintainer starts it.
- A run creates one scratch org more against what the Dev Hub may create in a day (record 0182).
- The log names components and words of the app before the trial has ended. The agent that writes the finders does not
  open it (the plan of the trial, "Rules of the trial"). The code of the step, this record and the tests say nothing of
  what the app holds.
- A problem that uses a word outside the lists shows a gap there, and the word is added to the list of the step. The
  short list of everyday words is shared with the steps of the test org and is not made longer for this step.
- An annotation of Apex and a decorator of a Lightning web component, such as `@AuraEnabled`, hold an `@` and are masked
  as the name of a user is. The code of a problem of a Lightning web component, such as `LWC1503`, is a word of no
  list and is masked too. The sentence around them is shown.
- A word of the app can stand in a problem as part of something else, and is shown then. That tells nothing that the
  public files of the app do not hold.
- The tests run the tool against two mock orgs, with stand-ins for the creation and the delete, hold made-up problems
  with a user name, an id and a host against the masking, and run the script against a Git repository on the disk,
  also one whose tree holds a path that leads out of the folder and one whose branch moves between the two requests.
  They hold about a hundred texts of problems against what the step shows of them. The texts are written down from
  what is known of deploys, and none is recorded from an org.
- Not verified: whether the app deploys to an org with this definition, how Salesforce words the problems of the types it
  holds, whether an org with the language `en_US` words every problem in English, and whether a snapshot of such an
  org is complete. The first run shows each.
