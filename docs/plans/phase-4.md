# Phase 4 plan: comparison and access

Status: **built** on 3 December 2026. You approved the plan on 1 December 2026, taking the recommended answer to each
of the ten questions of section 4. The answers are written in below section 4, and seven of them have decision records
(0103 to 0109). The plan was written for the recommended answers, so its work packages stand as they were drafted, with
one correction in work package 7 that the record of Q7 explains. All ten work packages are built, in the pull requests
and the 25 more decision records (0110 to 0134) that the table below names. The [phase report](../reports/phase-4.md)
says for every pass mark and acceptance criterion whether it is met, and lists where the build departs from this plan.
The [test plan](../test-plans/phase-4.md) holds the checks you can run. Pass mark 6 is missed: on 3 December 2026 you
chose to report the gap and make the comparison faster at the correctness gate.

| Work package                    | Built                                                                                                                 | Decision records             | Pull requests        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------- |
| WP1 What Phase 3 left (Q8)      | 1 and 2 December 2026, in three parts                                                                                 | 0110 to 0112                 | 139, 140, 141        |
| WP2 Fixture v4 and its key      | 2 December 2026, in four parts. Run 38 deployed the 157 components at the first attempt, and run 39 measured Q4 to Q6 | 0105 to 0107 (from the plan) | 142 to 146, 149      |
| WP3 The comparison (Q2)         | 2 December 2026, in four parts and fixes after runs 40 and 41. Run 42 met pass mark 2                                 | 0113 to 0117                 | 150 to 155, 157, 159 |
| WP4 Change sets (Q3)            | 2 December 2026, in three parts                                                                                       | 0118 to 0121                 | 156, 158, 160        |
| WP5 What breaks (Q6)            | 3 December 2026, in three parts                                                                                       | 0122 to 0124                 | 161, 162, 163        |
| WP6 Permissions read whole (Q4) | 3 December 2026, in three parts and two fixes after runs 43 and 44                                                    | 0125 to 0129                 | 164 to 169           |
| WP7 Access (Q7)                 | 3 December 2026, in four parts                                                                                        | 0130 to 0132                 | 170, 171, 172, 174   |
| WP8 Refresh (Q5)                | 3 December 2026, in two parts and a fix after run 45. Run 46 held the refresh against a whole snapshot (pass mark 4)  | 0133                         | 177, 178, 179        |
| WP9 Proof and measurements      | 3 December 2026. Pass mark 6 is missed by 0.5 to 1.9 seconds                                                          |                              | 180, 181             |
| WP10 Phase close                | 3 and 4 December 2026: the version `0.1.0-next.4` is set and published on your word, and the plan of the gate drafted |                              | 183 to 187           |

Pull request 138 records your answers. Pull request 176 keeps the temporary files of CI on the disk of the workspace on
Windows, and 182 keeps a compile cache so that the start-up check holds on slow runners of CI (record 0134, your choice
of 3 December 2026).

Date: 2026-12-01, with the answers and the approval written in on the same day, and the status on 2026-12-04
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
   and for each of them what refers to it, with `orglens impact --base <commit> --head <commit>`, the impact of a
   change set that record 0016 names. The answer can be written as Markdown for a comment on the pull request, and
   the documentation has a workflow of GitHub Actions that does so (Q3).
3. An impact answer can be asked for a change: `--change delete` or `--change type:<new type>` says of each result
   whether Salesforce refuses the change because of it, whether it breaks when the change is made, whether it is
   only reached, or whether no rule knows (Q6).
4. Profiles, permission sets, permission set groups and muting permission sets are read whole, not in the part
   that the other components of a chunk let through (finding 3). Each of them `grants` what it gives access to:
   objects with their actions, fields with read and edit, Apex classes, Visualforce pages, custom permissions, tabs,
   applications, record types, flows and custom metadata types (Q4).
5. `orglens access <component>` says which profiles, permission sets and groups give access to a component, and
   `orglens compare` says which of them gain or lose access between two snapshots. Each class says whether it is
   declared `with sharing`, `without sharing` or `inherited sharing`, and each query and DML statement whether it
   checks the access of the user (Q7). The keyword is recorded; which records a user can see is not computed.
6. A snapshot of an org can be taken as a refresh of the one before: only what the org changed since is retrieved,
   and the rest is taken over (Q5).
7. What Phase 3 left open is done first (Q8).
8. Every answer still says what it does not cover. After this phase that is the presentation tier, record access
   (sharing rules, roles, queues and the owner of a record), the users who hold a permission (decision D4: only on
   request, and not in this phase), the user permissions that give access without a grant on the component, and what
   earlier phases do not read.
9. The results are proven in the ways of section 6.

## 2. What Phases 0 to 3 and the preparation of this plan found

| #   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Consequence                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **An org rewrites the files it hands out.** In Phase 0 the test org handed back 48 of the 65 files of the fixture project changed, and 17 as they were: it adds elements with default values to almost every object and field (`actionOverrides` with 30 overrides, `enableBulkApi`, `trackTrending`, `externalId` and `unique` on number and text fields), writes some characters as entities, drops the line end at the end of a class, and may put elements in another order ([real-org.md](../research/phase-0/real-org.md), section 3).                                                                                                                                                                                                                                                                                                | A comparison compares what a file means, not its bytes (Q2). The fixture project in the test org and in the repository is the first measure: it must compare as the same.                                                                                                                                        |
| 2   | **The store keeps each content once.** A file is stored by the SHA-256 of its content (`store/blobs.ts`), and a snapshot is a list of paths to contents. Two snapshots of the same source that hold the same file share one row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Where both sides hold the same content, a comparison needs no reading: the hashes decide. That helps two snapshots of one source, or of an org and a sandbox of it. An org and its repository differ in most files of objects (finding 1), so there every such file is read: work package 9 measures both cases. |
| 3   | **Profiles and permission sets come back in part.** The documentation of the Metadata API says that a retrieve of a profile or a permission set holds only the permissions on components of the same retrieve: "For object or field permissions: you must also retrieve the associated object" ([salesforce-libs.md](../research/phase-0/salesforce-libs.md)). A snapshot retrieves in chunks, so a profile holds what its chunk let through. A snapshot of an org says so already, with the warning `ACCESS_INCOMPLETE` on both types, and record [0032](../adr/0032-reading-an-org.md) says that how they are read is to be decided before access impact (record [0014](../adr/0014-access-impact.md)) is built. In Phase 0 the test org listed 44 profiles. That a profile retrieved alone is almost empty is from memory, not measured. | A snapshot needs a retrieve of its own for them (Q4). Work package 2 measures on the test org what each way gives.                                                                                                                                                                                               |
| 4   | **The workspace already holds several sources.** `orglens.toml` declares orgs, sandboxes and folders of repositories, and a repository with several orgs in sub-folders is declared as several sources with `paths` ([configuration.md](../configuration.md)). Keys do not contain the org, so the same component has the same key in every source. `sandbox_of` and `tracks` say which org a sandbox or a repository belongs to, and no command uses them yet.                                                                                                                                                                                                                                                                                                                                                                             | The roadmap item "multi-org workspace and repo sub-folder mapping" is built. This phase uses `sandbox_of` and `tracks` as the default pairs of a comparison, and adds what a comparison needs: a source of a repository read at another commit than its `ref`.                                                   |
| 5   | **The listing of an org gives a date of change.** A snapshot keeps for each listed component its id and the `lastModifiedDate` the org gave (`store/journal.ts`). The Phase 0 note on the Salesforce libraries says that it is the only portable signal of change for an org without source tracking, and that its reliability per type is not verified. That some types give the date of installation or none is from memory `[unverified]`.                                                                                                                                                                                                                                                                                                                                                                                               | A refresh trusts the date only for the types where the test org shows that it moves with a change, and retrieves the others every time (Q5).                                                                                                                                                                     |
| 6   | **The public codebases hold few permissions and much sharing.** By my count of files, in the whole of each repository: 43 permission sets, 28 profiles, 1 permission set group, no muting permission set and 11 files of sharing rules. In the package folders of `fixtures/corpora.toml`, which a snapshot reads, there are 19 permission sets, 1 group, and no profile and no file of sharing rules. Of the 2,074 class files there, 1,120 say `with sharing`, 93 `without sharing` and 143 `inherited sharing`, and 135 hold a check of access: `isAccessible()`, `isCreateable()`, `isUpdateable()`, `isDeletable()`, `SECURITY_ENFORCED`, `WITH USER_MODE`, `AccessLevel.USER_MODE`, `stripInaccessible` or `as user`. Words were searched for without case, comments included.                                                        | The codebases can prove the reading of sharing and of the checks in breadth. For permissions they are thin, and their profiles lie outside the package folders: the reader is tested on every such file of the whole repositories, and the fixture and the test org carry the proof, an org of yours the scale.  |
| 7   | **The fixture holds no profile, no permission set, no tab, no application and no history of changes.** It holds one custom permission, which a validation rule, two flows and a Lightning web component check. It already has a class `without sharing` and one `inherited sharing`, queries `WITH USER_MODE` and with `AccessLevel.USER_MODE`, DML `as user`, and a check of `isAccessible()`.                                                                                                                                                                                                                                                                                                                                                                                                                                             | Work package 2 adds permission sets, a group with a muting permission set, a profile if the test org lets a deploy create one, a tab and an application, `WITH SECURITY_ENFORCED` and `stripInaccessible`, and a history of changes in Git for the change sets. Its inner classes already say no keyword.        |
| 8   | **Phase 3 left four of the things open with you** ([report](../reports/phase-3.md), "Open with you", items 4 to 7): the 2 pairs the test org misses, which are read now as pairs to `AggregateResult`, the made-up source of 1.6 million lines above both limits of pass mark 6, the length of answers about classes, and the describe helpers that are missed without a warning.                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Q8.                                                                                                                                                                                                                                                                                                              |
| 9   | **The roadmap says what "breaks" means** (decision D3): reachability first, then rules for delete and data-type change. What Salesforce refuses to delete is in its documentation, and what it refuses to change is only partly. Nothing in the project deploys a change to an org except the fixture project.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Q6: where the rules come from, and whether the test org may be asked to validate a change without making it.                                                                                                                                                                                                     |
| 10  | **The targets of record 0037** for an org of 100,000 components: a comparison under 10 seconds and an incremental refresh under 5 minutes. Neither is built, so neither is measured. How the 100,000 are counted is still open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Work package 9 measures the comparison on the synthetic org of the benchmark at the size the Phase 1 plan reads into the target, and the refresh on the test org. The refresh at the size of the target is not measured in this phase.                                                                           |

## 3. Scope

### In scope

| Work package               | Summary                                                                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WP1 What Phase 3 left (Q8) | The limit of an answer and the mark of what comes only through calls, a warning where a name reaches a describe helper, and the 2 pairs of the test org                                                                                                         |
| WP2 Fixture v4 and its key | Permission sets, a group, a muting permission set, a profile, a tab, an application, the kinds of sharing and checks of access the fixture lacks, and a history of changes in Git, keyed before any reader of them, deployed to the test org and measured there |
| WP3 The comparison         | What a file means for each analysed type, the defaults an org adds, `orglens compare` and its JSON, and a sandbox after its refresh (Q10)                                                                                                                       |
| WP4 Change sets            | A repository read at a commit, the changes between two commits, their impact with `orglens impact --base --head`, Markdown for a pull request, a workflow of GitHub Actions in the documentation                                                                |
| WP5 What breaks            | `--change delete` and `--change type:<type>` on an impact answer, with the rules of Q6                                                                                                                                                                          |
| WP6 Permissions read whole | The retrieve of Q4, and the readers of profiles, permission sets, groups and muting permission sets, with `grants`                                                                                                                                              |
| WP7 Access                 | `orglens access`, gains and losses in `orglens compare`, sharing and checks of access in Apex (Q7)                                                                                                                                                              |
| WP8 Refresh                | A snapshot that retrieves only what changed, for the types where the date of change holds (Q5)                                                                                                                                                                  |
| WP9 Proof and measurements | The test org against the repository, change sets over the history of the fixture and of two codebases, refresh against a whole snapshot, the permissions of the public codebases, the times of record 0037                                                      |
| WP10 Phase close           | Updated overall plan, test plan, phase report, the next pre-release, draft of the plan of the correctness gate                                                                                                                                                  |

### Deliberately not in Phase 4

- Record access: sharing rules, the organisation-wide defaults, roles, queues, territories and who owns a record.
  The sharing rules are of the presentation tier and Phase 6 in the roadmap. The keyword `with sharing` of a class is
  recorded, and which records it lets a user see is not computed. The answer about access says that it is about
  permissions, not about records.
- The users who hold a profile or a permission set. Decision D4 (record [0014](../adr/0014-access-impact.md))
  allows it only on request, and only as counts. It needs a query of records of users or of assignments, which the
  data rules forbid. Not in this phase.
- Deploying anything to an org other than the fixture project to the test org, also a change set. OrgLens reads.
  Two recommendations add a step to the tool of the tests, each with a line in the data rules and a record: Q5 (a)
  deploys a few files of the fixture project changed and then as they are, and Q6 (b) asks the test org to
  validate a change without making it.
- Rules for changes other than delete and a change of data type, such as a rename, a change of length or a
  picklist value that goes. They come after the gate, from what the two first rules show.
- A comparison of the presentation tier beyond its files: a layout or a report is compared as a file, without
  knowing its defaults, and the comparison says so.
- Security findings, such as a class `without sharing` that writes a field the user may not edit. That is the
  security rider, which decision F1 puts after the gate. This phase records the facts such a finding needs (Q7).
- The language model, the web UI, and any rider.

## 4. Questions for you

Ten questions. Each has my recommendation. The plan below is written for the recommended answers, and says where
another answer changes it. Your answers get decision records, as those of the Phase 3 plan did.

| #   | Question                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Recommendation                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | **One phase or two?** The roadmap gives Phase 4 six things: comparison, multi-org (built, finding 4), change sets, refresh, permissions with access, and the rules of what breaks. Phase 3 was one subject. This one is two: comparing snapshots, and access.                                                                                                                                                                                                            | (a) One phase in the order of section 5, with one pre-release at its end. (b) Two: Phase 4 builds work packages 1 to 5 and 8, with a pre-release and a test plan, and Phase 4b builds 6 and 7 with their own plan. About 3 days more, for a close and a plan. (c) Access first, then comparison.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | (a). Access needs the comparison for gains and losses, so the order is fixed either way, and a pre-release in the middle can still be made if you want one.                                                     |
| Q2  | **What does a comparison compare?** Finding 1: an org adds defaults and writes characters and orders differently.                                                                                                                                                                                                                                                                                                                                                        | (a) What a file means: the engine reads both files with its reader of XML, takes out the elements whose value is the default Salesforce writes for that type, folds how characters are written and the order of elements where the order has no meaning, and compares what is left, element by element. The defaults are a table per type in the engine, from the documentation of the Metadata API, each line with its source. The test org shows which elements it adds: the public log names them and says whether the table explains each, and never prints a value (record 0033). A type without a table is compared the same way without defaults, and the comparison says that a difference there may be a default. The references of the analysis are compared by their two ends, kind and `op`, not by place or tier, since an org adds elements and checks names against its descriptions. About 8 days. (b) Only what the analysis finds: components by key and their references. A change of a formula that keeps its names, or of a label, is not seen. About 3 days. (c) Bytes, after line ends and white space. 48 of the 65 files of the fixture project differ between the test org and the repository. About 1 day.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | (a). (b) misses what a reviewer of a change set must see, and (c) gives an answer nobody can use between an org and a repository.                                                                               |
| Q3  | **What is a change set for OrgLens?** The goal statement says "this pull request or change set". A pull request is a diff of two commits. A change set of Salesforce is a thing of the org. As far as I know, an outbound change set can be retrieved by its name as a package is (`packageNames`), which the retrieve of the engine can already ask for `[unverified]`. Record 0016 names the impact of a change set as a use of `impact`, not as a command of its own. | (a) Two commits of a repository: `orglens impact --base <commit> --head <commit>` on a source of the kind `git` reads the source at both, compares them (Q2) and asks what refers to each change, in the head, or with `--in <source>` in the latest snapshot of that source, such as the org the repository `tracks`. Markdown for a comment, and an example workflow of GitHub Actions in the documentation that runs it on a pull request and posts the comment. About 4 days. (b) As (a), and also a `package.xml` with `destructiveChanges.xml` as the list of changes. About 2 days more. (c) As (a), and an outbound change set retrieved from the org by its name and compared with the latest snapshot of that org. About 3 days more, if the retrieve by name works for a change set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | (a). Most teams that would run this in CI work from Git. (b) and (c) can follow when someone asks for them.                                                                                                     |
| Q4  | **How are profiles and permission sets read whole?** Finding 3.                                                                                                                                                                                                                                                                                                                                                                                                          | (a) After the chunks, a retrieve of its own that names every profile, permission set, group and muting permission set, with every component they can give access to: every object the org lists, standard ones named one by one, every class, page, tab, application, custom permission, flow, record type and custom metadata type. What comes back of the other components is not kept, since the chunks hold them already. This is the same reading as for a repository (decision A5), and needs no new kind of request. Its cost: every object, class, page and flow is retrieved a second time, and objects are most of an org: 3,983 of the 5,010 files of the test org in Phase 0. If it passes the limits of a retrieve (10,000 files, 39 MB zipped, 600 MB unzipped), it is split by permission sets, each part with all the other components, so the objects are retrieved once per part. Once the other components alone pass the limits, (a) does not work and only (c) or (b) does. Its time on a large org, and what it adds to the 60 minutes of a first snapshot, are not known. About 6 days. (b) Queries of the setup objects `PermissionSet`, `ObjectPermissions`, `FieldPermissions`, `SetupEntityAccess` and `PermissionSetGroupComponent`. They hold permissions and no business record, but they are queries of the data API, which the data rules forbid today: a decision record and a change of the rules. A repository is still read from its files, so an org and a repository are read two ways. Fast. About 5 days. (c) Every chunk also names every profile and permission set, and the parts that come back are merged into one file for each: each part holds the permissions on the components of its chunk. No component is retrieved twice, but every profile once per chunk, and the merge is code of OrgLens on a behaviour Salesforce does not document. A chunk that is split or retried changes the parts. About 8 days. | (a), measured on the test org in work package 2 and on an org of yours in the test plan. If it is too slow or too large there, (c) or (b) is the way out, and I come back to you with the numbers.              |
| Q5  | **Is the incremental refresh built now?** Finding 5. The target is 5 minutes for 100,000 components.                                                                                                                                                                                                                                                                                                                                                                     | (a) Yes: `orglens snapshot <source>` of an org with a snapshot before it, complete or partial, lists the org, retrieves what is new, has another date of change or did not come back before, and for every other component takes over the files of the snapshot before. Types whose date the test org shows not to move are retrieved every time. With (a) of Q4 the permissions are retrieved every time, with every object, so a refresh costs at least the objects of a whole snapshot, and the 5 minutes of the target are out of reach where the objects alone take longer. A refresh of the permissions that retrieves less is not built in this phase. `--full` takes a whole snapshot. The analysis runs over the whole new snapshot as before. The test org shows the dates only if something in it changes: the tool of the tests deploys five files of the fixture project changed, lists the org, and deploys them back as they are, which changes the rule of what is deployed (one more step, like the draft of a flow in Phase 2). About 6 days. (b) As (a) without the deploy: the dates are trusted for every type where the documentation does not say otherwise, and an org of yours shows the rest. (c) Not now: after the gate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | (a). A refresh that misses a change is a missed dependency, and the test org can show which dates move before anything trusts them. The cost of the permissions is measured, and the target at size stays open. |
| Q6  | **Where do the rules of what breaks come from?** Decision D3: delete and data-type change.                                                                                                                                                                                                                                                                                                                                                                               | (a) From the documentation of Salesforce, one rule per kind of reference and type of component, each with its source in the decision record, and the cases of the fixture as tests. Each result gets a verdict: `refused` (Salesforce does not let the change be saved while this refers to it, such as Apex that names a field), `breaks` (it is saved and this fails when it runs, such as a name in a text), `reached` (this is in the answer by a chain, and a rule says that it does not break), or `unknown` (no rule covers this kind of reference and type). The test org is not asked. About 6 days. (b) As (a), and the tool of the tests asks the test org to validate a deploy that deletes a component or changes a type, without making it (`checkOnly`), for each rule, and keeps the answer as the proof of the rule. A validation changes no metadata of the org. As far as I know it shows in the deployment status of the org `[unverified]`. It is a request of a kind that is not made today: a line in the data rules and a record. About 3 days more. (c) Reachability only, no verdicts, as today.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | (b). A rule that says "refused" where Salesforce lets the change through is a missed dependency at the time of the change. The validation is the only way to know without changing an org.                      |
| Q7  | **How far does this phase go into sharing and checks of access in Apex?** The Phase 3 plan put `with sharing` and the checks of access in the code into Phase 4.                                                                                                                                                                                                                                                                                                         | (a) Record them: a class carries its kind of sharing, and a query or DML statement whether it runs as the user (`WITH USER_MODE`, `AccessLevel.USER_MODE`, `WITH SECURITY_ENFORCED`, `stripInaccessible`, `as user`) or after a check of `isAccessible()` and the like on the same object in the same method. The access answer for a field names the members that read or write it and how each runs. No finding. About 3 days. (b) As (a), and a member that writes a field in system mode without a check is flagged. That is a finding of the security rider, which decision F1 puts after the gate. (c) Nothing of Apex in this phase.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | (a). It is what an answer about access needs, and it stays a fact, not a judgement.                                                                                                                             |
| Q8  | **What Phase 3 left open** (finding 8).                                                                                                                                                                                                                                                                                                                                                                                                                                  | (a) In the first work package: an answer about what refers to a component can be limited (`--limit`), says how many results it left out, and marks each result that only calls lead to (`viaCalls`); a name handed to a method that hands it to a describe the class keeps is a `PATH_NOT_FOLLOWED`, so that it is no longer silent; the 2 pairs of the test org, to `AggregateResult`, are counted apart with a reason. The Phase 3 report recommended the limit and the mark after part H of its test plan shows whether such answers are readable on an org of yours. I put them first because the rules of what breaks and the impact of a change set give the same long answers about classes, and the limit changes nothing without the option: what part H shows can still change the mark. Pass mark 6 of Phase 3 stays for NPSP, and an org of yours with much Apex decides the rest. About 3 days. (b) Only the warning, and the limit and the mark after part H. (c) None.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | (a).                                                                                                                                                                                                            |
| Q9  | **Pass marks, and who reads.**                                                                                                                                                                                                                                                                                                                                                                                                                                           | Proposed: (1) every entry of key v4 that is not stretch is found, nothing else, no negative hit, and the keys of Phases 1 to 3 still pass. (2) The snapshot of the test org compared with the snapshot of the fixture project in the repository: every component of the project is the same, but for the user of the outbound message, which the tool of the tests changes on the way, and every difference outside it is a component the project does not hold. (3) For each commit of the history of work package 2, `orglens impact --base --head` names exactly the components the commit adds, deletes and changes. (4) A refresh of the test org after the deploy of the changed files holds the same components, files and references as a whole snapshot taken right after it. (5) Every profile, permission set and group of the whole repositories of the public codebases is read without an error, and on the test org each permission set of the fixture comes back with every grant its file holds. (6) A comparison of two synthetic orgs at the size the Phase 1 plan reads into record 0037 (factor 2 of the benchmark), which differ in 1 percent of their files, takes less than 10 seconds; the same orgs with every file of an object different are measured and reported, without a mark. (7) With (b) of Q6, every rule the validations of the test org cover agrees with what Salesforce says. The reading of a person: as for Phase 3, a colleague with Apex and administration, or you, reads ten entries of key v4 and the answer of `orglens impact --base --head` on one pull request of yours.                                                                                                                                                                                                                                                                                                                                      | Accept as proposed. If a mark is missed, the phase reports the gap and we decide together.                                                                                                                      |
| Q10 | **What does a refreshed sandbox become?** A refresh of a sandbox gives it a new org id, and today a source stands for the one org its first snapshot met (`ORG_MISMATCH`). The overall plan leaves this open for the phase that compares.                                                                                                                                                                                                                                | (a) A source of the kind `sandbox` takes the new org once `org_id` in `orglens.toml` names it. The snapshots of the old org stay, each with its org id, so a comparison across the refresh works, since keys do not hold the org. The org id moves from the source to each snapshot: a migration of the store. About 1.5 days. (b) A refreshed sandbox is declared as a new source, and the old one stays as it is. Nothing is built; a comparison across the refresh names two sources.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | (a). A sandbox is refreshed often, and its name in `orglens.toml` should not have to change each time.                                                                                                          |

### Your answers, 1 December 2026

You chose one option on a card, which took the recommended answer to each question: "Q1 a, Q2 a, Q3 a, Q4 a, Q5 a,
Q6 b, Q7 a, Q8 a, Q9 as proposed, Q10 a". The recommendations are those of the last column of the table above.

| #   | Your answer | What it means                                                                                                                                                                                                                                                                                                                                 | Where it is recorded                                                                  |
| --- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Q1  | (a)         | One phase in the order of section 5, with one pre-release at its end. A pre-release in the middle can still be made if you want one.                                                                                                                                                                                                          | Here                                                                                  |
| Q2  | (a)         | A comparison reads both files with the reader of XML, takes out the elements whose value is the default Salesforce writes, folds how characters are written and the order where it has no meaning, and compares what is left, element by element. The defaults are a table per type with a source for each line.                              | Record [0103](../adr/0103-a-comparison-compares-what-a-file-means.md)                 |
| Q3  | (a)         | A change set is two commits of a repository: `orglens impact --base <commit> --head <commit>`, with `--in <source>`, Markdown for a comment, and an example workflow of GitHub Actions in the documentation. A `package.xml` and an outbound change set are not read.                                                                         | Record [0104](../adr/0104-the-impact-of-a-change-set-is-the-impact-of-two-commits.md) |
| Q4  | (a)         | After the chunks, a retrieve of its own of every profile, permission set, group and muting permission set, with every component they can give access to, split by permission sets where it passes the limits. Measured on the test org and on an org of yours; if it is too slow or too large, (c) or (b) comes back to you with the numbers. | Record [0105](../adr/0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md)   |
| Q5  | (a)         | A snapshot of an org refreshes the one before: it retrieves what is new, changed or did not come back, and takes over the rest. The permissions are retrieved every time, with every object, and `--full` takes a whole snapshot. The test org is sent five changed files of the project and then the files back.                             | Record [0106](../adr/0106-a-snapshot-of-an-org-can-refresh-the-one-before.md)         |
| Q6  | (b)         | The rules of what breaks come from the documentation of Salesforce, each result gets a verdict, and the test org validates each rule with a deploy that is not made (`checkOnly`).                                                                                                                                                            | Record [0107](../adr/0107-the-rules-of-what-breaks-come-from-the-documentation.md)    |
| Q7  | (a)         | A class carries its keyword of sharing, and a query or DML statement whether it runs as the user or after a check on the same object in the same method. The access answer for a field names the members that read or write it. No finding.                                                                                                   | Record [0108](../adr/0108-sharing-and-checks-of-access-are-recorded-not-judged.md)    |
| Q8  | (a)         | In the first work package: `--limit`, the mark `viaCalls` (with `--no-calls` for the text, as work package 1 has it), the warning for a name handed to a describe the class keeps, and the pairs to `AggregateResult` counted apart with a reason.                                                                                            | Here, and a record of work package 1                                                  |
| Q9  | As proposed | The seven pass marks as proposed. If one is missed, the phase reports the gap and we decide together. A colleague with Apex and administration, or you, reads ten entries of key v4 and the answer on one pull request of yours.                                                                                                              | Here                                                                                  |
| Q10 | (a)         | A source of the kind `sandbox` takes the new org once `org_id` names it, and each snapshot keeps its org id: a migration of the store.                                                                                                                                                                                                        | Record [0109](../adr/0109-a-refreshed-sandbox-keeps-its-source.md)                    |

Three things I read into the answers, for you to strike:

- **Q7: an inner class.** Work package 7 had an inner class without a keyword as `inherited`. The Apex Developer
  Guide says that an inner class does not adopt the sharing mode of the class around it, so such a class is recorded
  as declaring none. Record 0108 quotes it, and work package 7 is corrected.
- **Q9: who reads.** As for Phase 3, I ask you once, when the test plan of the phase is written, whether a colleague
  can read, and write the reading so that either of you can follow it.
- **The test plans of Phases 2 and 3 are not run yet.** This phase does not wait for them, as section 10 says. A defect
  they show is corrected first, in a pull request of its own, as the last risk of section 8 says.

## 5. Work packages

Each package lists what is built and how it is accepted. "CI" means the checks run on Linux, macOS and Windows.
What I say here about profiles, permission sets, sharing and the rules of Salesforce is from its documentation and
from the files of the public codebases. Where the test org can confirm it, work package 2 asks.

### WP1 What Phase 3 left (Q8)

First, because it changes the answers that every later package builds on.

- `impact` takes `--limit <number>`: an answer about what refers to a component stops after that many results, in
  the order it finds them, and says how many it left out and that it is not complete. A result whose chain to the
  component asked about holds a `calls` reference is marked (`viaCalls`): it does not name the component, it calls a
  method that does, directly or further along. The text output can hide such results with `--no-calls`.
- A text that the resolver of Apex follows into a method that hands it to `get` of a map the class keeps, where the
  map is filled from `Schema.getGlobalDescribe()`, leaves a `PATH_NOT_FOLLOWED` with the reason that the describe
  is kept by the class. The 91 places of NPSP and 46 of EDA of the search of Phase 3 are the measure: each gets the
  warning, or the note says why not.
- The 2 pairs of the test org are from `InvoiceTriggerHandler` and `ParserTorture` to `AggregateResult`, as I read
  the log of run 37 ([real-org.md](../research/phase-3/real-org.md), section 10). It is the type of the rows of a query
  with an aggregate function, which each class names once. Salesforce reports it as a standard object, and the
  analysis gives nothing for it on purpose: it holds no metadata, and nothing can change or delete it. A reference to
  it would put such an object into every answer about what a class that names it refers to. So a pair to it is counted
  apart with a reason in a field of its own of the cross-check, which joins the sum `pairs` as `notRead` does, and
  leaves no `REFERENCE_MISSED`, with a test against the mock org. The field goes into `docs/cli.md` and the schema of
  the output, with a decision record, and the read step of "Live org" prints it. The next run of "Live org" shows
  whether that was all.

Accepted when the golden answers of Phase 3 are unchanged without the options, but for the new field `viaCalls` of
each result in JSON, the new options have golden answers of their own, the search of Phase 3 counts the places
with the warning, and a pair to `AggregateResult` is counted apart in a test of the mock org. CI passes.

### WP2 Fixture v4 and its key

The key is written before the readers it scores, and is reviewed before they exist (records 0021 and 0029).

- **Permissions.** Two permission sets that give access of every kind of outcome 4: an object with each action,
  fields read and edit, classes, a page, a tab, an application, the custom permission, a record type, a flow and a
  custom metadata type. A tab and an application are added for them; both are outside the logic tier. A permission
  set group of both with a muting permission set that takes one permission away. A custom profile, if the test org
  lets a deploy create one, else the permissions of a standard profile written as a file of the repository only.
- **Sharing.** What the fixture lacks: a query `WITH SECURITY_ENFORCED`, `stripInaccessible`, and a class `with
sharing` that calls one `without sharing`.
- **Changes.** A script of the tests writes a history of commits over a copy of the project into a repository it
  makes (`test/helpers/git-repo.ts`). Over the history, every analysed type is added, deleted and changed at least
  once, and one commit changes the type of a field. The key says for each commit what it changes, and for the delete
  and the change of type the verdict of Q6 for each component that refers to it.
- **Key v4** holds the grants, the kinds of sharing and the checks, the changes of the history and the verdicts,
  and says what is not keyed. Every entry of an older version stays as it is there.
- **The test org.** "Live org" deploys the new files and measures, in one run you start: whether a profile and a
  permission set retrieved alone hold their permissions; what the retrieve of Q4 gives and how long it takes; which rows
  the Dependency API reports from and to a permission set; and the dates of change the listing gives. By your answer (a)
  of Q5 (record 0106) a second step deploys five files of the project changed, lists the org, and deploys them back as
  the repository holds them, so that the org holds the project as before. The five are a class, a field of a custom
  and of a standard object, a validation rule and a file of a Lightning web component; `docs/live-org-setup.md` names
  them and says why each. Every other type gets no measure from the test org, so a refresh retrieves it every time
  (finding 5). By your answer (b) of Q6 (record 0107) a third step validates the deletes and changes of type of the key
  without making them. The log names elements, types and counts, and no value of a file.

Accepted when Salesforce takes the deploy, `fixture-key.test.ts` passes with the new key and the old ones, and the
run is written into a note: which way of Q4 gives the permissions whole, which dates move, and what the validations
say. The pull request of the fixture and the key is merged before work package 6 starts.

### WP3 The comparison (Q2)

- **What a file means.** For each analysed type, the elements that hold a value Salesforce writes when none is
  given, with that value, in one table of the engine (`engines/defaults.ts`), each line with its source in the
  documentation. The read step of "Live org" compares the files of the fixture project the org hands back with the
  repository, and names each element that differs and whether the table explains it, without its value. Characters
  are compared after the entities are read, white space at the ends of a text is not compared, and elements of a
  list whose order Salesforce does not keep are compared as a set. Apex, JavaScript and the markup of components are
  compared as text, without the line end at the end of a file.
- **The comparison** (`engines/compare.ts`): two snapshots, joined by key. A component is `added`, `removed`,
  `changed` or the same. Where both files have the same content the hashes decide (finding 2). A changed component
  lists the elements that differ, with both values, and the references the analysis found only on one side, by
  their two ends, kind and `op`. A difference in a type without a table, or in an element the table does not know,
  says that it may be a default.
- **`orglens compare <a> <b>`**: each side is a source with an optional snapshot number. With one source, the
  other side is the source it `tracks` or is a `sandbox_of`. Text output by type and JSON output with a schema.
  It ends with `0` whether or not the two differ, and with `5` where a side is partial: then it compares only what
  both sides hold, and says so.
- **A sandbox after its refresh**, by your answer (a) of Q10 (record 0109): a source of the kind `sandbox` takes a
  new org once `org_id` in `orglens.toml` names it, each snapshot keeps its org id, and the store is migrated for it.
- **Not built:** a comparison of more than two snapshots, and history over time.

Accepted when the test org compares as the same as the repository for every component of the project but the user
of the outbound message, every line of the table has a test, the comparison of a source with itself is empty, and
the JSON schema and `docs/cli.md` hold the new command. CI passes.

### WP4 Change sets (Q3)

- **A repository at a commit.** `orglens snapshot <source> --ref <commit>` reads a source of the kind `git` at
  another commit than its `ref`, as a snapshot of its own that names the commit. Nothing in the repository changes
  (record 0030).
- **`orglens impact --base <commit> --head <commit>`** on a source of the kind `git`, without a component: two
  snapshots, their comparison, and for each component that is added, removed or changed, what refers to it. A
  removed component is asked about in the base, the others in the head, or with `--in <source>` in the latest
  snapshot of that source, such as the org the repository `tracks`. The answer counts the changes and the results,
  and says what it does not cover.
- **Markdown.** `--markdown` writes the answer as a comment for a pull request: a table of the changes, the
  results of each up to a limit, and what the answer does not cover. The file can be posted by any tool.
- **A gate for CI.** `--fail-on refused` (or `breaks`, or `unknown`) ends the command with `3` where a change has a
  result of that verdict (work package 5). The code `3` has been reserved for such a gate since Phase 0.
- **A workflow of GitHub Actions** in a new page `docs/ci.md`, with its row in the table of `docs/README.md`, not in
  this repository's workflows. It runs on `pull_request`, with `contents: read` and `pull-requests: write`, installs
  a version of OrgLens that it names, runs `orglens impact --base --head` on the commits of the pull request, and
  posts the comment. For a pull request from a fork the token cannot write, so it writes the Markdown into the
  summary of the job instead; it never uses `pull_request_target`, which runs with the rights of the repository on
  code a stranger wrote. It needs no secret and no org.
- **How the workflow is tested.** A test of this repository reads its file and checks its trigger and permissions,
  and runs its steps, the same commands, with the packed build on a repository made by the Git helper. The first run
  on GitHub is a step of the test plan, on a repository of yours, with `0.1.0-next.4`, which is published since 4
  December 2026.

Accepted when each commit of the history of work package 2 gives exactly its changes, the answers of the changes
have golden files in JSON and Markdown, and the test of the workflow passes. CI passes.

### WP5 What breaks (Q6)

- **The rules** (`engines/rules.ts`): for a delete, and for a change of the data type of a field from one type to
  another, the verdict of each kind of reference and type of component that refers: `refused`, `breaks`, `reached`
  or `unknown`. Each rule has a line in the decision record with its source and the validation of the test org, by
  your answer (b) of Q6 (record 0107).
- **`impact --change delete`** and **`--change type:<type>`** add the verdict to each result, and the answer sorts
  and counts by verdict. A result that no rule covers is `unknown`, never `reached`.
- **In `orglens impact --base --head`**, a removed component gets the verdicts of a delete, and a field whose type
  changed the verdicts of that change.

Accepted when every verdict of key v4 is given, every rule has a test, and the validations of the test org agree
with every rule they cover (pass mark 7). CI passes.

### WP6 Permissions read whole (Q4)

- **The retrieve.** After the chunks and before the cross-check, a snapshot of an org retrieves every profile,
  permission set, group and muting permission set with the components of Q4. What comes back of them takes the place
  of what the chunks held. It is journaled as a chunk is, so an interrupted snapshot continues it. Its time is
  counted in the summary of the snapshot.
- **The readers** (`extraction/permissions.ts`): a profile and a permission set `grants` each object with its
  actions in `attrs`, each field with read and edit, each class, page, tab, application, custom permission, record
  type, flow and custom metadata type they give access to, with the origin `parser:xml`. An entry that grants
  nothing, such as a field with read and edit both false, is no reference. A group refers to each permission set and
  the muting permission set it holds (`references`). A muting permission set `grants` what it takes away, with
  `attrs.muted`. A profile also names its layouts per record type, which are of the presentation tier and are read
  as names only. `MutingPermissionSet` joins the logic tier with its reader, so a snapshot that misses one is
  partial, as for the other three.
- **In an impact answer.** A `grants` is a reference as any other, so a profile or a permission set is a result of
  what refers to an object, a field or a class it grants, and the walk goes on from it to its groups. The golden
  answers of Phases 1 to 3 change where key v4 grants what they ask about, and each such change is reviewed with the
  key.
- **What is left out.** The user permissions of a profile or a permission set, such as "View All Data" and "Modify
  All Data", are kept as attributes, not as references: they name no component. An answer about access names them
  as what it does not decide (work package 7). Login hours, IP ranges and the like are not read.

Accepted when every grant of key v4 is found, every permission set of the fixture on the test org holds every grant
of its file, and every profile, permission set and group of the whole repositories of the public codebases is read
without an error. CI passes.

### WP7 Access (Q7)

- **`orglens access <component>`**: the profiles, permission sets and groups that give access to an object, a
  field, a class, a page or a custom permission, with what they give, through which group, and what a muting
  permission set takes away. For a field it also names the members of Apex that read or write it, with the sharing
  of their class and whether the statement runs as the user. It names the profiles and permission sets with a user
  permission or an object permission that can give access without a grant on the component, such as "View All
  Data", "Modify All Data" and "View All Fields", and says that it does not decide what they give. How they meet the
  access to a field is from the documentation and not verified on an org.
- **Gains and losses.** `orglens compare --access` lists, for each profile and permission set, the grants one side
  has and the other lacks, by component. In `orglens impact --base --head`, a pull request that changes a permission
  set says which profiles and permission sets gain or lose access to what. Users are never named (D4).
- **Sharing and checks in Apex**, by your answer (a) of Q7 (record 0108). The reader of Apex keeps the keyword of
  sharing each class declares, or that it declares none, also for an inner class, which does not take the keyword of
  the class around it, and the resolver marks each query and DML statement that runs as the user or after a check of
  access on the same object in the same member.

Accepted when the answers of the fixture have golden files, the kinds of sharing and the checks of key v4 are found,
and the counts of the package folders of the public codebases match finding 6, or the note explains the difference.
CI passes.

### WP8 Refresh (Q5)

- **The listing first.** A snapshot of an org whose last snapshot is of the same version of OrgLens, complete or
  partial, lists the org as before, then compares each listed component with the journal of that snapshot: a new id,
  another date of change, or a component that did not come back then, is retrieved. Every other component takes over
  its files from the snapshot before, which costs nothing in the store (finding 2). A component that is no longer
  listed is gone. What did not come back again stays an issue, as in a whole snapshot.
- **What is always retrieved:** every type whose date the test org does not show to move, which includes the types
  the step "dates" does not measure (work package 2), standard objects, whose dates I expect not to follow their
  fields `[unverified]`, and the permissions of work package 6 with every object.
- **What it says.** The snapshot names the snapshot it refreshed and how many components it took over. `--full`
  takes a whole snapshot. The analysis runs over the whole snapshot, as before.
- **On the test org,** in one run of the read step, since the step removes its workspace when it ends: a snapshot,
  the deploy of the five changed files, a refresh, a whole snapshot, and the deploy of the files back as the
  repository holds them. As built, that is a step of its own, "refresh" (`refresh-org.ts`), which keeps its workspace
  for the three snapshots, so that the read step keeps its time and can run without it.

Accepted when a refresh of the mock org after scripted changes holds what a whole snapshot holds, and the refresh
of the test org after the deploy of the changed files does too (pass mark 4). CI passes.

### WP9 Proof and measurements

- The test org against the repository (pass mark 2), with each difference outside the project explained by type.
- The history of changes (pass mark 3), and the change sets of the public codebases: two codebases fetched with 20
  commits of history before the commit they are pinned at (a depth per codebase in `fixtures/corpora.toml`, which
  changes the fetch script), and `orglens impact --base --head` for each of those commits against the changes Git
  names by path.
- A refresh against a whole snapshot (pass mark 4).
- The permissions of the public codebases (pass mark 5), with counts by kind.
- The times: a comparison of two synthetic orgs (pass mark 6), whose files the benchmark has to generate first,
  since it writes no content today, in the case of 1 percent and in the case of every file of an object different;
  the retrieve of the permissions and a refresh on the test org; and the memory of each. The refresh at the size of
  the target is not measured.

Accepted when a note in `docs/research/phase-4/` holds each number with how it was taken.

### WP10 Phase close

Updated overall plan, test plan with a run on an org of yours and a pull request of yours, phase report, the
pre-release `0.1.0-next.4` with its release notes, and the draft of the plan of the correctness gate, which comes
after Phase 4 in the roadmap.

Built on 3 and 4 December 2026. The version `0.1.0-next.4` is set, with its release notes, in pull request 185, and run
12 of the workflow "Pre-release" rehearsed it. The [phase report](../reports/phase-4.md), the
[test plan](../test-plans/phase-4.md) and the updated overall plan are merged in pull request 186, and the draft of the
plan of the correctness gate in pull request 183. On your word of 4 December 2026 and with your approval, run 13 of the
workflow published `0.1.0-next.4` on npm and GitHub the same day.

## 6. How the results are proven

| Proof                                  | What it shows                                                                     | Its weakness                                                     |
| -------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| The answer key of the fixture, v4      | Every grant, kind of sharing, change and verdict I could think of                 | I wrote the fixture, the key and the readers                     |
| The test org against the repository    | The comparison knows what an org adds, on a real org                              | One small org of one edition, with the files of the project only |
| The Dependency API of the test org     | What Salesforce reports from and to a permission set, measured in work package 2  | It may report none of the grants                                 |
| The history of changes in Git          | A change set names what it changes                                                | Changes I wrote                                                  |
| The history of two public codebases    | A change set names what it changes, on changes I did not write                    | 20 commits each                                                  |
| A refresh against a whole snapshot     | A refresh misses nothing that a whole snapshot sees, on the changes of the deploy | Five changed files on one org                                    |
| The validations of the test org (Q6 b) | Salesforce itself says which changes it refuses (pass mark 7)                     | Only the cases of the key                                        |
| The public codebases                   | Permissions and sharing of code I did not write                                   | Few permissions, and no profile in a package folder              |
| An org of yours, in the test plan      | Scale, and permissions and changes neither of us wrote                            | Only you see the result                                          |
| The reading of a person (Q9)           | A second person                                                                   | Ten entries and one pull request                                 |

## 7. Pull requests and review

About 25 pull requests, each from its own branch, each with a code review by a separate agent, merged when CI is
green on the three systems and every finding is resolved. Phase 3 planned about fifteen and needed 27.

Besides the records of your answers (0103 to 0109), the phase writes records for: the limit and the mark of calls and
the pairs to `AggregateResult` (work package 1), the meaning of a file and the table of defaults, and the org id of each
snapshot with (a) of Q10 (work package 3), a source of a repository read at another commit, the impact of a change set
and the output in Markdown (work package 4), the rules of what breaks (work package 5), the retrieve of the permissions
and `grants` (work package 6), the access answer (work package 7) and the refresh (work package 8). Two migrations of
the store come with them: the org id of each snapshot, and the snapshot a refresh took over from. `compare` and `access`
are new commands with JSON output, the cross-check gains the count of pairs to `AggregateResult`, and `impact` gains
`--limit`, `viaCalls`, the verdicts and the change set, and `snapshot` gains `--ref` and the refresh: each changes the
schema and `docs/cli.md` in its pull request. The data rules of `CLAUDE.md` change with (a) of Q5 and (b) of Q6, in the
pull request of the step of the tool of the tests.

## 8. Risks in this phase

| Risk                                                                                                         | Handling                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The table of defaults is never finished: each release of Salesforce can add an element with a default.       | A difference in an element the table does not know is reported and marked as one that may be a default, never hidden. The test org, read again at each phase, shows new ones.                                                                                                                |
| The retrieve of the permissions is slow or too large on a large org (Q4 a).                                  | It is split by permission sets, journaled and continued. Its time is in the summary. If an org of yours shows it to be too slow or too large, (c) or (b) of Q4 comes back to you with numbers.                                                                                               |
| A refresh costs nearly as much as a whole snapshot, because the permissions are retrieved with every object. | Measured on the test org and reported. The target of 5 minutes at size stays open, and a cheaper refresh of the permissions is a question for the plan of the gate, with the numbers.                                                                                                        |
| A refresh trusts a date that does not move, and misses a change.                                             | Only the types the test org shows are trusted. `--full` is always there, and the test plan compares a refresh of your org with a whole snapshot.                                                                                                                                             |
| A rule of what breaks is wrong.                                                                              | Each rule names its source. By your answer (b) of Q6 the test org validates each. A result that no rule covers is `unknown`, and `--fail-on unknown` lets a gate stop on it.                                                                                                                 |
| A pull request in CI runs OrgLens on code that a stranger wrote.                                             | `orglens impact --base --head` only reads files and starts Git. The example workflow runs on `pull_request` with `contents: read` and `pull-requests: write`, never on `pull_request_target`, and writes into the summary of the job where the token cannot post. The documentation says so. |
| Phase 4 is two subjects and can grow (Q1).                                                                   | The list "not in Phase 4" is the boundary. Record access stays out. What an org of yours shows goes to the plan of the correctness gate unless it breaks an outcome of this one.                                                                                                             |
| The test plans of Phases 2 and 3 are not run yet.                                                            | Work package 1 changes the answers of Phase 3, and work packages 3 to 5 compare and walk the references of every reader of Phases 1 to 3. A defect a test plan shows is corrected first, in a pull request of its own, before the next package that builds on it.                            |

## 9. Effort

The roadmap estimated Phase 4 at 5 to 7 weeks. This plan is about 10.5 weeks, for the recommended answers: 53 days.
The difference is the proof of each part on the test org, and the rules of what breaks, which the roadmap counted
small. In the count of the overall plan, that moves the effort to the correctness gate from 30 to 39 weeks to about
36 to 43.

| Work package                      | Rough effort      |
| --------------------------------- | ----------------- |
| WP1 What Phase 3 left (Q8)        | 3 days            |
| WP2 Fixture v4 and its key        | 6 days            |
| WP3 The comparison (Q2 a, Q10 a)  | 9.5 days          |
| WP4 Change sets (Q3 a)            | 4 days            |
| WP5 What breaks (Q6 b)            | 9 days            |
| WP6 Permissions read whole (Q4 a) | 6 days            |
| WP7 Access (Q7 a)                 | 5 days            |
| WP8 Refresh (Q5 a)                | 6 days            |
| WP9 Proof and measurements        | 3 days            |
| WP10 Phase close                  | 1.5 days          |
| **Total**                         | **about 53 days** |

These are developer-days as the overall plan counts them. Phase 3 was estimated at about 50 and was built in six
calendar days. Elapsed time depends on how fast you can answer, start "Live org" and run the test plans.

## 10. What you will be asked to do

1. Answer Q1 to Q10 and approve this plan. Done on 1 December 2026.
2. Run the test plans of Phases 2 and 3. This phase does not wait for them.
3. Start "Live org" once the fixture of work package 2 is merged, and again for the permissions and for the refresh.
4. Review the pull requests you want to look at. Merging is done by the assistant under the rule of Phase 0.
5. At the end, run the Phase 4 test plan. Its main steps are `orglens compare` of an org of yours with its
   repository or a sandbox, `orglens impact --base --head` on a pull request of yours, the example workflow on a
   repository of yours, and `orglens access` for fields whose permissions you know. If the org is a client's, the
   client's permission comes first, and nothing of it goes into an issue or a chat.
