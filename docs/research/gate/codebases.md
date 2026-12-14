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
| 71 | `codebases` | `cbb5105` | 13 Dec 2026 09:06 | The same as run 70, with every number of the cross-checks as there. The step now names what a partial reading may miss: of the types of the rows of nebula-logger that were read, only the classes were not read to their end. |
| 72 | `codebases` | `f25eb87` | 13 Dec 2026 11:03 | The same as run 71, with every number of the cross-checks as there. The step now says why each of the 9 queries of nebula-logger was counted (section 5). |
| 73 | `codebases` | `8069cc8` | 13 Dec 2026 13:08 | The same as run 72, but that the reading of nebula-logger is whole: the step counted 90 rows that a query gave although its condition left the type of their target out, of the types and in the numbers of the rows the 9 queries lacked in run 72, and record [0185](../../adr/0185-rows-the-org-filters-by-another-type-of-target.md) no longer holds the query that names their type against them (section 5). |
| 76 | `codebases` | `a7c3755` | 14 Dec 2026 06:56 | The first run with the model of the standard objects (records [0187](../../adr/0187-the-engine-ships-a-model-of-the-standard-objects.md) and [0188](../../adr/0188-what-the-standard-model-moves-is-read.md)): the cross-checks missed no pair of either, the 4 pairs of nebula-logger behind a relationship that was not followed are references to a part of the object, and the analyses have 44 and 90 warnings, where they had 64 and 247 (section 3). |

Each scratch org was created through the signup the Salesforce library makes for its own command line
(`PlatformCLI`), as record 0181 says, and was ready 15 to 27 seconds after the step logged in to the Dev Hub. It was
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

Runs 71 to 73 gave every number of this table as run 70 did, but the times and, in run 73, the reading of
nebula-logger, which is whole (section 5). The times of each step, from the log of each run:

| Run | apex-recipes: deploy, listing to the Dependency API, step | nebula-logger: deploy, listing to the Dependency API, step |
| --- | --- | --- |
| 69 | 29 s, 162.3 s, 234.7 s | 100 s, 140.0 s, 296.1 s |
| 70 | 37 s, 181.4 s, 254.7 s | 87 s, 105.6 s, 228.2 s |
| 71 | 31 s, 211.4 s, 289.5 s | 171 s, 160.5 s, 384.1 s |
| 72 | 38 s, 159.1 s, 238.8 s | 100 s, 572.1 s, 715.3 s |
| 73 | 152 s, 404.8 s, 593.4 s | 99 s, 111.7 s, 258.4 s |
| 76 | 33 s, 272.1 s, 359.0 s | 436 s, 152.5 s, 651.7 s |

The time from the listing of the org to the Dependency API holds the retrieves: of the chunks, of the four types that
give access, of the translations and the settings of the profiles, and of the active versions of flows
(`api/org-snapshot.ts`). The descriptions and the list of the objects come after it. The log does not say which
retrieve took the time. It was long for nebula-logger in run 72 and for apex-recipes in run 73, each time in 2 chunks,
as in the other runs. Between the two runs only record 0185 changed, which reads the answers of the Dependency API
after that time, so the time comes from the scratch org, from Salesforce or from the machine the run had, which
downloads and unpacks the retrieves, not from the codebase or the engine `[my reading]`.

The errors of run 69 are the pairs missed from classes (14 and 6), and 4 and 2 of its warnings those missed from
Lightning web components, which an answer reads in part. In run 70 those are gone, and the 4 pairs of nebula-logger
behind a relationship are 4 new warnings. The log prints only totals, and they agree with that: 68 − 4 = 64 and
245 − 2 + 4 = 247. Record 0183 can also add warnings of other kinds, such as `NAME_NOT_READ` for a name of a resource
that is not built like one, which could offset each other `[unverified]`.

Run 76, at `a7c3755`, is the first with the model of the standard objects. Between run 73 and it the engine gained
records 0186 to 0188, which add the model, and newer Salesforce libraries (pull request 254). Every number of the table
above is as in run 73, with the reading of nebula-logger whole, but the times and three numbers `[run 76]`: the
references to a part of the object of nebula-logger, the pairs counted apart behind a relationship that was not
followed, and the warnings. The 4 pairs of nebula-logger that run 73 counted apart, from classes to `EntityDefinition`
and `LoginHistory`, are now references to a part of the object Salesforce names, 14 where run 73 had 10, and none is
counted apart. The analyses have 44 and 90 warnings, where they had 64 and 247, and still no error. The log prints only
totals: that the model follows the relationships it holds where the warnings said that nothing did is `[my reading]`. So
with the model the cross-checks of the two codebases miss nothing more than before, as pass mark 7 of the plan asks of
the step `codebases`. The deploy of nebula-logger took 436 seconds, where it took 87 to 171 before, with the same
components and the same numbers. Salesforce made the deploy, and the log does not say why it took longer.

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

## 5. The reading of nebula-logger

In runs 69 to 72, 9 queries of nebula-logger were counted as cut off, by the rules of record 0069, so its reading was
`partial`. Run 71 printed what the reading keeps of it (record
[0179](../../adr/0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md)): the classes were the
only type of the rows read that was not read to its end, with 2,448 rows read, no component was in doubt alone, and no
type was unproven. Run 72 printed why, as record
[0184](../../adr/0184-a-reading-of-the-dependency-api-keeps-why-it-is-partial.md) keeps it. All 9 are queries for the
rows from the classes to one type of target, taken as whole, that another answer showed to lack rows:

| Type of target | Rows the query gave | Rows it lacks |
| --- | --- | --- |
| `ApexClass` | 342, said 342 | 8 |
| `ApexTrigger` | 0 | 6 |
| `CustomPermission` | 0 | 1 |
| `PermissionSet` | 0 | 2 |
| `Profile` | 0 | 14 |
| `Role` | 0 | 7 |
| `User` | 0 | 36 |
| `UserLicense` | 0 | 11 |
| `Queue` | 0 | 5 |

The rows lacking are rows from classes to objects of the setup that the classes use, and a query that names their
type does not give them `[my reading]`: record [0185](../../adr/0185-rows-the-org-filters-by-another-type-of-target.md)
has the counts that agree with it, and no longer holds such a query against a row that a query leaving the type out
gave.

Run 73, the first at a commit that holds record 0185, counted 90 such rows, of the same 9 types and in the same numbers
as the rows lacking above, and no answer showed that a row is missing: the reading of nebula-logger is `whole`, with
3,032 rows and 56 requests, as before. The step counts a row only where a query whose condition on the type of the
target leaves the row's type out gave it (record 0185, point 1). Run 73 had another scratch org than run 72, so that
these are the rows the queries lacked there is `[my reading]`, from the counts. apex-recipes has no such row, and its
reading was whole in every run.

With run 73, pass mark (2) is met for both codebases as the step measures it `[my reading]`: of every row the
Dependency API gives, each pair the analysis lacks is found or named by a reason of the cross-check (missed 0 in runs 70
to 73), and every component of each codebase the scratch org lists is in the snapshot (section 2). Section 6 says what
that measure leaves open. The maintainer decides at the close of the gate whether that is the mark.

## 6. What is not known

- **A whole reading is one in which no answer shows that a row is missing** (record
  [0069](../../adr/0069-an-answer-below-the-limit-can-be-cut-off.md)). A row that only an answer near the limit could
  give, and that no answer gave, would go unseen, as record 0185 says; nothing in runs 69 to 73 shows such a row. The
  rows of a type that is not analysed (23 and 309) and those with an end that is no component the org listed (31 and
  94) are counted with their reason, and not compared.
- **The rows to objects of the setup are not compared.** The 90 rows of section 5 are, as record 0185 reads it, among
  the 94 rows of nebula-logger with an end that is no component the org listed `[my reading]`, and no row with such an
  end is compared. The analysis reads the same objects in the code of the classes; whether its references can be held
  against these rows was not checked.
- **The pairs only the analysis has** are the same 3 and 19 in runs 69 to 73, and are no part of the pass mark. They
  were not read one by one here. At least those from `MetadataTriggerHandler` of apex-recipes and from
  `LoggerSObjectHandler` of nebula-logger are of `Type.forName` with a name that a record of custom metadata holds
  `[my reading]`, which the Dependency API is not known to report.
- **Run 70 at `ebfa0cf` holds the corrections of record 0183, and no other change since run 69.** Run 71 at `cbb5105`
  holds this note and the lines of the step, and no change of the engine. Run 72 at `f25eb87` holds record 0184, which
  keeps why a query was counted and changes no answer. Run 73 at `8069cc8` holds record 0185, which changes how the
  reading is judged and no answer. Run 76 at `a7c3755` holds records 0186 to 0188, the model of the standard objects,
  and newer Salesforce libraries. The time each step took varies by up to 359 seconds between the runs for
  apex-recipes and 487 for nebula-logger, each time in 2 chunks and with the same numbers of requests, and the deploys
  by 123 and 349 seconds (section 3); nothing here says why.
