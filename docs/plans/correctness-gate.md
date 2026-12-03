# Plan of the correctness gate

Status: **draft**, for your approval. Nothing of it is built.

Date: 2026-12-03
Parent document: [OrgLens re-architecture plan](re-architecture-plan.md)
Before it: [Phase 4 plan](phase-4.md), and the Phase 4 report and test plan, which are written at the close of Phase 4

This plan is written by the AI assistant that builds the project, addressed to the maintainer. "I" is the
assistant and "you" is the maintainer.

## 1. Outcome

The gate is the point at which claims about OrgLens become backed by evidence (record
[0021](../adr/0021-correctness-proof.md)). Riders, language-model features and any announcement wait for it. Phases 0
to 4 built the impact core and proved it on the fixture project, on the test org and on public codebases read by
hand. The gate adds what those proofs lack. At its end:

1. **Level 3 of record 0021.** OrgLens has read one real org of 10,000 or more components, of your choosing and with
   the permission of its owner, with the version of the gate: a snapshot, its cross-check, impact answers about
   components you know, a comparison with its repository or a sandbox, a change set of a pull request, a refresh and
   the access answer. Every pair the Dependency API reports there and the analysis lacks is found or explained, as
   record 0021 asks. Nothing of the org enters the repository (Q1).
2. **Level 2 on an org.** Record 0021 asks that the public codebases be cross-checked with the Dependency API where an
   org is available. None has been: the data rules let only the fixture project be deployed. With your answer to Q3,
   two codebases are deployed to an org made for it, read and cross-checked.
3. **The second half of the gate** (record [0035](../adr/0035-gate-where-salesforce-confirms-nothing.md)). For
   standard fields, names in text, lookups and roll-up summaries, which Salesforce does not confirm, every entry of
   the key is found and a sample from the public codebases is read by hand: no reference in it is wrong, and what is
   missed is published with its cause (Q4).
4. **What Phase 4 left.** A comparison of two orgs of the size of record [0037](../adr/0037-performance-targets.md)
   within 10 seconds, the verdicts of a member of a class that a change set removes, the translations and settings
   that depend on what else a retrieve asks for, and the refresh measured at size (Q6).
5. **The open issues** that make an answer miss something or claim too much are corrected, or the answer says so.
6. **The times** of record 0037 are measured at the size of the record, on the synthetic org of the benchmarks and on
   your org, and published as the benchmark of the gate (Q2 says how the components are counted).
7. **The first version without `-next`**, `0.1.0`, and an announcement (Q5).

## 2. What Phases 0 to 4 found

| #   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Consequence                                                                                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Level 3 is not done.** You ran the test plans of Phases 0 and 1 on 23 November 2026, with a snapshot of a large org of your choosing and `0.1.0-next.1`, which led to seven corrections in Phase 2. No command of Phases 2 to 4 has run against an org of yours, as far as I know: their test plans are not run. The overall plan holds the question which real org the gate is run on as open since 11 November 2026.                                                                                                                                                                                                                                                                                                                                                                                                                                               | The gate needs your org and your time (Q1). Most of what the gate fixes is not known before that run, so its work package is a reserve of days, and the plan says how it is spent.                |
| 2   | **Level 2 is proven by hand, not by Salesforce.** The eight public codebases of `fixtures/corpora.toml` were read without an error in Phases 1 to 4, and samples of their references were read by hand: in Phase 1, 616 references of four codebases, none wrong and four missed; in Phase 2, 1,725 references of 247 components, none wrong and seven names missed; in Phase 3, 400 references, none wrong. No codebase was ever deployed to an org, so the Dependency API never saw one. On the test org the cross-check compares 342 pairs of the fixture project and misses none (Phase 4, runs 42 to 45).                                                                                                                                                                                                                                                         | A deploy of two codebases to an org of their own lets the cross-check see code I did not write (Q3). It changes the data rules.                                                                   |
| 3   | **The second half has no size and no reader.** Record 0035 leaves the size of the sample and who reads it to the gate, and names kinds it does not cover: a validation rule that is not active, a lookup filter, and a field named only in a describe call or through a token kept in another class. The analysis reads the first two since Phase 1 (record 0041), and keeps the third as a warning where it reaches a describe the class keeps (record 0112). Every sample so far was read by me, the author of the analysers.                                                                                                                                                                                                                                                                                                                                        | Q4 sets the size and the reader, and takes the three kinds in.                                                                                                                                    |
| 4   | **The comparison misses its target by 0.5 to 1.9 seconds.** Two synthetic orgs of about 100,000 components counted as listed, which differ in 1 percent of their files, were compared in 10.5 to 11.9 seconds in nine runs; the target is 10 ([compare-benchmark.md](../research/phase-4/compare-benchmark.md)). About 3 seconds are the Salesforce library resolving 110,000 paths on each side, also where both sides hold the same file. You chose on 3 December 2026 to report the gap and make the comparison faster in the gate.                                                                                                                                                                                                                                                                                                                                 | Work package 1 resolves each snapshot once and keeps the result.                                                                                                                                  |
| 5   | **A removed member of a class is judged as if its users still named it.** Between two commits, record [0123](../adr/0123-the-verdicts-of-the-changes-between-two-commits.md) traces only a removed field or object into the second commit. In the last 20 commits of nebula-logger that gave 40 verdicts `refused`, each of a member of a class that the same commit removes, re-declares with other parameters or turns into a property of the same name, and the commit changes 38 of the 40 results as well ([public-history.md](../research/phase-4/public-history.md)). Each of the 40 is wrong.                                                                                                                                                                                                                                                                  | Work package 1 keeps a call that names no member of the snapshot, so that the second commit can be read for it.                                                                                   |
| 6   | **A translation comes back as its chunk asks.** In run 45 of "Live org", a refresh and a whole snapshot of the test org differed in 4 components the org did not change: two translations and two settings of profiles ([real-org.md](../research/phase-4/real-org.md), section 13). My reading is that a retrieve hands out the translations only of the components it also asks for `[unverified]`. The refresh now plans its chunks as a whole snapshot does (record [0133](../adr/0133-what-a-refresh-takes-over.md)), and in run 46 the 4 were the same. One file of another type outside the project differed, which the org handed out otherwise in the first and the whole snapshot. Two snapshots whose chunks differ, such as those of two orgs, can still differ in a translation for the chunks alone.                                                     | Two snapshots whose chunks differ, such as an org and its sandbox, can differ in such a component for that alone, and `orglens compare` lists it as changed. Work package 1 decides from the run. |
| 7   | **A refresh retrieves nearly as much as a whole snapshot.** It retrieves the permissions with every object every time (record [0106](../adr/0106-a-snapshot-of-an-org-can-refresh-the-one-before.md)). On the test org it took over 30 of 1,796 listed components, and it took 294.5 seconds in run 45 and 217.1 in run 46, where the whole snapshot after it took 204.4 and 198.1. The target of 5 minutes for 100,000 components stays open.                                                                                                                                                                                                                                                                                                                                                                                                                         | Q6.                                                                                                                                                                                               |
| 8   | **How the 100,000 components of the targets are counted is open** since 15 November 2026 (record 0037). The benchmarks of Phases 1 to 4 counted as the org lists them, a field included, which is the second of the three counts of the record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The benchmark of the gate needs the count (Q2).                                                                                                                                                   |
| 9   | **Seven issues are open.** Five make an answer miss something or claim too much: two names dropped without a warning ([86](https://github.com/taouani/sf-orglens/issues/86)), a statement of Apex that starts with `Trigger.` not read ([112](https://github.com/taouani/sf-orglens/issues/112)), the names of a package without its prefix ([122](https://github.com/taouani/sf-orglens/issues/122)), a method reachable from outside by a call on a class of Salesforce ([125](https://github.com/taouani/sf-orglens/issues/125)), and DML on records known only from a text written as `confirmed` ([173](https://github.com/taouani/sf-orglens/issues/173)). One is about the queries of the cross-check on a large org ([79](https://github.com/taouani/sf-orglens/issues/79)), one about the lock files ([49](https://github.com/taouani/sf-orglens/issues/49)). | Work package 2.                                                                                                                                                                                   |
| 10  | **Some answers are yours from Phase 4.** In validations 23 and 27 of the test org Salesforce named one component where the rules expect four (record [0124](../adr/0124-the-rules-held-against-the-validations-of-the-test-org.md)), and 22 lines of the rules have no validation. Records 0110 to 0133 each list the choices their author made, which are yours to strike.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Nothing is built for them unless you strike a choice or your org shows a rule wrong.                                                                                                              |

## 3. Scope

### In scope

| Work package               | Summary                                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WP1 What Phase 4 left      | The comparison resolves each snapshot once, a removed member is traced into the second commit, the components a chunk changes, the refresh measured (Q6) |
| WP2 The open issues        | The five issues that change an answer, the queries of the cross-check, the lock files                                                                    |
| WP3 Level 2 on an org (Q3) | Two public codebases deployed to an org of their own, read and cross-checked                                                                             |
| WP4 The second half (Q4)   | Key v5 for the kinds record 0035 names, the sample of the public codebases read by hand, and a search for missed names                                   |
| WP5 Your org (Q1)          | The test plans of Phases 2 to 4 and the steps of the gate on your org, and every correction they lead to                                                 |
| WP6 The times (Q2)         | The four targets of record 0037 at the size of the record, on the synthetic org and on your org, published as the benchmark of the gate                  |
| WP7 The release (Q5)       | `0.1.0`, the JSON output and the exit codes frozen, the release notes and the text of an announcement for you                                            |
| WP8 Gate close             | The report of the gate, its test plan, and the overall plan                                                                                              |

### Deliberately not in the gate

- Any rider, the language model and the web UI. They start after the gate (decision F1).
- New types or a deeper reading of the presentation tier, record access, the users who hold a permission, and rules of
  what breaks for changes other than a delete and a change of data type. The answers say what they do not cover, as
  they do now.
- A reading of the describe helpers of NPSP and EDA beyond the warning of record 0112, unless your org shows such a
  helper (finding 3 of the Phase 4 plan).
- The retention of snapshots and the sharing of a workspace between colleagues, which the overall plan holds open.
  They change no answer.
- A cheaper refresh of the permissions, unless you choose (b) of Q6.

## 4. Questions for you

Seven questions. Each has my recommendation, and the plan below is written for it.

| #   | Question                                                                     | Options                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Recommendation                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | **Which real org is level 3?** Finding 1.                                    | (a) The org of your snapshot of 23 November 2026, or another of 10,000 or more components of your choosing, with the permission of its owner. You run the test plans of Phases 2 to 4 and the steps of the gate there, and tell me codes, counts and the forms of names, never a name. Each fault becomes a case of the fixture project or a test written for the purpose, as for your run of 23 November. (b) The org of Q3 stands in for it: smaller, and code nobody runs a business on. (c) The gate waits for an org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | (a). Record 0021 asks for a real org, and the one you read on 23 November found six faults that nothing else had shown.                                                           |
| Q2  | **How are the 100,000 components of record 0037 counted?** Finding 8.        | (a) As the org lists them, the column `LISTED` of `orglens coverage`: a field counts, a method of Apex and an element of a flow do not. The synthetic org at factor 2 is about that size. (b) Top-level components only, without fields: about ten times that org. (c) Every row, with methods and elements: smaller than that org.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | (a). It is what an admin sees, the plans of Phases 1 to 4 worked with it, and the benchmark of Phase 4 was sized by it.                                                           |
| Q3  | **Are public codebases deployed to an org for the cross-check?** Finding 2.  | (a) Yes, to scratch orgs: you make an org you own a Dev Hub, and a step of "Live org" creates a scratch org, deploys apex-recipes and then nebula-logger at their pinned commits as their projects describe, snapshots it, cross-checks it and deletes the org. Nothing stays. A line of the data rules, a record, and the secrets of the Dev Hub, which you set. (b) To a Developer Edition org of their own, deployed once and kept. (c) No: level 2 stays proven by hand.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | (a). The Dependency API then sees code I did not write. Whether both codebases deploy without a change, and whether the test org can be the Dev Hub, is not known `[unverified]`. |
| Q4  | **How large is the sample of the second half, and who reads it?** Finding 3. | (a) 300 references of the four kinds of record 0035 and of the three it leaves out, drawn with a fixed seed from the eight codebases at the version of the gate and read one by one by me; you or a colleague read 30 of them, drawn with another seed; and a search for names missed over two codebases, as in Phase 3. (b) As (a), without the second reader. (c) 100 references, read by me.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | (a). Every sample so far was read by the author of the analysers (risk 12 of the overall plan). 300 is about what each phase read, now for the kinds nothing else proves.         |
| Q5  | **What does the gate end with?**                                             | (a) The version `0.1.0`, published when the pass marks are met, on your word as every version: the names, the JSON output and the exit codes are frozen from it, as you said on 17 November 2026, and change only with a version. I write the text of an announcement, and you publish it where you choose. (b) Another pre-release, and `0.1.0` after the riders. (c) `0.1.0` without an announcement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | (a). The roadmap ends the gate with an announcement, and the riders add to the output without changing it.                                                                        |
| Q6  | **Is the refresh made cheaper at the gate?** Finding 7.                      | (a) No: the gate measures a refresh and a whole snapshot on your org and on the test org, and publishes both. If your org shows a refresh no faster than a whole snapshot, the release takes a whole snapshot by default and keeps the refresh as an option. A cheaper refresh of the permissions comes after the gate, from those numbers. (b) Yes: a refresh also takes over the objects and the access components where no date moved and nothing they grant on was added or removed, proven on the test org first. About 5 days more, and a refresh that trusts more dates. (c) Make the whole snapshot the default now, without measuring.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | (a). The refresh is proven to miss nothing on the test org only after the next run, and (b) trusts dates the test org showed not to move for objects.                             |
| Q7  | **Pass marks, and who reads.**                                               | Proposed: (1) On your org, every pair the Dependency API reports and the analysis lacks is found after the corrections of the gate or named by a reason of the cross-check, and every component of the logic tier the org lists is in the snapshot or named with its cause. (2) With (a) of Q3, the same for the components of the two codebases. (3) Every entry of key v5 that is not stretch is found and nothing else; of the sample, no reference is wrong, and every miss is published with its cause. (4) A comparison of the two synthetic orgs of pass mark 6 of Phase 4 takes less than 10 seconds; the other three targets of record 0037 are measured at the size of Q2 and reported, as on your org. (5) None of the 40 verdicts `refused` of nebula-logger is given where the second commit no longer names the member, and the history of the fixture still gives exactly its changes and verdicts. (6) A refresh of the test org holds what a whole snapshot holds, if the next run of "Live org" does not show it first. The reading: you or a colleague read 30 references of the sample and the answers on your org. | Accept as proposed. As in Phase 4, a missed mark is reported and decided with you.                                                                                                |

## 5. Work packages

### WP1 What Phase 4 left

- **The comparison resolves each snapshot once.** When a snapshot is analysed, the components the source resolves its
  files into, with their files, are kept in the store with the version of the Salesforce library that resolved them: a
  migration. A comparison reads them, and resolves again only a snapshot that has none or was resolved by another
  version. The profile of Phase 4 put 3.3 of 10.3 seconds into resolving. Accepted when pass mark (4) of Q7 is met on
  the machine of the benchmark and every test of the comparison passes unchanged.
- **A removed member is traced into the second commit.** The resolver keeps a call it cannot resolve, made on a class of
  the snapshot, as an `unresolved` reference that names the class, the method and the number of its arguments. The
  verdict between two commits reads it: a result of a removed member that names it no longer is `reached`, one that
  still does keeps its verdict, and one whose call cannot be told apart is `unknown`. A method re-declared with other
  parameters or a variable turned into a property is then found by its name in the second commit. The history of the
  fixture gains a commit that removes a method and changes its callers, with its verdicts in key v5. Accepted with pass
  mark (5) of Q7.
- **What a chunk changes.** Run 46 of "Live org" showed the 4 components of run 45 the same once the chunks were the
  same. A comparison of two snapshots whose chunks differ, such as those of two orgs, can still differ in a translation
  for the chunks alone: the comparison says so of a difference in such a type, with a warning that names it, and the
  documentation too. Where the test org or your org shows such a difference between snapshots of one org, a translation
  is retrieved with the components it translates, as the permissions are, or the type is left out of the comparison, and
  I bring the choice to you with the numbers.
- **The refresh measured** (Q6): on the test org, as in runs 45 and 46, and on your org with the test plan of Phase 4.

### WP2 The open issues

- Issues 86, 112, 122, 125 and 173 are corrected, each with a case of the fixture project where it can hold one, and
  key v5 says what it holds. Where a correction needs a decision, the issue gets it from you before the pull request.
- Issue 79: the queries of the cross-check on your org are counted in the test plan, and changed only if they cost
  more than a minute.
- Issue 49: the holes of the lock files are closed, or the issue says why each one cannot be.

### WP3 Level 2 on an org (Q3)

- A tool of the tests (`packages/engine/test/live/deploy-codebase.ts`) creates a scratch org from the Dev Hub,
  deploys one codebase at its pinned commit from the folders `fixtures/corpora.toml` names, and deletes the org at the
  end, also after a failure. A step of "Live org" runs it for apex-recipes and nebula-logger, takes a snapshot, and
  prints what the read step prints of the fixture: counts, types, the pairs compared and missed, and the names of
  components of the codebase, which are public. Nothing of the org is kept.
- The data rules of `CLAUDE.md` say what is deployed where, and a record names the two codebases and why.
- What the API reports there that the analysis lacks is corrected or named by a reason, and a note in
  `docs/research/gate/` holds the numbers.

### WP4 The second half (Q4)

- **Key v5** adds entries for a validation rule that is not active, a lookup filter, and a field named only in a
  describe call or through a token kept in another class, where the fixture lacks them, written before any reader
  changes for them. Every entry of v4 stays.
- **The sample**: 300 references of these kinds from the snapshots of the eight codebases at the version of the gate,
  drawn with a fixed seed by a script of the tests, each read in the file at its line and column, and 30 more for you
  or a colleague, drawn with another seed. The note lists every reference with its verdict, and every miss with its
  cause.
- **The search for missed names** over NPSP and EDA, as in Phase 3, at the version of the gate.

### WP5 Your org (Q1)

- You run the test plans of Phases 2, 3 and 4 on your org, with the version of the gate, in the order that suits
  you, and the steps the test plan of the gate adds: a refresh after a change you make, and a pull request of yours.
  You tell me the codes, counts and forms of what fails, never a name of the org.
- Each fault is corrected in a pull request of its own, with a case of the fixture project or a test written for the
  purpose, and the next run shows it corrected. A fault that misses a dependency is corrected in the gate. Any other
  is listed, and you choose whether it waits.
- Nothing of the org enters the repository, an issue or a pull request: no name, no count of components of a type that
  would tell what the org is, no message of the org.

### WP6 The times (Q2)

- The synthetic org at the size of Q2: the first snapshot, measured as far as the benchmark can, which is the store
  and the analysis, since it writes no org; an impact query from the field with the most references; a comparison;
  and a refresh, which the benchmark cannot measure without an org, so it is measured on your org only.
- `docs/benchmarks.md` publishes them with the machine, the versions and how each was taken, and the times of your org
  without anything that tells the org.

### WP7 The release (Q5)

- The JSON output and the exit codes are read once more against `docs/cli.md` and the schema, and every field that is
  not meant to stay is taken out before `0.1.0`.
- The workflow "Pre-release" publishes a version with `-next` under the tag `next`, and its release on GitHub as a
  pre-release. A version without `-next` needs a change of it, or a workflow of its own in an environment that waits for
  your approval as `npm-next` does, with a record. The release notes, the README and `docs/releases/publishing.md`
  follow.
- The text of an announcement, for you to publish where you choose. I publish nothing.

### WP8 Gate close

The report of the gate, its test plan, and the overall plan with the gate passed or not.

## 6. How the results are proven

| Proof                               | What it shows                                                          | Its weakness                                             |
| ----------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------- |
| Key v5 of the fixture project       | Every kind of reference I could think of, and the kinds of record 0035 | I wrote the fixture, the key and the readers             |
| The test org                        | The fixture against what Salesforce reports and hands out              | One small org of one edition                             |
| The codebases on a scratch org (Q3) | What Salesforce reports from code I did not write                      | Two codebases, deployed by their own projects            |
| The sample read by hand (Q4)        | The kinds Salesforce does not confirm, on code I did not write         | 300 references, mostly read by me                        |
| The history of two codebases        | A change set names what it changes, with the verdicts                  | 20 commits each                                          |
| Your org (Q1)                       | Scale, and everything neither of us wrote                              | Only you see it, and the repository holds no trace of it |
| The benchmark                       | The times of record 0037 at its size                                   | Synthetic files and one machine                          |

## 7. Pull requests and review

About 20 pull requests, each from its own branch, each with a code review by a separate agent, merged when CI is
green on the three systems and every finding is resolved. Decision records: your answers to Q1 to Q6, the resolution
kept with a snapshot (a migration), the call that names no member, the deploy of the codebases, and each correction
that changes a contract. `0.1.0` is published only on your word, by the workflow "Pre-release" in the environment
that waits for your approval.

## 8. Risks

| Risk                                                             | Handling                                                                                                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your org shows many faults, and the gate grows.                  | A fault that misses a dependency or claims one that is not there is corrected in the gate. Every other is listed with its cost, and you choose. The reserve of work package 5 is spent in that order. |
| The owner of the org does not permit it.                         | Q1 (b) or (c). The gate does not pass on (b) without your word that it stands for level 3.                                                                                                            |
| The codebases do not deploy to a scratch org.                    | The step says where Salesforce refused them. A codebase that needs a change to deploy is changed only in the scratch org, by the tool, and the record names each change; else (c) of Q3.              |
| Keeping the resolution with a snapshot changes an answer.        | Every test of the comparison and every golden file stays as it is, and the history of the fixture and of the two codebases gives the same groups.                                                     |
| A frozen output holds a field that turns out wrong.              | Work package 7 reads every field first. After `0.1.0` a change is a new version, as semantic versioning says.                                                                                         |
| The test plans of Phases 2 to 4 find the same fault three times. | You run them on one snapshot where they overlap, and the test plan of the gate says which steps they share.                                                                                           |

## 9. Effort

The overall plan estimated the gate at 2 to 3 weeks, before the second half of record 0035 existed. This plan is about
7 weeks: 34.5 days. Most of it is the reserve for your org, whose faults are not known.

| Work package               | Rough effort        |
| -------------------------- | ------------------- |
| WP1 What Phase 4 left      | 7 days              |
| WP2 The open issues        | 5 days              |
| WP3 Level 2 on an org (Q3) | 5 days              |
| WP4 The second half (Q4)   | 4 days              |
| WP5 Your org (Q1)          | 8 days, a reserve   |
| WP6 The times (Q2)         | 2 days              |
| WP7 The release (Q5)       | 2 days              |
| WP8 Gate close             | 1.5 days            |
| **Total**                  | **about 34.5 days** |

These are developer-days as the overall plan counts them. Elapsed time depends most on when your org can be read.

## 10. What you will be asked to do

1. Answer Q1 to Q7 and approve this plan.
2. Ask the owner of the org of Q1 for permission, and run the test plans of Phases 2 to 4 there.
3. With (a) of Q3: make an org you own a Dev Hub, set its secrets for "Live org", and start the runs.
4. Read 30 references of the sample, or find a colleague who does (Q4).
5. Review the pull requests you want to look at. Merging is done by the assistant under the rule of Phase 0.
6. At the end, give your word for `0.1.0` and approve its publish, and publish the announcement where you choose.
