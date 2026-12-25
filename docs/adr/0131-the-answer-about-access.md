# 0131. The answer about access

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (part B of work package 7 of the Phase 4 plan, which builds the answer of record
  [0014](0014-access-impact.md) for one snapshot and point 3 of record
  [0108](0108-sharing-and-checks-of-access-are-recorded-not-judged.md), with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0247](0247-run-flows-in-the-answer-about-access.md), in two points: the user permission `RunFlow` is
  looked for on a flow, and the answer about a flow says whether the flow restricts who runs it

## Context

Record 0014 answers who is given access to a component from metadata alone: which profiles, permission sets and
permission set groups grant it, never which users hold them. Record [0125](0125-what-profiles-and-permission-sets-grant.md)
reads what each profile, permission set and muting permission set grants, with `attrs.access`, the sets a group holds,
and the user permissions an entry turns on. Record 0108, the maintainer's answer to Q7 of the
[Phase 4 plan](../plans/phase-4.md), has the answer for a field name the members of Apex that read or write it and how
each runs, and record [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md) keeps both in the analysis.
Work package 7 of the plan asks for `orglens access <component>`: the profiles, permission sets and groups that give
access, through which group, what a muting permission set takes away, and the user permissions that can give access
without a grant, of which the answer says that it does not decide what they give.

## Decision

1. **`orglens access <component>` answers for one snapshot** (`api/access.ts`, `engines/access.ts`), from the store
   alone, and reads only. The component is of a type a profile or a permission set grants: an object, a field, a record
   type, a class, a page, a custom permission, a flow, a tab or an application. It is found as `impact` finds it, and a
   name alone that fits an object and more means the object (record
   [0064](0064-a-name-alone-that-fits-an-object-means-the-object.md)). Any other component, also a part of a class or a flow, is the
   new error `ACCESS_NOT_GRANTED` with the exit code `2`, whose hint names the class or the flow where access is given
   to the whole.
2. **The grants** are the references `grants` to the component from a profile or a permission set, profiles first and
   then by key, each with `access` as the reference has it, or `null` for the one access there is, and where it stands.
3. **The groups.** A permission set gives what it grants also through each permission set group that holds it (the
   references `via` `group`), less what the muting permission sets of that group grant with `attrs.muted`. For each
   group the answer names those muting sets, what they take away of what the set gives, and whether nothing is left.
   Each muting permission set that takes something of the component away is listed too, with its groups.
4. **What can give access without a grant**, by the documentation of Salesforce: for an object, the user permissions
   `ViewAllData` and `ModifyAllData`, and for a field also `view-all-fields` in a grant of its object. The answer names
   each profile and permission set that holds one, with what the muting permission sets of its groups take away of it
   (`mutedUserPermissions`, and a muted grant of the object), and does not decide what they give.
5. **The code**, for an object or a field: each `reads` and `writes` of it whose component is a class, a trigger or a
   member of one, in the order of the store, by member and then by the order of the code. Each names the class of the
   member, the nearest class around it, also an inner class, its keyword of sharing, the version of the API the file of
   the top-level class or the trigger is saved at, the `via` and `op` of the reference, and `runs`, `how` and `mark` as
   record 0130 keeps them. Nothing is judged.
6. **The analysis keeps the version of the API** of each class and trigger as `attrs.apiVersion` of its top-level
   component (`extraction/analyse.ts`), as its file of metadata writes it, such as `65.0`. A class or a trigger whose
   file of metadata has none has no such attribute. A member and an inner class have none: they are saved with their
   file.
7. **What the answer does not cover** is told as for `impact`, of the types it reads: the profiles, the permission
   sets, the groups and the muting permission sets, and for an object or a field the classes and the triggers. The
   issues of the reading of those types count, also `ACCESS_INCOMPLETE`, and `FLOW_ACCESS_UNKNOWN` for a flow it names
   (record [0129](0129-a-flow-without-its-definition-is-a-warning.md)). A warning of the analysis counts where it is of
   a component of those types and bears on the component, a holder or a member of the code, as for what refers to a
   component (record [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)). An error of the analysis counts
   where it is of a component of those types or of none, and a profile or a permission set of a managed package that
   the org listed and did not hand out makes its type partial, as for what refers to a component with `--packages`
   (record [0076](0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)). `mayMiss` follows the same rule as for `impact`, and the
   exit code `5` follows it.
8. **No user is named**, and no number of users is given (record 0014). The answer says so, and says that it is about
   permissions, not about which records a user sees.
9. **The graph of the store answers a range of keys** (`ofType` of `SnapshotGraph`): the components of one type that
   the snapshot holds, without their parts, for the profiles and the permission sets with user permissions and for the
   groups. A test reads its query plan, as for the other statements of the graph.

## What goes further than the answer of the maintainer

The statements below are conclusions of the author of this record. The maintainer can strike any of them.

- **No user permission is looked for on a class or a page.** The page of the Apex Developer Guide on the security of
  classes, and that of the Visualforce Developer Guide on the security of pages, name no user permission that gives
  access to every class or page. "Author Apex" and "Customize Application" give rights to change code and setup, and
  are not named as access to run a class. Read on 3 December 2026.
- **`ViewAllData` and `ModifyAllData` are looked for on an object and a field, and `view-all-fields` on a field.** A
  Trailhead module says that the object permission View All Fields "grants assignees access to all fields and field
  data for a specific object". Writings on the security of Salesforce say that View All Data bypasses the settings of
  objects and records, and that Modify All Data gives access to edit all data, without saying how either meets the
  security of a field. So the answer names them and decides nothing. The object permissions `view-all` and
  `modify-all` (View All and Modify All records) are part of the grant of the object and are shown there; they are no
  access to the fields.
- **A trigger has no keyword of sharing.** The code table shows `trigger` for it. A trigger runs in system mode.
- **The answer does not compute what a user ends with.** A profile and the sets of a user add up, and a muting set
  takes away only what the sets of its group give. The answer lists each holder and each group, and leaves the sum to
  the reader, who knows which users hold what.
- **A permission set group is named only through the sets it holds.** A group grants nothing of its own in its file.
- **A component of a managed package is not left out.** Unlike `impact`, which leaves out what of a package refers to a
  component, the answer lists a grant of a set of a package with its package: access given by a package is access.
- **The table of the text shows the key of each member of the code.** The JSON has its name, its class, its file and
  its place as well.
- **A muting permission set takes away what its file names.** In Salesforce, the edit of a field and the create, edit,
  delete, view all and modify all of an object depend on read. The answer does not add to what a muting set takes away
  what depends on what it names, and an answer about a field does not show a muting set that takes away the read of its
  object. Whether Salesforce writes such dependent entries into the file of a muting set was not measured.
- **No other user permission is looked for.** `RunFlow` can give access to a flow that does not restrict who runs it,
  and `CustomizeApplication` and `ViewAllCustomSettings` to a custom setting or a custom metadata type. The answer
  names none of them, and says so in the documentation of the command.
- **A snapshot that an older version analysed** kept no keyword of sharing and no mode. The text shows `unknown` for
  the keyword of such a class and says that the snapshot can be analysed again.

## Consequences

- A reviewer of a change to a field sees who is given access to it and which code reads or writes it, with how each
  statement runs, from one command. The judgement is the reviewer's.
- `orglens compare --access` and the access of a pull request (part C of the work package) can build on the same
  reading of grants and groups.
- What a license, a permission set license, the default access of the org, sharing rules, roles or a package give is
  not in the answer, and the answer says that it is about permissions only.
- A field whose access a user gets only through `ViewAllData`, `ModifyAllData` or `view-all-fields` is named with
  them, and not decided.
