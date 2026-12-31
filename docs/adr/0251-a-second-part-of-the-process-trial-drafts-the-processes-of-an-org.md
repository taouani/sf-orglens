# 0251. A second part of the process trial drafts the processes of an org

- Status: Accepted
- Date: 2026-12-30
- Decisions: none (the maintainer's approval of the plan of the second part on 30 December 2026, and the answers to its
  four questions on the same day)
- Changes: [0002](0002-scope-and-release-order.md) and
  [0244](0244-the-trial-of-process-discovery-runs-beside-the-gate.md), in that a second part of the trial runs beside the
  correctness gate, and that one test of it uses a language model
- Changes: [0021](0021-correctness-proof.md), in that causes in general words and shares in percent of the trial on one
  real org may enter the repository

## Context

The trial of process discovery ended on 25 December 2026 and did not pass
([results](../research/process-trial/README.md)). The maintainer then ran it on a large real org, and the lists were
judged entry by entry against a list of processes that was written and sealed first. The finder from flows missed both
marks there too, and the causes became visible: one process split over several starts, technical upkeep listed as work,
wrong main records, and triggers whose conditions are not read.

Most of the ideas to mend that can be counted on finished lists, and some of them did not hold on the public projects.
The [plan of the second part](../plans/process-draft.md) keeps those that did and tests the open ones.

Record [0002](0002-scope-and-release-order.md) lets nothing of a later phase start before the gate has passed. Record
[0244](0244-the-trial-of-process-discovery-runs-beside-the-gate.md) made one exception for the trial, with an end, and
said in point 5 that nothing else of process discovery starts, and in point 4 that a measured run uses no language
model. So the second part needs a record of its own.

## Decision

1. **The second part of the trial runs beside the correctness gate**, by its [plan](../plans/process-draft.md), in the
   place of one of the two streams of work. It has two rounds, and the maintainer decides between them with the numbers
   of the first.
2. **It stays in `trial/process`**, under the terms of point 2 of record 0244: no part of the engine, nothing shipped, no
   command, no release, and nothing changed in the engine, the CLI, the store or a public contract. The other points of
   that record are of the first part. The second part has marks and stop rules of its own, in its plan, and no time box.
3. **The draft is for someone who does not know the org.** The tool writes it alone, sorts it by how sure each entry is,
   and turns what it cannot decide into questions. An answer file is optional.
4. **It has to work for any org.** No rule, list, limit or test holds a name, a label or a value of a real org. A rule
   rests on a feature of Salesforce or of Apex and stays only where it does no harm on the public projects. Lists of
   words give hints, and a run without them is reported.
5. **Two public projects that no rule was made from decide.** A separate agent chooses them and seals their keys before
   the finder is changed. The large org is only reported.
6. **One test in the second round uses a language model**, beside the rules and on public projects and the invented app
   only. No data of a real org goes to a model in it. It is the one exception to "no language-model feature before the
   gate" and to point 4 of record 0244. A draft never needs a model.
7. **Of the large org the repository holds causes in general words and shares in percent**, and no name and no count. The
   maintainer reads each such text before it is merged. Record [0021](0021-correctness-proof.md) lets nothing of a real org
   into the repository, and this is the one exception to it. It is for the trial of process discovery only: what the
   correctness gate measures on a real org stays out as before.
8. **The first stage of process discovery is still planned after the gate** and approved on its own.

## Consequences

- The gate moves more slowly while a round runs. The plan guesses one to one and a half days for the first round and
  about two for the second.
- What was measured in the trial can be run again only at the commit it was measured at, since the finders change. The
  results name that commit, and the reports, the keys and the judging sheets stay as they are.
- "Live org" runs the finders on the reference app (record
  [0249](0249-live-org-runs-the-finders-of-the-process-trial.md)). It keeps working with the changed report, and prints no
  more than that record allows.
- The marks are new, because the aim is another one. The two marks of the trial are reported beside them, so that the
  parts can be compared.

## What is not known

- Whether the order of the entries holds on projects it was not chosen on. The two sealed keys are there to say it.
- Whether conditions in Apex can be read well enough to matter. The second round tries that first in the small.
