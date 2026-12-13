# The two public codebases on scratch orgs

Pass mark (2) of the [plan of the correctness gate](../../plans/correctness-gate.md) asks of the components of the two
public codebases apex-recipes and nebula-logger what pass mark (1) asks of the maintainer's org: every pair the
Dependency API reports and the analysis lacks is found after the corrections of the gate or named by a reason of the
cross-check, and every one of them that the org lists is in the snapshot or named with its cause. Work package 3
measures it. The choice `codebases` of "Live org" creates a scratch org from the maintainer's Dev Hub for each
codebase, deploys the codebase at the commit `fixtures/corpora.toml` pins, takes a snapshot of the org, holds it
against the Dependency API and deletes the org (records
[0147](../../adr/0147-two-public-codebases-are-cross-checked-on-scratch-orgs.md),
[0181](../../adr/0181-the-live-org-workflow-logs-in-to-the-dev-hub.md) and
[0182](../../adr/0182-the-live-org-workflow-cross-checks-two-codebases-on-scratch-orgs.md)). Every number below is from
the public log of the run named.

## 1. The runs

| Run | Choice | Commit | Started (UTC) | What it showed |
| --- | --- | --- | --- | --- |
| 68 | `dev hub login` | `9046d44` | 12 Dec 2026 20:18 | The login to the Dev Hub with its key works, at API version 68.0. |
| 69 | `codebases` | `e7ec691` | 12 Dec 2026 21:44 | Both scratch orgs were created, both codebases deployed with no error, both orgs were deleted. The cross-check missed 18 pairs of apex-recipes and 8 of nebula-logger. |
| 70 | `codebases` | `ebfa0cf` | 12 Dec 2026 23:07 | The same, after record [0183](../../adr/0183-five-readings-that-the-two-codebases-showed-missing.md): the cross-check missed no pair of either. |

Each scratch org was created through the signup the Salesforce library makes for its own command line
(`PlatformCLI`), as record 0181 says, and was ready 16 to 19 seconds after the step logged in to the Dev Hub. It was
deleted at the end of its step.

## 2. The codebases

|  | apex-recipes | nebula-logger |
| --- | --- | --- |
| Commit and folders | `5d31e01c2b09`, `force-app` | `b792ac8d8b4e`, `nebula-logger/core` |
| Sent | 255 components in 402 files, API version 68.0 | 894 components in 362 files, API version 66.0 |
| Definition of the scratch org | `config/project-scratch-def.json`: Developer edition, 3 features, settings of 3 kinds | `config/scratch-orgs/base-scratch-def.json`: Enterprise edition, no feature, settings of 5 kinds, the sample data of Salesforce |
| Deployed | 255 of 255, no error: 243 new, 8 changed, 4 as they were | 894 of 894, no error: 881 new, 13 changed |
| Listed by the scratch org | 1574 components, retrieved in 2 chunks; all 255 of the codebase listed and retrieved | 1760 components, retrieved in 2 chunks; all 894 of the codebase listed and retrieved |

Both snapshots are `partial`. The step prints no cause: its warning says that a scratch org lists components it does
not hand out, as the test org does, which is what makes a snapshot of the test org partial `[my reading]`. Every
component of the two codebases is in its snapshot, as the step counts them.

## 3. The cross-checks

|  | apex-recipes, run 69 | apex-recipes, run 70 | nebula-logger, run 69 | nebula-logger, run 70 |
| --- | --- | --- | --- | --- |
| Rows, requests | 467, 30 | 467, 30 | 3032, 56 | 3032, 56 |
| Reading | whole | whole | partial: 9 queries cut off | partial: 9 queries cut off |
| Rows of a type not analysed | 23 | 23 | 309 | 309 |
| Rows with an end the org did not list | 31 | 31 | 94 | 94 |
| Rows compared, pairs | 413, 413 | 413, 413 | 2629, 2628 | 2629, 2628 |
| The analysis has | 386 | 404 | 2600 | 2604 |
| As a reference to a part of the object | 8 | 8 | 10 | 10 |
| Not read (an expression of a page) | 0 | 0 | 3 | 3 |
| No metadata (`AggregateResult`) | 1 | 1 | 7 | 7 |
| Behind a relationship not followed | (none yet) | 0 | (none yet) | 4 |
| **Missed** | **18** | **0** | **8** | **0** |
| Pairs only the analysis has | 3 | 3 | 19 | 19 |
| Errors and warnings of the analysis | 14, 68 | 0, 64 | 6, 245 | 0, 247 |
| The step took | 234.7 s | 254.7 s | 296.1 s | 228.2 s |

The errors of run 69 are the pairs missed from classes (14 and 6), and 4 and 2 of its warnings those missed from
Lightning web components, which an answer reads in part. In run 70 those are gone, and the 4 pairs of nebula-logger
behind a relationship are 4 new warnings. The log prints only totals, and they agree with that: 68 − 4 = 64 and
245 − 2 + 4 = 247. Record 0183 can also add warnings of other kinds, such as `NAME_NOT_READ` for a name of a resource
that is not built like one, which could offset each other `[unverified]`.

## 4. What run 69 missed

Each of the 26 pairs is a reference the code of the codebase makes, as record 0183 shows form by form: none is wrong.

| Pairs | From, to | What became of them (record 0183) |
| --- | --- | --- |
| 14 | 7 classes of apex-recipes to 14 DataWeave resources, such as `ApexClass:basicdataweaveinapexrecipes -> DataWeaveResource:helloworld` | `new DataWeaveScriptResource.Name()` refers to the resource: found in run 70. |
| 5 | `LightningComponentBundle:formatteddocsviewer` and `formattedrecipedisplay` of apex-recipes to the static resources `documentation`, `highlight` and `markdownit`; `loggercodeviewer` of nebula-logger to `loggerresources` | An import of `@salesforce/resourceUrl/Name` refers to the resource: found. |
| 1 | `LightningComponentBundle:relatedlogentries -> ApexClass:logentryfieldsetpicklist` | The data source of a property in the file of metadata of the bundle refers to the class: found. |
| 2 | `ApexClass:loghandler` and `loghandler_tests -> SharingReason:log__c.loggedbyuser__c` | `Schema.Log__Share.RowCause.LoggedByUser__c` refers to the sharing reason: found. |
| 4 | `ApexClass:loggerenginedataselector` and `loggerenginedataselector_tests -> CustomObject:loginhistory`; `ApexClass:logentryhandler` and `logmanagementdataselector -> CustomObject:entitydefinition` | Counted in `notFollowed`: the code reaches the object through `AuthSession.LoginHistory` and `TriggerObjectOrEvent` of `FlowDefinitionView`, whose ends no file and no description names, and the analysis warns about the path. Each pair is a warning that an answer about the object counts. |

Record 0183 said that the pair of `LogEntryHandler` counts apart only where the org lists `FlowDefinitionView`. Run 70
counted it apart, which agrees with the scratch org listing it, but does not show it `[my reading]`: a pair counts
apart where its class leaves any relationship not followed, and the log does not say which.

## 5. What is not known

- **The reading of nebula-logger is not whole.** In both runs 9 of its queries were cut off: their answers left rows
  out, or may have, by the rules of record 0069. A pair those rows hold is not compared, and a pair the analysis
  lacks among them goes unseen. Which types and components that concerns, the step did not print. From the first run
  of `codebases` at a commit that holds this note, the step names the types whose rows were not all read, the
  components an answer for them alone left in doubt, by their keys where they are of the codebase, and the types whose
  rows of a component the org did not list may be missing. Until that run, pass mark (2) is met for nebula-logger
  only for the rows that were read.
- **The pairs only the analysis has** are the same 3 and 19 in both runs, and are no part of the pass mark. They were
  not read one by one here. At least those from `MetadataTriggerHandler` of apex-recipes and from `LoggerSObjectHandler`
  of nebula-logger are of `Type.forName` with a name that a record of custom metadata holds `[my reading]`, which the
  Dependency API is not known to report.
- **Run 70 at `ebfa0cf` holds the corrections of record 0183, and no other change since run 69.** The time each step
  took varies by 20 to 70 seconds between the runs, with the same chunks and requests; nothing here says why.
