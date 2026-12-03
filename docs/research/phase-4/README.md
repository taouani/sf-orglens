# Phase 4 research notes

Notes written while Phase 4 is built. Claims are marked with the run or the check they come from, or
`[unverified]`. The notes of Phase 3 are in [`../phase-3/`](../phase-3/README.md).

| Note | What it holds |
| --- | --- |
| [describe-helpers.md](describe-helpers.md) | The measure of work package 1 for the describe helpers of NPSP and EDA (record 0112): of the 91 and 46 places of the search of Phase 3, 72 and 34 now get a warning, and the other 19 and 12 are names of fields, which the rule does not read; 65 and 17 more places on other lines are covered, and none is lost; Volunteers for Salesforce, which has the same helper, gets 139 warnings too. |
| [real-org.md](real-org.md) | Runs 38 to 42 of "Live org" with the fixture project of Phase 4 (work packages 2 and 3): Salesforce takes all 157 components, the analysis misses none of 342 pairs; the retrieve of record 0105 gives every access component whole, and a profile retrieved alone holds none of its permissions on components; the dates of a class, a field, a validation rule and a Lightning web component move with a change, that of a custom object does not, and a standard object has none; 23 of 33 validations ended as the key said, and five showed that Salesforce takes the delete of an action a workflow rule runs and of a permission set of a group, so six verdicts of the key are now `reached`. Runs 40 to 42 held the org against the project with the comparison: 19 components differed in run 40, and after record 0117 one in run 41, the profile, by five user permissions its file did not give; with them in the fixture, none in run 42 but for the user of the outbound message, which meets pass mark 2. |
| [public-permissions.md](public-permissions.md) | The 72 files of profiles, permission sets and groups of the eight public codebases, read on 3 December 2026 (work package 6): 71 without an error, the other a manifest named as a profile, which is refused; every name not read holds a token of a build tool, and 84 layouts named with it, which were references that did not resolve, are now said not to be read (record 0127); for every file the references and the names not read are what a second opinion gives, and 25 references read by hand are right. |

The notes are kept as written and are not updated when later work supersedes them. The phase plan and the decision
records are the current truth.
