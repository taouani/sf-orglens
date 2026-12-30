# 0244. The trial of process discovery runs beside the correctness gate

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (an answer of the maintainer on 24 December 2026 to the first question of the plan of the trial of
  process discovery, when approving it, and choices the author made after the review of the plan, which the maintainer
  can strike)
- Changes: [0002](0002-scope-and-release-order.md), in that one trial starts before the correctness gate has passed
- Changed by: [0251](0251-a-second-part-of-the-process-trial-drafts-the-processes-of-an-org.md), in points 1, 3, 4 and 5: a second part of the trial runs beside the gate, with marks and stop rules of its own and no time box, and one test of it uses a language model

## Context

Record [0002](0002-scope-and-release-order.md) puts impact analysis first and lets no rider start before the correctness
gate has passed. Requests for riders and for language-model features are recorded and wait. Rule 6 of `CLAUDE.md` adds
that no feature of a later phase is started early.

[Issue 297](https://github.com/taouani/sf-orglens/issues/297) is a work order for a trial. It asks one question: can
code alone, with no language model, list the business processes that a Salesforce project supports? OrgLens has no
notion of a business process today, only components and their references. The answer decides how process discovery is
planned after the gate, and [issue 298](https://github.com/taouani/sf-orglens/issues/298) says what its first consumer
needs of the result. The work order has the trial run beside the gate and asks that its plan have the maintainer confirm
that.

There is a precedent in form. The Apex trial of Phase 0 (record [0018](0018-apex-analysis-foundation.md)) was code in a
folder of its own, outside the engine, with marks set beforehand and a time box. That trial was a work package of its
phase. This one belongs to no phase and to no work package of the gate, which is why it needs a record.

The [plan of the trial](../plans/process-trial.md) asked the maintainer seven questions. The first was whether the trial
runs beside the gate. On 24 December 2026 the maintainer took the recommended answer to each of the seven and approved
the plan. The review of the pull request that brought the plan into the repository then corrected it, and the plan lists
what changed.

## Decision

1. **The trial of process discovery runs beside the correctness gate**, by its [plan](../plans/process-trial.md). It is
   the one exception to the order of record 0002 and to rule 6 of `CLAUDE.md`. It starts when the maintainer says so.
2. **It is throwaway code in `trial/process`**, beside `trial/apex`, as a private package. It is not part of the engine
   and is not shipped. It changes nothing in the engine, the CLI, the store or a public contract, adds no command and
   makes no release. Its tests run with the others. The plan names each file outside the folder that a new package and
   the new step of "Live org" touch.
3. **It has a time box**: eight working days with a hard stop at ten, in the place of one of the two streams of work the
   maintainer plans at most. The preparation of its keys and of its reference app, by other agents, runs beside those
   days and is reported apart.
4. **Its marks are set beforehand** and are those of the work order: at least 80% of the processes and variants of the
   answer keys are found, at most one listed process in five is not recognised, and a measured run uses no language
   model. Both marks are met on each of three sets, by at least one finder, and the plan says how that is counted.
5. **Nothing else of process discovery starts.** The engine that finds processes is planned after the gate, with the
   numbers of the trial. A rider and a language-model feature wait for the gate as before.

## Consequences

- The gate gives one of its two streams of work to the trial for eight to ten days.
- The plan departs from the work order in ten points and lists them. They follow from three choices of the maintainer:
  six public projects and an invented reference app stand in for the two real orgs, agents prepare the keys and the app,
  and the trial reads Apex, for which its time box is eight days where the work order set five. A pass therefore shows
  less than the work order meant: that the finders recover documented processes from metadata they were not written
  against, and not that an expert recognises the processes of a real org.
- An agent judges whether a listed process is recognised, where the work order has the maintainer judge each one. The
  maintainer checks one judged process in five. The finders and the scorer use no language model.
- Where the marks are missed, the choice returns to the maintainer, with the two fallbacks the work order names.
- The rules of the repository hold for the trial: every pull request gets a sub-agent review and is merged once CI is
  green and every finding is answered. The data rules hold as well. Record
  [0245](0245-the-reference-app-of-the-process-trial-is-deployed-to-a-scratch-org.md) covers the one thing the trial
  deploys to an org.
- The trial writes the decision records it needs with the next free numbers, as any other work in the repository does.
