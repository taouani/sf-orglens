# Phase 4 plan: comparison and access

Status: **draft**, for your approval. Nothing of it is built.

Date: 2026-12-01
Parent document: [OrgLens re-architecture plan](re-architecture-plan.md)
Before it: [Phase 3 plan](phase-3.md), [Phase 3 report](../reports/phase-3.md) and the
[Phase 3 test plan](../test-plans/phase-3.md)

This plan is written by the AI assistant that builds the project, addressed to the maintainer. "I" is the
assistant and "you" is the maintainer.

## 1. Outcome

Phases 1 to 3 answer the first of the four questions of the goal statement, "what references this component?", for
the logic tier. Phase 4 starts on the other three: what breaks if a component is changed or deleted, what a pull
request or a change set affects before it is deployed, and who gains or loses access. At its end:

1. `orglens compare` compares two snapshots: two orgs, an org and a sandbox, an org and a branch of a repository,
   or two commits of one repository. It names each component that only one of them holds and each component that
   differs, and says what differs in it. It does not report what an org adds by itself, such as the default values
   it writes into almost every file of an object (finding 1).
2. A pull request or a change set is answered before it is deployed: the components it adds, deletes and changes,
   and for each of them what refers to it. The answer can be written as Markdown for a comment on the pull request,
   and the documentation has a workflow of GitHub Actions that does so (Q3).
3. An impact answer can be asked for a change: `--change delete` or `--change type:<new type>` says of each result
   whether Salesforce refuses the change because of it, whether it breaks when the change is made, or whether it is
   only reached (Q6).
4. Profiles, permission sets, permission set groups and muting permission sets are read whole, not in the part
   that the other components of a chunk let through (finding 3). Each of them `grants` what it gives access to:
   objects with their actions, fields with read and edit, Apex classes, Visualforce pages, custom permissions,
   tabs, applications, record types and flows (Q4).
5. `orglens access <component>` says which profiles, permission sets and groups give access to a component, and
   `orglens compare` says which of them gain or lose access between two snapshots. Each class says whether it runs
   `with sharing`, `without sharing` or `inherited sharing`, and each query and DML statement whether it checks
   the access of the user (Q7).
6. A snapshot of an org can be taken as a refresh of the one before: only what the org changed since is retrieved,
   and the rest is taken over (Q5).
7. What Phase 3 left open is done first (Q8).
8. Every answer still says what it does not cover. After this phase that is the presentation tier, record access
   (sharing rules, roles, queues and the owner of a record), the users who hold a permission (decision D4: only on
   request, and not in this phase), and what earlier phases do not read.
9. The results are proven in the ways of section 6.

## 2. What Phases 0 to 3 and the preparation of this plan found

| #   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Consequence                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **An org rewrites the files it hands out.** In Phase 0 the test org handed back 48 of the 65 files of the fixture project changed: it adds elements with default values to almost every object and field (`actionOverrides` with 30 overrides, `enableBulkApi`, `trackTrending`, `externalId` and `unique` on number and text fields), writes some characters as entities, drops the line end at the end of a class, and may put elements in another order ([real-org.md](../research/phase-0/real-org.md), section 3). Byte for byte, an org and its own repository never agree.                                                                                                                                                                                                                                                           | A comparison compares what a file means, not its bytes (Q2). The fixture project in the test org and in the repository is the first measure: it must compare as the same.                                                                                      |
| 2   | **The store keeps each content once.** A file is stored by the SHA-256 of its content (`store/blobs.ts`), and a snapshot is a list of paths to contents. Two snapshots of the same source that hold the same file share one row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Where both sides hold the same content, a comparison needs no reading: the hashes decide. Only the files that differ are read, which is what makes the target of 10 seconds possible for two large snapshots.                                                  |
| 3   | **Profiles and permission sets come back in part.** The documentation of the Metadata API says that a retrieve of a profile or a permission set holds only the permissions on components of the same retrieve: "For object or field permissions: you must also retrieve the associated object" ([salesforce-libs.md](../research/phase-0/salesforce-libs.md)). A snapshot retrieves in chunks, so a profile holds what its chunk let through. A snapshot of an org says so already, with the warning `ACCESS_INCOMPLETE` on both types, and record [0032](../adr/0032-reading-an-org.md) says that how they are read is to be decided before access impact (record [0014](../adr/0014-access-impact.md)) is built. In Phase 0 the test org listed 44 profiles. That a profile retrieved alone is almost empty is from memory, not measured. | A snapshot needs a retrieve of its own for them (Q4). Work package 1 measures on the test org what each way gives.                                                                                                                                             |
| 4   | **The workspace already holds several sources.** `orglens.toml` declares orgs, sandboxes and folders of repositories, and a repository with several orgs in sub-folders is declared as several sources with `paths` ([configuration.md](../configuration.md)). Keys do not contain the org, so the same component has the same key in every source. `sandbox_of` and `tracks` say which org a sandbox or a repository belongs to, and no command uses them yet.                                                                                                                                                                                                                                                                                                                                                                             | The roadmap item "multi-org workspace and repo sub-folder mapping" is built. This phase uses `sandbox_of` and `tracks` as the default pairs of a comparison, and adds what a comparison needs: a source of a repository read at another commit than its `ref`. |
| 5   | **The listing of an org gives a date of change.** A snapshot keeps for each listed component its id and the `lastModifiedDate` the org gave (`store/journal.ts`). Phase 0 found that it is the only signal of change an org without source tracking gives, and that its reliability per type is not known: some types are said to give the date of installation or none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | A refresh trusts the date only for the types where the test org shows that it moves with a change, and retrieves the others every time (Q5).                                                                                                                   |
| 6   | **The public codebases hold few permissions and much sharing.** By my count of files and of words in them, in the whole of each repository, comments included: 28 permission sets, 5 profiles, 1 permission set group and 9 files of sharing rules in the eight codebases. Of their 2,257 class files, 1,158 say `with sharing`, 174 `without sharing` and 143 `inherited sharing`, and 123 check access in some way (`isAccessible()`, `WITH SECURITY_ENFORCED`, `WITH USER_MODE`, `stripInaccessible` and the like).                                                                                                                                                                                                                                                                                                                      | The codebases can prove the reading of sharing and of the checks in breadth. For permissions they are thin: the fixture and the test org carry the proof, and an org of yours the scale.                                                                       |
| 7   | **The fixture holds no profile, no permission set and no change.** It holds one custom permission, which a validation rule and two flows check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Work package 1 adds permission sets, a group with a muting permission set, a profile if the test org lets a deploy create one, classes of each kind of sharing, and a history of changes in Git for the change sets.                                           |
| 8   | **Phase 3 left four things open with you** ([report](../reports/phase-3.md), "Open with you"): the 2 pairs the test org misses, the length of answers about classes, the describe helpers that are missed without a warning, and the made-up source of 1.6 million lines above both limits of pass mark 6.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Q8.                                                                                                                                                                                                                                                            |
| 9   | **The roadmap says what "breaks" means** (decision D3): reachability first, then rules for delete and data-type change. What Salesforce refuses to delete is in its documentation, and what it refuses to change is only partly. Nothing in the project deploys a change to an org except the fixture project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Q6: where the rules come from, and whether the test org may be asked to validate a change without making it.                                                                                                                                                   |
| 10  | **The targets of record 0037** for an org of 100,000 components: a comparison under 10 seconds and an incremental refresh under 5 minutes. Neither is built, so neither is measured. How the 100,000 are counted is still open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Work package 9 measures both on the synthetic org of the benchmark at twice the size of Phase 0, and the refresh on the test org.                                                                                                                              |

## 3. Scope

### In scope

| Work package               | Summary                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WP1 What Phase 3 left (Q8) | The limit of an answer and the mark of what comes only through calls, a warning where a name reaches a describe helper, and the 2 pairs of the test org                                                         |
| WP2 Fixture v4 and its key | Permission sets, a group, a muting permission set, a profile, kinds of sharing, checks of access, and a history of changes in Git, keyed before any reader of them, deployed to the test org and measured there |
| WP3 The comparison         | What a file means for each analysed type, the defaults an org adds, `orglens compare` and its JSON                                                                                                              |
| WP4 Change sets            | A repository read at a commit, the changes between two commits, their impact, Markdown for a pull request, a workflow of GitHub Actions in the documentation                                                    |
| WP5 What breaks            | `--change delete` and `--change type:<type>` on an impact answer, with the rules of Q6                                                                                                                          |
| WP6 Permissions read whole | The retrieve of Q4, and the readers of profiles, permission sets, groups and muting permission sets, with `grants`                                                                                              |
| WP7 Access                 | `orglens access`, gains and losses in `orglens compare`, sharing and checks of access in Apex (Q7)                                                                                                              |
| WP8 Refresh                | A snapshot that retrieves only what changed, for the types where the date of change holds (Q5)                                                                                                                  |
| WP9 Proof and measurements | The test org against the repository, change sets over the history of the fixture, refresh against a full snapshot, the permissions of the public codebases, the times of record 0037                            |
| WP10 Phase close           | Updated overall plan, test plan, phase report, the next pre-release, draft of the Phase 5 plan                                                                                                                  |

### Deliberately not in Phase 4

- Record access: sharing rules, the organisation-wide defaults, roles, queues, territories and who owns a record.
  The sharing rules are of the presentation tier and Phase 6 in the roadmap. The answer about access says that it
  is about permissions, not about records.
- The users who hold a profile or a permission set. Decision D4 (record [0014](../adr/0014-access-impact.md)) allows it only on request, and only as counts. It
  needs a query of records of users or of assignments, which the data rules forbid. Not in this phase.
- Deploying anything to an org, also a change set. OrgLens reads. Q6 asks only whether the tool of the tests may
  ask the test org to validate a change without making it.
- Rules for changes other than delete and a change of data type, such as a rename, a change of length or a
  picklist value that goes. They come after the gate, from what the two first rules show.
- A comparison of the presentation tier beyond its files: a layout or a report is compared as a file, without
  knowing its defaults, and the comparison says so.
- Security findings, such as a class `without sharing` that writes a field the user may not edit. That is the
  security rider, after the gate. This phase records the facts such a finding needs (Q7).
- The language model, the web UI, and any rider.

## 4. Questions for you

Nine questions. Each has my recommendation. The plan below is written for the recommended answers, and says where
another answer changes it. Your answers get decision records, as those of the Phase 3 plan did.

| #   | Question                                                                                                                                                                                                                                                      | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Recommendation                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | **One phase or two?** The roadmap gives Phase 4 six things: comparison, multi-org (built, finding 4), change sets, refresh, permissions with access, and the rules of what breaks. Phase 3 was one subject. This one is two: comparing snapshots, and access. | (a) One phase in the order of section 5, with one pre-release at its end. (b) Two: Phase 4 builds work packages 1 to 5 and 8, with a pre-release and a test plan, and Phase 4b builds 6 and 7 with their own plan. About 3 days more, for a close and a plan. (c) Access first, then comparison.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | (a). Access needs the comparison for gains and losses, so the order is fixed either way, and a pre-release in the middle can still be made if you want one.                                |
| Q2  | **What does a comparison compare?** Finding 1: an org adds defaults and writes characters and orders differently.                                                                                                                                             | (a) What a file means: the engine reads both files with its reader of XML, takes out the elements whose value is the default Salesforce writes for that type, folds how characters are written and the order of elements where the order has no meaning, and compares what is left, element by element. The defaults are a table per type in the engine, from the documentation of the Metadata API and from what the test org writes, with a test for each line. A type without a table is compared the same way without defaults, and the comparison says that a difference there may be a default. The references of the analysis are compared too. About 8 days. (b) Only what the analysis finds: components by key and their references. A change of a formula that keeps its names, or of a label, is not seen. About 3 days. (c) Bytes, after line ends and white space. Every object of an org differs from its repository. About 1 day.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | (a). (b) misses what a reviewer of a change set must see, and (c) gives an answer nobody can use between an org and a repository.                                                          |
| Q3  | **What is a change set for OrgLens?** The goal statement says "this pull request or change set". A change set of Salesforce is a thing of the org and is read only once it is uploaded. A pull request is a diff of two commits.                              | (a) Two commits of a repository: `orglens changes <source> --base <commit> --head <commit>` reads the source at both, compares them (Q2) and asks what refers to each change, in the snapshot of the org the source `tracks` where there is one, else in the head. Markdown for a comment, and an example workflow of GitHub Actions in the documentation that runs it on a pull request and posts the comment with the token of the workflow. About 4 days. (b) As (a), and also a `package.xml` with `destructiveChanges.xml` as the list of changes. About 2 days more. (c) As (a), and an uploaded change set read from the org. About 4 days more, and a request the engine does not make today.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | (a). Most teams that would run this in CI work from Git. (b) can follow when someone asks for it.                                                                                          |
| Q4  | **How are profiles and permission sets read whole?** Finding 3.                                                                                                                                                                                               | (a) After the chunks, a retrieve of its own that names every profile, permission set, group and muting permission set, with every component they can give access to: every object the org lists, standard ones named one by one, every class, page, tab, application, custom permission, flow and record type. What comes back of the other components is not kept, since the chunks hold them already. If it is too large it is split by permission sets, each part with all the other components. This is the same reading as for a repository (decision A5), and needs no new kind of request. It retrieves every object a second time, and objects are most of an org: 3,983 of the 5,010 files of the test org in Phase 0. Its time on a large org is not known. About 6 days. (b) Queries of the setup objects `PermissionSet`, `ObjectPermissions`, `FieldPermissions`, `SetupEntityAccess` and `PermissionSetGroupComponent`. They hold permissions and no business record, but they are queries of the data API, which the data rules forbid today: a decision record and a change of the rules. A repository is still read from its files, so an org and a repository are read two ways. Fast. About 5 days. (c) Every chunk also names every profile and permission set, and the parts that come back are merged into one file for each: each part holds the permissions on the components of its chunk. No component is retrieved twice, but every profile once per chunk, and the merge is code of OrgLens on a behaviour Salesforce does not document. A chunk that is split or retried changes the parts. About 8 days. | (a), measured on the test org in work package 2 and on an org of yours in the test plan. If it is too slow there, (c) or (b) is the way out, and I come back to you with the numbers.      |
| Q5  | **Is the incremental refresh built now?** Finding 5. The target is 5 minutes for 100,000 components.                                                                                                                                                          | (a) Yes: `orglens snapshot <source>` of an org with a complete snapshot before it lists the org, retrieves what is new or has another date of change, and for every other component takes over the files of the snapshot before. Types whose date the test org shows not to move, and the profiles and permission sets of Q4, are retrieved every time. `--full` takes a whole snapshot. The analysis runs over the whole new snapshot as before. The test org shows the dates only if something in it changes: the tool of the tests deploys the fixture project once more with a few files changed, which changes the rule of what is deployed (one more step, like the draft of a flow in Phase 2). About 6 days. (b) As (a) without the deploy: the dates are trusted for every type where the documentation does not say otherwise, and an org of yours shows the rest. (c) Not now: after the gate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | (a). A refresh that misses a change is a missed dependency, and the test org can show which dates move before anything trusts them.                                                        |
| Q6  | **Where do the rules of what breaks come from?** Decision D3: delete and data-type change.                                                                                                                                                                    | (a) From the documentation of Salesforce, one rule per kind of reference and type of component, each with its source in the decision record, and the cases of the fixture as tests. Each result gets a verdict: `refused` (Salesforce does not let the change be saved while this refers to it, such as Apex that names a field), `breaks` (it is saved and this fails when it runs, such as a name in a text), or `reached` (this is in the answer by a chain, and nothing says it breaks). The test org is not asked. About 6 days. (b) As (a), and the tool of the tests asks the test org to validate a deploy that deletes a component or changes a type, without making it (`checkOnly`), for each rule, and keeps the answer as the proof of the rule. A validation changes nothing in the org, but it is a request of a kind that is not made today: a line in the data rules and a record. About 3 days more. (c) Reachability only, no verdicts, as today.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | (b). A rule that says "refused" where Salesforce lets the change through is a missed dependency at the time of the change. The validation is the only way to know without changing an org. |
| Q7  | **How far does this phase go into sharing and checks of access in Apex?** The Phase 3 plan put `with sharing` and the checks of access in the code into Phase 4.                                                                                              | (a) Record them: a class carries its kind of sharing, and a query or DML statement whether it runs as the user (`WITH USER_MODE`, `AccessLevel.USER_MODE`, `WITH SECURITY_ENFORCED`, `stripInaccessible`) or after a check of `isAccessible()` and the like on the same object in the same method. The access answer for a field names the members that read or write it and how each runs. No finding. About 3 days. (b) As (a), and a member that writes a field in system mode without a check is flagged. That is a finding of the security rider, before the gate (decision F1). (c) Nothing of Apex in this phase.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | (a). It is what an answer about access needs, and it stays a fact, not a judgement.                                                                                                        |
| Q8  | **What Phase 3 left open** (finding 8).                                                                                                                                                                                                                       | (a) As the Phase 3 report recommends, in the first work package: an answer about what refers to a component can be limited (`--limit`), says how many results it left out, and marks each result that only calls lead to (`viaCalls`); a name handed to a method that hands it to a describe the class keeps is a `PATH_NOT_FOLLOWED`, so that it is no longer silent; the 2 pairs of the test org are corrected once you or the log has told me their form. Pass mark 6 of Phase 3 stays for NPSP, and an org of yours with much Apex decides the rest. About 3 days. (b) Only the warning. (c) None.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | (a).                                                                                                                                                                                       |
| Q9  | **Pass marks, and who reads.**                                                                                                                                                                                                                                | Proposed: (1) every entry of key v4 that is not stretch is found, nothing else, no negative hit, and the keys of Phases 1 to 3 still pass. (2) The snapshot of the test org compared with the snapshot of the fixture project in the repository: every component of the project is the same, and every difference outside it is a component the project does not hold. (3) For each commit of the history of work package 2, `orglens changes` names exactly the components the commit adds, deletes and changes. (4) A refresh of the test org after the second deploy holds the same components, files and references as a whole snapshot taken right after it. (5) Every profile, permission set and group of the public codebases is read without an error, and on the test org each permission set of the fixture comes back with every grant its file holds. (6) A comparison of two synthetic orgs of twice the size of Phase 0, which differ in 1 percent of their files, takes less than 10 seconds. The reading of a person: as for Phase 3, a colleague with Apex and administration, or you, reads ten entries of key v4 and the answer of `orglens changes` on one pull request of yours.                                                                                                                                                                                                                                                                                                                                                                                                                                 | Accept as proposed. If a mark is missed, the phase reports the gap and we decide together.                                                                                                 |

## 5. Work packages

Each package lists what is built and how it is accepted. "CI" means the checks run on Linux, macOS and Windows.
What I say here about profiles, permission sets, sharing and the rules of Salesforce is from its documentation and
from the files of the public codebases. Where the test org can confirm it, work package 2 asks.

### WP1 What Phase 3 left (Q8)

First, because it changes the answers that every later package builds on.

- `impact` takes `--limit <number>`: an answer about what refers to a component stops after that many results, in
  the order it finds them, and says how many it left out and that it is not complete. Without the option nothing
  changes. A result that only a chain of `calls` leads to, from the component asked about, is marked (`viaCalls`),
  and the text output can hide them with `--no-calls`.
- A text that the resolver of Apex follows into a method that hands it to `get` of a map the class keeps, where the
  map is filled from `Schema.getGlobalDescribe()`, leaves a `PATH_NOT_FOLLOWED` with the reason that the describe
  is kept by the class. The 91 places of NPSP and 46 of EDA of the search of Phase 3 are the measure: each gets the
  warning, or the note says why not.
- The 2 pairs of the test org: corrected once their form is known, or kept as the known gap. The log of run 37 points,
  as I read it, at the 2 standard objects the org lists and whose file did not come back
  ([real-org.md](../research/phase-3/real-org.md), section 10): if that is confirmed, an object the org lists is taken
  as an object also where no file of it came back, with a test against the mock org.

Accepted when the golden answers of Phase 3 are unchanged without the options, the new options have golden answers
of their own, and the search of Phase 3 counts the places with the warning. CI passes.

### WP2 Fixture v4 and its key

The key is written before the readers it scores, and is reviewed before they exist (records 0021 and 0029).

- **Permissions.** Two permission sets that give access of every kind: an object with each action, fields read and
  edit, classes, a page, a tab, an application, a custom permission, a record type and a flow. A permission set
  group of both with a muting permission set that takes one permission away. A custom profile, if the test org lets
  a deploy create one, else the permissions of a standard profile written as a file of the repository only.
- **Sharing.** Classes `with sharing`, `without sharing` and `inherited sharing`, an inner class without a keyword,
  queries `WITH USER_MODE` and `WITH SECURITY_ENFORCED`, DML `as user`, `stripInaccessible`, and a check of
  `isAccessible()` before a query.
- **Changes.** A script of the tests writes a history of commits over a copy of the project into a repository it
  makes (`test/helpers/git-repo.ts`): each commit adds, deletes or changes one component of each analysed type,
  and one changes the type of a field. The key says for each commit what it changes, and for the delete and the
  change of type the verdict of Q6 for each component that refers to it.
- **Key v4** holds the grants, the kinds of sharing and the checks, the changes of the history and the verdicts,
  and says what is not keyed. Every entry of an older version stays as it is there.
- **The test org.** "Live org" deploys the new files and measures, in one run you start: whether a profile and a
  permission set retrieved alone hold their permissions; what the retrieve of Q4 gives and how long it takes; which
  rows the Dependency API reports from and to a permission set; and the dates of change the listing gives. With
  answer (a) of Q5 a second step deploys the project once more with five changed files, and a second listing shows
  which dates moved. With answer (b) of Q6 a third step validates the deletes and changes of type of the key without
  making them.

Accepted when Salesforce takes the deploy, `fixture-key.test.ts` passes with the new key and the old ones, and the
run is written into a note: which way of Q4 gives the permissions whole, which dates move, and what the validations
say. The pull request of the fixture and the key is merged before work package 6 starts.

### WP3 The comparison (Q2)

- **What a file means.** For each analysed type, the elements that hold a value Salesforce writes when none is
  given, with that value, in one table of the engine (`engines/defaults.ts`), each line with its source: the
  documentation, or the file the test org gave back. Characters are compared after the entities are read, white
  space at the ends of a text is not compared, and elements of a list whose order Salesforce does not keep are
  compared as a set. Apex, JavaScript and the markup of components are compared as text, without the line end at the
  end of a file.
- **The comparison** (`engines/compare.ts`): two snapshots, joined by key. A component is `added`, `removed`,
  `changed` or the same. Where both files have the same content the hashes decide (finding 2). A changed component
  lists the elements that differ, with both values, and the references the analysis found only on one side. A
  difference in a type without a table, or in an element the table does not know, says that it may be a default.
- **`orglens compare <a> <b>`**: each side is a source with an optional snapshot number. With one source, the
  other side is the source it `tracks` or is a `sandbox_of`. Text output by type and JSON output with a schema.
  It ends with `0` whether or not the two differ, and with `5` where a side is partial: then it compares only what
  both sides hold, and says so.
- **A sandbox that is refreshed** gets a new org id, and today a source stands for the one org its first snapshot
  met (`ORG_MISMATCH`), which the overall plan leaves open for the phase that compares. I would let a source of the
  kind `sandbox` take a new org once `org_id` in `orglens.toml` names it: the snapshots of the old org stay, each
  with its org id, and a comparison across the refresh works, since keys do not hold the org. A reading of mine,
  for you to strike, with a record.
- **Not built:** a comparison of more than two snapshots, and history over time.

Accepted when the test org compares as the same as the repository for every component of the project, every line of
the table has a test, the comparison of a source with itself is empty, and the JSON schema and `docs/cli.md` hold
the new command. CI passes.

### WP4 Change sets (Q3)

- **A repository at a commit.** `orglens snapshot <source> --ref <commit>` reads a source of the kind `git` at
  another commit than its `ref`, as a snapshot of its own that names the commit. Nothing in the repository changes
  (record 0030).
- **`orglens changes <source> --base <commit> --head <commit>`**: two snapshots, their comparison, and for each
  component that is added, removed or changed, what refers to it. A removed component is asked about in the base,
  the others in the head, or in the latest snapshot of the org the source `tracks`, where one is there and `--in`
  names it. The answer counts the changes and the results, and says what it does not cover.
- **Markdown.** `--markdown` writes the answer as a comment for a pull request: a table of the changes, the
  results of each up to a limit, and what the answer does not cover. The file can be posted by any tool.
- **A gate for CI.** `--fail-on refused` ends the command with `3` where a change has a result that Salesforce would
  refuse it for (work package 5). The code `3` has been reserved for such a gate since Phase 0.
- **A workflow of GitHub Actions** in `docs/ci.md`, not in this repository's workflows: it installs the pre-release,
  runs `orglens changes` on the commits of a pull request, and posts the comment with the token of the workflow.
  It needs no secret and no org.

Accepted when each commit of the history of work package 2 gives exactly its changes, the answers of the changes
have golden files in JSON and Markdown, and the workflow runs in a repository of tests. CI passes.

### WP5 What breaks (Q6)

- **The rules** (`engines/rules.ts`): for a delete, and for a change of the data type of a field from one type to
  another, the verdict of each kind of reference and type of component that refers: `refused`, `breaks` or
  `reached`. Each rule has a line in the decision record with its source, and with (b) the validation of the test
  org.
- **`impact --change delete`** and **`--change type:<type>`** add the verdict to each result, and the answer sorts
  and counts by verdict. A result whose verdict the rules do not know is `reached`, and the answer says so.
- **In `orglens changes`**, a removed component gets the verdicts of a delete, and a field whose type changed the
  verdicts of that change.

Accepted when every verdict of key v4 is given, every rule has a test, and the validations of the test org agree
with every rule they cover. CI passes.

### WP6 Permissions read whole (Q4)

- **The retrieve.** After the chunks and before the cross-check, a snapshot of an org retrieves every profile,
  permission set, group and muting permission set with the components of section 4. What comes back of them takes
  the place of what the chunks held. It is journaled as a chunk is, so an interrupted snapshot continues it. Its time
  is counted in the summary of the snapshot.
- **The readers** (`extraction/permissions.ts`): a profile and a permission set `grants` each object with its
  actions in `attrs`, each field with read and edit, each class, page, tab, application, custom permission, record
  type, flow and custom metadata type they give access to, with the origin `parser:xml`. A group `contains` its
  permission sets, and a muting permission set takes away (`attrs.muted`). A profile also names its layouts per
  record type, which are of the presentation tier and are read as names only.
- **What is left out.** The user permissions of a profile, such as "Modify All Data", are kept as attributes of the
  profile, not as references: they name no component. Login hours, IP ranges and the like are not read.

Accepted when every grant of key v4 is found, every permission set of the fixture on the test org holds every grant
of its file, and every profile, permission set and group of the public codebases is read without an error. CI
passes.

### WP7 Access (Q7)

- **`orglens access <component>`**: the profiles, permission sets and groups that give access to an object, a
  field, a class, a page or a custom permission, with what they give, through which group, and what a muting
  permission set takes away. For a field it also names the members of Apex that read or write it, with the sharing
  of their class and whether the statement runs as the user.
- **Gains and losses.** `orglens compare --access` lists, for each profile and permission set, the grants one side
  has and the other lacks, by component. In `orglens changes` a pull request that changes a permission set says
  who gains and who loses access to what.
- **Sharing and checks in Apex.** The reader of Apex keeps the kind of sharing of each class, `inherited` where the
  class says nothing and is an inner class, and the resolver marks each query and DML statement that runs as the
  user or after a check of access on the same object in the same member.

Accepted when the answers of the fixture have golden files, the kinds of sharing and the checks of key v4 are found,
and the counts of the public codebases match finding 6 or the note explains the difference. CI passes.

### WP8 Refresh (Q5)

- **The listing first.** A snapshot of an org whose last snapshot is complete, of the same version of OrgLens,
  lists the org as before, then compares each listed component with the journal of that snapshot: a new id, or a
  date of change that is later, is retrieved. Every other component takes over its files from the snapshot before,
  which costs nothing in the store (finding 2). A component that is no longer listed is gone.
- **What is always retrieved:** the types whose date the test org shows not to move, standard objects, which an org
  lists with dates that do not follow their fields, and the permissions of work package 6.
- **What it says.** The snapshot names the snapshot it refreshed and how many components it took over. `--full`
  takes a whole snapshot. The analysis runs over the whole snapshot, as before.

Accepted when a refresh of the mock org after scripted changes holds what a whole snapshot holds, and the refresh
of the test org after the second deploy of work package 2 does too (pass mark 4). CI passes.

### WP9 Proof and measurements

- The test org against the repository (pass mark 2), with each difference outside the project explained by type.
- The history of changes (pass mark 3), and the change sets of the public codebases: for the last 20 commits of
  two codebases that touch metadata, `orglens changes` against the changes Git names by path.
- A refresh against a whole snapshot (pass mark 4).
- The permissions of the public codebases (pass mark 5), with counts by kind.
- The times: a comparison of two synthetic orgs (pass mark 6), the retrieve of the permissions and a refresh on the
  test org, and the memory of each.

Accepted when the note `docs/research/phase-4/` holds each number with how it was taken.

### WP10 Phase close

Updated overall plan, test plan with a run on an org of yours and a pull request of yours, phase report, the
pre-release `0.1.0-next.4` with its release notes, and the draft of the Phase 5 plan.

## 6. How the results are proven

| Proof                                  | What it shows                                                                            | Its weakness                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| The answer key of the fixture, v4      | Every grant, kind of sharing, change and verdict I could think of                        | I wrote the fixture, the key and the readers                     |
| The test org against the repository    | The comparison knows what an org adds, on a real org                                     | One small org of one edition, with the files of the project only |
| The history of changes in Git          | A change set names what it changes                                                       | Changes I wrote                                                  |
| A refresh against a whole snapshot     | A refresh misses nothing that a whole snapshot sees, on the changes of the second deploy | Five changed files on one org                                    |
| The validations of the test org (Q6 b) | Salesforce itself says which changes it refuses                                          | Only the cases of the key                                        |
| The public codebases                   | Permissions and sharing of code I did not write                                          | Few permissions                                                  |
| An org of yours, in the test plan      | Scale, and permissions and changes neither of us wrote                                   | Only you see the result                                          |
| The reading of a person (Q9)           | A second person                                                                          | Ten entries and one pull request                                 |

## 7. Pull requests and review

About fifteen pull requests, each from its own branch, each with a code review by a separate agent, merged when CI
is green on the three systems and every finding is resolved. Phase 3 planned about fifteen and needed 27.

Besides the records of your answers, the phase writes records for: the limit and the mark of calls (work package
1), the meaning of a file and the table of defaults (work package 3), a source of a repository read at another
commit and the output in Markdown (work package 4), the rules of what breaks (work package 5), the retrieve of
the permissions and `grants` (work package 6), the access answer (work package 7) and the refresh (work package 8).
`compare`, `changes` and `access` are new commands with JSON output, so each changes the schema and `docs/cli.md`
in its pull request.

## 8. Risks in this phase

| Risk                                                                                                   | Handling                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The table of defaults is never finished: each release of Salesforce can add an element with a default. | A difference in an element the table does not know is reported and marked as one that may be a default, never hidden. The test org, read again at each phase, shows new ones. |
| The retrieve of the permissions is slow or too large on a large org (Q4 a).                            | It is split by permission sets, journaled and continued. Its time is in the summary. If an org of yours shows it to be too slow, (b) of Q4 comes back to you with numbers.    |
| A refresh trusts a date that does not move, and misses a change.                                       | Only the types the test org shows are trusted. `--full` is always there, and the test plan compares a refresh of your org with a whole snapshot.                              |
| A rule of what breaks is wrong.                                                                        | Each rule names its source. With (b) of Q6 the test org validates each. A verdict the rules do not know is `reached`, never `refused` or `breaks` without a rule.             |
| A pull request in CI runs OrgLens on code that a stranger wrote.                                       | `orglens changes` only reads files and starts Git. The example workflow runs with read access and posts with the token of the workflow, and the documentation says so.        |
| Phase 4 is two subjects and can grow (Q1).                                                             | The list "not in Phase 4" is the boundary. Record access stays out. What an org of yours shows goes to the Phase 5 plan unless it breaks an outcome of this one.              |
| The test plans of Phases 2 and 3 are not run yet.                                                      | Work packages 1 to 5 do not rest on their readers. A defect they show is corrected before the next package that builds on it.                                                 |

## 9. Effort

The roadmap estimated Phase 4 at 5 to 7 weeks. This plan is about 10 weeks, for the recommended answers: 51.5 days.
The difference is the proof of each part on the test org, and the rules of what breaks, which the roadmap counted
small.

| Work package                      | Rough effort      |
| --------------------------------- | ----------------- |
| WP1 What Phase 3 left (Q8)        | 3 days            |
| WP2 Fixture v4 and its key        | 6 days            |
| WP3 The comparison (Q2 a)         | 8 days            |
| WP4 Change sets (Q3 a)            | 4 days            |
| WP5 What breaks (Q6 b)            | 9 days            |
| WP6 Permissions read whole (Q4 a) | 6 days            |
| WP7 Access (Q7 a)                 | 5 days            |
| WP8 Refresh (Q5 a)                | 6 days            |
| WP9 Proof and measurements        | 3 days            |
| WP10 Phase close                  | 1.5 days          |
| **Total**                         | **about 52 days** |

These are developer-days as the overall plan counts them. Phase 3 was estimated at about 50 and was built in six
calendar days. Elapsed time depends on how fast you can answer, start "Live org" and run the test plans.

## 10. What you will be asked to do

1. Answer Q1 to Q9 and approve this plan.
2. Run the test plans of Phases 2 and 3. This phase does not wait for them.
3. Start "Live org" once the fixture of work package 2 is merged, and again for the refresh and the permissions.
4. Review the pull requests you want to look at. Merging is done by the assistant under the rule of Phase 0.
5. At the end, run the Phase 4 test plan. Its main steps are `orglens compare` of an org of yours with its
   repository or a sandbox, `orglens changes` on a pull request of yours, and `orglens access` for fields whose
   permissions you know. If the org is a client's, the client's permission comes first, and nothing of it goes into
   an issue or a chat.
