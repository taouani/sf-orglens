# 0144. A flow whose file holds no content is not analysed

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0253](0253-what-nobody-can-change-is-no-warning.md), in point 4, as a choice of its author: a flow without content is shown as a note, and an answer counts it apart from the warnings

## Context

A flow is read from its file (record [0061](0061-the-elements-of-a-flow.md)), and the cross-check compares
the rows of the Dependency API from a flow with what the analysis found (records
[0067](0067-a-row-from-a-flow-is-compared-by-its-version.md) and
[0078](0078-the-ids-of-every-version-of-a-flow-are-read.md)). A class whose code Salesforce hides is not analysed, with the
warning `APEX_NO_CODE` (record [0084](0084-the-members-of-a-class-are-components.md)), and the cross-check counts the
rows from a component that was not analysed apart, without comparing them (`rowsNotHeld`, record
[0045](0045-the-cross-check-of-a-snapshot.md)).

This record changes record 0061 in points 6 and 23: a flow of that form keeps no status and no process type, and is
not counted in the row `parser:flow`.

On 2026-12-09 the check of a snapshot of a large org of the maintainer's own choosing found flows of managed packages
whose rows the analysis missed, every row of them. Their files hold only settings: the version of the API, the label,
the type of the flow, sometimes a description and the environments. They hold no element, no resource, no start and
no status. Salesforce hands out a flow of a managed package so where the package does not show its content, as it
hands out `(hidden)` in the place of the code of a class. The analysis read such a file as a flow that refers to
nothing, and each row the Dependency API reports from it was the error `REFERENCE_MISSED`.

## Decision

**A flow whose file holds no status and no element that holds others is not analysed. The warning `FLOW_NO_CONTENT`
says so, and the cross-check counts its rows as rows of a component that was not analysed.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The test is on the file alone** (`holdsNoContent` of `extraction/flows.ts`): every element below the root holds
   no element, and none is `status`. A flow that does something holds at least one element with elements in it, such
   as `start`, a step or a resource. Every flow of the fixture project and of the public codebases of
   `fixtures/corpora.toml` has a status, and no test of them moves. Two settings of a flow give references:
   `overriddenFlow` and the merge fields of `interviewLabel`. A file of that form that holds them is not analysed
   either, and loses them. A flow that overrides another is of the org's own and holds content, and the warning says
   that what the flow refers to is not known.
2. **Whether the flow is of a package plays no part.** A file of a repository of that form holds nothing to read
   either, and saying that nothing of it is analysed is true there too.
3. **The component keeps its row and is not analysed**, as a class without code: it has no attributes, no element
   and no reference, and does not count in the coverage of `parser:flow`. The cross-check counts each row from it in
   `rowsNotHeld`, of whichever version, and reports no pair as missed.
4. **The warning bears on an answer as `APEX_NO_CODE` does** (`engines/warnings.ts`): on what refers to a component,
   where the flow is not the start, since what the flow refers to is not known, and on what a component refers to,
   where the walk holds the flow. It does not narrow that by the rows the Dependency API reports from the flow, which
   name what it refers to: an answer about what refers to a component is not complete while the snapshot holds such
   a flow, as one is not while it holds a class without code.
5. **A flow with a status and nothing else, such as an empty draft, is analysed as before**: it refers to nothing,
   and that is what it holds.

## Consequences

- The errors of the cross-check from such flows become one warning per flow, which says that what they refer to is
  not known. That is what the tests show with files written for them. It is not verified on the large org yet: a
  snapshot of it with this change will show it.
- A package that shows the content of its flows is read as before.
- Not done: what such a flow refers to is not read from anything else. The rows of the Dependency API say it, and
  they stay no references (record [0034](0034-dependency-api-is-the-cross-check.md)).
