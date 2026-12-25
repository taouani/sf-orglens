# 0033. What the live-org workflow may do in the test org, and what it may print

- Status: Accepted
- Date: 2026-11-12
- Decisions: none (made during the build)
- Changed by: [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md), which adds one step to what the test org is sent, in the pull request that builds the step: five components of the fixture project changed, and then back as the repository holds them
- Changed by: [0107](0107-the-rules-of-what-breaks-come-from-the-documentation.md), which adds requests of a new kind, in the pull request that builds them: validations of a delete or a change of type that are not made (`checkOnly`) and change no metadata
- Changed by: [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md), whose measure on the test org adds retrieves of profiles and permission sets, alone and with every component they can give access to, in the pull request that builds it
- Changed by: [0117](0117-what-run-40-changes-in-the-comparison.md), which lets the step "read" name the user permissions of Salesforce that an entry of a profile, a permission set or a muting permission set names, as the maintainer answered on 2 December 2026
- Changed by: [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md), which adds a step that deploys two public codebases to scratch orgs and prints names of their components, in the pull request that builds it
- Changed by: [0174](0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md), which makes the steps "dates" and "refresh" send 23 components of the fixture project changed and back, one of each type of the project that a refresh could take over but three types that give access, and two fields, where they sent five
- Changed by: [0176](0176-the-step-dates-changes-the-permission-sets-and-their-group.md), which makes the step "dates" send 26 components changed and back, a permission set, a muting permission set and their group beside the 23, makes the step "refresh" send the 23 without them, and lets it print how long each part of a snapshot took
- Changed by: [0177](0177-a-refresh-takes-over-the-access-components.md), which makes the step "refresh" take a second refresh and a second whole snapshot before it sends the files back, and print what each refresh did with the profiles, permission sets and their groups
- Changed by: [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md), which makes each snapshot of the step "refresh" ask the Dependency API, and the step print what each refresh kept of its rows and how its cross-check compares with that of the whole snapshot after it, in numbers, codes, names of metadata types and names of the fixture project
- Changed by: [0181](0181-the-live-org-workflow-logs-in-to-the-dev-hub.md), which makes the workflow log in to the Dev Hub of record 0147 too, in a step of its own, by hand and once a week
- Changed by: [0182](0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md), which adds the step "codebases": it deploys two public codebases to scratch orgs of their own, which it creates and deletes, and prints names of their components
- Changed by: [0186](0186-the-standard-model-is-taken-from-a-scratch-org.md), which adds the step "standard": it creates a scratch org of its own, describes its standard objects and deletes it, and keeps one file, the model of the standard objects, as an artifact for 7 days
- Changed by: [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md), which adds a step that deploys the reference app of the trial of process discovery to a scratch org of its own, in the pull request that builds it
- Changed by: [0246](0246-live-org-deploys-the-reference-app-of-the-process-trial.md), which builds that step: it prints names of the components of the app, and the text of each problem of its deploy with every word masked that is neither of the list of everyday words nor of the metadata of Salesforce nor of the files of the app

## Context

The project has one real Salesforce org: a Developer Edition org that holds nothing but the fixture project
(`docs/live-org-setup.md`). One workflow reaches it, with secrets that the environment `live-org` hands only to a
run from `main`. The repository is public, so the log of every run can be read by everyone.

Until now a step of that workflow printed codes and sentences of its own, and no text that OrgLens, a Salesforce
library or Salesforce wrote. That was enough for a step that only logs in. The Phase 0 plan asks for more: deploy
the fixture project, take a first real snapshot, and report what Salesforce does. A report that may hold no name of
a metadata type and no path of a file can say almost nothing. And a deploy changes an org, which nothing in this
repository did before.

A code review of the first version of these steps showed how easily a name of the org gets out: a step took a code
out of a sentence of the engine, and the name of a folder of the org stood where the code was expected.

## Decision

**What a step may do.** The fixture project `fixtures/billing-sfdx` is the only thing that is ever deployed, and
only to the test org. It is deployed as a whole, taken back as a whole on an error, and without running tests.
The deploy is a tool of the tests of the engine. OrgLens itself only reads, as before. A step may read the
metadata of the org through the engine. It keeps and uploads no file of the org: a snapshot goes to a temporary
folder and is removed. A step may also read what Salesforce knows about references through the Tooling API: the
rows of the Dependency API and the symbol tables of the Apex compiler, with the names behind their ids. These are
objects that describe metadata. No record of the data of the org is read, and nothing but the deploy writes. A
symbol table is read as the org holds it for a class that is saved. The other way to one, compiling a copy of a
class in the org, writes to the org and is not taken.

**What a step may print.** Sentences of its own, with values of these kinds, each checked by its form in one
place (`packages/engine/test/live/public-log.ts`):

- numbers,
- codes of OrgLens, of Salesforce and of the network,
- names of metadata types, of elements of a metadata file and of folders of the source format. They are the
  vocabulary of the Metadata API and the same in every org.
- names and paths of the fixture project, which the repository holds,
- the name of a user permission of Salesforce that an entry of a profile, a permission set or a muting permission
  set names, where the step "read" shows where such a file differs. It is the same in every org. That is what
  record [0117](0117-what-run-40-changes-in-the-comparison.md) adds to what a step may print.
- a message of Salesforce only if its whole text has a form the step lists and, where the form holds a name, the
  name is a word of the fixture project or of the platform,
- of a message in another form, the words of a short list of everyday words and nothing else: every other word,
  every number, everything in quotes or brackets and every path of a file is left out,
- of a component that is not of the fixture project, how its name is built: every run of letters, digits and
  underscores is written as `a`,
- of a file that could not be read as metadata, its first folder and the ending of its name where they are
  words of the source format, and how deep it lies,
- of a symbol table of a class of the fixture project, the names of its fields, and a method or a type whose
  every word is a word of the fixture project or of Apex,
- of a query of the Dependency API that failed, its condition: the three fields the engine asks by, the names
  of metadata types, and the number of ids in the place of the ids.

Never: a name of a component that is not of the fixture project, the address or the id of the org, a user name,
a token, a key, or any other message of Salesforce, of a library or of OrgLens.

**How that is kept.**

- A code is read from a field that holds a code, never out of a sentence. The engine therefore keeps the code of
  a refusal of Salesforce apart from its text (`details.code` of an issue).
- A line that holds a word of the settings of the login, of the address of the org or of its id is replaced as a
  whole.
- The work is done in a second process whose standard streams lead nowhere. It can only send lines of the log of
  the tool to the process of the step (`own-output.ts`). What a library writes, in whatever way, and what an error
  nobody caught says, cannot reach the log of the run.
- Tests run the tools against a mock org that holds components beside the fixture project, in the kinds of
  observation a snapshot makes, and check that none of their names comes out.

## Consequences

- A real run can be read by everyone, and says enough to be useful: types, counts, codes, times, and how the
  files of the fixture project come back.
- What Salesforce says in a form the step does not know is "not shown". It has to be read in the Setup of the org
  by the maintainer, and the list of forms grows from that.
- The guarantee rests on the log of the tool and on the lists of forms. A new sentence in a tool is a place where
  a value can get out, so every value goes through a check of its form, and a change to these files is reviewed
  with that in mind.
- The test org is changed by a workflow of this repository. It must stay an org that holds nothing else.
- Not verified: anything here against Salesforce itself before the first runs. The forms of the problems of a
  deploy are written from memory and from the documentation.

## What the first runs changed

The first runs on 2026-11-12 showed what the rule above had no answer for, and the record was extended on the
same day.

- A real org lists components it does not hand out: the first snapshot was partial for 223 components that are
  not of the fixture project, and six remarks of Salesforce had a form the step did not know. With "not shown"
  for all of them, the run could not say why. Hence the everyday words of a message and the form of a name in
  the list above. The words of the list are words a message is made of whatever it is about, and no other word
  comes out. A name that stands in a message without quotes can leave behind the words of the list it holds, and
  a name made of such words alone would be printed. This is the one place where a part of a name of the org can
  reach the log. It is kept because such words say nothing that the list does not hold.
- The step that reads the org failed for a partial snapshot. On a real org that is every run. It now fails when
  the snapshot does not end or when the fixture project is not whole in it, and says the rest in a warning.
- The probes of the Dependency API and of the symbol tables were added to what a step may do.
- The code review of these changes showed that the line about a file that could not be read printed the ending
  of the name of the file as the org wrote it. The first folder and the ending are now shown only where they are
  words of the source format, which no org chooses.
- The deploy of 15 November 2026 was the first that Salesforce refused. The step said "not shown" for both
  problems, whose messages had no form of the list, so the run could not say why. The step of the deploy now
  shows the everyday words of such a message, as the step that reads the org does, and a name in a known form may
  begin with `$`, as a global variable of a formula does. The list of everyday words got thirteen words of a
  problem with a formula (`formula`, `function`, `parameter`, `default`, `syntax`, `reference`, `use` and their
  forms). A problem of a known form that holds a name and is about something that is not a component of the
  fixture project is not searched for everyday words: the name itself could be one. The rule above is not
  changed by this.
- The first reading of the Dependency API in parts, on 17 November 2026, failed for 6 queries, and the run could
  not say which. The step that reads the org now shows the condition of a query that failed. A type is shown
  where its name has the form of a name of a metadata type, letters and digits, as the step already does for
  the types of rows. The name of a custom metadata type, which is a name of the org, has an underscore and is
  not shown. An id is never shown.

Phase 2 added to what a step may do, on 23 November 2026.

- The project is no longer sent as its files are: the outbound message of the project names a made-up user,
  because no user name of an org may stand in the repository, and the step of the deploy writes the user it logs
  in as in its place, in the copy it sends. That name reaches no line of the log.
- A step of its own sends one flow of the fixture project once more, as a draft that differs from the version the
  project holds, so that the org holds a flow with an active version and a newer one. That is the second thing
  that is ever deployed, and it is made of a file of the fixture project.
- The probe reads two more objects of the Tooling API that describe metadata, `FlowDefinition` and `Flow`: the
  flows of the org and their versions, for the names behind the ids of rows and for the number and the state of
  the versions of the flows of the fixture project. A flow that is not of the fixture project is counted and
  not named. The state of a version is shown where it has the form of a name of the Metadata API.
- The probe asks the Metadata API for the flow of the fixture project that has a draft, by its name, by its name
  with the number of a version, five at most, and for the file of its `FlowDefinition`, each in a retrieve of
  its own (`flow-versions.ts`, 23 November 2026). The maintainer decided that day that the active version of a flow is
  the one that is analysed, and an org hands out the draft for the name alone, so it has to be measured whether
  the active version can be asked for. A file that comes back is read in memory and not kept. The log shows of
  it its name where that is the name of the flow with or without a number, its size, its state, which of the two
  versions of the project it is, and the number of the active version a definition names. A file with another
  name is counted and not read. The state of a file and of a retrieve is shown only where it is one of the words
  the Metadata API has for it.
- The first deploy of the larger project, on 23 November 2026, was refused for two flows, and of both problems
  only the everyday words came out. The list of known forms got one for a flow in which an element is not
  supported when another element is set to a value. It is written from the everyday words of that run, not from a
  message that was seen, so it shows nothing until a problem has that form. Its three places take whatever has the
  form of a name, in quotes or not, and the check of the words lets through only words of the fixture project and
  of the platform, as for every form. Names of elements of a flow file and their values are such words. The rule
  above is not changed by this. The second deploy, on the same day, printed a problem of that form: it named a
  path of the fixture project that Salesforce does not support in a flow that runs before the save. That sentence
  of Salesforce is quoted in a test, in the README of the fixtures and in the note of the runs. It holds words of the platform and names
  of the fixture project and nothing else, and the public log had printed it.
- Phase 3 added, with decision record [0085](0085-an-org-describes-its-objects-through-the-rest-api.md), the
  descriptions of the objects of a snapshot, which the read step holds against those the mock org of the tests
  writes (`test/helpers/mock-descriptions.ts`). That file of the repository names standard fields and objects that
  are not of the fixture project, such as `User.ManagerId`, `Account.ParentId`, the child relationship
  `Account.Opportunities` and the objects `Organization` and `Profile` that a lookup points at. They are the same in
  every org and written for the purpose, so the log may name them as it names the fixture project: where a
  description of the org lacks one, and where its type, the objects of its lookup or the name of its relationship
  differ. A name that only the org has stays counted and not shown. Of a type of a field, the log shows the type where it has the form of a name, which is a word of the
  REST API. The rule above is widened by this to the names the repository writes for its mock org, and to nothing
  else.
- Phase 3 added, when the cross-check missed two pairs with a component that is not of the fixture
  project, a description of such a pair by its form (`missedOutsideLines` of `test/live/read-org.ts`): the types of
  its ends where they are types of the Metadata API, whether the component that refers is of a package, numbers of
  its file, of the components below it and of the places where the name of the one referred to stands in the file,
  the codes of the issues of the analysis on them, how the name of an object referred to ends, and the kinds and
  resolutions of the references of the analysis from them, with the types they lead to. The kinds and the
  resolutions are words of OrgLens (`core/references.ts`) and the same in every org: the rule above is widened by
  this to them, and to nothing else.

Phase 4 added, with decision records [0107](0107-the-rules-of-what-breaks-come-from-the-documentation.md),
[0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) and
[0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md), on 2 December 2026, requests of a new kind, one more
thing the test org is sent and more things a step may print.

- A step of its own asks the test org to validate deploys that it does not make (`checkOnly`,
  `test/live/validate-changes.ts`): for each component that a commit of the history of the fixture project
  (`fixtures/history`) takes away, a deploy that deletes it, and for the field whose type a commit changes, a deploy
  of that field as the commit writes it. Each is made of files of the repository. Salesforce checks such a deploy as it
  would one that is made, and makes nothing of it, so they change no metadata. The step reads of each answer of the
  org whether it says that the validation is only checked. On the first answer that does not, it asks the org to
  cancel the validation and stops at once. The rule above, that the fixture project is the only thing that is ever
  deployed, is not changed by this: a validation is not made.
- A problem of a validation is shown as a problem of a deploy is: whole if it has a known form, else its everyday
  words. Beside that, the step says which components of the fixture project the problem names: those whose name, the
  last part of their name after a dot or a slash, or that part in words, stands in the problem as a whole word. What
  it prints of them is their type and their name as answer key v4 writes them, not the text of the problem. Which
  of the names of the repository a message of Salesforce holds is the one thing of such a message that this adds to
  the log. Nothing of a name of the org is printed by it: what is printed is a name of the key, and a name of the key
  counts only where it stands as a whole word, so `Invoice_Recalculate_Copy` does not name `Invoice_Recalculate`.
  A name written as only a name is, with an underscore, a digit or a capital inside a word, counts in any case. A
  name that is a plain word, such as `Billing`, counts only as it is written and not before a word with a capital,
  as in `Billing Street`, and a last part only where it is written as a name and no dot or slash stands before it.
  Where names overlap, the longest counts. A name of the org that holds a name of the key in that way, such as a
  label `Billing` of a component of the org, makes the step name the component of the key: what that prints is
  still a name of the repository, and it can make a comparison with the key wrong, never the log less safe.
- A step of its own retrieves the profiles, permission sets, permission set groups and muting permission sets of the
  test org as decision record [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) has a snapshot
  do it, to measure what that gives (`test/live/measure-access.ts`): those of the fixture project alone, and then all
  of them with every component of the types they can give access to that the org lists, and every object that only a
  listed field or record type names. It reads the files in memory and keeps none, and reads the Dependency API as the
  probe step does, without the ids of the components. Of a file it prints the names of its elements, numbers of
  entries, the targets of the entries of the repository, which the repository writes, which child elements of such an
  entry the org writes otherwise or beside them, and whether an element with one value is as the repository writes
  it, never a value. A file of a component that is not of the fixture project is counted, and its name is not
  printed. That is what this step adds to what a step may print.
- A step of its own sends the test org 26 components of the fixture project changed, and then the same as the repository
  holds them, as decision records [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md),
  [0174](0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md) and
  [0176](0176-the-step-dates-changes-the-permission-sets-and-their-group.md) have it (`test/live/measure-dates.ts`): a
  comment in the code of a class, a trigger, a Visualforce page and component, an Aura and a Lightning web component, a
  line at the end of the text of an email template, and the label, the error message, the short description, the name or
  the description of two fields, a validation rule, an application, a label, a record of custom metadata, a custom
  permission, the folder of the email template, an external and a named credential, a Lightning page, a global value
  set, a quick action, a report type, a field update of workflow rules, a profile, a permission set, a muting permission
  set and the permission set group that holds both permission sets of the project and the muting one. It sends the other
  files of each as they are, of an object only the changed parts, without the object's own elements, and the files of
  the labels and of the workflow rules of one object whole. Both deploys run no test and are taken back as a whole where
  Salesforce refuses a part, and the second is sent whatever became of the first. The step lists the org before, between
  and after the two, as a snapshot does. Of the listing it prints for each type where something moved how many
  components it lists, how many have a date of change and how many dates moved, how many components have a new id, are
  new or are gone, and of a component of the fixture project or of an object of its fields whether its date moved and
  what Salesforce said of it in its answer to a deploy, never a date. That is what this step adds to what the test org
  is sent and to what a step may print.
- The step "refresh" sends 23 of them changed and back, all but the permission sets and their group, as record 0106 has
  it for a refresh (`test/live/refresh-org.ts`, records [0133](0133-what-a-refresh-takes-over.md) and 0176): it takes a
  snapshot of the test org, sends the 23 changed where that snapshot holds them as the repository does, takes a snapshot
  that refreshes the first and a whole one, and sends them back, whatever became of the snapshots once the deploy of the
  changed files was begun. It prints the times and counts of the three snapshots, how long each part of each snapshot
  took, how many components of each type the refresh took over, of each of the 23 whether the refresh took it over and
  whether its file holds the change and is as in the whole snapshot, and of what differs between the refresh and the
  whole snapshot, or between the first and the whole snapshot, the name and the path where it is of the fixture project,
  else the type of a component with a count, and of a file only a count. That is what this step adds to what a step may
  print.
