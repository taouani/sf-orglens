# 0248. Manage Flow lets a user run a flow too

- Status: Accepted
- Date: 2026-12-25
- Decisions: none (corrects record 0247 after the maintainer asked its question again on an org, with the choices the
  author made in it, which the maintainer can strike)
- Changes: [0247](0247-run-flows-in-the-answer-about-access.md), in its points 2 and 3: a second user permission is
  looked for on a flow, and the text names it

## Context

With record 0247 the answer about a flow named the permission set that Setup shows. It did not name the profile of the
System Administrator, whose file does not hold `RunFlow`, though an administrator can run a flow. The record had left
open what the user permission to manage flows gives. The answer called itself complete all the same.

What Salesforce documents, read on 25 December 2026. The two pages of Salesforce Help came to me through a tool that
gives parts of a page and says the rest in its own words, so what stands in quotation marks is of the page and the rest is
not word for word:

- "Add the Manage Flow or the Run Flows permission to a profile or permission set" is what the page on the release update
  "Restrict User Access to Run Flows" says to do for a user who has to run flows. The flows it counted as affected were
  those run by a user who had none of three things: "'Run Flow' or 'Manage Flow' user permission in profile/permission
  set", "Explicit sharing through granular control" and "'Flow User' in user preferences"
  ([Salesforce Help, FAQ on the release update](https://help.salesforce.com/s/articleView?language=en_US&id=001930084&type=1)).
- For a flow that is restricted neither is enough: "Even users with Run Flow or Manage Flow in their profile or permission
  set" have to be assigned to a profile or a permission set that is enabled for the flow
  ([Salesforce Help, Limit User Access to Run
  Flows](https://help.salesforce.com/s/articleView?language=en_US&id=platform.flow_distribute_security.htm&type=5)).
- "Only admins with the Manage Flow user permission can run inactive flows"
  ([Trailhead](https://trailhead.salesforce.com/content/learn/modules/flow-implementation-2/grant-flow-permissions-and-context)).

"Manage Flow" is `ManageInteraction` in the Metadata API. I found no page of Salesforce that says so. A [list of names and
labels](http://www.fishofprey.com/2020/10/mappings-between-salesforce-permission.html) that a developer read from an org
does, and in the public codebase NPSP the profile for an administrator of its test configuration
(`unpackaged/config/qa/profiles/sysadmin_test.profile`) turns on `ManageInteraction` and does not name `RunFlow`.

## Decision

1. **For a flow, `ManageInteraction` is looked for beside `RunFlow`**, where record 0247 looks for `RunFlow`: the flow is
   one that a user starts and is not known to be restricted. Each holder is named once, with those of the two it holds, and
   what a muting permission set takes away of them is said for each.
2. **For a restricted flow the answer still looks for neither**, and its text says that neither lets a user run it without a grant of the flow. That was
   an open question of record 0247, and the documentation answers it.
3. **The text about a flow that is not active names `ManageInteraction`** as what a user needs to run it while it is not
   active, and says that each of the two lets a user run it once it is. Before, it spoke of a user who manages flows.

## Consequences

- The JSON of `access` keeps its shape. For a flow, `withoutGrantLookedFor.user` has two names, and `withoutGrant` can have
  more holders. The version with record 0247 was not released.
- No new snapshot and no new analysis is needed.

## What is not known

- None of this was measured on the test org.
- By the page on limiting access, a restricted flow needs an enabled profile or permission set, and by my reading of it the
  user needs one of the general permissions as well. The FAQ counts an entry for the flow as enough on its own. The answer
  names the entries for the flow and does not say whether they are enough.
- Whether another user permission, such as one that Salesforce turns on together with these, lets a user run a flow was
  not found in the documentation.
