# 0129. A flow without its definition in the access retrieve is a warning

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (a correction made after run 44 of "Live org" in work package 6 of the Phase 4 plan, with the
  choices the author made in it, which the maintainer can strike)

## Context

Record [0128](0128-the-access-retrieve-asks-for-the-definitions-of-the-flows.md) made the retrieve of the access
components ask for the definition of each flow (`FlowDefinition`) as well. A profile of the test org came back with
no entry `flowAccesses` from that retrieve without the definitions in run 43, and with its 8 entries once the
definitions were in it in run 44, with nothing else changed (section 12 of [the note of the test
org](../research/phase-4/real-org.md)). A permission set holds its entry also without them (run 43).

The retrieve asks only for the definitions the snapshot holds. Where it holds a flow without its definition, or the
org does not hand the definition out again, a profile can come back without its entry for that flow, and an answer
about the flow can miss the profile. Record 0128
left that without a warning until run 44 showed that the definitions are what the entries need. It happens where a
source leaves `FlowDefinition` out (`exclude_types`, record 0048), where the org listed the definition and did not
hand it out, or where it lists none for the flow. The note `ACCESS_RETRIEVED` counted the definitions, but said that
each profile holds every access setting.

## Decision

1. **A profile that came back may lack its access to a flow whose definition the retrieve did not hold**
   (`retrieveAccess` of `api/org-snapshot.ts`). The definitions are those that came back from the retrieves of the
   access components, not those the snapshot holds: the org may not hand one out again. Where the snapshot holds a
   flow without such a definition and a profile came back, the warning `FLOW_ACCESS_UNKNOWN` of the reading names the
   profiles that came back in `details.components`, with `details.types` `["Profile"]`, and the flows in
   `details.flows`, by the names they came back with, counted in `details.flowCount`. `details.excluded` is `true` where the
   source leaves `FlowDefinition` out, and the message then says so. A profile that did not come back is named by
   `ACCESS_INCOMPLETE` as before. A permission set, a group and a muting permission set are not named: a permission
   set holds its entry for a flow without the definition. A flow is matched to a definition by the name the org listed
   the flow with or the one it came back with, so that a flow of a package that came back without its prefix is not
   taken for one without a definition.
2. **The note says it too.** Where the warning is written, the sentence of `ACCESS_RETRIEVED` that says each holds
   every access setting adds that the profiles may lack their access to the flows.
3. **The warning counts for an answer as `ACCESS_INCOMPLETE` does, and only where a flow it names can be missed.**
   For what refers to a component, it counts only where the start or a result is one of the flows it names, or an
   element of one: such a profile is missed only behind that flow. Where `details.flows` holds fewer names than
   `details.flowCount`, any flow of the start or the results counts. For `--outgoing`, it counts only where the start
   or a result is a profile, as for `ACCESS_INCOMPLETE` (`countIssues` of `store/snapshots.ts`, `flowsWithoutAccess`
   of `api/impact.ts`).

## Consequences

- An answer about what refers to a flow whose definition did not come back is not complete where a profile came
  back, and counts the warning in `notCovered.analysisWarnings`. An answer that holds none of the flows the warning
  names is as before.
- A source that leaves `FlowDefinition` out gets the warning in every snapshot that holds a flow and a profile. It
  names the flows of the snapshot, up to the number an issue names, which tells the user that the definitions are
  what the entries need.
- The test org holds a definition for each of its 8 flows (run 44), so a run of "Live org" is not expected to show
  the warning. The mock org of the tests gives a profile its entry for a flow only where the retrieve holds the
  definition, as the test org did, and a test holds the warning where the definition does not come back and where
  the source leaves the type out.
- Whether the Metadata API writes an entry that gives access to a flow without the definition is still not known:
  the profile of the fixture project gives access to no flow. The warning treats any entry as possibly missing.
- A snapshot taken before this version holds no such warning.
