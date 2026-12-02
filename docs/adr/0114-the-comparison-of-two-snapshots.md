# 0114. The comparison of two snapshots

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the second part of work package 3 of the Phase 4 plan, with the choices the author made in
  it, which the maintainer can strike)

## Context

Record [0007](0007-immutable-snapshots.md) says that a comparison is a diff of any two snapshots, whatever their
sources. Record [0103](0103-a-comparison-compares-what-a-file-means.md) holds the answer of the maintainer to Q2 of the
[Phase 4 plan](../plans/phase-4.md): a comparison compares what a file means, without the defaults an org writes, and
compares the references of the analysis by their two ends, their kind and `op`. Record
[0113](0113-the-meaning-of-a-file-and-the-table-of-defaults.md) holds what a file means and the table of defaults.
Work package 3 of the plan asks for the comparison itself (`engines/compare.ts`): two snapshots joined by key, a
component `added`, `removed`, `changed` or the same, the hashes deciding where both files have the same content, and
a changed component listing the elements that differ and the references found on one side only. This record holds the
choices made in building it. The command that shows it is the next part of the work package.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What a component of a comparison is.** A component the source resolves the files of the snapshot into, with its
   files, such as a class with its two files, a field, or a label inside the file of the labels. What the analysis
   holds below it, such as the members of a class or the elements of a flow, belongs to the nearest such component up
   its key, itself first. What the analysis holds and no file defines, such as a standard object of which a repository
   holds only fields, is a component of its own, without files. Two components of one key, such as a class in two
   folders, are compared as one with all their files.
2. **Joined by key.** A component that only one side holds is `added` or `removed`. A component the source resolves
   and that cannot be given a key is not compared, and the comparison names it (`notCompared`).
3. **Files.** The files of a component on the two sides are paired by their path below the folder that holds all files
   of the component, so that a repository with the folders of a package and an org without them pair. Where both files
   of a pair are of the same blob, neither is read. Else both are compared by what they mean (record 0113), with the
   values of the picklists of the side for a record type. A file only one side has is a difference of its own.
4. **A part inside the file of another**, such as a label or a rule of a file of workflow rules, takes the differences
   that stand in its own entry of that file: those whose place starts with the element of the part and its name in
   brackets. A part that only one side holds is `added` or `removed`, and its differences are not repeated.
5. **References.** A reference is held by its two ends, its kind and its `op`, as record 0103 says, and not by its
   place, its tier or its origin. A target without a key is held by its type and its name as the source wrote it. The
   references of a component are a set: the same reference at two places is one. Where both snapshots hold the same
   version of a component or a part, its references are not compared one by one, since a version holds them. A
   reference that only one side has is listed with the side and the key it starts from.
6. **What the analysis holds on one side only.** A part, such as a method, or the component itself where the analysis
   of one side has no row for it, is listed with its side.
7. **The change.** A component both sides hold is `changed` where a file differs and no line of the table explains a
   difference, where a file is on one side only, where a reference or a part is on one side only. Else it is the same.
   A file that differs only where the table explains it is still listed, so that a reader can say "the same but for
   defaults". A changed component says that it may be a default (`mayBeDefault`) where every difference that makes it
   changed is one that may be a default.
8. **The store** gives what a comparison reads of a snapshot in two statements (`store/contents.ts`): the blob of each
   file, and each component of the analysis with its version and its references.

## Consequences

- The fixture project compared with itself is the same, component by component, without a file read. A test holds it.
- The members of a class are not compared as text. A member whose code changes and whose references stay the same
  shows as a change of the file of its class, which is changed.
- An org holds many more components than its repository. They are `added` or `removed` in a comparison of the two. The
  command of the next part says what it shows of them.
- A snapshot that is partial, or whose analysis is not complete, can show a component as `removed` or a reference as
  on one side only where it was not read. The command of the next part compares only what both sides hold, and says
  so, as work package 3 asks.
- Work package 9 measures the time of a comparison of an org with its repository, where most files of objects differ in
  bytes and are read.
