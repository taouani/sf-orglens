# 0148. The second half of the gate is a sample read by two readers

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (an answer of the maintainer to the plan of the correctness gate)

## Context

Record [0035](0035-gate-where-salesforce-confirms-nothing.md) gives the gate a second half for standard fields, names
in text, lookups and roll-up summaries, which Salesforce does not confirm: every entry of the answer key of those kinds
is found, and a random sample from the public codebases is checked by hand. It leaves the size of the sample and who
reads it to the gate, and names three kinds it does not cover: a validation rule that is not active, a lookup filter,
and a field named only in a describe call or through a token kept in another class. Every sample so far was read by the
author of the analysers, which risk 12 of the overall plan names.

The question was put to the maintainer as Q4 of the [plan of the correctness gate](../plans/correctness-gate.md), with
three options: (a) 300 references read by the author and 30 of them by the maintainer or a colleague, with a search
for missed names, (b) the same without the second reader, and (c) 100 references read by the author. The maintainer
chose (a) on 9 December 2026, with the recommended answers to the other six questions of the plan.

## Decision

1. **The sample is 300 references** of the four kinds of record 0035 and of the three it leaves out, drawn with a fixed
   seed from the eight codebases of `fixtures/corpora.toml` at the version of the gate.
2. **The author reads each of them.**
3. **The maintainer or a colleague reads 30 of the 300**, drawn from them with another seed.
4. **A search for missed names over NPSP and EDA**, as in Phase 3, also counts the fields that the describe helpers of
   those codebases take out of the maps of fields their classes keep, since those give no reference a sample could
   draw.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, most of them written into work package 4 of the
plan. The maintainer can strike any of them.

- **A script of the tests draws the sample from the snapshots of the codebases**, so that the same seed draws the same
  references again, and each reference is read in its file, at its line and column.
- **A note lists every reference with its verdict, and every miss with its cause.** Pass mark (3) of the plan asks that
  no reference of the sample is wrong.
- **Where the two readers differ on a reference, the note gives both readings**, and the verdict is decided with the
  maintainer.

## Consequences

- The size of the sample and its readers, which record 0035 left to the gate, are set. Record 0035 gets a line that
  points here.
- 300 references hold each of the seven kinds about 40 times. A second reader answers risk 12 for those 30.
