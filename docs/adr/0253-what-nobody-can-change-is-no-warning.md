# 0253. What nobody can change is counted on its own, and is no warning

- Status: Accepted
- Date: 2026-12-30
- Decisions: none (asked for by the maintainer on 2026-12-29, who wants fewer warnings on the snapshots of orgs and
  repositories, and approved this change on 2026-12-30, with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0046](0046-complete-over-the-logic-tier.md), in what a file of a type that the Salesforce library does not
  know is: outside the logic tier it is a note and no warning;
  [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md), in point 6: an answer counts hidden code apart from
  its warnings; [0084](0084-the-members-of-a-class-are-components.md), point 6,
  [0144](0144-a-flow-whose-file-holds-no-content-is-not-analysed.md), point 4, and
  [0189](0189-a-hidden-file-of-a-lightning-component-is-not-read.md), points 3 and 6: hidden code is reported as a note

## Context

The maintainer asked why the snapshots of their orgs, sandboxes and repositories leave so many warnings, and whether
there can be fewer. A look at a copy of the snapshots showed that a part of them says something nobody can change:

- **Hidden code.** Salesforce does not show the code of a managed package. A class then holds `(hidden)` in the place of
  its code, a file of a Lightning component does too, and a flow holds only its settings. Each such component gave one
  warning, on every snapshot. Every one of them was of a package installed in the org. The author of the package can
  show the code, and nobody in the org can.
- **Files of unknown types.** An org hands out files of types that the Salesforce library OrgLens reads metadata with
  does not know. Outside the logic tier each gave one warning, and where the org lists the components of the type, one
  more said that none of them came back. A newer library may know the type. Until then nothing in the org, the
  repository or `orglens.toml` makes OrgLens read it. `exclude_types` can leave the type out, so that the org is not
  asked for it.

A warning is for somebody to look at. A list that is long because of what nobody can do anything about hides the ones
that somebody can.

But hidden code matters to an answer. A class of a package can query a field of the org, or call a class of it. The
Dependency API does not fill that gap: on the snapshots looked at, it reported no row from hidden Apex, and none from a
hidden Lightning component. So an answer that may lack such a reference has to go on saying so.

## Decision

**What nobody can change is counted on lines of its own in a report, as notes. An answer counts the components with
hidden code apart from its warnings, and is still not complete.**

1. **Two things are out of reach.** Hidden code: the issues `CODE_HIDDEN` and `FLOW_NO_CONTENT` of the analysis, and
   `APEX_NO_CODE` where it names a file of code. A class without a file of code has the code `APEX_NO_CODE` as well and
   names its file of metadata. It hides nothing, so it stays a warning. And files of unknown types: `RESOLVE_FAILED` of
   the reading where the org describes the type, the library does not know it, and it is outside the logic tier. In the
   tier it is an error, as before, because the snapshot is judged by the tier. The issue `NOT_RETRIEVED` of such a type
   says the same of the same files a second time, so it is out of reach too, where each component it counts has the name
   of a file that came back. Where one has not, something else is missing, and the issue stays a warning.
2. **Only the severity that is shown changes.** The store keeps `warning` for all of them. The report of a snapshot
   tells the severity when it is made, `info` for these, and so does the list `issues` of the JSON output. A snapshot
   that is there already needs no new analysis for it, and an older version of OrgLens reads a newer database as before.
3. **A report counts them**, in the text below the analysis and in the JSON as `outOfReach`: `hiddenCode` with the
   number of components per type, and `unknownTypes` with the types of the folder and the number of files. A file that
   comes with several retrieves is one file. The first line of the report still says that something of other types is
   missing, and points to the lines below, or to the warnings and the lines where there are both.
4. **An answer counts hidden code as `notCovered.hiddenCode`**, per type, for `impact`, `access` and the answers of
   `impact --base --head`. Which components count follows the rule of record
   [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md), unchanged: for what refers to a component, any
   other component whose code is hidden, and for `--outgoing`, one that the walk goes on from. `complete` is false where
   there is one, `mayMiss` and the exit code stay as they were, and `analysisWarnings` no longer counts them.
5. **An answer counts no file of an unknown type**, as before: they are in no snapshot. Where the org lists components of
   the type, the answer names it among the types that are not analysed, as any other.

## Considered

- **Leaving hidden code out of the answers.** The answers would then say that they are complete, and be wrong for a
  field that a package reads.
- **Another severity in the store.** Every query that asks for warnings would have to ask for it as well, the snapshots
  of earlier versions would need a new analysis, and an older version of OrgLens would show a newer analysis without
  them.
- **Hiding the lines unless they are asked for.** The number says how much of the org OrgLens cannot see, which is worth
  one line.
- **Telling the user to leave unknown types out.** The line names `exclude_types`, and leaves the choice to the reader: a
  type that is left out is no longer listed either, so the report no longer says how many components it has.
- **One line for all components of packages.** Most components of a package are read whole. Only those whose code is
  hidden are out of reach.

## What is not known

- Whether a repository ever holds `(hidden)` for another reason. The text alone decides, as for a class and a Lightning
  component before (record 0189). The report says "of managed packages" for each of them.
- Whether the Dependency API reports rows from hidden code in other orgs. On the snapshots looked at it reported none.

## Consequences

- A script that counts the warnings of `issues` finds fewer. The issues are still there, with their codes and details.
- `notCovered` has a new list. A script that reads `analysisWarnings` to tell whether an answer is complete should read
  `complete`, which is false for both.
- The tools of the tests that read the test org read the database, so their log goes on saying `warning` for these.
