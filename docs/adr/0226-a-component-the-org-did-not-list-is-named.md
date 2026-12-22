# 0226. A component the org did not list is named, where Salesforce reports that it refers to a component of an answer

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a gap that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, which the gate corrects because the answer was silent about a dependency
  that Salesforce reports, with the maintainer's choice of 22 December 2026 to name such components apart from the
  results, and the choices the author made in building it, which the maintainer can strike)
- Changes: [0045](0045-the-cross-check-of-a-snapshot.md), in two points: a row with an end that is matched to nothing is
  no longer only counted, since the components that rows are from and that the org did not list are told apart, per
  type, with what they refer to; and `impact` names a row of the API in that one case, apart from its results

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the orgs of the
maintainer. The maintainer asked what refers to a field, and held the answer against the page of Salesforce that says
where a field is used. That page named email templates that the answer lacks.

The snapshot does not hold those templates. A snapshot of an org holds what the org lists (record
[0038](0038-a-snapshot-reads-every-type.md)), and the listing of the org gave none of them: an email template
is listed by folder, and the snapshot asks for the folders the org lists as `EmailFolder` and for the folder of the
templates that are in none. What Salesforce documents of the type of the folder says that it is for the templates of
Salesforce Classic, and names another type for the folders of Lightning email templates. That a listing by that type
gives these templates is not verified on an org, and is the work of another record.

The Dependency API of Salesforce knows them all the same. Its rows name the component that refers by its id, its type
and its name, and many rows of the two orgs are from an email template whose id the org did not list. Record
[0045](0045-the-cross-check-of-a-snapshot.md) counts a row with an end that is matched to nothing (`rowsNotMatched`)
and does not compare it. Nothing told such a row apart from one whose target is not listed, no issue said that
components are missing, and an answer about the field said nothing of them. The count was in every report of the
cross-check of both orgs, and the author of this record did not look into it while work package 5 went over the errors
and the warnings of those reports.

An answer that is silent about a component that Salesforce itself says refers to the field misses a dependency. That is
a fault of the gate.

## Decision

**The cross-check tells apart the components that rows are from and that the org did not list. What Salesforce reports
each to refer to is a warning of the analysis, and an answer of what refers to a component names such a component apart
from its results where it refers to a component of the answer.**

That an answer names such a component, apart from its results, is the maintainer's choice of 22 December 2026. The
other way on the table was to say only that the answer may miss components of the type, without a name. The statements
below are choices of the author of this record in building it. The maintainer can strike any of them.

1. **A component the org did not list** is the component a row is from, of a type whose rows are compared (`types` and
   `readInPart` of the analysis), whose id is no id the org listed. An id the org listed for two components stands for
   neither of them (record 0045), and is still an id it listed: such a row stays in `rowsNotMatched` alone. A component
   is one by its type and the first 15 characters of its id. A row from a type the analysis does not read is counted
   with its type (`notAnalysed`), as before, and is none of these: an answer names such a type among those it does not
   cover. Three kinds of rows are left out, because the snapshot can hold what they are from:
   - **A row from a flow.** It carries the id of a version, and where the org did not name the versions of its flows,
     or the snapshot was taken before it asked for them, an id that matches nothing is that of a version of a flow the
     org listed (record [0067](0067-a-row-from-a-flow-is-compared-by-its-version.md)). A flow the org did not list is
     not told apart.
   - **A row without an id**, or with a text in its place that has not the form of one, 15 to 18 letters and digits.
     Nothing says that the org did not list what it is from.
   - **A row whose name can be that of a component the snapshot holds** (`heldByName`). A type has one component of a
     name, so a row whose name is the whole name of a component of its type that the snapshot holds is taken to be of
     that component, also where the org listed it with another id than the row carries. The API writes a custom name
     without its ending, so a whole name of one part, such as that of a custom object, also counts without it. A
     component the snapshot holds without an id, one the org listed without an id, or one it did not list and that came
     with another, as a part in the file of its parent, is also named by the last part of its name, with and without
     its ending: the API names a field without its object and an email template without its folder. A component the
     org listed with an id is not, or every template would stand for one of its name in another folder. The name of a
     row is taken as written and behind the prefix of its package, and for a record of a custom metadata type behind
     the name of its type. As written counts for a row of a package too, since a component of a package can come back
     without the prefix of the package and is held under the name it came back with (record
     [0047](0047-what-the-org-says-where-the-library-falls-short.md)). A match says that the row may be from that
     component, not that it is. The guard is wide on purpose: a row from a component the org did not list that has the
     whole name of one the snapshot holds, such as a class of a package under the name of a class of the org, or the
     last part of the name of one it holds without an id, such as a field of the name of a field of another object that
     came with its object, is only counted. An answer that names a component the snapshot holds as one it does not hold
     says something false, and one that leaves such a row among the counted says nothing new. The guard has one hole
     the other way: a field, a rule or a template in a folder that the org listed with an id, where a row carries
     another id for it, is told apart, since its id is all that tells it from one of its name elsewhere.
2. **The comparison keeps two lists** (`engines/cross-check.ts`). `notListed` counts such components and their rows per
   type, as the API writes the type, or `CustomMetadata` for a record of a custom metadata type. `fromNotListed` holds
   what Salesforce reports each to refer to among the components the org listed: the type, the name as the API writes
   it, behind the prefix of its package and two underscores where it has one, and the key of the target. The target is
   the component that the other end of the row is matched to: one the org listed, also where it was not handed out, or
   a standard object, which is taken by its name, also where the snapshot holds no file of it (record 0045). An answer
   holds only a target the snapshot holds. The API names an email template without its folder, so two components can
   have one name: their pairs are one, and `notListed` counts them as two, by their ids. A component of a package is
   named as any other: the row says its prefix, and nothing says whether the package is installed or what `--packages`
   would do with a component the snapshot does not hold. The rows stay among `rowsNotMatched`, whose meaning does not
   change.
3. **Each pair is a warning `NOT_LISTED` of the analysis**, of no component, with `details.type`, `details.name` and
   `details.to`. It bears only on an answer of what refers to a component that holds the target or a part of it, as a
   pair missed from a type read in part does (record
   [0100](0100-the-cross-check-compares-apex-components-and-pages.md)): the start, what it contains, or a result, since
   a component that refers to a result refers to the start through it. A result counts where the walk found it, also
   where `--limit` or a package that is left out keeps it out of the results that are shown. With `--depth`, a
   component that refers only to results of the last depth is beyond the depth, as a component the snapshot holds would
   be: it is not named, and `beyondDepth` of the answer is true, also where no reference of the snapshot leads further.
   One that refers to a nearer component of the answer as well is named for that one alone, and leads no further, as a
   component the snapshot holds is found once. It bears on no answer of what a component refers to: the snapshot does
   not hold the component, so no walk goes from it.
4. **The answer names it apart from its results**, in `notCovered.notListed`: `type`, `name` and `refersTo`, the key of
   the component of the answer. It is no result. Nothing of it was read, it has no key, no reference, no place, no
   confidence and no verdict, and no walk goes on from it. The warning is not counted in `analysisWarnings`. An answer
   that names one is not `complete`, and `mayMiss` is true: a component of an analysed type that refers to a component
   of the answer was not read, which is what `mayMiss` says, and the command ends with `5`. It has no verdict, so
   `--fail-on` does not count it: a change that such a component would refuse or break on ends with `5`, not with `3`.
   `access` names none: it asks the snapshot who is given access, and a component the snapshot does not hold gives
   none that it knows. The answers of `impact --base --head --in` hold them for each change as `impact` does, and the
   text and the Markdown of that command count them and name none.
5. **Why per target and not per type.** The other way is to call a type partial as soon as Salesforce reports one
   component of it that the org did not list. Every answer would then say that it may miss something, also on the test
   org: run 48 of "Live org" gave 6 rows from applications the org does not list
   ([test-org.md](../research/gate/test-org.md)). An answer would say so for a class that no such component names, and
   the exit code `5` would say nothing any more.
6. **Where Salesforce may report more of them.** The reading asks for the rows of a type, and where an answer is near
   the limit of rows, per component of the type the org listed (records
   [0069](0069-an-answer-below-the-limit-can-be-cut-off.md) and
   [0179](0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md)). The rows of a component the org
   did not list cannot be asked for that way. The reading keeps the types it read to the end and those of which the
   rows of such a component may be missing (`scope`). `whole` of a type of `notListed` is true where the scope shows
   that every row of the type was read, also of components the org did not list, and false otherwise. A reading that
   kept no scope, as a version before record 0179 stored it, is whole for every type where its state is `whole`
   (`readingWhole`), as a refresh takes it (`keptDependencies`), and for none otherwise. The records of two custom
   metadata types are whole only where those of both are. A type that is not whole is one more warning `NOT_LISTED`, of
   the type, with `details.cutOff`. It bears on every answer of what refers to a component, which names the type in
   `notCovered.notListedCutOff`. That makes the answer not `complete` and leaves `mayMiss` as it is, as a warning does:
   nothing is known to be missing. The warning is only of a type of which the reading holds a row from such a
   component. Of a type whose rows may be cut off and of which it holds none, nothing says that the org has a component
   it did not list, and a warning for every such type would make every answer of a large org incomplete for something
   no row shows.
7. **The text** of an answer says both before the results and below them: a table of such components, each once with
   the first component of the answer it refers to and how many more, the first 50, and the sentence that Salesforce may
   report only a part of what such a component refers to. `coverage` says how many rows are from how many such
   components per type, and of which types Salesforce may report more. The step "read" of "Live org" says the same
   numbers, with the names of the types alone.
8. **The rows stay what record 0045 made them.** They are no references. No row is written into the graph, no result is
   found by one, and the comparison of two snapshots does not read them. The sentence of the plan that a row is "never
   mixed into the answer as if OrgLens had found" it holds: the answer says that Salesforce reports the component, and
   keeps it out of the results.

## Consequences

- An answer about a component that Salesforce reports such a component to refer to now names it, says that it may miss
  something, and ends with `5` where it ended with `0`. The answers of the test org move only where one of the 6 rows of
  applications it does not list is to a component of the answer, which the log of run 48 does not show.
- The JSON of `impact` gains `notCovered.notListed` and `notCovered.notListedCutOff`, the comparison of `coverage` gains
  `notListed` and `fromNotListed`, and the issues gain the code `NOT_LISTED`. A comparison an earlier version made has
  neither list, and is shown with both empty. `orglens analyse` makes them for a snapshot that is there, without the
  org.
- An org with many such components gets one warning for each pair: thousands in an org with thousands of rows from
  email templates it does not list. The reader of the warnings of an answer reads them as it reads the others.
- Not done: the snapshot still does not hold such a component. Listing the folders of Lightning email templates is the
  work of another record, and some templates may never be handed out by the Metadata API.
- Not done: a row whose target the org did not list, from a component it listed, names nothing an answer can hold, and
  is counted as before.
- Not done: a flow the org did not list, a row without an id, and a component the org did not list that has the name
  of one the snapshot holds, as point 1 says. They stay among the rows that are only counted.
- Not done: a snapshot whose Dependency API was not read, with `--no-cross-check` or because the org did not answer,
  tells no such component, and no warning says that it may have some. Neither does a type whose rows may be cut off and
  of which the reading holds no row from such a component.
- Not done: what such a component refers to that Salesforce does not report. The API reports some kinds of references
  and not others (record 0045), so the list of an answer is what Salesforce reports, not what is so. A type of which
  every component of the org is missing, and of which the API reports no row, is not seen at all.
- Not done: the name is what the API writes. It is no key, so an answer cannot be asked about such a component, and two
  templates of one name in two folders are one line.
- Not verified on an org: the tests hold a mock org whose Dependency API reports a row from an id it does not list. The
  maintainer's orgs are the first real ones, with `orglens analyse` of a snapshot that is there.
