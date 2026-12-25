# 0247. The answer about access to a flow names who holds Run Flows

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (a correction made in work package 10 of the plan of the correctness gate, after the maintainer asked
  who is given access to a flow of an org and saw in Setup what the answer lacked, with the choices the author made in
  it, which the maintainer can strike)
- Changes: [0131](0131-the-answer-about-access.md), in two points: the user permission `RunFlow` is looked for on a
  flow, and the answer about a flow says whether the flow restricts who runs it

## Context

Record 0131 looks for no user permission that gives access to a flow. Its last section and the documentation of the
command said that `RunFlow` can, and the answer itself did not: for a flow that no profile and no permission set names
it said "No profile and no permission set grants it", and that it was complete. For a flow that does not restrict who
runs it, that is wrong as soon as one permission set holds the permission.

What Salesforce documents, read on 25 December 2026:

- "To run flows, a user needs one of these permissions": the checkbox Flow User on the record of the user, or the user
  permission Run Flows in a profile or a permission set. "These permissions allow users to run any flow that isn't
  restricted" ([Trailhead, Grant Flow Permissions and
  Context](https://trailhead.salesforce.com/content/learn/modules/flow-implementation-2/grant-flow-permissions-and-context)).
- The file of a flow has a flag to "override the default behavior and restrict access to enabled profiles or permission
  sets by setting this property to `true`. The default is `false`"
  ([Metadata API, Flow](https://developer.salesforce.com/docs/platform/api-metadata/references/meta-types/metadata-flow.html)).
  The page as I could read it lacks the names of the fields. The type declarations of the Salesforce library have one
  that fits, `isAdditionalPermissionRequiredToRun`, and I take the text to be about it `[my reading]`.

## Decision

1. **The answer about a flow says whether the flow restricts who runs it** (`restricted` of the report, `restrictsWhoRuns`
   of `engines/access.ts`): `true` or `false` as the file says it, and `false` where the file does not say it, which is
   the default. It is `null` where the file cannot be read, where the snapshot holds no file of the flow, where a flow of
   a managed package hands out only settings and none of them says it, and for a component of any other type.
2. **For a flow that is not restricted, or of which that is not known, the user permission `RunFlow` is looked for**, as
   `ViewAllData` is for an object: `withoutGrantLookedFor.user` holds it, and `withoutGrant` names each profile and
   permission set that holds it, with what the muting permission sets of its groups take away. For a flow that is
   restricted both are empty, since the permission does not let a user run such a flow.
3. **The text says what the permission gives**, unlike for an object or a field, where the answer decides nothing: the
   documentation says it without a condition other than the restriction. It says too that the checkbox Flow User gives
   the same and is not read, as it is kept in the record of a user. A flow that nothing grants is said to have no entry
   of its own, so that the sentence does not stand for the whole answer.
4. **The file is read when the question is asked**, as `orglens show` reads one (record
   [0243](0243-what-is-inside-a-component-is-shown-from-its-files.md)). A snapshot that was analysed before this record
   gives the whole answer without a new analysis.

## Consequences

- The shape of the JSON of `access` has one field more, `restricted`, and `withoutGrantLookedFor` and `withoutGrant` are
  no longer empty for a flow. `docs/cli.md` and the schema say so.
- In an org where many permission sets hold Run Flows, the answer about a flow that is not restricted lists each.
- `orglens compare --access` lists a change of the user permissions of a profile or a permission set already, and does
  not say to which flows `RunFlow` gives access. A flow that starts or stops to restrict who runs it is a changed
  component there.

## What is not known

- Nothing of this was measured on an org. The files of the fixture project and its flows say nothing of a restriction,
  and none of its permission sets holds `RunFlow`.
- Salesforce starts some flows itself, such as one that a change of a record triggers, and checks no access of a user to
  the flow then. A page of a vendor of an app says that a flow that does not run in the context of a user has no access to
  edit in Setup ([Sage People, Assign permissions to
  Flows](https://help-people.sage.com/Content/SP_Platform/Flows/SP_PAI_Flows_Permissions.htm)). The answer is the same
  for every flow and does not say it. The documentation of the command does.
- Whether a permission to manage flows lets a user run a restricted flow is not read of the documentation. The answer
  does not name such a permission.
