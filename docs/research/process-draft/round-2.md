# The second part of the process discovery trial: results of round 2

Written on 31 December 2026 by the author of the finders. This is the report on round 2 of the
[plan of the second part](../../plans/process-draft.md) (record
[0258](../../adr/0258-round-2-of-the-process-draft-goes-on-after-a-miss.md)). [Round 1](README.md) missed its marks, and
the maintainer lifted the stop rule after that was known. The words "entry", "good entry", "key" and "first part" are used
as there.

## Outcome in short

- **A language model writes a much better first draft than the rules.** On the new projects of flows it finds 96% of the
  processes, where the rules find 31%. On those of Apex it is 90% and 77%. Fewer of its entries are not recognised,
  too: 20% and 50%, and 8% and 27%.
- **The rules miss their marks again**, although their first part is no longer empty. The model meets every mark, in each
  of its three runs, on both kinds.
- **By the mark of the plan the model is worth a place** in the plan of the first stage of process discovery.
- **Nearly every name and value that the model cites exists where it says.** The tool looked up each start, record and
  result at the line that the model named or in the path of that file, and dropped 4 of 727 on the new projects and none
  on the invented app. That does not show that the model reads them rightly: half of its results stand only where the
  field is defined.
- **On Apex the gain is small in one way.** The model finds more processes there, and as a whole it finds hardly more than
  the rules: 5 or 6 of 13, where they find 5.
- **Conditions in Apex are not worth reading for this.** At best they take away 28% of the objects, and 50% was asked.
- **On a large org the model is better than the rules, and it misses one mark.** In the first part of its one draft, 23% of
  the entries are not recognised, and at most 20% was asked. The rules have 31% there. The part holds 81% of the processes,
  against 53%. The maintainer, who knows the org, read that draft and says that it will be difficult for a consultant to
  use in full, and that it could tell them where to look.
- **What decides was shown on small projects only**, with at most 38 classes and triggers or 19 flows. The large org is one
  draft, by one judge.

## What was measured

| Source                    | What it is                                                        | Its part in the outcome          |
| ------------------------- | ----------------------------------------------------------------- | -------------------------------- |
| Two new projects of flows | 30 flows, 18 classes and 1 trigger, 16 processes                  | Decide                           |
| Two new projects of Apex  | 1 flow, 60 classes and 7 triggers, 13 processes                   | Decide                           |
| The reference app         | Invented for the first part of the trial, 7 processes             | No model can know it from before |
| Nine known projects       | The seven older ones and the two of round 1, 68 processes         | Show what the new sorting changes |

- **The new projects were unseen.** Separate agents chose them and sealed their keys before any code was changed
  ([how](../../../trial/process/measured/round-2/SEALED.md)). The author opened them after the marks were counted.
- **The model is Claude Opus 5.6.** Each of the 15 runs was a new agent that knew nothing of the others. It read the
  source without its documentation, and a page of what the finder from flows knows. That page has every entry with its
  starts, steps and files, and nothing of the order, the signs and the questions of the draft.
- **The judge saw four drafts of each project in one form**, with letters for names and the entries in no order. The agents
  that wrote the keys judged the new projects, and another one judged the reference app.
- **How the model is counted** was written into the plan before the runs on the new projects.
- **The code measured** is that of main at `80ee328` with the new sorting. What was merged into main during round 2 changes how
  Apex and flows are read, and is not in these figures.

## The marks

The model has the mean of three runs, with the lowest and the highest in brackets.

| Mark                                                 | Asked             | Rules, flows  | Model, flows   | Rules, Apex   | Model, Apex   |
| ---------------------------------------------------- | ----------------- | ------------- | -------------- | ------------- | ------------- |
| A. Not recognised in the first part                  | At most 20%       | 63% (5 of 8)  | 5% (5 to 6%)   | 11% (3 of 27) | 0% (0 to 0%)  |
| A. Processes with a good entry in the first part     | At least a third  | 19% (3 of 16) | 85% (81 to 88%) | 54% (7 of 13) | 85% (85 to 85%) |
| B. Processes with a good entry anywhere              | At least 80%      | 31% (5 of 16) | 96% (94 to 100%) | 77% (10 of 13) | 90% (85 to 92%) |
| C. Results shown that belong to the process          | At least 50%      | 57% (4 of 7)  | 76% (76 to 77%) | None shown    | 84% (82 to 88%) |
| Not recognised in the whole draft                    | Reported          | 50% (7 of 14) | 20% (19 to 21%) | 27% (11 of 41) | 8% (6 to 12%) |
| Good entries whose main record is the right one      | Reported          | 71% (5 of 7)  | 90% (89 to 90%) | 63% (19 of 30) | 67% (63 to 71%) |
| Entries in the draft                                 | Reported          | 14            | 24 to 26       | 41            | 15 to 17      |

The mark of the model asks for ten points in processes found or in entries not recognised, and no loss in the other. It
wins 65 and 30 points on flows, and 13 and 19 on Apex. The plan counts by kind. Taken alone, three of the four projects
meet it as well. The first project of flows does not: the model finds all 9 processes there instead of 3, and lists one
entry in each run that is not recognised, where the rules list none.

**A good entry may be only a part of its process.** Counted as a whole, the model finds 12 to 13 of the 16 processes of
flows and the rules 2. On Apex it is 5 to 6 of 13, and 5.

**By project**, processes with a good entry anywhere, and entries not recognised in the whole draft. The model has its
three runs:

| Project      | Processes, rules | Processes, model | Not recognised, rules | Not recognised, model     |
| ------------ | ---------------- | ---------------- | --------------------- | ------------------------- |
| `r2-flows-1` | 3 of 9           | 9, 9 and 9       | 0 of 5                | 1 of 11, 1 of 13, 1 of 12 |
| `r2-flows-2` | 2 of 7           | 6, 6 and 7       | 7 of 9                | 4 of 13 in each run       |
| `r2-apex-1`  | 4 of 5           | 4, 4 and 4       | 3 of 7                | 1 of 5, 1 of 5, 2 of 8    |
| `r2-apex-2`  | 6 of 8           | 8, 8 and 7       | 8 of 34               | 0 of 12, 0 of 10, 0 of 9  |

**By the match rule of the first part of the trial**, which is code and asks no judge, the model finds more as well: 13, 13
and 14 of the 16 processes of flows where the rules find 5, and 9, 9 and 10 of 13 of Apex where they find 6. Its first mark
also counts the variants of a process and asks for 80%. The rules reach 15% on flows and 19% on Apex, the model 39 to 42%
and 28 to 31%. A draft of the model names no variants, so on the reference app the rules are ahead there, with 42% against
27%.

**The second mark of the trial is stricter than the table.** It also refuses every entry that starts at something the
key calls no process. The judge did not follow that rule for one entry in each run of the model on the second project of
flows, and took it for a part of a process. With the rule, the model has 24% not recognised on flows instead of 20%, 11%
in the first part instead of 5%, and 90% of the processes instead of 96%. So it misses the second mark there, which asks
for at most 20%, and still meets every mark of the plan. The figures of the rules and those of Apex stay the same.

**Two more figures of the plan.** Without the lists of English words, every mark of the rules is the same on all five
projects. The judge found the name of 12 of 14 entries of the rules readable on flows and of 17 of 41 on Apex, and every
name that the model gave.

**On the reference app** the model finds all 7 processes in each run, with no entry that is not recognised. The rules find
all 7 as well, in 16 entries of which 2 are not recognised. So here the model gives the same work in fewer and whole
entries.

**The new sorting on the known projects**, where it was made: 17 of 40 processes stand in the first part of the seven older
ones instead of 14, and 12 of 28 on the two of round 1 instead of 2. There 3 of 29 and 0 of 17 entries in it are not
recognised. On the new projects of flows the same sorting gives 5 of 8. That is why only new projects decide.

## Why the rules lose

I read the drafts against the keys once the marks were counted.

- **Work on standard pages.** On the first project of flows, people do most of the work on the page of a record, and no
  automation takes part. The finder starts at automation, so it lists 3 of 9 processes. The model reads the objects, their
  states and the layouts.
- **One entry for each component.** The rules list five flows that check the same thing for five people as five entries, and
  17 old or trial copies of screens as 17. The model makes one entry of each group.
- **Work that looks like upkeep.** On the second project of flows, the finder takes flows that add up costs or set an amount
  for upkeep. The work behind them is real, and the user does it on the page of the record.

**What the model gets wrong.** On flows, about 5 entries of a run are not recognised. Most of them keep reference data up
to date, such as a schedule of fees, and one is a check that the key calls a step of a review. On Apex it takes another
main record than the key in a third of the good entries. One process of a project of Apex is missing in every draft: it
ends the work by itself after the last person has acted. The model shows its result in another entry.

## What it costs

A run took about 3 minutes and 206,000 tokens on average. The shortest took a minute and a half, and the largest number
was 262,000 tokens. All 15 runs together took 3.1 million tokens. The rules take less than 3 seconds and none.

## Conditions in Apex

The try-out ended by its own rule before anything was built. Instead of reading conditions, a count left out everything
that stands below one that compares a field, a record type or the kind of the save with a fixed value. That is more than
any reader could take away. The entries with a trigger then write 55 objects instead of 74 on four known projects, and
269 instead of 373 on two large public ones. Most of what stays asks whether a record exists or a value has changed, or
creates settings and logs.

## The large org

The large org is reported and decides nothing. The rules ran once more on it, with the same list of entries as in round 1 and
only another order. After the marks were counted, the maintainer also allowed one draft by the model, on their own computer.

| On the large org                                     | Asked            | Rules, round 1 | Rules, round 2 | Model |
| ---------------------------------------------------- | ---------------- | -------------- | -------------- | ----- |
| A. Not recognised in the first part                  | At most 20%      | 15%            | 31%            | 23%   |
| A. Processes with a good entry in the first part     | At least a third | 47%            | 53%            | 81%   |
| B. Processes with a good entry anywhere              | At least 80%     | 83%            | 83%            | 86%   |
| C. Results that belong to the process                | At least 50%     | 6%             | 6%             | 62%   |
| The same, without what something else would set off  | Reported         | Not counted here | 23%          | 62%   |
| Not recognised in the whole draft                    | Reported         | 45%            | 45%            | 28%   |
| Good entries whose main record is the right one      | Reported         | 63%            | 63%            | 77%   |
| Entries with a readable name                         | Reported         | [Round 1](README.md) | 54%      | 100%  |

**The new sorting is worse there.** A start that sets a picklist or a checkbox of its record is a good sign on small projects,
and on the large org upkeep seems to do the same `[my reading]`. The sorting of round 1 or a result of the start itself keeps
the first part of the large org right, and leaves it nearly empty on new projects. So no simple sorting that was tried
holds on both. The page has 31% fewer words than in round 1, and every entry of its first part now shows a result or a
field that it sets.

**The model gives a shorter draft that says more.** It has fewer than half as many entries, and most of the results it
shows belong to their process. None of them is cited in the file that defines its field. It misses mark A by three
points. A third of its entries that were not recognised failed only by a strict rule of the judging: an entry is not
recognised where the list of processes names one of its starts as no process. The judging of the new projects did not
follow that rule for every entry. Without it, mark A of the large org would be 12%.

**It does not find more whole processes.** Counted as a whole it finds 36% of them, and the rules 39%. They are partly others:
together they find 58%.

**How the draft was made.** The model read a short page of the tool's facts, and then chose the records to look at by a brief
of its own ([the brief](../../../trial/process/measured/round-2/brief-of-the-model-large-org.md)). It says that it left aside
set-up, logs, calculated figures, and most of the code that runs on a schedule. It took 46 minutes and about 345,000 tokens.
The tool dropped 5% of the starts that it claimed and 1% of the results, and no entry was lost.

**What the maintainer says of it.** The maintainer knows the org, read the model's draft after these results were
published, and answered every question at its end. The maintainer knew the marks by then. Whether the maintainer had
looked at single verdicts of the judge is not known. The maintainer says that it will be difficult for a consultant to
use the draft in full, and that it could tell them where to look to understand the org and its business processes. The
maintainer did not say what it lacks. The answers say three things:

- **By the maintainer's answers, the model also writes several entries for one process.** For every record with more than
  one entry in the first part, the maintainer says that its entries are one process. With these answers alone, the tool
  puts 47% of the entries of the draft below another one. With all answers it is 53%, and the first part is about half
  as long. The verdicts of the judge fit that: of the entries of those records in the first part, it recognised 77% in
  part only. A verdict "in part" does not say that the entries of one record belong to one process, and that was not
  counted. A question names at most six entries of its record and counts the others, and the answer holds for all of them.
- **Nothing in the second part is "no work" for the maintainer.** A little more than half of its entries are work of its
  own, and the others are a part of other work. The judge did not recognise a little more than half of the entries of
  that part, and nearly all that the maintainer calls work of its own are among them. The judge took those for look-ups,
  documents, upkeep or a single small act. The two were not asked in the same words: the judge holds an entry against the
  list of processes, and the draft asks whether it is work of its own, a part of other work, or no work. So a look-up can
  be work for the one and no process for the other. These are few entries.
- **The answers say nothing of mark A.** In this draft the questions about the first part ask only whether entries are one
  process or several, and none asks whether an entry is work. 22% of the entries of the first part are the only one of
  their record, so the draft asks nothing about them. Mark A, the 23%, rests on the judge alone.

The questions and the file of answers work from end to end `[my reading]`: the tool took every answer, and one question
is open afterwards, a new one that the answers themselves raise. Nobody has read the draft as the answers leave it, and
the judge has not seen it. Held against the verdicts that the judge gave before, at least 31% of its first part would not
be recognised, where it was 23%. That is the same disagreement once more: the answers move in entries that the maintainer
calls work and the judge did not recognise. One fault of the tool showed, and it is not mended: an entry that the
maintainer calls work of its own is joined below another one all the same, where the answer for its record says that its
entries are one process. The tool's own rule is that an answer for an entry counts more
([the draft](../../../trial/process/README.md#the-draft)).

**What limits this.** It is one run. One person read it, who knows the org and is no newcomer. Its judge was another one
than that of the rules, with the same written rules.

## What the check of claims shows

- **It shows that a name or a value stands at the cited place**, and that a component can start in the way the model says.
  It does not show that the process comes to it.
- **81 of the 158 results claimed on the new projects stand only where the field is defined**: 42 of 46 and 15 of 60 on
  flows, 20 of 28 and 4 of 24 on Apex. There the value exists, and nothing shows what sets it. The rules show a result only
  where they saw it set, so mark C compares two different things.
- **Three of the four claims dropped were true.** They are one claim, made in each run: a flow sets a field of the
  account that the tool does not know, since the snapshot has no file for it. The fourth is a record that is written,
  cited where only the name of an action holds it.
- **The check was made stricter after the review of this work.** It now asks for whole names and values, and for the mark of
  the start in the file of a class. In the measured runs 3 claims were dropped, and the stricter check drops the fourth. No
  entry, no result and no mark changes by it.

## What limits this result

- **The model was told what the judge asks.** Both briefs say in the same words what a process is: something of which people
  would say "yes, that is a thing we do". The rules can't use such a sentence.
- **On one project of Apex the model gains nothing in processes found.** The gain of that kind comes from the other one,
  and in the third run it is a single process.
- **The rules are the finder from flows alone.** The older finder from lifecycles lists 1 and 4 entries on the projects of
  flows and none on those of Apex. They were not judged.
- **The judge is a model as well**, of the same family as the writer of the drafts and of the keys. They may share a taste.
  The maintainer agreed with all verdicts of a sample in round 1, and checked no verdict of round 2. The maintainer did
  answer the questions of the model's draft of the large org. Only the second part of that draft lets the two be held
  against each other, on few entries and in other words than the judge was asked: there the maintainer calls work what the
  judge mostly did not recognise ([the large org](#the-large-org)). That says nothing of the first part, where mark A is
  counted. Two judgings of the same 16 entries of the reference app differ in one verdict.
- **The judges guessed which draft came from the rules**, since its titles are names of components. The letters hid only
  which run of the model was which.
- **The model may know the public projects** from its training. The invented app speaks against that as the reason, but it
  was written by the same family of models, and its files describe themselves well.
- **The documentation was hidden, and the descriptions within the metadata were not.** An org with poor labels and
  descriptions gives a model less to go by. Nobody has measured how much less.
- **It was not tested what the page of facts adds.** The model may do as well from the source alone, or a cheaper model as
  well as this one.
- **The projects that decide are small.** A model can read most of such a project. It cannot read a large org as a whole.
  There it chose what to read, and nobody has checked what it left aside.
- **There are 29 processes in all.** One process more or less moves mark B by 6 to 8 points on a kind.

## What this means for the first stage of process discovery

Its plan is written after the correctness gate and approved on its own. For it, the trial gives:

1. **The rules find and prove, and a model writes the draft** `[my reading]`. The rules are fast, cost nothing and know every
   start, record and line. They are poor at saying what belongs together and what a person would call it.
2. **The tool looks up every claim, and says what that shows.** The check exists in the trial (`src/model/claims.ts`). A
   draft has to say of each result whether something was seen to set it, or whether only its value exists.
3. **It has to work without a model, too.** Then the draft is a list to work through and must not promise to be sorted by
   trust.
4. **Starts on standard pages belong into the facts.** Without a model, that is the largest gap of the rules on two of the
   four new projects.
5. **A large org needs its own work**: more than one run, a check of what the model left aside, and a sorting that keeps the
   first part right.
6. **On a large org the model's draft is a guide to where to look** `[my reading]`. The one person who knows the large
   org says that it could tell a consultant where to look, and that it will be difficult to use in full. That person also
   calls the entries of every record with several entries in the first part one process. So the first stage should test
   whether such entries are better shown as one, with the question beside them. One org and one person do not show it:
   held against the lists of processes, joining by record was right in 69% of the cases on the large org and in 11 of 22
   on the public projects ([plan](../../plans/process-draft.md)). What else a newcomer needs was not asked.
