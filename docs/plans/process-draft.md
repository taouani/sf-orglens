# Plan of the second part of the process discovery trial: a first draft for a newcomer

Status: **round 1 is measured and misses its marks** ([results](../research/process-draft/README.md)). The maintainer
approved the plan on 30 December 2026. By the first stop rule below the trial would end with round 1. The maintainer
lifted that rule on 31 December 2026 and approved a changed plan of round 2 (decision record
[0258](../adr/0258-round-2-of-the-process-draft-goes-on-after-a-miss.md)). **Round 2 is measured**: the rules miss their
marks again, and a language model beside them meets all of them on the new projects ([results](../research/process-draft/round-2.md)).

- Follows: the [plan of the trial](process-trial.md), which ended without a pass, and its
  [results](../research/process-trial/README.md)
- Decision record: [0251](../adr/0251-a-second-part-of-the-process-trial-drafts-the-processes-of-an-org.md)
- Beside it: the [plan of the correctness gate](correctness-gate.md)

"The large org" is a real org that the maintainer works on and ran the trial on. Its snapshot, the list of its processes and every name and count stay on the maintainer's computer. This plan holds causes in general words and shares in percent, as the maintainer allowed on 30 December 2026. Record [0021](../adr/0021-correctness-proof.md) keeps everything of a real org out of the repository, and record 0251 makes this one exception to it.

An entry is a line of the list that a finder writes. A judge marks it as recognised, partly recognised or not recognised, and a good entry is one of the first two. Shares are rounded.

## What this plan does

The tool writes a first draft of the business processes of any org, for someone who does not know that org. The draft is
sorted, so that its first part can be trusted. The rest is marked as unsure and comes with questions to ask.

- **Round 1 improves the draft by rules.** It sorts the entries, names the records that a start itself writes, and adds
  starts that are missing today.
- **The maintainer decides between the rounds**, with the numbers of round 1 on two public projects that no rule was
  made from.
- **Round 2 tries what nobody has tested yet:** reading conditions in Apex, more sources of variants, and a language
  model beside the rules.
- **Both rounds stay in `trial/process`.** The engine and the released tool do not change. What proves itself goes into
  the plan of the first stage of process discovery, which is written after the correctness gate and approved on its own.

## The aim

The first draft has to serve a consultant in the first week, who does not know the org. So the tool asks for no choice
before it shows something.

1. **The tool writes the draft alone.** Entries are grouped by record and named from labels where there are any, and the
   surest come first. Each shows its starts, steps and results, with file and line.
2. **Each entry says how sure it is and why.** Nothing disappears without a trace. A start that is proved unreachable
   stands in a second list, with the reason.
3. **What the tool cannot decide becomes a question for the people of the org.** An example is "Do these three buttons
   belong to one piece of work?". A consultant can ask that in the first week.
4. **Answers are kept.** Somebody who knows the org can confirm, join, strike or rename entries. A small file keeps that
   for the next snapshot. The draft does not wait for it.

## What the lists showed

The finder from flows finds far too little on every source. The large org was judged entry by entry against a list of
its processes that was written and sealed first.

| Finder from flows, with Apex | Processes and variants found (80% asked) | Listed and not recognised (at most 20% asked) |
| ---------------------------- | ---------------------------------------- | --------------------------------------------- |
| Four public flow projects    | 35%                                      | 38%                                           |
| Two public Apex projects     | 26%                                      | 10%                                           |
| Invented reference app       | 50%                                      | 6%                                            |
| Large org                    | 33%                                      | 47%                                           |

Why entries of the large org are not plainly right:

| Cause                                           | Share |
| ----------------------------------------------- | ----- |
| One process split over several buttons or pages | 34%   |
| Technical upkeep                                | 22%   |
| Look-ups and downloads                          | 12%   |
| Single small edits                              | 8%    |
| Starts that nothing opens                       | 8%    |
| Wrong main record                               | 7%    |
| A later part without its beginning              | 5%    |
| A class that is made by its name                | 3%    |
| Several processes in one entry                  | 2%    |

The causes add up to 101% since each share is rounded.

**One cause stands behind many of them.** The finder does not read conditions in Apex, so one save seems to set off
everything the triggers could do. Of the results shown in good entries of the large org, only 6% belong to that process.

**What looks unused can be real work.** Processes that seemed unused in the files turned out to be in daily business.

## It has to work for any org

The large org shows where the tool fails. It never decides how a rule looks, and nothing in the code is made for it. The
maintainer set this on 30 December 2026, and it binds every package.

1. **No name of an org in the code.** No rule, word list, limit or test holds a name, a label or a value from a real
   org. Examples use invented names that were checked first. Before a change is merged, a script on the maintainer's
   computer searches it for names of the large org.
2. **Every rule rests on Salesforce or on the Apex language.** Its note names the feature behind it, and a public
   project or a page of the documentation where it occurs.
3. **Every rule is held against both sides.** It stays only if it helps, or at least does no harm, on the public
   projects. A rule that helps the large org alone and harms the others is taken out.
4. **Words give hints and never decide.** Today some rules rest on English words such as "status", "log" or "approve",
   so an org that names things in another language gets a worse list. Every measured run is repeated with the word lists
   switched off, and the difference is reported.
5. **What an org chose for itself stands in its own file**, and the code stays the same.

This rule has already changed the plan. Its first draft, which is not in this repository, listed only what reaches a result. That helped the large org, and on the six public projects and the app it would have removed 28 good entries, 20 of them good in part, and 10 others.

## Work packages

The effects were counted on the lists that the finders had written before round 1: on the large org, and on the six public projects and the reference app of the trial, 65 entries from flows in all. No changed finder had run when they were counted.

### Round 1: the draft by rules

| Package                   | What changes                                                                                                                                                    | Large org                                                                                           | Six public projects and the app                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| WP0 Measuring ground      | The judged lists become a fixed test for every change. What was not yet counted on the public projects is counted first.                                        |                                                                                                     |                                                                                          |
| WP1 Sorted draft          | An entry gets one point if a person starts it and one if it ends in a result. Entries with both come first. Only starts proved unreachable leave the main list. | Not recognised in the first part: 15%. In the whole list: 44%, where it was 47%.                    | First part: 5%. Whole list: 21.5%.                                                       |
| WP2 Main record           | It comes from what the start itself writes, and the entry names the other records that the start writes. What triggers may set off is shown apart.              | Named by 80% of the good entries. The finder picks it in 64%, and no clearly better rule was found. | Named by 90%. The finder picks it in 73%.                                                |
| WP3 Classes made by name  | Where data names the class to run, that class becomes a start.                                                                                                  | 81% of the new entries are right, and 11% more of its processes appear (estimated)                  | Not tested. The form occurs in at least five public projects.                            |
| WP4 Lifecycles by kind    | The finder from lifecycles lists one entry per record and record type, and not one per state field                                                              | Not recognised falls from 45% to 24%, where an entry counts by what it says                         | Two entries become one, and that is right. Nothing else changes, so it is hardly tested. |
| WP5 Questions and answers | Unsure entries become questions, the most useful first. A file keeps the answers.                                                                               | Not tested                                                                                          | Not tested                                                                               |

**A correction to the row of WP2, made on 30 December 2026 after the approval.** The approved plan said that the main record would be right in 80% of the good entries on the large org and in 90% on the public side. That is the share of good entries that show the right record among those their start writes, whichever of them the finder picks. No rule was found that picks it nearly as often, so round 1 changes less here than the approved plan said, and the entry names all the records its start writes.

**Many entries have no name that a newcomer can read.** On the large org, 63% carry only the technical name of a
component or class. On the six public projects and the app it is 26%, 17 of 65. So WP1 also takes the label of the button, tab or action that opens an entry. In the public files that gives 7 of those 17 a readable name. For the large org it is counted
in WP0. An entry that still has no label is marked, and its name becomes a question.

### Round 1 as it was built

All six packages are built in `trial/process`, and its README describes them. The finder from flows on the six public projects and the reference app, 65 entries before and after:

| What is counted                                          | Before round 1 | Round 1        |
| -------------------------------------------------------- | -------------- | -------------- |
| Mark A, not recognised in the first part                 | 1 of 19 (5%)   | 1 of 21 (5%)   |
| Not recognised in the whole list                         | 14 of 65 (22%) | 14 of 65 (22%) |
| Mark B, processes with a good entry anywhere             | 33 of 40 (83%) | 33 of 40 (83%) |
| Processes with a good entry in the first part            | 13 of 40 (33%) | 14 of 40 (35%) |
| Good entries whose main record is the right one          | 37 of 51 (73%) | 39 of 51 (76%) |
| Mark C, results shown for a process that belong to it    | 24 of 56 (43%) | 26 of 58 (45%) |
| The same, without what only something else would set off | Not counted    | 23 of 50 (46%) |

These are the projects on which the rules were made, so the figures only show what the change does to them. They do not say how good the rules are elsewhere: that is what the two fresh projects are for. Every figure is the same without the lists of words. The finder from lifecycles lists 13 entries where it listed 14.

What differs from the packages above:

- **WP1.** Of the 17 entries with only a technical name, 7 now have the label of what opens them, as was expected. The command `marks.ts` counts more names as technical, among them those of standard records in one word (`GiftTransaction`), and finds 45 of 65 readable (69%).
- **WP2.** The gain is small, as the correction above says. The entry shows up to six records that the start writes.
- **WP3.** A class that data names is no start by a person, so its entry stands in the second part. A class for which no written record is found is listed apart. None of the seven judged projects has such a class, so the package is tested on made-up projects. Two other public ones, EDA and NPSP, get one entry each from their classes, and nobody has judged these.
- **WP4.** Two lifecycles of one record are one entry only where they are about the same record types.
- **Proved unreachable** is a narrow claim: a component that is not exposed, that no other file names, in a project where no script opens components by a name that it does not write out.

### Round 2: what is open

This is the plan of 30 December 2026. The next section says what changed on the day after.

| Package                      | What changes                                                                                                                                | What is known                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WP6 Conditions in Apex       | The tool reads conditions that compare a field, a record type or the kind of save with a fixed value. It drops the ways that cannot happen. | Not tested. It starts with a small try-out that has a stop rule.                                                                                                                   |
| WP7 More variants            | Assignment rules, approval criteria, screen choices, and the fields that most automations read                                              | On the large org the variants found rise from 22% to 37% with the first two, and to at most 56% with the fields (estimated). On the public side only the reference app was tested. |
| WP8 A model beside the rules | A language model writes a draft from the facts of the tool and the source                                                                   | Not tested. The next section describes the test.                                                                                                                                   |

### Tested and not taken

- **Listing only what reaches a result.** On the public projects it halves the processes found.
- **Striking kinds of records by their structure.** 20 signs of an object, such as whether it has a page or a state, were tried in every combination of up to three. The best rules fail on objects they were not chosen on.
- **Joining entries automatically.** By main record it is right in 69% of the cases on the large org, and in 11 of 22 on
  the public projects. The draft groups such entries and asks.
- **A finer sorting.** About 2,000 ways to sort the entries by more signs were tried. Chosen on one half of the objects and counted on the other, the best of them was no better than chance would give, and worse than the simple one.

## Round 2, as it was changed on 31 December 2026

The maintainer approved this section on 31 December 2026. It takes the place of the section "Round 2: what is open" and of
what the section "How it is measured" says of round 2. After round 2 the trial ends, whatever comes out.

### Why it changes

Round 1 left the first part of the draft nearly empty, because the finder sees hardly any result of the work
([results](../research/process-draft/README.md)). A wider reading was tried on the nine projects that are already judged. It
counts a fixed value in any picklist or checkbox and the default state of a new record as a result, and only results of the
start itself.

| Counted on known projects                         | Round 1, flows | Round 1, Apex | Seven older projects |
| ------------------------------------------------- | -------------- | ------------- | -------------------- |
| Processes in the first part, round 1              | 2 of 17        | 0 of 11       | 14 of 40             |
| Processes in the first part, wider reading        | 7 of 17        | 1 of 11       | 17 of 40             |
| Not recognised in the first part, wider reading   | 0 of 11        | 0 of 1        | 2 of 28              |
| Results that belong to the process, round 1       | 6 of 10        | None shown    | 26 of 58             |
| Results that belong to the process, wider reading | 11 of 35       | 1 of 1        | 29 of 85             |

It helps on flows and hardly on Apex, and it shows more wrong results. So it may sort the entries, and its values are not
shown as results. It was not tried on the large org.

### What is done, in this order

1. **New projects.** Separate agents take the next four suitable projects from the sealed order of round 1, two of flows and
   two of Apex, each from another owner. They write and seal the keys before any code changes. The two projects of round
   1 become projects for development.
2. **Better sorting and a better page.** The wider reading sorts the entries. What comes back in every entry is said
   once for each record, and unclear words and questions are replaced.
3. **Conditions in Apex, as a small try-out** (WP6). The tool reads conditions that compare a field with a fixed value.
   The try-out ends if it does not at least halve the number of objects that an entry with a trigger seems to write.
   **It ended there**, before anything was built. A count of the most that such conditions could take away, with
   everything below any of them left out, gives 55 objects instead of 74 on the four known projects with triggers (26%
   fewer), and 269 instead of 373 on two large public ones (28% fewer). Most of what stays has no such condition: it asks
   whether a record exists already or whether a value has changed, or it creates settings and logs.
4. **The language model** (WP8), by the rules of the section "The test of a language model": three runs on each of the
   four new projects and on the reference app.

The package for more variants (WP7) is left out. No variant was found on the two projects of round 1 (0 of 17), and a
newcomer needs the right processes first. It can come back in the plan of the first stage of process discovery.

### What was sealed before round 2

Two agents, one for each kind, chose the projects and sealed the keys on 31 December 2026 by 02:02 UTC, before any code
was changed for round 2. The projects of flows hold 30 flows, 18 classes and 1 trigger, with 16 processes and 17 variants.
Those of Apex hold 1 flow, 60 classes and 7 triggers, with 13 processes and 19 variants. The author of the finder knows no more of
them before the marks are counted. SHA-256 of the keys:

```
bde7c3ff78af2567caf4139872c79e87a81a36c0c04408117e578b49b8c7ea7d  flows, first project
27511991c46c7c431461a73006a6f480f319d823862db2fbf83e2d6208be2e2c  flows, second project
a618c201028aaeafa7271c9068611d4fd19885fd44ba41775c1495b27fa2e71c  Apex, first project
79144a51c6cd9c0581f7f25e6515bf9dd31883604b9769a4e339924d0a922a21  Apex, second project
```

### How round 2 is measured

- **Mark A gets a floor.** At most 20% of the first part may be not recognised, and the first part must hold a good entry
  for at least a third of the processes. So an empty first part fails.
- **Marks B and C stay:** at least 80% of the processes with a good entry anywhere, and at least 50% of the results shown
  that belong to the process.
- **The two projects of a kind are counted together**, so that one entry can no longer decide.
- **The mark of the model stays** as the section "The test of a language model" has it, for each kind instead of each
  project.

**How the model is counted** was fixed before its runs on the new projects. For each kind, the two projects are added up, and the mean of
the three runs is held against the draft by rules. "In processes found" is the share of mark B, and "in entries not
recognised" is the share of the whole draft. The model reads the source without its documentation and a page of what the
finder from flows knows, without the order, the signs and the questions of the draft. The runs are made by sub-agents with
Claude Opus 5.6, each with nothing of the other runs.

The floor and the counting by kind were chosen with the results of round 1 known, so only the four new projects can test
them. The large org is reported and decides nothing, and no data of it goes into the test of the model. After the marks were
counted, the maintainer allowed one draft of it by a model, on their own computer and reported apart. Each run on the
maintainer's computer needs a new yes.

## The test of a language model

The test shows what a model adds to the rules, on public projects and the invented app only, and later on one draft of the large org (record 0258, point 6). It is an exception to two rules, no model in the
trial and none before the gate, which the maintainer granted for this test on 30 December 2026.

1. **Same task, same sealed answer.** The draft by rules and the draft by the model are held against the same keys. The
   judge does not know which draft is which.
2. **No claim without evidence.** The tool checks every start, record and result that the model names against the
   snapshot and the cited line. What fails is dropped and counted.
3. **The documentation stays hidden from the model**, because the keys were written from it.
4. **One source is new to the model.** It may know public projects from its training. So the reference app takes part,
   which was invented for the trial.
5. **Three runs each**, to show how much the drafts differ. Time and tokens are reported.

The model is worth a place in the plan of the first stage if it is better by at least ten points on both fresh projects,
in processes found or in entries not recognised, and not worse in the other of the two. The rules always give a draft without a
model.

## How it is measured

| Mark                             | What it asks                                                              | Large org before round 1 | Public projects and app before round 1 | Asked        |
| -------------------------------- | ------------------------------------------------------------------------- | ------------------------ | -------------------------------------- | ------------ |
| A. The first part can be trusted | How many entries of the first part does nobody recognise?                 | 15%                      | 5%                                     | At most 20%  |
| B. The draft covers the org      | How many processes have an entry anywhere in the draft, whole or in part? | 75%                      | 83%                                    | At least 80% |
| C. The results are true          | Of the results shown for a process, how many belong to it?                | 6%                       | Counted in WP0                         | At least 50% |

Mark B counts a process where the judge gives it a good entry, also where the match rule of the trial does not see it. By that rule alone it was 65% on the six public projects and the app. The fresh projects are counted both ways, and the word of the judge decides.

Marks A and B decide round 1, and mark C decides WP6. They have to be met on each of the two fresh projects. The large
org is reported beside them and decides nothing alone. The 80% and the 50% are proposals of the plan's author, and the
20% is the mark of the trial. The two marks of the trial are still reported. By rules alone 44% to 58% of the processes
and variants of the large org are expected to be found (estimated), so the 80% of the trial stays out of reach.

**The first part holds fewer than half of the processes before round 1:** 47% on the large org and 33% on the public
projects and the app. This share is reported with every run, because a first part that is right and nearly empty would help nobody.
The share of entries with a readable name is reported too. No mark measures whether a newcomer understands an entry,
which is why the maintainer reads one draft between the rounds.

Against rules that only look good:

- The two fresh projects are one mostly of flows and one mostly of Apex. A separate agent chose them by a rule and wrote
  and sealed their keys before the finder was changed, and the author of the finder does not see the projects before.
- The sorting of WP1 is fixed before that, and it is counted there once.

Stop rules:

- Round 1 ends without round 2 if a fresh project misses mark A by more than ten points. In every other case, also where mark B is missed, the maintainer decides with the numbers.
- The try-out of WP6 ends if it does not at least halve the number of objects that an entry with a trigger writes. The
  draft then keeps showing apart what triggers may set off, as WP2 does.

### What was sealed before round 1

The two keys were sealed on 30 December 2026 at 22:23 UTC, before any rule of the finder was changed. Their SHA-256:

```
2f6153dd576b81611f54d0a628c57ea6976697720364e1aa37b8054e1ed57214  the fresh project of flows
3a4d5abed24292b05e7376bfa4a07af895bf677d9b15d9840bb49ce387d2f80e  the fresh project of Apex
```

Both projects are needed unseen in round 2 as well. So their names, the rule by which they were chosen and the keys come into the repository with the results of round 2, or with those of round 1 where the trial ends there. Until then the author of the finder gets numbers and kinds of misses, and no name. Before round 1 the author knows only how much they hold: 86 flows and 81 classes with 17 processes and
15 variants, and 2 flows, 71 classes and 3 triggers with 11 processes and 2 variants.

The author of the finder has seen both since round 1 was measured, so they prove nothing in round 2: [names, rule, keys and verdicts](../../trial/process/measured/fresh/SEALED.md).

## Order, effort and the gate

| Step                            | Running time of the assistant, a guess | The maintainer's part                                                              |
| ------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------- |
| Round 1, with its measured runs | One to one and a half days             | Keep the computer with the snapshots awake for the run on the large org            |
| Decision between the rounds     | None                                   | One question to answer, and about 15 minutes to read one draft as a newcomer would |
| Round 2, with its measured runs | About two days                         | One question to answer at the end                                                  |

The guess rests on the trial, which took about 27 hours from its start to the merge of its results, waiting included.

- **The gate moves more slowly meanwhile**, because the rounds use one of the two streams of work.
- **The first stage of process discovery is planned after the gate** and approved on its own.

## Risks and what is not known

- **The sorting was chosen with the answers known.** It holds on both sides, and only the two fresh projects can prove
  it.
- **There was one judge.** The same reader wrote the list of processes of the large org and judged the entries. The
  maintainer confirmed the list on the points that were asked, and agreed with every verdict of a sample.
- **Conditions in Apex may be too hard to read.** Many depend on values that only a run knows.
- **Rules kept in records stay unseen.** A snapshot holds no rows of configuration objects. Where such rows decide, the
  draft names the object and asks.
- **Use stays unseen.** The draft shows what an org is built to do, and not whether people do it.

## What the maintainer decided

| Question                                            | Answer, 30 December 2026                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| For whom is the first draft, and who writes it?     | For someone who does not know the org. Rules first, then a model is tested beside them.           |
| When does it start?                                 | Now, in the trial folder beside the gate, with a decision after round 1                           |
| Which fresh projects decide?                        | Two public projects that were not used so far, one mostly of flows and one mostly of Apex         |
| What of the large org may stand in this repository? | Causes in general words and shares in percent. The maintainer reads the text before it is merged. |
| Is the plan approved?                               | Yes, with round 1 starting now                                                                    |
