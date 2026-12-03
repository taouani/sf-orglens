# 0125. What profiles and permission sets grant

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (builds the readers of work package 6 of the Phase 4 plan and of record 0105, with the choices the
  author made in them, which the maintainer can strike)
- Changed by: [0127](0127-a-layout-name-that-is-no-name-is-not-read.md), in one point: a layout name that is not built
  as the name of a layout, such as one that holds the token of a build tool, is not read, with `NAME_NOT_READ`

## Context

Record [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md) holds what the maintainer chose for question Q4 of
the [Phase 4 plan](../plans/phase-4.md): a snapshot of an org reads the profiles, permission sets, permission set
groups and muting permission sets whole, by a retrieve of their own. It also lists what its author concluded about
how they are read, which work package 6 of the plan asks for: a profile and a permission set `grants` what an entry
of theirs gives access to, with the origin `parser:xml`, an entry that grants nothing is no reference, a group refers
to what it holds, a muting permission set `grants` what it takes away, layouts are read as names only, the user
permissions are attributes, and `MutingPermissionSet` joins the logic tier with its reader.

Answer key v4 (`fixtures/expected/answer-key.v4.yaml`) holds 40 references of the profile, the two permission sets,
the group and the muting permission set of the fixture project, written by hand from the files. Run 39 of "Live org"
retrieved the four types of the test org with every component they can give access to (section 3 of
[the note of the test org](../research/phase-4/real-org.md)): the five of the project came back with every entry of
the repository, a profile holds an entry for every class, application and page of the retrieve, also where it gives
nothing, as 33 of its 34 entries for classes do, and 943 entries for fields, of which 832 give nothing, a permission
set holds only the entries that give something, and no row of the Dependency API has an end of the four types.

This record holds the readers. The retrieve of record 0105 comes in a pull request of its own, with a record of its
own.

## Decision

1. **A profile, a permission set and a muting permission set are read by `extraction/permissions.ts`**, entry by
   entry in the order of the file. The component `grants` what an entry gives access to, `confirmed`, with the origin
   `parser:xml` and the `via` `permission`:
   - an object (`objectPermissions`), with what it gives in `attrs.access`: `create`, `read`, `edit`, `delete`,
     `view-all`, `modify-all` and `view-all-fields`, by the flags that are true;
   - a field (`fieldPermissions`), with `read` and `edit`, at the name of the field after its object;
   - a record type (`recordTypeVisibilities`) that is visible, with `visible` and `default`, at the name of the record
     type after its object;
   - an application (`applicationVisibilities`) that is visible, with `visible` and `default`;
   - a tab (`tabVisibilities` of a profile, `tabSettings` of a permission set) that is shown, with one of
     `default-on`, `default-off`, `visible` and `available`, as the file writes `DefaultOn`, `DefaultOff`, `Visible`
     and `Available`;
   - a class, a page, a custom permission and a flow whose entry is enabled, and a custom metadata type and a custom
     setting whose entry is enabled, which are objects. These give the one access there is, and have no list.

   The list of `attrs.access` is in the order above, which is the order of answer key v4.

2. **An entry that gives nothing is no reference**: an object or a field of which no flag is true, a record type or an
   application that is not visible, a tab that is `Hidden` or `None`, and an entry that is not enabled. An org writes
   such an entry into a profile for every component of a retrieve, and the retrieve of record 0105 asks for every
   component.
3. **A muting permission set** is read as a permission set, and each of its grants has `attrs.muted` true: it takes
   away what it names from the permission sets of its group. The lines of the rules that judge the grants of a
   permission set judge its grants too: what it mutes goes with a component that is deleted, and stays when the type
   of a field changes.
4. **A permission set group refers to each permission set and muting permission set it holds**, `confirmed`, with the
   `via` `group`, in the order of the file.
5. **A profile refers to the page layout it assigns** to the records of an object or of a record type
   (`layoutAssignments`), with the `via` `layout`, by the name of the layout as a whole. The record type of the
   assignment is not read again: an entry of `recordTypeVisibilities` grants it where it is visible. A profile also
   refers to the page or component that overrides an action for its users (`profileActionOverrides`), as an object
   does with the `via` `action-override` (record [0070](0070-an-object-refers-to-what-overrides-its-actions.md)), and
   to the flow and the Visualforce page of a login flow (`loginFlows`), with the `via` `login-flow`.
6. **A standard tab, such as `standard-Account`, gives nothing.** It is no component of the Metadata API, and no key
   names it.
7. **A field or a record type written without its object is not read**, and the warning `NAME_NOT_READ` says so, as
   any name the reader cannot read.
8. **The user permissions that an entry turns on**, such as `ViewAllData`, are the attribute `userPermissions` of
   the profile or the set, in the order of the file, and `mutedUserPermissions` of a muting permission set, which takes
   them away. One that is not enabled is not kept. A component without one has the attributes `{}`. They name no
   component, and are no reference.
9. **What is not read**: the hours and the addresses a user can log in from, the data categories a profile shows
   (`categoryGroupVisibilities`), the external data sources, the principals of an external credential, the addresses
   of email routing, the agents, the statuses of presence, the definitions of computed summaries, the description and
   the label of each, the license of a profile or a permission set, and any other entry. Each names a component of a
   type outside the logic tier, or none.
10. **`MutingPermissionSet` joins the logic tier**, whose list then has 30 names. The four types are in
    `analysis.types`, and the table of `engines/can-name.ts` no longer has a line for `PermissionSetGroup`: no type it
    holds is left out of an answer.
11. **The tab of an object has the name of the object, with its suffix**, so a tab whose name ends with `__c` or
    `__x` is of a package only where a prefix stands before the name of the object (`ns__Invoice__c`). A tab such as
    `Other__c` that the snapshot does not hold is `unresolved`, and not of a package `Other`. Any other tab, such as
    the tab `ns__Settings` of a page, is of the package its prefix names. A page layout has the name of its object
    before a hyphen, and is of a package where its object is (`ns__Invoice__c-Invoice Layout`) or where its own name
    has a prefix (`Account-ns__Account Layout`).
12. **The Dependency API reports none of these pairs** on the test org (run 39): a pair of the four
    types that no row reports is counted in `notReported` with the reason `permission`, and is no issue. It is checked
    before the reasons of a standard field and a standard object, so a grant on `Account` counts as `permission`.
13. **The warning `ACCESS_INCOMPLETE` counts for an answer** as `FLOW_VERSION_UNKNOWN` does (record
    [0062](0062-the-active-version-of-a-flow-is-fetched-by-its-number.md)), where it names a type the answer covers. Record
    [0032](0032-reading-an-org.md) gives it to a snapshot of an org whose profiles and permission sets hold only the
    access to the components of their chunk. Before this version these types were not analysed, and an answer said
    so. Now they are, and an answer of such a snapshot is not complete, while `mayMiss` does not change. For what a
    component refers to, both warnings count only where the start or a result is of a type they name, as a warning of
    the analysis bears there only where the walk went from its component (record
    [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)): what a class refers to does not depend on what a
    profile holds, nor on which version of a flow was read.

## Consequences

- A profile, a permission set and a muting permission set are a result of what refers to the object, the field, the
  class or the other components they grant, and the walk goes on from them to their groups. The golden answers of
  Phases 1 to 3 that ask about such a component change, and each change was reviewed against answer key v4.
- An answer no longer lists these types among those that are not analysed. Every answer of a snapshot of an org
  that holds a profile or a permission set is not complete until the retrieve of record 0105 is built, which decides
  when the warning `ACCESS_INCOMPLETE` is given.
- The verdicts of key v4 for a permission set, a muting permission set and a group are given: the test of the history
  holds them against the rules, as it holds every other verdict.
- Access impact (work package 7) can be built on these references: what grants a component, and through which group.
- The user permissions are kept and not judged. An answer about access names them as what it does not decide.
