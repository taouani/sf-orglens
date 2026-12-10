# 0110. A pair to a type of Apex that holds no metadata is counted apart

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds work package 1 of the Phase 4 plan, with the choices the author made in it, which the
  maintainer can strike)
- Changed by: [0159](0159-a-flow-reaches-the-object-of-a-lookup-through-the-field.md), in point 3, as a choice of its
  author: `pairs` also counts the length of `throughLookup`, the pairs from a flow to the object a lookup field it names
  leads to
- Changed by: [0166](0166-a-screen-action-the-object-name-and-the-icon-of-a-quick-action.md), as a choice of its author:
  a pair to the object `Name`, of the record that a relationship of several objects leads to, is counted in `noMetadata`
  as well

## Context

On the test org, runs 34, 36 and 37 of "Live org" missed 2 of the 330 pairs they compared ([Phase 3
report](../reports/phase-3.md), pass mark 3). As the author reads the log of run 37
([real-org.md](../research/phase-3/real-org.md), section 10), they are from the classes `InvoiceTriggerHandler` and
`ParserTorture` of the fixture project to `AggregateResult`, which each class names once as a type. A pair missed from a
class is the error `REFERENCE_MISSED` (record [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)),
so every snapshot of the test org has an analysis that is not complete.

`AggregateResult` is the type of the rows of a query with an aggregate function or `GROUP BY` (record
[0088](0088-the-resolver-of-apex-reads-queries-and-searches.md), point 5). The log shows the target of the 2 pairs only
by its form, a standard object, and the author reads it as this type. It holds no metadata. Whether an org lists it is
not known. The analysis gives nothing for it on purpose: it is no object the analysis knows, so a name of it gives no
reference (record [0084](0084-the-members-of-a-class-are-components.md), point 4, and record
[0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md), point 2). A reference to it would put a
component that does not exist into every answer about what a class that names it refers to.

Work package 1 of the [Phase 4 plan](../plans/phase-4.md) says that such a pair "is counted apart with a reason in a
field of its own of the cross-check, which joins the sum `pairs` as `notRead` does, and leaves no `REFERENCE_MISSED`,
with a test against the mock org. The field goes into `docs/cli.md` and the schema of the output, with a decision
record, and the read step of "Live org" prints it." The maintainer approved the plan on 1 December 2026 (record
[0103](0103-a-comparison-compares-what-a-file-means.md) is the first of the records of its answers).

## Decision

**A pair Salesforce reports to `AggregateResult`, which the analysis lacks, is counted in the field `noMetadata` of the
cross-check, and is no issue.**

That is what the plan says. The field is the reason the plan asks for: a pair in it is to a type that holds no metadata,
which the text output says beside the list. The statements below are choices of the author of this record. The
maintainer can strike any of them.

1. **The list of such types is `AggregateResult` alone** (`holdsNoMetadata` of `engines/cross-check.ts`), matched by its
   key as an object, `CustomObject:AggregateResult`, from whatever component the pair starts at. Another type joins the
   list only where an org shows a pair to it, and where it holds no metadata by the documentation of Salesforce.
2. **A pair is counted there only where the analysis lacks it**, after the pairs it has, those it has through a part of
   the object and those an expression names (`notRead`). A pair to any other standard object that the analysis lacks
   stays in `missed`.
3. **`pairs` is the sum of `agreed`, `coveredByPart` and the lengths of `missed`, `notRead` and `noMetadata`.** In
   `--json` the field is always there, as a list of pairs with `from` and `to`, sorted as the others are.
4. **A comparison stored by an earlier version has no `noMetadata`.** It is read with the field empty, and such a pair
   stays in its `missed`, where that version counted it, until `orglens analyse` compares again. A stored field that is
   no list of pairs makes the comparison unreadable, as any other such field does.
5. **The text output** adds to the sentence of the counts that the analysis "gives nothing on purpose for N to an object
   that holds no metadata", and lists the pairs below it with a sentence that says why they are no error.
6. **The read step of "Live org" prints each such pair from a component of the fixture project** on a line of its own,
   `- no metadata  <component> -> a type of Apex that holds no metadata`, and counts any other. It does not print the
   name of the type, which is no name of the fixture project. In the tally of the answer key, such a pair is named the
   same way and is not counted among the pairs of components outside the fixture project.
7. **The answer key does not change.** The tests of the key list both pairs among those of the mock org that the key
   does not hold, since the type is no component of the fixture project.

## Consequences

- An analysis of the test org that misses nothing else has no `REFERENCE_MISSED`, and the read step of "Live org" no
  longer fails on these 2 pairs. The next run shows whether they were all.
- The output of `orglens snapshot`, `orglens analyse` and `orglens coverage` gains a field in `--json` and, where such a
  pair is reported, a sentence and a list in the text.
- A pair to the type from code that does not name it would no longer be an error. The author knows of no row of the
  Dependency API that names the type without the code naming it.
- It follows record 0101 for the pairs from Apex, and sets apart one kind of pair as record
  [0100](0100-the-cross-check-compares-apex-components-and-pages.md) did for expressions.
