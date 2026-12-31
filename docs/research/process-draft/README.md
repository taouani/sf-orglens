# The second part of the process discovery trial: results of round 1

Written on 31 December 2026 by the author of the finders. This is the report on round 1 of the
[plan of the second part](../../plans/process-draft.md) (record
[0251](../../adr/0251-a-second-part-of-the-process-trial-drafts-the-processes-of-an-org.md)). The first part has its
[own results](../process-trial/README.md). The code is in [`trial/process`](../../../trial/process/README.md), and the
keys and verdicts of the two fresh projects are in
[`trial/process/measured/fresh`](../../../trial/process/measured/fresh/SEALED.md).

The marks come from the command `marks.ts` and the judged lists. The causes were sorted by hand against the keys and the
files of the projects. What is an opinion is marked `[my reading]`.

**The words used here.** A finder is the code that lists processes, and an entry is one line of its list. A key is the
list of the true processes of a project, with their variants, written before the finder ran. A good entry is one that the
judge recognised, whole or in part. The draft has two parts: the "first part" holds the entries that were to be sure, and
the second one all others.

## Outcome in short

- **Round 1 misses its marks.** The first part of the draft was to be the one a
  newcomer can trust. On the fresh project of flows it holds 3 entries, and 1 of them is not recognised. On the fresh
  project of Apex it is empty.
- **By the stop rule of the plan the trial would end here.** The rule fires where a fresh project misses mark A by more
  than ten points. Here it is 13 points, by that 1 entry of 3. It stands in the first part only for results that something
  else may set off. Without it the rule would not have fired, the project of Apex would still miss mark B, and the choice
  would have been the maintainer's.
- **The maintainer lifted the stop rule** on 31 December 2026, with these numbers at hand, and wants round 2. An hour
  before, the maintainer had chosen to close the trial. Round 1 stays a miss.
- **The whole draft covers one fresh project and not the other.** On the project of flows, 16 of 17 processes have a
  good entry somewhere in the draft, and 6 of them one that is recognised as a whole. On the project of Apex it is 6 of
  11, and 5 as a whole.
- **The sorting is what failed.** It puts an entry first if a person starts it and it ends in a result. On the fresh
  projects 26 entries are started by a person, and 23 of them show no result.
- **No simple sorting works everywhere.** A start by a person sorts well on all public projects and badly on the large
  org. A result sorts well on the large org and finds little on the fresh projects.
- **Two things got better on the large org.** More of its processes have a good entry (83%, where it was 75%), and the
  finder from lifecycles lists less that is not recognised (26%, where it was 45%). The seven older projects show no harm
  from it, but they hardly test these two changes. The main record, mark C and the share of the processes in the first
  part did not get better there.
- **No language model was tried.** That test belongs to round 2.

## What was measured

"The large org" is a real org that the maintainer works on. This note gives causes in general words and shares in
percent of it, as record 0251 allows, and the maintainer reads the text before it is merged.

| Source                   | What it is                                                                             | Its part in the outcome                         |
| ------------------------ | -------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Fresh project of flows   | [navikt/crm-ips](https://github.com/navikt/crm-ips), 86 flows and 81 classes, 17 processes and 15 variants | Decides                     |
| Fresh project of Apex    | [TractionThrive](https://github.com/SFDO-Community/TractionThrive-archived-), 71 classes, 3 triggers and 2 flows, 11 processes and 2 variants | Decides  |
| Seven older projects     | The six public projects and the invented app of the first part, 40 processes            | Shows that nothing got worse                    |
| Large org                | One real org                                                                           | Is reported and decides nothing                 |

- **The code** is that of pull request 351, at its commit `f4ee91d5`. Each fresh project and the large org were run once
  with the lists of English words and once without. Nothing was changed after a result was seen.
- **The fresh projects were unseen.** A separate agent chose them by a rule, wrote the keys from the documentation and
  the files, and sealed them before round 1 began. `SEALED.md` has the rule and the checksums. That agent notes that two
  short background notes about the trial had reached it unasked, one with counts of an earlier list, and that it did not
  use them.
- **The same agent judged the entries.** Nobody checked its verdicts on the fresh projects. It reported that it hesitated
  on 6 of the 39 entries of the finder from flows, and on 4 of the 9 of the finder from lifecycles. Which ones is not in
  the files.
- **The numbers are small.** One entry more or less moves mark A of the project of flows by a third. What stands on
  firmer ground is that the first part is nearly empty on both.

## The marks

The finder from flows, which makes the draft:

| Mark                                                   | Asked        | Fresh, flows   | Fresh, Apex   | Seven older    | Large org |
| ------------------------------------------------------ | ------------ | -------------- | ------------- | -------------- | --------- |
| A. Not recognised in the first part                    | At most 20%  | 33% (1 of 3)   | No entry      | 5% (1 of 21)   | 15%       |
| B. Processes with a good entry anywhere                | At least 80% | 94% (16 of 17) | 55% (6 of 11) | 83% (33 of 40) | 83%       |
| C. Results shown for a process that belong to it       | At least 50% | 60% (6 of 10)  | None shown    | 45% (26 of 58) | 6%        |
| Not recognised in the whole draft                      | Reported     | 16% (5 of 31)  | 25% (2 of 8)  | 22% (14 of 65) | 45%       |
| Processes with a good entry in the first part          | Reported     | 12% (2 of 17)  | 0% (0 of 11)  | 35% (14 of 40) | 47%       |
| Good entries whose main record is the right one        | Reported     | 69% (18 of 26) | 100% (6 of 6) | 76% (39 of 51) | 63%       |
| Entries with a name that a newcomer can read           | Reported     | 90% (28 of 31) | 63% (5 of 8)  | 69% (45 of 65) | See below |

Marks A and B decide round 1. The project of flows misses A and meets B. The project of Apex misses B, and since its first
part is empty, A says nothing there. A name counts as readable where it comes from a label, also from one such as "IPS -
worktrail_clone", so that row is on the kind side.

The trial had two other marks before, and the plan asks to report them. By its match rule 38% of the processes and
variants are found on each fresh project (12 of 32 and 5 of 13), where 80% was asked. No variant is among them. Not
recognised is 19% (6 of 31) and 25% (2 of 8), where at most 20% was asked. The first figure is higher than in the table,
because that rule also refuses an entry that starts at something the key calls no process.

The finder from lifecycles lists 9 entries on the project of flows. All 9 are recognised in part, and they reach 6 of the
17 processes. On the project of Apex it lists nothing.

**The lists of English words change no mark on the public projects**, only the variants of a few entries. That holds for
the two fresh projects and the seven older ones. On the large org the share that nobody recognises is 49% without them and 45%
with them.

## Why the sorting fails

| What puts an entry first     | Fresh, flows                         | Fresh, Apex                         | Seven older                           | Large org                 |
| ---------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------- | ------------------------- |
| Both signs, as built         | 1 of 3 not recognised, 2 processes   | No entry                            | 1 of 21 not recognised, 14 processes  | 15% not recognised, 47%   |
| A start by a person alone    | 1 of 19 not recognised, 11 processes | 1 of 7 not recognised, 6 processes  | 5 of 43 not recognised, 27 processes  | 43% not recognised, 58%   |
| A result alone               | 2 of 9 not recognised, 6 processes   | No entry                            | 4 of 29 not recognised, 16 processes  | 17% not recognised, 58%   |
| No sorting                   | 5 of 31 not recognised, 16 processes | 2 of 8 not recognised, 6 processes  | 14 of 65 not recognised, 33 processes | 47% not recognised, 75%   |

The processes are those with a good entry in the first part, of 17, 11 and 40, and in percent for the large org. The
column of the large org is counted on its list from before round 1.

On the public projects a start by a person is enough. On the large org it is not, since many of its pages and buttons
serve look-ups, downloads and upkeep. A result is a good sign there, and the fresh projects hardly show one.

**Why 23 entries that a person starts show no result.** Each was held against the key:

| Why                                                                                                     | Entries |
| ------------------------------------------------------------------------------------------------------- | ------- |
| The entry is one step of the work, and the result comes later                                             | 7       |
| A whole record is saved, or a formula gives the value                                                     | 4       |
| The value is written, and the finder does not take the field for a state                                  | 4       |
| The record is created, and its state is the default of the picklist                                       | 3       |
| The user picks the value on the screen                                                                    | 2       |
| The key names no field for the result                                                                     | 2       |
| Nobody recognises the entry                                                                               | 1       |

In 13 of the 23 a missing result says how the project writes its records, and nothing about the work. In 7 it is right
that none is shown, because the entry is only a step.

## What the draft misses and what it lists wrongly

**Missing on the project of flows, 1 process:** its work stands in one entry with that of others.

**Missing on the project of Apex, 5 processes:**

- 2 are done on standard pages, with no automation at all.
- 1 starts on a standard page, and only a trigger reacts to it.
- 1 is an overview that people read and decide on outside the org.
- 1 shares its screen with another process.

**Listed and not recognised, 7 entries on both:** data passed to another system when a record is deleted, a correction
screen for administrators, a field that is filled in on a new record, a reaction to changed master data, reminders of two
unrelated processes in one entry, a scheduled job that creates records ahead of time, and a set-up page. Most of them
are upkeep or set-up `[my reading]`, as on the large org.

**The wrong main record, 8 entries on the project of flows:** 4 name the parent of the right record, 2 a detail of it, 1 a
helper record and 1 a record that follows later.

**What round 1 added and the fresh projects did not test:** neither has a class that data names, and in neither is a start
proved unreachable. On the large org 62% of the entries from classes that data names are right, where 81% was expected.
The questions of the draft and the file of answers were not measured anywhere.

## Can a newcomer use the draft?

The maintainer was asked to read the draft of the large org as a consultant in the first week would. The answer was not
there when this was written, and none came on this draft later. The maintainer read the one that a language model wrote
in round 2: [the results of round 2](round-2.md#the-large-org) say what the maintainer finds of it.

What I see in the draft of round 1, which has more than the wrong order against it:

- Half of its text is two lines that come back in nearly every entry: what triggers may also set off, and what was not
  read.
- 46% of the titles are technical names. That was counted on the page and not by `marks.ts`, so it compares neither with
  the table above nor with the 63% that the plan names.
- 42% of the entries in the first part show no result of the start itself. They stand there for a result that something
  else may set off.
- Some words mislead, such as "Kinds of case" for values that are only compared somewhere.
- Some questions cannot be answered by somebody who sees only the draft.

Four changes would help on the large org: say once per record what triggers may set off, let only a result of the start
itself count, count starts that only write a log as upkeep, and ask of a page that nothing leads to whether it is still
used. None was made. Only the second one was counted on the public projects, after the result was known. It takes out
exactly the one entry that the stop rule fired on: 0 of 2 entries are then not recognised on the project of flows, and nothing
changes on the project of Apex and on the seven older ones. On the large org it does harm, since 19% of what is left in
the first part is not recognised, where it is 15% now. A change that is chosen after the result proves nothing, so the
result stands.

## What this means for the first stage of process discovery

Its plan is written after the correctness gate and approved on its own. For it, round 1 gives:

1. **Code alone finds most of the work that automation takes part in**, and it misses what people do on standard pages. How
   much that is differs from project to project.
2. **A list that claims to be sorted by trust should not be promised.** No sign that was tried says on every source which
   entries matter. About 2,000 finer orders were tried before round 1, on the older projects and the large org only.
3. **Reading results better comes before sorting by them** `[my reading]`. Up to 9 of the 23 entries could show a result
   if the default of a picklist on a new record, a value that the user picks and more fields were taken for one. Nobody
   has built or tested that, and more fields can bring more wrong results.
4. **It is safer to let a person name the process and let the tool ground it** `[my reading]`, with every start, record
   and rule it finds for it. The first part of the trial ended with the same reading.
5. **Round 2 needs new projects.** The two fresh ones are known now, so they can show that nothing gets worse, and no
   more than that.

## What is not known

- Whether conditions in Apex can be read well enough to say what a save really sets off. That is a package of
  round 2.
- Whether a language model beside the rules does better, by how much, and at what cost.
- Whether two other fresh projects would give the same picture. The rule of the choice leaves out whatever has thin
  documentation, so both may have better words than most orgs `[my reading]`.
- Whether another judge would agree. One agent judged the fresh projects and another reader the large org. The maintainer
  agreed with every verdict of a sample of the large org, taken before round 1.
- Whether people do what the draft shows. It reads what an org is built to do.
