# 0166. A screen action, the object Name and the icon of a quick action

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (three known gaps that work package 2 of the plan of the correctness gate reads or counts, with the
  choices the author made in it, which the maintainer can strike)

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists what the snapshots of a large org
of the maintainer's own choosing showed. Work package 2 of the plan says of three of its gaps: "The pairs of a screen
action, the object `Name` and the icon of a quick action are named with a reason of the cross-check where they are of
no answer, or read where that costs little. The name of a screen action is read as a resource of its flow in any case,
so that another element that names it leaves no `RESOURCE_NOT_FOUND`. In the third snapshot of your org, the element
that names the screen action seems to hold its name cut to its first 60 characters, where the screen action's own name
is longer `[my reading]`: the reading matches such a name as Salesforce cuts it."

**A screen action** is a group `actions` inside a screen of a flow, with a `name`, the `actionName` and `actionType` of
what it runs, such as another flow, and its `inputParameters`. Other elements of the flow name a screen action as they
name the result of an action: by its name alone, or by a path after it, such as `Name.Results.Value`, in a
`leftValueReference`, an `elementReference`, a `collectionReference` or a merge field of a `fieldText`. The reader of
flows did not know the name of a screen action as a resource of its flow, so each such name was the warning
`RESOURCE_NOT_FOUND`: five warnings in one flow of that org. In one of its two cases the screen action's own name has 76
characters, and the elements that name it hold its first 60 characters, which no element of the flow is called. Whether
Flow Builder writes the name so, or the Metadata API hands it out so, is not known. What a screen action runs was
already read: the reader reads `actionName` and `actionType` wherever they stand in an element (point 18 of record
[0061](0061-the-elements-of-a-flow.md), and record
[0164](0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md)), so the screen that holds a screen action of the
type `flow` calls the flow it names. The Dependency API of that org reported no pair of a screen action that the
analysis lacked: finding 11 of the plan lists the screen action among the parts that pairs showed, but in the third
snapshot it showed only as the warning `RESOURCE_NOT_FOUND`, and no missed pair stood at a screen action.

**The object `Name`.** The Dependency API of that org reported a pair from three classes to the object `Name`. Two of
them read `Owner.Name` of an object that a queue can own in a query, at the place where the analysis says that it did
not follow `Name` after the relationship `Owner`, which leads to several objects (`PATH_NOT_FOLLOWED`). The third
builds its query from texts. The Object Reference of Salesforce describes `Name` as the object whose fields a
relationship of several objects, such as `Owner`, gives of the record it leads to (its page `sforce_api_objects_name`).
That it holds no metadata is `[my reading]`. The org did not list it as a component, and the analysis gives nothing for
it, as for `AggregateResult` (record
[0110](0110-a-pair-to-a-type-that-holds-no-metadata-is-counted-apart.md)). So each such pair was the error
`REFERENCE_MISSED`.

**The icon of a quick action.** The Dependency API of that org reported a pair from two quick actions to a static
resource, which each names as its `icon`. The reader of quick actions did not read the icon (record
[0077](0077-email-templates-report-types-and-quick-actions.md)), so each such pair was the error `REFERENCE_MISSED`.

## Decision

**The name of a screen action is a resource of its flow, which holds what the flow it runs gives back, of no known
object, as the result of an action does** (`resourcesOf` of `extraction/flows.ts`). **A pair to the object `Name` is
counted apart, as one to `AggregateResult` is** (`noMetadata` of the cross-check). **A quick action refers to the static
resource of its icon** (`extraction/quick-actions.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A path after a screen action is not followed**, as a path after the result of an action or a subflow is not
   (record [0082](0082-what-phase-2-left-open-about-flows-comes-first.md)): the warning `PATH_NOT_FOLLOWED` says so,
   unless only `Id` follows. Following it into the flow it runs, through the output variables of that flow, is not
   built.
2. **The first 60 characters of a longer name of a screen action name it too**, where no other resource of the flow
   has that name. Fewer characters name nothing. Where two screen actions share their first 60 characters, the name
   stands for either, which hold the same: what is not known. Only a screen action is matched so. No other element of
   that org was named so, and every other name is matched whole, as before.
3. **A screen action stays no component of its own.** What it runs is referred to from its screen, as before, and a
   screen is an element of the flow. Only a group `actions` directly under a screen is read as a screen action: the
   author knows of no other place where one stands `[my reading]`.
4. **A pair to `Name` is no issue, whatever it is from**, as a pair to `AggregateResult` is: it is listed in
   `noMetadata` of the cross-check, whose description now names both. A pair from a page to it stays in `notRead`, as
   before. The analysis still gives no reference to `Name`, and the warning `PATH_NOT_FOLLOWED` of `Owner.Name` stays:
   an answer about a field of a user or a queue still counts it.
5. **A quick action refers to the static resource of its `icon`**, `confirmed`, with the origin `parser:xml` and the new
   `via` `icon`, where the value is built like a name. A value of another form, such as a path with a slash or a name
   with a dot, gives nothing and no warning, unlike the other names of a quick action: what such a value names is not
   known `[my reading]`, and the warning `NAME_NOT_READ` would bear on answers that a static resource has no part in. A
   name that no file of the snapshot defines is an `unresolved` reference, as any other. `StaticResource` is not
   analysed, so an answer about a static resource holds such a quick action and lists what is not read as before. No
   line of the rules of a change covers the `via`, so the delete of such a static resource is `unknown` for the quick
   action.
6. **The fixture project holds none of the three.** The test org would have to accept a screen action of a flow and a
   static resource in a deploy, and a failed deploy costs the whole run of "Live org". A query of `Owner.Name` would
   change the references of a class of the key. The change adds no reference to the key, so no entry of it moves. The
   tests of the reader of flows, of the reader of quick actions and of the cross-check hold the three cases, with
   made-up names.

## Consequences

- An element that names a screen action, by its whole name or by its first 60 characters, leaves no
  `RESOURCE_NOT_FOUND`. One that names a path after it leaves a `PATH_NOT_FOLLOWED` instead, which bears on fewer
  answers: on an answer that can hold a field the path could name (record
  [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)).
- A snapshot of an org whose Dependency API reports a pair to `Name` or from a quick action to its icon has no
  `REFERENCE_MISSED` for it. Whether the test org reports either is not measured.
- Whether the first 60 characters are how Salesforce writes the name of a screen action, and whether `Name` is what the
  author reads it to be, is not verified. The first snapshot of the large org in work package 5 shows whether the
  warnings and the errors are gone.
- The analysis of the public codebases does not move: none of their flows holds a screen action, and none of their quick
  actions names an icon.
