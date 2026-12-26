# The trial of process discovery: results

Written on 25 and 26 December 2026 by the runner of the trial. This is the report of work package 8 of the
[plan of the trial](../../plans/process-trial.md) (record
[0244](../../adr/0244-the-trial-of-process-discovery-runs-beside-the-gate.md)). The code is in
[`trial/process`](../../../trial/process/README.md), and the keys, the specification and the reference app are in
[`trial/process/measured`](../../../trial/process/measured/SEALED.md).

The marks and counts come from the files of numbers of the runs, and the reasons behind the verdicts from the remarks
in the judging sheets. What rests on more than that is marked `[my reading]`. The runner started the agents that wrote
the keys, the app and the finders, knew the keys, and decided on no rule of a finder.

## Outcome in short

- **The trial does not pass.** The plan asks a finder to find 80% of the processes and variants of the keys on each of
  three sets (mark 1). The better finder, the one from flows, finds 35% on the four flow projects, 26% on the two Apex
  projects and 50% on the reference app. The finder from lifecycles finds 12%, 5% and 33%.
- **Mark 2 is met by the finder from flows on two of three sets.** At most one listed process in five may be one that
  is not recognised. It is 38% on the flow projects, 10% on the Apex projects and 6% on the app. The finder from
  lifecycles meets it on the flow projects and on the app, with few rows.
- **Mark 3 is met.** No run used a language model.
- **Processes are found far better than variants.** The finder from flows finds 24 of 38 processes and 12 of 67
  variants. With the matches that the judge corrected it is 31 of 38 processes and 15 of 67 variants. Of the 7
  processes that are still missing, 4 have no automation in the project at all.
- **Approvals are found better than other processes:** 14 of 25 entries (56%) against 22 of 80 (28%).
- **The list is a list of places, not yet of processes.** Of 65 listed processes 17 are recognised as they stand and
  34 in part: the work is there, under the wrong main record, or as one step of a longer process.
- **Apex matters.** Without it the finder from flows finds nothing on the two Apex projects, and 19 of the 105 entries
  of all keys in place of 36.
- **Two of the entries found on the app rest on a hint.** The manifest of the app names one field that selects a
  variant. Without that line mark 1 of the app is 39% (7 of 18) and not 50%.
- **A scratch org does not change mark 1.** With the app deployed to one, both finders list the same processes as from
  Git. Mark 2 was not judged there.
- The longest measured run took 10 seconds, and the highest peak of memory was 507 MiB.

## What was measured

| Set                | Projects                                                                                            | Entries of the keys       |
| ------------------ | --------------------------------------------------------------------------------------------------- | ------------------------- |
| Four flow projects | Fundraising, Stakeholder management, Employee title change, Travel application                      | 18 processes, 30 variants |
| Two Apex projects  | Program management (PMM), Volunteers for Salesforce                                                 | 15 processes, 24 variants |
| Reference app      | The invented app, its approval family. Its two processes of customer care were left for the stretch | 5 processes, 13 variants  |

The keys and the specification were sealed on 25 December 2026, before any finder had run on a measured project. The
sealed files did not change, which their SHA-256 sums in `SEALED.md` show. Every measured run read the public projects
at the commits of `projects.toml` and `fixtures/corpora.toml`, and the app as Git holds it at the commit `99c117a2` of
the sealed branch. The last commit of that branch, `8885daee`, holds the same app.

| Run                    | Finder          | Commit     | Counts for the marks               |
| ---------------------- | --------------- | ---------- | ---------------------------------- |
| First                  | From flows      | `1f101b09` | No, it is reported beside the last |
| Last                   | From flows      | `7fc85e63` | Yes                                |
| Last, and the only one | From lifecycles | `7fc85e63` | Yes                                |

Both commits are of the branch of pull request 340. Between the first and the last run the author of the finders got
the file of numbers and the kinds of the misses, and no name of a process, as the plan says.

Before the first measured run the runner had run the finder from flows twice without a key, once on the six public
projects and once on all seven, to see that it ends and how large a report is. All that reached the author of the
finders was a general sentence, that the size of a report and the time of a run matter.

## Both marks

With Apex, which is the run that counts:

| Set                      | Finder          | Mark 1, at least 80% | Processes | Variants | Mark 2, at most 20% | Recognised | In part | Both marks |
| ------------------------ | --------------- | -------------------- | --------- | -------- | ------------------- | ---------- | ------- | ---------- |
| Flow projects            | From flows      | 35% (17 of 48)       | 10 of 18  | 7 of 30  | 38% (11 of 29)      | 6          | 12      | No         |
| Flow projects            | From lifecycles | 12% (6 of 48)        | 6 of 18   | 0 of 30  | 0% (0 of 7)         | 6          | 1       | No         |
| Apex projects            | From flows      | 26% (10 of 39)       | 10 of 15  | 0 of 24  | 10% (2 of 20)       | 10         | 8       | No         |
| Apex projects            | From lifecycles | 5% (2 of 39)         | 2 of 15   | 0 of 24  | 50% (1 of 2)        | 0          | 1       | No         |
| Reference app, approvals | From flows      | 50% (9 of 18)        | 4 of 5    | 5 of 13  | 6% (1 of 16)        | 1          | 14      | No         |
| Reference app, approvals | From lifecycles | 33% (6 of 18)        | 2 of 5    | 4 of 13  | 0% (0 of 5)         | 3          | 2       | No         |

Three remarks on this table:

- **The app has a hint.** The manifest names the field `Dealer_Kind__c`, because Apex reads the rows of one
  configuration object and the finder does not read how. The plan allows such a hint and wants it counted. With it
  both variants of process P5 are found. A run without that line, made for the review of this note, finds 7 of 18
  entries (39%).
- **Four variants count by number only.** Rule 5 counts a variant that the key does not write out by its number. By
  the notes of the judge the two found for P10 of Fundraising are something else than what the key means. So are the
  two that P2 of Stakeholder management gets with the judge's match. Without them mark 1 of the flow projects is 31%
  (15 of 48), and 40% (19 of 48) after the judge's matches.
- **Mark 2 of the app is over all its rows,** also those of customer care, which mark 1 leaves out. Without them it is
  1 of 14 for the finder from flows and 0 of 3 for the finder from lifecycles.

Without Apex, and in the first run of the finder from flows:

| Set                   | Flows, last, no Apex | Lifecycles, no Apex | Flows, first run | Flows, first run, no Apex |
| --------------------- | -------------------- | ------------------- | ---------------- | ------------------------- |
| Flow projects, mark 1 | 29% (14 of 48)       | 10% (5 of 48)       | 23% (11 of 48)   | 15% (7 of 48)             |
| Flow projects, mark 2 | 39% (11 of 28)       | 14% (1 of 7)        | 36% (9 of 25)    | 38% (9 of 24)             |
| Apex projects, mark 1 | 0% (0 of 39)         | 3% (1 of 39)        | 26% (10 of 39)   | 0% (0 of 39)              |
| Apex projects, mark 2 | 0% (0 of 2)          | 0% (0 of 1)         | 10% (2 of 20)    | nothing listed            |
| Reference app, mark 1 | 28% (5 of 18)        | 33% (6 of 18)       | 22% (4 of 18)    | 11% (2 of 18)             |
| Reference app, mark 2 | 8% (1 of 12)         | 0% (0 of 5)         | 8% (1 of 12)     | 11% (1 of 9)              |

The general fixes between the two runs raised the finder from flows from 25 to 36 of 105 entries. All of it came on
the flow projects and on the app, mostly as variants. Nothing moved on the Apex projects. The two finders together
would find 39 of the 105 entries, so what they miss is mostly the same `[my reading]`: the count takes an entry as
found where one of the two finds it.

### Per family

| Family                                                                          | Finder from flows | Finder from lifecycles |
| ------------------------------------------------------------------------------- | ----------------- | ---------------------- |
| Approvals: Employee title change, Travel application, the app                   | 56% (14 of 25)    | 32% (8 of 25)          |
| All others: Fundraising, Stakeholder management, Program management, Volunteers | 28% (22 of 80)    | 8% (6 of 80)           |

### Per project

The finder from flows, with Apex. The last column is mark 1 without Apex.

| Project                  | Mark 1         | Processes | Variants | After the judge's matches | Mark 2        | Mark 1 without Apex |
| ------------------------ | -------------- | --------- | -------- | ------------------------- | ------------- | ------------------- |
| Fundraising              | 35% (11 of 31) | 6 of 10   | 5 of 21  | 39% (12 of 31)            | 41% (7 of 17) | 26% (8 of 31)       |
| Stakeholder management   | 10% (1 of 10)  | 1 of 5    | 0 of 5   | 50% (5 of 10)             | 57% (4 of 7)  | 10% (1 of 10)       |
| Employee title change    | 33% (1 of 3)   | 1 of 1    | 0 of 2   | 33% (1 of 3)              | 0% (0 of 3)   | 33% (1 of 3)        |
| Travel application       | 100% (4 of 4)  | 2 of 2    | 2 of 2   | 100% (4 of 4)             | 0% (0 of 2)   | 100% (4 of 4)       |
| Program management       | 20% (3 of 15)  | 3 of 6    | 0 of 9   | 27% (4 of 15)             | 17% (1 of 6)  | 0% (0 of 15)        |
| Volunteers               | 29% (7 of 24)  | 7 of 9    | 0 of 15  | 38% (9 of 24)             | 7% (1 of 14)  | 0% (0 of 24)        |
| Reference app, approvals | 50% (9 of 18)  | 4 of 5    | 5 of 13  | 61% (11 of 18)            | 6% (1 of 16)  | 28% (5 of 18)       |

The finder from lifecycles:

| Project                  | Mark 1        | Processes | Variants | Mark 2         | Mark 1 without Apex |
| ------------------------ | ------------- | --------- | -------- | -------------- | ------------------- |
| Fundraising              | 13% (4 of 31) | 4 of 10   | 0 of 21  | 0% (0 of 5)    | 10% (3 of 31)       |
| Stakeholder management   | 0% (0 of 10)  | 0 of 5    | 0 of 5   | nothing listed | 0% (0 of 10)        |
| Employee title change    | 33% (1 of 3)  | 1 of 1    | 0 of 2   | 0% (0 of 1)    | 33% (1 of 3)        |
| Travel application       | 25% (1 of 4)  | 1 of 2    | 0 of 2   | 0% (0 of 1)    | 25% (1 of 4)        |
| Program management       | 7% (1 of 15)  | 1 of 6    | 0 of 9   | 0% (0 of 1)    | 7% (1 of 15)        |
| Volunteers               | 4% (1 of 24)  | 1 of 9    | 0 of 15  | 100% (1 of 1)  | 0% (0 of 24)        |
| Reference app, approvals | 33% (6 of 18) | 2 of 5    | 4 of 13  | 0% (0 of 5)    | 33% (6 of 18)       |

Every entry of the keys names documentation as its source, so there is no mark 1 apart for entries read by hand. For
the two Apex projects documentation means the labels, help texts, page texts and descriptions in their files that are
written for users. Their user documentation lies elsewhere and was not read.

## The judging

An agent in the role of the key writer judged the listed processes against the documentation. It was another agent
than the one that wrote the keys, with the same brief. It had not seen the code of the finders or their rules.

| Runs, all projects, with Apex | Recognised | In part  | Not recognised |
| ----------------------------- | ---------- | -------- | -------------- |
| Finder from flows             | 17 of 65   | 34 of 65 | 14 of 65       |
| Finder from lifecycles        | 9 of 14    | 4 of 14  | 1 of 14        |

- **Where a rule decided and not the judge:** 13 of the 14 rows of the finder from flows that are not recognised start
  at something that the key names as no process, which rule 7 decides without a question. The judge decided one alone.
- **Where the judge hesitated:** 14 of the 34 rows recognised in part, and the one row it did not recognise. It took
  the lower word each time.
- **Not recognised, finder from flows:** 9 are upkeep that a change of a record sets off and nobody asks for, 4 are
  helpers for an administrator, and 1 is a window that nothing opens.
- **In part, finder from flows:** 12 name the wrong main record, or one of several. 8 are only the first step of a
  process, and 8 a later step that starts in the middle, after people did something by hand. 3 are named after an
  object or a field. 2 show one way out of several, and 1 holds pieces of two processes.
- **Matches the judge changed:** 14, all of the finder from flows. After them mark 1 is 46% (22 of 48), 33% (13 of 39)
  and 61% (11 of 18). The marks count the matches of the rules, as the plan says. 2 of the 14 are of customer care and
  move no mark.
- **Splits and merges:** the finder from flows split 10 times what the key holds as one process and merged none. The
  finder from lifecycles split once and merged twice. These are the counts of the scorer. In the next section "merged"
  is the cause the runner gave where one row of the list stands for two processes of the key.
- **Variants beyond the key:** none in the last runs.

**The sample of the maintainer.** A rule drew 18 of the 79 judged processes, one in five of each set and finder. The
maintainer got them on 25 December 2026 with a short description of each, and agreed with all 18. So no verdict
changed, and mark 2 stands as it is above.

## What was missed

The runner chose a cause per process, from the list of the plan. The missing variants of a process share it.

| Cause                                                     | Processes, flows | Variants, flows | Processes, lifecycles | Variants, lifecycles |
| --------------------------------------------------------- | ---------------- | --------------- | --------------------- | -------------------- |
| The source holds no automation for it                     | 4                | 0               | 4                     | 0                    |
| Merged into another process                               | 4                | 5               | 2                     | 4                    |
| The start was not taken as a start                        | 1                | 3               | 0                     | 0                    |
| The chain breaks elsewhere                                | 1                | 0               | 0                     | 0                    |
| The variants are kept elsewhere: metadata, labels or code | 0                | 18              | 0                     | 3                    |
| Other                                                     | 4                | 29              | 22                    | 56                   |
| **Together**                                              | **14**           | **55**          | **28**                | **63**               |

By the start of the missed entry, for the finder from flows and in the words of the key:

| Start                             | Processes missed | Variants missed |
| --------------------------------- | ---------------- | --------------- |
| Screen flow                       | 3                | 20              |
| Page                              | 5                | 15              |
| Component                         | 1                | 6               |
| Button, component or page         | 1                | 5               |
| Button or screen flow             | 1                | 3               |
| Page or screen flow               | 1                | 2               |
| Change of a record                | 2                | 0               |
| Change of a record or screen flow | 0                | 2               |
| Schedule                          | 0                | 2               |

"Other" is large, because the list of the plan has no word for the most common cases. For the finder from flows, the
four processes were found with another main record. For the finder from lifecycles there are two cases `[my reading]`.
In one, the object has no field for a state, so there is nothing to list. In the other, automation does move such a
field and the finder does not take it for a state field, because the plan asks for a path or for two of four signs,
and the field shows one at most. That holds for at least five processes: P4 and P5 of the app, P2 of the Travel
application, and P5 and P6 of Fundraising.

**Where the 55 missing variants stand** `[my reading, from the notes of the judge]`:

| What tells the variants apart                                                    | Variants | Where                                                                                                           |
| -------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| A choice of the user on a screen                                                 | 18       | Fundraising 9 and Stakeholder management 5, on a screen of a flow. Program management 4, in a window of its own |
| A condition in code                                                              | 17       | Volunteers 15, of which 3 in what a page shows and 12 in Apex. Reference app 2, in Apex                         |
| Rows of configuration objects, whose paths the finder joined into one            | 6        | Reference app                                                                                                   |
| The process or its screen is not in the list                                     | 5        | Program management                                                                                              |
| The process was merged into another                                              | 5        | Fundraising                                                                                                     |
| A decision of a flow on a computed number, on what is left, or later in the flow | 4        | Employee title change 2, Fundraising 2                                                                          |

So 14 of the 55 missing variants are conditions of Apex, 12 of them on the Apex projects. That is what a deeper
reading of Apex would turn, which is Stage 2 of the process roadmap. It is not most of what is missing, and it changes
nothing on the flow projects. Reading the choices on screens alone would not meet the mark either: with all 14 of the
flow projects mark 1 would be at most 54% there (26 of 48) by the rules, and 71% (34 of 48) with the judge's matches.

## What carried the finds, and what was not read

- **Starts of the 65 listed processes:** 20 screen flows, 19 changes of a record, 13 pages, 8 components, 3 schedules,
  2 buttons and 1 class that is called from outside. A process can have more than one.
- **Links of the found processes,** counted once for each process, so that a link two processes share counts twice:
  161 from flow to flow (60 confirmed, 101 probable), 122 from Apex to a record (108 probable, 14 possible), 19 from a
  trigger to Apex, 3 steps left to a user, 2 from a flow to an approval process, 1 from a flow to Apex, 1 from rows of
  configuration objects, and 23 others.
- **Outcomes:** in the last run of the finder from flows, the found processes hold the outcomes of the key that name a
  field and a value in 16 of 47 cases.
- **Coverage of the finder from flows:** 87 of 99 active flows, 9 of 11 triggers and 27 of 35 pages and components
  that call Apex belong to a listed process. 14 places are listed apart as housekeeping.
- **Unknowns it counted,** once for each listed process as well: 1,794 elements it does not read, 937 values that Apex
  writes and that are no literal, 53 scripts of pages, and 33 conditions of triggers.

| Project                | Components | Seconds, flows | Seconds, lifecycles | Peak memory, MiB |
| ---------------------- | ---------- | -------------- | ------------------- | ---------------- |
| Program management     | 3,153      | 2.2            | 2.2                 | 400              |
| Fundraising            | 1,695      | 6.7            | 9.8                 | 506              |
| Volunteers             | 1,534      | 2.0            | 2.0                 | 377              |
| Stakeholder management | 1,279      | 2.3            | 2.6                 | 431              |
| Reference app          | 441        | 0.8            | 0.8                 | 372              |
| Employee title change  | 287        | 0.4            | 0.5                 | 250              |
| Travel application     | 91         | 0.3            | 0.2                 | 137              |

These are single runs with Apex on one Linux machine, three at a time, from a stored snapshot. The memory is the
higher of the two finders. Taking the snapshot is not in them.

## The reference app from its scratch org

The step "process app" of "Live org", which the maintainer starts, deploys the app to a scratch org made for it. In
run 85 Salesforce refused 22 of the 240 components, and in run 86, once the app was mended, it took all of them. Run
87 of 26 December 2026 also ran the finders (record
[0249](../../adr/0249-live-org-runs-the-finders-of-the-process-trial.md)). It took the app from the commit `8885daee`,
and Salesforce took all 240 components again. The step took a snapshot of the scratch org, deleted the org, and ran
both finders on that snapshot and on the app as Git holds it. The finders are those of the last measured runs: nothing
in `trial/process` changed between `7fc85e63` and the commit of `main` that ran, `1c348fc8`.

**The org does not change mark 1.** It holds 4,615 components, and the app in Git 441.

| Finder          | Apex    | Mark 1 on the scratch org | Mark 1 on Git | Processes listed, on each | Listed for both |
| --------------- | ------- | ------------------------- | ------------- | ------------------------- | --------------- |
| From flows      | with    | 50% (9 of 18)             | 50% (9 of 18) | 16                        | 16 of 16        |
| From flows      | without | 28% (5 of 18)             | 28% (5 of 18) | 12                        | 12 of 12        |
| From lifecycles | with    | 33% (6 of 18)             | 33% (6 of 18) | 5                         | 5 of 5          |
| From lifecycles | without | 33% (6 of 18)             | 33% (6 of 18) | 5                         | 5 of 5          |

The same processes are found and missed, with the same outcomes of the key, and nothing of the org's own is listed.
None of these runs was judged, so they have no mark 2.

**What differs inside the processes.** The log counts it by part and does not say more. The runner looked for the
causes with copies of the app in Git that were changed in one thing each:

| Part                  | Processes that differ with Apex            | Cause                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Starts                | All, 16 and 5                              | The report counts the profiles that let someone start a process. The org hands out profiles and the app holds none. A copy with one empty profile differs in all of them as well                                                                                                                                                                                                                                            |
| Steps                 | 6 from flows, 1 from lifecycles            | They are those with a step that sets the owner of a custom object or the record type of a case. The app has no file for these fields and the engine ships no description of them, so the report writes their names in small letters. The org describes its objects, which gives each name as Salesforce writes it `[my reading]`. In a copy with a file for the owner of two objects, the four processes that set it differ |
| Branches and outcomes | 1 from lifecycles, on the status of a case | The snapshot of the org does not hold the values of the status of a case, see below. A copy without that file differs in the same two parts                                                                                                                                                                                                                                                                                 |
| Order of the steps    | The same one                               | Not known                                                                                                                                                                                                                                                                                                                                                                                                                   |

**The standard value sets are missing in an org.** `CaseStatus`, the values of the status of a case, is the one
component of the app that did not come back. Salesforce does not list the type `StandardValueSet`, and OrgLens does
not ask for it, which `docs/cli.md` says. Without it the finder from lifecycles no longer knows in which status a case
starts, loses all four branches of that process, and takes "Escalated" for an end. The process is one of customer
care, which mark 1 does not measure. The finder from flows loses nothing by it. The value sets of the stage of an
opportunity and of the status of a lead or an order are of the same type, so a snapshot of an org lacks them too. What
that costs a finder was not measured.

**More is counted as not read.** On the scratch org the finder from flows counts 59 elements that it did not read, and
11 on Git, and the finder from lifecycles 61 and 13. The cause is not known.

**Time and memory.** The finders took 0.7 seconds and at most 537 MiB on the snapshot of the org, and 0.2 seconds and
369 MiB on Git, on a machine of GitHub. The snapshot of the org is not complete: two errors say that the org listed
objects and record types that it did not hand out. None of them is of the app.

## What the numbers do not say

- They say nothing of a real org. The public projects are small, tidy and documented, and the app is invented.
- The keys and the finders come from agents of the same kind, which may share blind spots. They did not see each
  other's work.
- The sets are small. One entry more or less moves mark 1 by 2 points on the flow projects, by 3 on the Apex projects
  and by 6 on the app.
- Some entries of the keys look weak now. The judge finds one variant of Fundraising (P6-V1) wrong: the key asks for a
  value that the flow never reads. It calls the main records of P9 of Volunteers and of P2 of Stakeholder management
  weak choices, and the cut between P1 and P2 of Fundraising strict. No key was changed. With every match the judge
  changed and with that variant, mark 1 would be 48%, 33% and 61%. Without the variants that count by number only, it
  would be 31% to 42% on the flow projects. It stays missed either way.

## What went wrong on the way

- The manifests first named the projects otherwise than their keys do. The first runs were made again at the same
  commit after that was corrected. The manifest of the app was changed twice after it was written, both times before
  the runs that are reported: to measure its approval family only, as the plan says, and for that name. Two of the
  first runs, those of Program management, had been written with the right name already. They were deleted by a slip
  and made again with the same input, and gave the same result.
- The whole test suite of the repository did not run to its end in one go on the machine of the trial, for lack of
  time. It ran on GitHub.
- The usage limit of the language model that writes the code stopped the work twice on 25 December, and the agents did
  not all work with the same model. No model takes part in a run of a finder.

## What this says for the engine and the stages

All of this section is `[my reading]`. The choice is the maintainer's.

**For the design of the engine**

1. **A main record cannot be one guess.** A wrong main record, or one of several, is behind 12 of the 34 rows
   recognised in part. A start that creates or changes several records should show them all, with the one the tool
   takes for the main one first, and a person should be able to choose another.
2. **What a user chooses on a screen has to be read.** It is the largest group of missing variants, and such a choice
   is not always kept in a field. The engine would have to store screens, their choices and the decisions behind them.
   The process roadmap has the screens in its Stage 4. It is not in this repository.
3. **A process is more than one start.** 16 of the 65 listed processes are a first or a later step of a process that
   people carry on by hand. What could join them is the record and its state. The finder from lifecycles does not show
   that it works: it lists a row for at most 7 of these 16, and it adds 3 entries to the 36. Its rule for a state
   field, two of four signs, is too strict for at least five processes, so this stays a guess.
4. **Upkeep has to be told from work, and the trial has no rule for it.** 9 of the 11 rows on the flow projects that
   are not recognised are upkeep that a change of a record sets off. The simple rule, to list apart what no person
   starts and what ends in no state, was held against the judging. It takes 13 rows away, and 7 of them are recognised
   in part, two of them processes of a key. A person who strikes a row is the safer way.
5. **The values of the standard fields have to be asked for.** Salesforce does not list the type `StandardValueSet`,
   so a snapshot of an org does not hold the value set of the status of a case or of the stage of an opportunity:
   which value is the default, which ones close the record, and their labels. Business processes name some of the
   values. In run 87 the finder from lifecycles no longer knew the first status of the one process on complaints and
   lost its branches. The engine would have to ask for each value set by its name.

**For the order of the stages and the cut of Stage 1**

- A list of processes that a person can use as it stands is out of reach of flows and Apex as the trial reads them. So
  "find all processes" is no first stage.
- Finding where a process lives works better: 31 of the 34 processes that have automation stand in the list. That
  number rests on matches that an agent corrected.
- Lifecycles first, option A of [issue 298](https://github.com/taouani/sf-orglens/issues/298), would show little of a
  project like these: 14 rows on seven projects, of which 13 are recognised at least in part.
- This speaks for option B of that issue, Stage 1 cut around one process from its start to its outcomes, joined with
  the first fallback of the work order: **a person names or picks a process, and the tool grounds it in the org.** The
  tool proposes the starts it found, the person picks one and its main record, and the report shows the steps, the
  states with what moves them, the screens with their choices, the variants with the rows of configuration objects
  behind them, and what was not read. Approvals are the family to begin with, since they were found twice as often as
  the others.
- **What speaks against it:** option B is an approval with a screen flow, configuration objects and record-triggered
  flows, and P1 of the app is just that. The finder found the process and none of its six variants, or one with the
  match of the judge, because it joined the approvers of all bands of discount into one path. So the reading of
  configuration rows is the first thing Stage 1 has to get right, and it is not proven here.
- The second fallback, to take the processes from the texts of Jira and Xray that Agent-QA reads today, was not tried.
  Nothing here speaks for or against it.
- Stage 2, the conditions of Apex, is worth its place on projects that keep their processes in code. It would not have
  turned this result alone, and neither would the screens.

**For the stretch.** The care cases of the app would add a third family. They cannot change a mark that was missed,
and the two care processes of the app keep their variants in an assignment rule, which the finders do not read. The
runner advised against the stretch, and the maintainer decided on 25 December 2026 to stop the trial without it.

## Files

- [`reports/`](reports/): the judging sheet, the list of misses and the numbers of every measured run. `first`,
  `last-flows` and `last-lifecycles` are the three runs, and `set-*` the numbers of a set. The process reports are
  there for the last runs with Apex, which are the ones that count. The others can be made again from the two commits
  above.
- [`notes-of-the-judge.md`](notes-of-the-judge.md): per project, what the finder from flows did not find and where it
  stands, and the entries of the keys that look weak.
