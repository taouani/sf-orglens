# 0149. The gate ends with the first release, 0.1.0, and an announcement

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (an answer of the maintainer to the plan of the correctness gate)

## Context

Record [0022](0022-public-pre-release.md) makes the repository public from its first commit and leaves the
announcement until after the gate. Record [0051](0051-the-first-release-is-the-first-on-npm.md), as record
[0053](0053-a-pre-release-is-published-on-npm.md) reads it, makes the first version on npm without a pre-release part
the first release: the names, the JSON output and the exit codes are frozen from it, as the maintainer said on 17
November 2026, and change only with a version. The overall plan holds the names of the packages and of the command as
not checked for trademarks.

The question was put to the maintainer as Q5 of the [plan of the correctness gate](../plans/correctness-gate.md), with
three options: (a) the version `0.1.0` and an announcement, (b) another pre-release, and `0.1.0` after the riders, and
(c) `0.1.0` without an announcement. The maintainer chose (a) on 9 December 2026, with the recommended answers to the
other six questions of the plan.

## Decision

1. **The gate ends with the version `0.1.0`**, published when the pass marks of the gate are met, on the maintainer's
   word for that version, as every version.
2. **From it, the names of the packages and of the command, the JSON output and the exit codes are frozen**, and change
   only with a version.
3. **Before `0.1.0`, the maintainer checks the names for trademarks.**
4. **The author writes the text of an announcement, and the maintainer publishes it** where the maintainer chooses.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 7 of the
plan. The maintainer can strike any of them.

- **`0.1.0` is published by a workflow that waits for the maintainer's approval**, as record 0053 has it for a
  pre-release. Work package 7 names what the maintainer sets up for it, and the assistant still publishes nothing by
  hand and holds no token.
- **The release notes say what `0.1.0` does not cover**, as every release note so far.

## Consequences

- The riders add to the output of `0.1.0` without changing it.
- Records 0022 and 0051 get a line that points here.
