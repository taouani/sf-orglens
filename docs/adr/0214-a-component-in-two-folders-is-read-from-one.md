# 0214. A component that two folders define is read from one definition, and every such component is listed

- Status: Accepted
- Date: 2026-12-18
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in a
  snapshot of a repository of the maintainer's, which the gate corrects because the analysis read two definitions of
  one component as one, with the maintainer's choice of which definition is read and the choices the author made in
  correcting it, which the maintainer can strike)
- Changes: [0030](0030-reading-a-git-source.md), in the point that a component that is defined twice is reported, not
  decided: the component is its first definition, and the files of the others are not read;
  [0151](0151-an-analysis-keeps-what-it-resolved-the-files-into.md), in its first point: what an analysis keeps of the
  resolution also names the files that are not read

## Context

Record 0030 stores the files of every definition of a component that two package directories of one source define,
such as a class or a flow of one name, under the one component, and a warning names it. The readers then took what
they found in those files. The reader of Apex read the file of code whose path sorts first. A reader of XML read every
file of the component, so a flow in two folders gave the elements of both, and the references of both added together.

The first snapshot of a repository in work package 5 showed both. Many components were defined in more than one
folder, and one flow in two folders of the same layer gave five errors `KEY_COLLISION`: its elements, of the same
names in both files, had one key. The warning named only the first component, and its details held at most 50.

The author asked the library of the Salesforce CLI, `source-deploy-retrieve`, in the version the engine uses, which
definition one deploy of several folders ships, with a project of made-up files. A deploy of the folders and one of a
manifest both ship the definition of the folder that comes last in the list: the order of the folders given, or for
a manifest the order of `packageDirectories` of `sfdx-project.json`, with every package directory. The maintainer
deploys the org of that repository in one deploy of all its folders.

The author proposed to read the definition of the folder that comes last in the order of the source. The maintainer
chose to keep the rule the reader of Apex had: the definition whose path sorts first counts. The maintainer asked
for every component that is defined twice, with all its paths, in the text and in the JSON.

## Decision

**A component without parts that more than one place defines is its first definition, the one whose path sorts
first by code unit, for every type. The analysis reads the files of that definition alone. The warning
`COMPONENT_DEFINED_TWICE` lists every such component with the paths of all its definitions and the one that is read,
and the text of `snapshot`, `coverage` and `source check` shows the same list.**

1. **Which definition.** The paths of the definitions, the files of the metadata of each, are sorted by code unit,
   and the first counts, as the reader of Apex took it so far. The resolution (`resolveComponents` of
   `sources/resolve.ts`) gives the component the files of that definition alone, and the place in the file of its
   parent that definition has, where it has one.
2. **The other definitions stay in the snapshot, unread.** Their files are stored as before, and the resolution names
   them in `notRead`. They belong to no component, and they are not counted as files that belong to none either, since
   the warning says what they are. The comparison of two snapshots compares the definition that is read, as the
   analysis does. A retrieve of an org is one folder and is not known to hold such a component, but where one does,
   its files are kept too, as they were before.
3. **Every component is listed.** `details.components` holds each component, without the limit of 50, with its
   `type`, its `fullName`, the sorted `paths` and, new, `read`: the path of the definition that is read. The message
   says that OrgLens reads the definition whose path sorts first, and that a deploy of the folders may hold another.
4. **The text lists them too**, after the table of the issues: a table with a line for each definition, its type and
   name on the first line of the component, and whether it is read. The list is as long as the details, since the
   maintainer asked for every component in the text. Details that an earlier version wrote have no `read` and hold
   at most 50 components: the text then lists the paths without saying which is read, and says that only the first
   50 were kept.
5. **What an analysis keeps of the resolution** (record 0151) names `notRead`. A kept resolution is used only by the
   version of the engine that kept it, so this version resolves the files of an earlier one again in any case. Two
   builds of one version can differ, as builds of a pre-release do: a kept resolution without `notRead` that holds a
   component defined twice is not used either, since it gave such a component the files of every definition. One that
   holds none is used as before.

Not done: the definition of the folder that comes last, as the Salesforce CLI deploys it, which the maintainer did
not choose; a mark in an impact answer on a result that is defined twice; components made of parts, such as an
object whose own file is in two folders, which record 0030 leaves to Salesforce; two definitions whose names differ
only in case, such as a flow `Notice` in one folder and `notice` in another, which stay two components, as before, and
give `KEY_COLLISION` where their parts share keys, since the names of a Git source are taken as written.

## Consequences

- The five `KEY_COLLISION` of the repository of work package 5 are gone, and a flow, a profile or any other
  component of XML in two folders gives the references of one definition
  `[my reading, until the maintainer takes a snapshot again]`.
- Where the deploy of a repository ships another definition than the one whose path sorts first, the analysis reads
  a definition the org does not hold. The message says so, and the list names both paths.
- A change of a definition that is not read changes no component of a comparison. One exception is known: a file of a
  parent that holds parts, such as a second file of labels, whose parts are all definitions that are not read, has no
  entry the comparison takes out as a part, so it is compared whole with its parent, and a change of such a label
  changes the custom labels. Before this record the same held for the file of the definitions that were not taken.
- The test of the public codebases reads seven records of custom metadata that Nebula Logger holds in two folders of
  its tests once: their references, counted twice so far, are counted once.
- A test of the analysis holds a flow in two folders against the elements and the references of the first, that the
  second stays in the snapshot, and that a change of the second changes no component of a comparison and one of the
  first does. A test of the resolution lists the folder that sorts last first, and holds that the one that sorts first
  is read. The tests of the store and of the source hold `notRead`, `read` and the list, a test of the commands holds
  the list in the text of `snapshot`, `coverage` and `source check` and in the JSON, and a test of the text holds the
  list of this version and of an earlier one. The tool `corpora:history` counts a file of a definition that is not read
  apart (`notReadDefinition`).
