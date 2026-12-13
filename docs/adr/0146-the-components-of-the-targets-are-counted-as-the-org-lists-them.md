# 0146. The components of the targets are counted as the org lists them

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (an answer of the maintainer to the plan of the correctness gate)

## Context

Record [0037](0037-performance-targets.md) sets four performance targets for an org of 100,000 components and leaves
open how the components are counted. Record [0021](0021-correctness-proof.md) asks that level 3 be read on a real org
of 10,000 or more components, with the same count open. The benchmarks of Phases 1 to 4 counted the components as an
org lists them, a field included.

The question was put to the maintainer as Q2 of the [plan of the correctness gate](../plans/correctness-gate.md), with
three options: (a) as the org lists them, the column `LISTED` of `orglens coverage`, where a field counts and a method
of Apex and an element of a flow do not, (b) the components of the top level only, without fields, and (c) every row
of a snapshot, with the methods and the elements. The maintainer chose (a) on 9 December 2026, with the recommended
answers to the other six questions of the plan.

## Decision

1. **A component of the targets of record 0037 is a component the org lists**, as the column `LISTED` of
   `orglens coverage` counts it: a field counts, a method of Apex and an element of a flow do not.
2. **The same count is the "10,000 or more" of level 3** of record 0021.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 6 of the
plan. The maintainer can strike any of them.

- **Work package 6 measures the targets at that size on the synthetic org** and publishes them as the benchmark of the
  gate: the first snapshot as far as the benchmark can, which is the store and the analysis, an impact query and a
  comparison. A refresh needs an org, and is measured on the test org, at its size.
- **On the org of the maintainer the targets are measured too**, and the numbers stay with the maintainer, as record
  0021 keeps everything of a real org out of the repository and the benchmarks.

## Consequences

- The synthetic org of the benchmarks at factor 2 is about that size, as the benchmark of the comparison of Phase 4 was
  sized.
- The question the overall plan held open since 15 November 2026, how the 100,000 components are counted, is answered.
- Records 0037 and 0021 get a line that points here.
