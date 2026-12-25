# The trial of process discovery: results

Written on 25 December 2026 by the runner of the trial. This is the report of work package 8 of the
[plan of the trial](../../plans/process-trial.md) (record
[0244](../../adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md)). The code is in
[`trial/process`](../../../trial/process/README.md), and the keys, the specification and the reference app are in
[`trial/process/measured`](../../../trial/process/measured/SEALED.md).

Every number comes from the files of numbers of the runs, unless it is marked `[my reading]`. The runner started the
agents that wrote the keys, the app and the finders, knew the keys, and decided on no rule of a finder.

## Outcome in short

- **The trial does not pass.** The plan asks a finder to find 80% of the processes and variants of the keys on each of
  three sets. The better finder, the one from flows, finds 35% on the four flow projects, 26% on the two Apex projects
  and 50% on the reference app. The finder from lifecycles finds 12%, 5% and 33%.
- **The second mark is met on two of three sets.** At most one listed process in five may be one that the judge does not
  recognise. For the finder from flows it is 38% on the flow projects, 10% on the Apex projects and 6% on the app.
- **Processes are found far better than variants.** The finder from flows finds 24 of 38 processes and 12 of 67
  variants. With the matches that the judge corrected it is 31 of 38 processes and 15 of 67 variants. Of the 7 processes
  that are still missing, 4 have no automation in the project at all.
- **The list is a list of places, not yet of processes.** Of 65 listed processes the judge recognised 17 as they stand
  and 34 in part: the work is there, under the wrong main record, or as one step of a longer process.
- **Apex matters.** Without it the finder from flows finds nothing on the two Apex projects, and 19 of the 105 entries
  of all keys in place of 36.
- No run used a language model. The longest took 10 seconds and 507 MiB.

## What was measured

| Set | Projects | Entries of the keys |
| --- | --- | --- |
| Four flow projects | Fundraising, Stakeholder management, Employee title change, Travel application | 18 processes, 30 variants |
| Two Apex projects | Program management (PMM), Volunteers for Salesforce | 15 processes, 24 variants |
| Reference app | The invented app, its approval family. Its two processes of customer care were left for the stretch | 5 processes, 13 variants |

The keys and the specification were sealed on 25 December 2026, before any finder had run on a measured project. The
sealed files did not change, which their SHA-256 sums in `SEALED.md` show. Every measured run read the public projects at
the commits of `projects.toml` and `fixtures/corpora.toml`, and the app as Git holds it at the commit `8885daee` of the
sealed branch.

| Run | Finder | Commit | Counts for the marks |
| --- | --- | --- | --- |
| First | From flows | `1f101b09` | No, it is reported beside the last |
| Last | From flows | `7fc85e63` | Yes |
| Only | From lifecycles | `7fc85e63` | Yes |

Both commits are of the branch of pull request 340. Between the first and the last run the author of the finders got the
file of numbers and the kinds of the misses, and no name of a process, as the plan says.

## Both marks

With Apex, which is the run that counts:

| Set | Finder | Mark 1, at least 80% | Processes | Variants | Mark 2, at most 20% | Recognised | In part | Both marks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flow projects | From flows | 35% (17 of 48) | 10 of 18 | 7 of 30 | 38% (11 of 29) | 6 | 12 | No |
| Flow projects | From lifecycles | 12% (6 of 48) | 6 of 18 | 0 of 30 | 0% (0 of 7) | 6 | 1 | No |
| Apex projects | From flows | 26% (10 of 39) | 10 of 15 | 0 of 24 | 10% (2 of 20) | 10 | 8 | No |
| Apex projects | From lifecycles | 5% (2 of 39) | 2 of 15 | 0 of 24 | 50% (1 of 2) | 0 | 1 | No |
| Reference app | From flows | 50% (9 of 18) | 4 of 5 | 5 of 13 | 6% (1 of 16) | 1 | 14 | No |
| Reference app | From lifecycles | 33% (6 of 18) | 2 of 5 | 4 of 13 | 0% (0 of 5) | 3 | 2 | No |

Without Apex, and in the first run of the finder from flows:

| Set | Flows, last, no Apex | Lifecycles, no Apex | Flows, first run | Flows, first run, no Apex |
| --- | --- | --- | --- | --- |
| Flow projects, mark 1 | 29% (14 of 48) | 10% (5 of 48) | 23% (11 of 48) | 15% (7 of 48) |
| Flow projects, mark 2 | 39% (11 of 28) | 14% (1 of 7) | 36% (9 of 25) | 38% (9 of 24) |
| Apex projects, mark 1 | 0% (0 of 39) | 3% (1 of 39) | 26% (10 of 39) | 0% (0 of 39) |
| Apex projects, mark 2 | 0% (0 of 2) | 0% (0 of 1) | 10% (2 of 20) | nothing listed |
| Reference app, mark 1 | 28% (5 of 18) | 33% (6 of 18) | 22% (4 of 18) | 11% (2 of 18) |
| Reference app, mark 2 | 8% (1 of 12) | 0% (0 of 5) | 8% (1 of 12) | 11% (1 of 9) |

The general fixes between the two runs raised the finder from flows from 25 to 36 of 105 entries. All of it came on the
flow projects and on the app, mostly as variants. Nothing moved on the Apex projects. The two finders together would find
39 of the 105 entries, so what they miss is mostly the same `[my reading]`: the count takes an entry as found where one
of the two finds it.

### Per project, with Apex

| Project | Flows: mark 1 | Processes | Variants | After the judge's matches | Flows: mark 2 | Listed | Lifecycles: mark 1 | Listed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fundraising | 35% (11 of 31) | 6 of 10 | 5 of 21 | 39% (12 of 31) | 41% (7 of 17) | 17 | 13% (4 of 31) | 5 |
| Stakeholder management | 10% (1 of 10) | 1 of 5 | 0 of 5 | 50% (5 of 10) | 57% (4 of 7) | 7 | 0% (0 of 10) | 0 |
| Employee title change | 33% (1 of 3) | 1 of 1 | 0 of 2 | 33% (1 of 3) | 0% (0 of 3) | 3 | 33% (1 of 3) | 1 |
| Travel application | 100% (4 of 4) | 2 of 2 | 2 of 2 | 100% (4 of 4) | 0% (0 of 2) | 2 | 25% (1 of 4) | 1 |
| Program management | 20% (3 of 15) | 3 of 6 | 0 of 9 | 27% (4 of 15) | 17% (1 of 6) | 6 | 7% (1 of 15) | 1 |
| Volunteers | 29% (7 of 24) | 7 of 9 | 0 of 15 | 38% (9 of 24) | 7% (1 of 14) | 14 | 4% (1 of 24) | 1 |
| Reference app, approvals | 50% (9 of 18) | 4 of 5 | 5 of 13 | 61% (11 of 18) | 6% (1 of 16) | 16 | 33% (6 of 18) | 5 |

Every entry of the keys comes from documentation, a specification or the texts of the project, so there is no mark 1
apart for entries read by hand.

## The judging

An agent in the role of the key writer judged every listed process against the documentation. It had not seen the code of
the finders or their rules.

| Runs, all projects, with Apex | Recognised | In part | Not recognised |
| --- | --- | --- | --- |
| Finder from flows | 17 of 65 | 34 of 65 | 14 of 65 |
| Finder from lifecycles | 9 of 14 | 4 of 14 | 1 of 14 |

- **Not recognised, finder from flows:** 9 are upkeep that a change of a record sets off and nobody asks for, 4 are
  helpers for an administrator, and 1 is a window that nothing opens.
- **In part, finder from flows:** 12 name the wrong main record, or one of several. 8 are only the first step of a
  process, and 8 a later step that starts in the middle, after people did something by hand. 3 are named after an object or
  a field. 2 show one way out of several, and 1 holds pieces of two processes.
- **Matches the judge changed:** 14, all of the finder from flows. After them mark 1 is 46% (22 of 48), 33% (13 of 39)
  and 61% (11 of 18). The marks count the matches of the rules, as the plan says.
- **Splits and merges:** the finder from flows split 10 times what the key holds as one process and merged none. The finder
  from lifecycles split once and merged twice.
- **Variants beyond the key:** none in the last runs.

**The sample of the maintainer.** A rule drew 18 of the 79 judged processes, one in five of each set and finder. The
maintainer has not answered yet.

## What was missed

The cause is the one the runner chose for each miss, from the list of the plan.

| Cause | Processes, flows | Variants, flows | Processes, lifecycles | Variants, lifecycles |
| --- | --- | --- | --- | --- |
| The source holds no automation for it | 4 | 0 | 4 | 0 |
| Merged into another process | 4 | 5 | 2 | 4 |
| The start was not taken as a start | 1 | 3 | 0 | 0 |
| The chain breaks elsewhere | 1 | 0 | 0 | 0 |
| The variants are kept elsewhere: metadata, labels or code | 0 | 18 | 0 | 3 |
| Other | 4 | 29 | 22 | 56 |
| **Together** | **14** | **55** | **28** | **63** |

"Other" is large, because the list of the plan has no word for the two most common cases. For the finder from flows, the
four processes were found with another main record. For the finder from lifecycles it is mostly one thing: the object has
no field for its state, or none that anything moves, so there is nothing to list.

**Where the 55 missing variants stand** `[my reading, from the notes of the judge]`:

| What tells the variants apart | Variants | Where |
| --- | --- | --- |
| A condition in code: Apex, or the script of a page or a component | 21 | Volunteers 15, Program management 4, Reference app 2 |
| A choice of the user on a screen of a flow | 14 | Fundraising 9, Stakeholder management 5 |
| Rows of configuration objects, whose paths the finder joined into one | 6 | Reference app |
| The process or its screen is not in the list | 5 | Program management |
| The process was merged into another | 5 | Fundraising |
| A decision of a flow on a computed number, on what is left, or later in the flow | 4 | Employee title change 2, Fundraising 2 |

So 21 of the 55 missing variants are conditions in code, and 19 of the 24 on the Apex projects. That is what a deeper
reading of Apex would turn, which is Stage 2 of the process roadmap. It is not most of what is missing, and it would not
have met the mark on the flow projects.

## What carried the finds, and what was not read

- **Starts of the 65 listed processes:** 20 screen flows, 19 changes of a record, 13 pages, 8 components, 3 schedules, 2
  buttons and 1 class that is called from outside. A process can have more than one.
- **Links of the found processes:** 161 from flow to flow (60 confirmed, 101 probable), 122 from Apex to a record (108
  probable, 14 possible), 19 from a trigger to Apex, 3 steps left to a user, 2 from a flow to an approval process, 1 from a
  flow to Apex, 1 from rows of configuration objects, and 23 others.
- **Outcomes:** in the last run of the finder from flows, the found processes hold the outcomes of the key that name a
  field and a value in 16 of 47 cases.
- **Coverage of the finder from flows:** 87 of 99 active flows, 9 of 11 triggers and 27 of 35 pages and components that
  call Apex belong to a listed process. 14 places are listed apart as housekeeping.
- **Unknowns it counted:** 1,794 elements it does not read, 937 values that Apex writes and that are no literal, 53
  scripts of pages, and 33 conditions of triggers.

| Project | Components | Seconds, flows | Seconds, lifecycles | Peak memory, MiB |
| --- | --- | --- | --- | --- |
| Program management | 3,153 | 2.2 | 2.2 | 400 |
| Fundraising | 1,695 | 6.7 | 9.8 | 506 |
| Volunteers | 1,534 | 2.0 | 2.0 | 377 |
| Stakeholder management | 1,279 | 2.3 | 2.6 | 431 |
| Reference app | 441 | 0.8 | 0.8 | 372 |
| Employee title change | 287 | 0.4 | 0.5 | 250 |
| Travel application | 91 | 0.3 | 0.2 | 137 |

These are single runs on one Linux machine, three at a time, from a stored snapshot. Taking the snapshot is not in them.

## The reference app from its scratch org

Not run yet: the step of "Live org" that runs the finders on the snapshot of the scratch org is not merged.

## What the numbers do not say

- They say nothing of a real org. The public projects are small, tidy and documented, and the app is invented.
- The keys and the finders come from agents of the same kind, which may share blind spots. They did not see each other's
  work.
- The sets are small. One process more or less moves mark 1 by 2 points on the flow projects and by 6 on the app.
- Some entries of the keys look weak now. The judge finds one variant of Fundraising (P6-V1) wrong: the key asks for a
  value that the flow never reads. It calls the main records of P9 of Volunteers and of P2 of Stakeholder management weak
  choices, and the cut between P1 and P2 of Fundraising strict. No key was changed. With every match the judge changed and
  with that variant, mark 1 would be 48%, 33% and 61%, so it stays missed.

## What went wrong on the way

- The manifests of the public projects first named the projects otherwise than their keys do. The first runs were made
  again at the same commit after that was corrected. Two of them, of Program management, had been written already. They
  were deleted by a slip and made again with the same input, and gave the same result.
- The whole test suite of the repository did not run to its end in one go on the machine of the trial, for lack of time.
  It ran on GitHub.
- The usage limit of the language model that writes the code stopped the work twice on 25 December, and the agents did not
  all work with the same model. No model takes part in a run of a finder.

## What this says for the engine and the stages

All of this section is `[my reading]`. The choice is the maintainer's.

**For the design of the engine**

1. **A main record cannot be one guess.** It is the most common reason why a listed process was recognised only in part.
   A start that creates or changes several records should show them all, with the one the tool takes for the main one
   first, and a person should be able to choose another.
2. **What a user chooses on a screen has to be read.** A variant is often such a choice, and not always one that a
   field keeps. The engine would have to store screens, their choices and the decisions behind them, which the process
   roadmap has in its Stage 4.
3. **A process is more than one start.** 16 of 65 listed processes are a first step or a later step of a process that people
   carry on by hand. What joins them is the record and its state. That is what a lifecycle shows, so the two finders are
   one engine and not two: the lifecycle joins the steps that the flows give.
4. **Upkeep has to be told from work.** Nearly all of the wrong rows on the flow projects are flows that keep records in
   step after a change. A row that no person starts and that ends in no state should be listed apart.

**For the order of the stages and the cut of Stage 1**

- A list of processes that a person can use as it stands is out of reach of flows and Apex as the trial reads them. So
  "find all processes" is no first stage.
- Finding where a process lives works: 31 of the 34 processes that have automation stand in the list, once the match is
  corrected.
- The finder from lifecycles alone lists little, 14 rows on seven projects. What it lists is nearly always recognised, 13
  of 14 at least in part. It is precise and narrow.
- This speaks for the first fallback of the work order: **a person names or picks a process, and the tool grounds it in
  the org.** Stage 1 would then be cut around one process, option B of
  [issue 298](https://github.com/taouani/sf-orglens/issues/298): the tool proposes the starts it found, the person picks
  one and its main record, and the report shows the steps, the states with what moves them, the screens with their
  choices, and what was not read.
- Stage 2, the conditions of Apex, is worth its place on projects that keep their processes in code. It would not have
  turned this result alone.

**For the stretch.** The care cases of the app would add a third family. They cannot change a mark that was missed, and the
two care processes of the app keep their variants in an assignment rule, which the finders do not read. I would not take
the stretch.

## Files

- [`reports/`](reports/): the process report, the judging sheet, the list of misses and the numbers of every measured
  run. `first`, `last-flows` and `last-lifecycles` are the three runs, and `set-*` the numbers of a set.
- [`notes-of-the-judge.md`](notes-of-the-judge.md): per project, what the finder from flows did not find and where it
  stands, and the entries of the keys that look weak.
