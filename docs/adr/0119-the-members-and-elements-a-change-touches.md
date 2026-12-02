# 0119. The members of a class and the elements of a flow that a change touches

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the second part of work package 4 of the Phase 4 plan, with the choices the author made in
  it, which the maintainer can strike)

## Context

Work package 4 of the [Phase 4 plan](../plans/phase-4.md) asks what refers to each change between two commits of a
repository (record [0104](0104-the-impact-of-a-change-set-is-the-impact-of-two-commits.md)). It is accepted when each
commit of the history of the fixture project gives exactly the changes of answer key v4. For a class and a flow, the
key says more than whether the component changes: `parts` lists "the members of a class or a trigger, and the elements
of a flow, whose own lines or blocks change, come or go. A line of a class outside every member, such as its
declaration or the events of a trigger, belongs to no part" (`fixtures/README.md`). The commit `change` changes one
method of `InvoicePricing` and one decision of the flow `Invoice_Purge_Void`. An answer that starts from the whole class
holds everything that refers to any of its members: for a class of forty methods, most of it is noise.

The comparison of record [0114](0114-the-comparison-of-two-snapshots.md) joins a member or an element as a part of its
class or flow. It says where the analysis of one side holds a part the other does not (`analysed`). It cannot say which
member both hold has changed:

- A file of Apex means its text (record [0103](0103-a-comparison-compares-what-a-file-means.md)), so its difference is
  the whole file.
- The digest of a version of a member covers the places of its references too. They move when a line
  above them comes or goes. Two versions of a method whose lines are the same differ then, and nothing in the store
  holds the text of a member, or where it stands.
- The analysis hashes the text of each member and the XML of each element of a flow. The digest covers that hash, but
  the store does not keep it.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The store keeps what a version holds of its own.** Migration 17 adds the column `content_hash` to
   `component_version`. It holds the SHA-256 of the text that defines the version in its file, as the analysis read
   it: the file, or the entry or the lines of a part of it. For a class, a trigger and an inner class it is the text
   without the lines of its members and inner classes, which are components of their own. What stands between two of
   them is kept without the white space at its ends, and where nothing is left it is left out. So a member that
   comes, goes or moves with its blank lines leaves the class as it is. The first member that a class gets, and the
   last it loses, are the exception: the text of a class without members is all of it, written as it is, and that
   differs from what the class holds of its own with members. Such a class differs itself and is asked about whole,
   which asks more than is needed and misses nothing. Of a class, a trigger and a member, each line end is written as
   one line feed before the hash is taken, as the meaning of a file of Apex reads it (record 0103): a file whose line
   ends are converted holds the same text of its own, and a change of one method in it changes only that method. The
   digest covers the text of the version, so a version of the same digest holds the same. A version stored before
   migration 17 gets the hash from the next analysis that holds it. The digest does not change, so every version
   stored before stays shared.
2. **A member of a class or a trigger differs where its own lines do.** A comparison lists in `parts` each member or
   inner class that one analysis holds and the other not (`added` or `removed`), but not the members of an inner
   class that is added or removed, which come and go with it: an answer about the inner class covers them. It also
   lists each one both hold whose own text differs (`changed`). Where a side does not know the hash, which only a
   version stored before the column was there can lack, the member counts as changed where its versions differ. A
   class that does not parse on one side has no members there, so each member counts as added or removed. The error
   `APEX_MALFORMED` of that analysis makes the comparison incomplete, so the answer says that it may miss a change, and
   a rule of what breaks (work package 5) cannot take such a member as deleted.
3. **An element of a flow differs where its entry means something else.** The XML of an element in the file is not its
   meaning: an org lays a flow out again and moves every element, which the table of defaults explains (record
   [0117](0117-what-run-40-changes-in-the-comparison.md)). So an element counts as changed where a difference of the
   file that no line of the table explains is inside its entry. That entry is the first step of the place of the
   difference (`decisions[Was_Never_Paid]/...`), or `start` for the start of the flow. A group of values of the builder,
   `processMetadataValues` or `customProperties`, holds no element, as the reader of flows reads it, also where an entry
   of it has the name of one. An element only one analysis holds is `added` or `removed`, as a member is.
4. **A component says whether it differs outside its parts** (`itself`). A class or a trigger does where its own text
   differs, or a file other than its code, such as the file of its metadata. A flow does where a difference that is not
   explained is outside every element, such as its label. A file of labels or of workflow rules does where it differs
   outside the entries of its parts (record [0118](0118-a-repository-read-at-another-commit.md)). Every other component
   that is changed does, and so does one that is added or removed. A component that is changed and none of whose parts
   differs does too, so that a change is never lost. An example is a class whose members moved, which changes its text
   and none of its parts.
5. **Members and elements are told only where the analyses are compared**, as everything the analysis found is
   (record 0114). Otherwise `parts` holds only the parts inside a file, and `itself` is true for a changed component.
6. **The text of `orglens compare`** heads a component that differs only in its parts with `: only its parts differ`.
   Each part has a line, `part that differs` or `part only in`, and a member on one side only is no longer repeated as
   a part only one analysis holds.
7. **The history is held against `parts`.** The test of record 0118 also holds the members and elements of each
   changed component against `parts` of the key. A component that changes only through parts must say that it does
   not differ itself, and one without parts must say that it does.

## Consequences

- An answer about a change can start from the members and the elements that change, and from the component itself
  only where it differs outside them. Work package 4 builds that next, with `orglens impact --base --head`.
- `orglens compare` names the methods whose code changed. The item of `docs/cli.md` that said the members of a class
  are not compared as text goes.
- A workspace is migrated to version 17 when it is opened. A snapshot analysed before keeps its versions. Its members
  count as changed by their versions until an analysis holds them again, which `orglens analyse` does.
- The text a class holds of its own is a rule of this engine, not of Salesforce. A comment or a blank line between two
  methods is a line of the class. White space at the ends of what stands between members is not.
- The hash is written only where a version has none, and the digest does not cover it. So a change of the rule of the
  text of its own, or of how its line ends are written, also changes `DIGEST_FORMAT` of `store/analysis.ts` or brings a
  migration that empties the column. Otherwise the versions stored before keep hashes of the old rule, and a comparison
  finds changes where there are none.
- `itself` is a new field of each component of the JSON of `orglens compare`, which `docs/cli.md` and the schema hold.
  A pre-release may change it.
