# 0247. The answer about access to a flow names who holds Run Flows

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (a correction made in work package 10 of the plan of the correctness gate, after the maintainer asked
  who is given access to a flow of an org and saw in Setup what the answer lacked, with the choices the author made in
  it, which the maintainer can strike)
- Changes: [0131](0131-the-answer-about-access.md), in two points: the user permission `RunFlow` is looked for on a
  flow, and the answer about a flow says what its file says of who runs it
- Changed by: [0248](0248-manage-flow-lets-a-user-run-a-flow-too.md), in points 2 and 3: the user permission
  `ManageInteraction`, "Manage Flow" in Setup, is looked for beside `RunFlow`, and the last point of what is not known is
  answered

## Context

Record 0131 looks for no user permission that gives access to a flow. Its last section and the documentation of the
command said that `RunFlow` can, and the answer itself did not: for a flow that no profile and no permission set names
it said "No profile and no permission set grants it", and that it was complete. For a flow that does not restrict who
runs it, that is wrong as soon as one permission set holds the permission.

What Salesforce documents, read on 25 December 2026:

- "To run flows, a user needs one of these permissions": the checkbox Flow User on the record of the user, or the user
  permission Run Flows in a profile or a permission set. "These permissions allow users to run any flow that isn't
  restricted", "The Run Flows system permission lets users run active flows" and "Only admins with the Manage Flow user
  permission can run inactive flows" ([Trailhead, Grant Flow Permissions and
  Context](https://trailhead.salesforce.com/content/learn/modules/flow-implementation-2/grant-flow-permissions-and-context)).
- The file of a flow has a flag to "override the default behavior and restrict access to enabled profiles or permission
  sets by setting this property to `true`. The default is `false`"
  ([Metadata API, Flow](https://developer.salesforce.com/docs/platform/api-metadata/references/meta-types/metadata-flow.html)).
  The page as I could read it lacks the names of the fields. The type declarations of the Salesforce library have one
  that fits, `isAdditionalPermissionRequiredToRun`, and I take the text to be about it `[my reading]`.

## Decision

1. **The answer about a flow says what the file of the flow says of who runs it** (`flow` of the report, `whoRuns` of
   `engines/access.ts`), and `null` for a component of any other type:
   - `restricted`: `true` or `false` as the file says it, and `false` where it says nothing, which is the default.
     `null` where the snapshot does not tell: it holds no file of the flow or one that cannot be read, the flag holds
     something else, a flow of a managed package hands out only settings and the flag is not one of them, or the
     snapshot could not find out whether another version than the one it holds is active (`FLOW_VERSION_UNKNOWN`,
     record [0062](0062-the-active-version-of-a-flow-is-fetched-by-its-number.md)).
   - `status`: the status of the version the snapshot holds.
   - `trigger`: what starts the flow where Salesforce does: the type of the trigger of its start, or the type of a
     process of Process Builder that a change of a record or an event starts.
2. **For a flow that a user starts and that is not known to be restricted, the user permission `RunFlow` is looked for**,
   as `ViewAllData` is for an object: `withoutGrantLookedFor.user` holds it, and `withoutGrant` names each profile and
   permission set that holds it, with what the muting permission sets of its groups take away. For a flow that is
   restricted both are empty, since the permission does not let a user run such a flow, and so they are for a flow that
   Salesforce starts, since no user does.
3. **The text says what the permission gives**, unlike for an object or a field, where the answer decides nothing. It
   says that a flow that is not active can be run only once it is, but by a user who manages flows. It says that the
   checkbox Flow User gives what the permission gives and is not read, as it is kept in the record of a user. A flow
   that nothing grants is said to have no entry of its own, so that the sentence does not stand for the whole answer.
4. **An answer that does not know whether a flow is restricted is not complete**, unless Salesforce starts the flow. The
   first lines say so. The exit code stays `0`, as for a warning of the analysis that bears on an answer: nothing of
   what gives access was left unread.
5. **The file is read when the question is asked**, as `orglens show` reads one (record
   [0243](0243-what-is-inside-a-component-is-shown-from-its-files.md)). A snapshot that was analysed before this record
   gives the whole answer without a new analysis.

## Consequences

- The shape of the JSON of `access` has one field more, `flow`, and `withoutGrantLookedFor` and `withoutGrant` are no
  longer empty for every flow. `docs/cli.md` and the schema say so.
- Where a name fits a flow and its definition, the text says that the answer is about the flow, as `impact` does. It
  said "the object" before.
- In an org where many permission sets hold Run Flows, the answer about a flow that is not restricted lists each.
- `orglens compare --access` lists a change of the user permissions of a profile or a permission set already, and does
  not say to which flows `RunFlow` gives access. A flow that starts or stops to restrict who runs it is a changed
  component there.

## What is not known

- Nothing of this was measured on an org. The flows of the fixture project say nothing of a restriction, and none of its
  permission sets holds `RunFlow`.
- Whether Salesforce keeps the restriction with each version of a flow or once for all of them is not measured. The file
  of a version has the flag, so the answer takes it from the version that is active.
- What a grant is worth for a flow that Salesforce starts is not said. The page of Trailhead says that "record-triggered
  flows don't worry about users' permissions", about what such a flow may read and write.
- Whether the user permission to manage flows lets a user run a restricted flow, and by which name the Metadata API has
  it, is not read of the documentation. The answer does not look for it.
