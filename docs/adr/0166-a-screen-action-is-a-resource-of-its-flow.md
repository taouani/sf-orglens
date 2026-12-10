# 0166. A screen action is a resource of its flow

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the
  author made in it, which the maintainer can strike)

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists what the snapshots of a large org
of the maintainer's own choosing showed. One of its gaps is a screen action of a flow: a group `actions` inside a
screen, with a `name`, the `actionName` and `actionType` of what it runs, such as another flow, and its
`inputParameters`. Other elements of the flow name a screen action as they name the result of an action: by its name
alone, or by a path after it, such as `Name.Results.Value`, in a `leftValueReference`, an `elementReference`, a
`collectionReference` or a merge field of a `fieldText`. The reader of flows did not know the name of a screen action
as a resource of its flow, so each such name was the warning `RESOURCE_NOT_FOUND`: five warnings in one flow of that
org.

In one of the two cases the screen action's own name has 76 characters, and the elements that name it hold its first 60
characters, which no element of the flow is called `[my reading]`. Whether Flow Builder writes the name so, or the
Metadata API hands it out so, is not known. The plan says: "The name of a screen action is read as a resource of its
flow in any case, so that another element that names it leaves no `RESOURCE_NOT_FOUND`. [...] the reading matches such
a name as Salesforce cuts it."

What a screen action runs was already read. The reader reads `actionName` and `actionType` wherever they stand in an
element (point 18 of record [0061](0061-the-elements-of-a-flow.md), and record
[0164](0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md)), so the screen that holds a screen action of the
type `flow` calls the flow it names. The Dependency API of that org reported no pair of a screen action that the
analysis lacked.

## Decision

**The name of a screen action is a resource of its flow, which holds what the flow it runs gives back, of no known
object, as the result of an action does** (`resourcesOf` of `extraction/flows.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A path after a screen action is not followed**, as a path after the result of an action or a subflow is not
   (record [0082](0082-what-phase-2-left-open-about-flows-comes-first.md)): the warning `PATH_NOT_FOLLOWED` says so,
   unless only `Id` follows. Following it into the flow it runs, through the output variables of that flow, is not
   built.
2. **The first 60 characters of a longer name of a screen action name it too**, where no other resource of the flow
   has that name. Fewer characters name nothing. Where two screen actions share their first 60 characters, the name
   stands for either, which hold the same: what is not known.
3. **Only a screen action is matched by its first 60 characters.** No other element of that org was named so, and the
   names of every other resource are matched whole, as before.
4. **A screen action stays no component of its own.** What it runs is referred to from its screen, as before, and a
   screen is an element of the flow.
5. **The fixture project holds no screen action.** The test org would have to accept a screen action of a flow in a
   deploy, which is not known, and a failed deploy costs the whole run of "Live org". The change adds no reference, so
   no entry of the key moves. The tests of the reader of flows hold the case with a made-up name of 76 characters.

## Consequences

- An element that names a screen action, by its whole name or by its first 60 characters, leaves no
  `RESOURCE_NOT_FOUND`. One that names a path after it leaves a `PATH_NOT_FOLLOWED` instead, which bears on fewer
  answers: on an answer that can hold a field the path could name (record
  [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md)).
- Whether the first 60 characters are how Salesforce writes the name is not verified. The first snapshot of the large
  org in work package 5 shows whether the warnings are gone.
- The analysis of the public codebases does not move: none of their flows holds a screen action.
