# 0103. A comparison compares what a file means, without the defaults an org writes

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (an answer of the maintainer to the Phase 4 plan)

## Context

Record [0007](0007-immutable-snapshots.md) says that a comparison is a diff of any two snapshots, whatever their
sources. It does not say what is compared. An org rewrites the files it hands out: in Phase 0 the test org handed
back 48 of the 65 files of the fixture project changed. It adds elements with default values to almost every object
and field, writes some characters as entities, drops the line end at the end of a class, and may put elements in
another order ([real-org.md](../research/phase-0/real-org.md), section 3). A comparison of an org with its
repository by bytes would call almost every file of an object changed.

The question was put to the maintainer as Q2 of the [Phase 4 plan](../plans/phase-4.md), with three options: (a)
what a file means, without the defaults an org writes, (b) only what the analysis finds, components by key and
their references, which misses a change of a formula that keeps its names, or of a label, (c) bytes, after line ends
and white space. The maintainer chose (a) on 1 December 2026, with the recommended answers to the other nine
questions of the plan.

## Decision

1. **A comparison reads both files with the reader of XML of the engine** (record
   [0039](0039-a-reader-of-our-own-for-xml.md)), takes out the elements whose value is the default Salesforce writes
   for that type, folds how characters are written and the order of elements where the order has no meaning, and
   compares what is left, element by element.
2. **The defaults are a table per type in the engine**, from the documentation of the Metadata API, each line with
   its source.
3. **The test org shows which elements it adds.** The public log names them and says whether the table explains
   each, and never prints a value (record [0033](0033-the-test-org.md)).
4. **A type without a table is compared the same way without defaults**, and the comparison says that a difference
   there may be a default.
5. **The references of the analysis are compared by their two ends, their kind and `op`**, not by their place or
   their tier, since an org adds elements and checks names against its descriptions.

That is all the maintainer decided.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record, written into work package 3 of the plan. The
maintainer can strike any of them.

- **Where both snapshots hold the same content, the hashes decide**, and neither file is read. The store keeps a
  content once (`store/blobs.ts`).
- **Apex, JavaScript and the markup of components are compared as text**, without the line end at the end of a
  file. White space at the ends of a text in XML is not compared, and elements of a list whose order Salesforce does
  not keep are compared as a set.
- **A component is `added`, `removed`, `changed` or the same**, joined by key. A changed component lists the elements
  that differ with both values, and the references the analysis found on one side only.
- **`orglens compare <a> <b>`** takes two sources, each with an optional snapshot number. With one source, the other
  side is the source it `tracks` or is a `sandbox_of`. It ends with `0` whether or not the two differ, and with `5`
  where a side is partial; then it compares only what both sides hold, and says so. Its JSON goes into `docs/cli.md`
  and the schema of the output in the pull request that builds it.
- **The table of defaults and the meaning of a file get a record of their own** with work package 3, which holds
  the choices made in building them.

## Consequences

- An org and its repository can be compared, and differ only where the project and the org differ, or where the
  table does not know a default yet. The fixture project is the first measure: the test org must compare as the same
  as the repository, but for the user of the outbound message that the tool of the tests changes on the way.
- Each type that is compared needs lines in the table, with a source each, and the table grows with the types.
- A default that Salesforce does not document shows as a difference that "may be a default" until the test org or
  a user shows it, and a line is added.
- A comparison costs a reading of both files where their contents differ. Between an org and its repository that is
  most files of objects. Work package 9 measures it against the target of record
  [0037](0037-performance-targets.md).
