# 0021. A three-level proof of correctness and a gate before riders and launch

- Status: Accepted
- Date: 2026-11-11
- Decisions: M4
- Changed by: [0034](0034-dependency-api-is-the-cross-check.md), which takes compiler symbol data out: level 2 is cross-checked against the Dependency API only
- Changed by: [0035](0035-gate-where-salesforce-confirms-nothing.md), which adds a second half to the gate, for what Salesforce cannot confirm
- Changed by: [0251](0251-a-second-part-of-the-process-trial-drafts-the-processes-of-an-org.md), for the trial of process discovery only: causes in general words and shares in percent of its run on one real org may enter the repository, once the maintainer has read them
- Followed by: [0146](0146-the-components-of-the-targets-are-counted-as-the-org-lists-them.md), which counts the "10,000 or more" of level 3 as the org lists them, and [0147](0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md), with which level 2 is cross-checked on scratch orgs

## Context

For an impact tool, a missed dependency in front of a client destroys trust, and a wrong result is worse than no result.
None of the prototypes could show that its results were correct. Research also found that Salesforce's own dependency
data may be weaker than assumed (it is in Beta and capped at 2,000 rows per query), so it cannot be the only yardstick.

## Decision

Correctness is proven at three levels.

1. **A fixture project built for the purpose**, with a hand-written answer key listing every expected reference
   and a list of negatives that must never be reported. It runs in CI on every change.
2. **Large public Salesforce codebases**, pinned by commit, cross-checked against the Dependency API and
   compiler data where an org is available.
3. **One real org of 10,000 or more components**, run privately with the owner's permission. Nothing from it
   enters the repository, the benchmarks or the issue tracker.

The gate: no dependency that Salesforce confirms is missing from OrgLens, and every difference between the two is
explained. Ingest and query times are measured at the gate and the benchmark is published. Riders, language-model
features and any announcement wait for the gate ([0002](0002-scope-and-release-order.md)).

The gate definition is revisited after the cross-check measurements of Phase 0, which may show that Salesforce
confirms less than assumed. A change to the gate is a new record.

## Consequences

- The answer key is the primary proof and must stand on its own. It is reviewed before any analyser is run
  against it, so that it is not shaped by what the analyser happens to find.
- Level 3 depends on access to a suitable org. Finding it early also allows large-org testing before the gate.
- The gate costs two to three weeks in the plan, and it is the point at which claims about the tool become
  backed by evidence.
