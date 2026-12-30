# 0114. The comparison of two snapshots

- Status: Accepted
- Date: 2026-12-02
- Decisions: none (builds the second part of work package 3 of the Phase 4 plan, with the choices the author made in
  it, which the maintainer can strike)
- Changed by: [0253](0253-a-repository-looks-up-missing-definitions-in-its-org.md), in what is compared, as a choice of its author: the analyses of two snapshots of one repository are not compared where they looked up missing definitions in other snapshots of the org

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
   holds only fields, is a component of its own, without files, with the name the source spells. Two components of
   one key, whose names differ only in case, are compared as one with all their files.
2. **Joined by key.** A side defines a component where it has files of its own or an entry in the file of another. A
   component that one side defines and the other does not is `added` or `removed`: the other side does not hold it,
   or holds it only because the analysis found parts of it, as a repository holds a standard object of which it has
   only fields. Nothing else of it is compared. A component that only one side holds, and only through parts of it,
   is defined by neither and is no component of the comparison: its parts are added or removed (record
   [0120](0120-what-refers-to-the-changes-between-two-commits.md)). A component the source resolves and that cannot be
   given a key is not compared, and the comparison names it (`notCompared`).
3. **Files.** The files of a component at the same path on both sides are a pair. The others are paired by their
   names within the component: the path below the folder of the file of metadata (`-meta.xml`) of the component the
   file lies in, or else below the folder that holds all files of the component. So a repository with the folders of a
   package and an org without them pair. A file of metadata is named without `-meta.xml` where the component has no
   other file of that name, so that it pairs with the file of the format of the Metadata API (`.labels`, `.object`). A
   name that one side holds once is paired with every file of that name on the other side, so that each of two files
   of an object that a project has in two folders of packages is held against the one of the org. A name that both
   sides hold more than once gives files of one side only. Where both files of a pair are of the same blob, neither is
   read. Else both are compared by what they mean (record 0113), with the values of the picklists of the side for a
   record type, each picklist worked out once. A file that holds parts is read once for all of them and kept, and any
   other file is read for its pair alone, so that what a comparison keeps does not grow with the files that differ. A
   file only one side has is a difference of its own.
4. **A part inside the file of another**, such as a label or a rule of a file of workflow rules, is compared by its own
   entry: the entry of the file the source resolves it in on each side, found by its full name or by that without the
   name of its component. The two may be other files, as where a project puts its labels in two folders and an org has
   them in one. Where the other side has a file of the part alone, the entry is held against that file. A difference
   has the place of the entry (`labels[Thanks]/value`). The file of the component is compared without the entries of
   its parts, so their order in it means nothing. A part that only one side holds is `added` or `removed`.
5. **References.** A reference is held by its two ends, its kind and its `op`, as record 0103 says, and not by its
   place, its tier or its origin. A target without a key is held by the key its type and its name as the source wrote
   it would have, with the object it was looked for on in front where the reference names one: an org that described an
   object without a field leaves the field without a key, and a repository gives it one. A name that cannot have a key
   is held by its type and its name. The references of a component are a set: the same reference at two places is
   one. Where both snapshots hold the same version of a component or a part, its references are not read, since a
   version holds them. The references of the versions that differ are read at once for each side. A reference that
   only one side has is listed with the side and the key it starts from.
6. **What the analysis holds on one side only.** A part, such as a method, or the component itself, that the analysis
   of one side holds and that of the other does not hold at all, is listed with its side.
7. **Two analyses are compared only where they can be.** What the analyses found is compared only where both sides
   were analysed by one version of the engine. Where a side was not analysed, or two versions analysed them, which may
   find other references in the same files, only the files are compared, a component that only an analysis holds is
   in no list, and the comparison says why (`analysis`).
8. **The change.** A component both sides define is `changed` where a file differs and no line of the table explains a
   difference, where a file is on one side only, where a reference or a part is on one side only. Else it is the same.
   A file that differs only where the table explains it is still listed, so that a reader can say "the same but for
   defaults". A changed component says that it may be a default (`mayBeDefault`) where every difference that makes it
   changed is one that may be a default.
9. **The store** gives what a comparison reads of a snapshot (`store/contents.ts`): the blob of each file, the version
   of the engine that analysed it, each component of the analysis with its version and its name, and the references of
   the versions a comparison asks for, by at most 2,000 versions in one statement.

## Consequences

- The fixture project compared with itself is the same, component by component, without a file or a reference read. A
  test holds it.
- The members of a class are not compared as text. A member whose code changes and whose references stay the same
  shows as a change of the file of its class, which is changed.
- An org holds many more components than its repository. They are `added` or `removed` in a comparison of the two, and
  so are the standard objects of which the repository holds only fields. The command of the next part says what it
  shows of them.
- A snapshot that is partial, or whose analysis is not complete, can show a component as `removed` or a reference as
  on one side only where it was not read. The command of the next part compares only what both sides hold, and says
  so, as work package 3 asks.
- A component that both sides have in two folders, at other paths, has files of one side only and is `changed`.
- A project in the format of the Metadata API pairs its files with those of the source format, but the source does not
  resolve the fields and the other parts inside the file of an object of that format. Its objects differ from those of
  an org by those entries, and each field of the org is `added`. This version does not compare such a project with an
  org usefully, and nothing tests it with a real project of that format.
- Work package 9 measures the time of a comparison of an org with its repository, where most files of objects differ in
  bytes and are read.
