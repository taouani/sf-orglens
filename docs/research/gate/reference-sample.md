# reference-sample

The sample of the second half of the correctness gate, read by hand, and the search for missed names over NPSP and EDA,
recorded on 12 December 2026 for work package 4 of the [plan of the correctness gate](../../plans/correctness-gate.md)
and pass mark (3): "of the sample, no reference is wrong, and every miss is published with its cause". Decision records
[0035](../../adr/0035-gate-where-salesforce-confirms-nothing.md) and
[0148](../../adr/0148-the-second-half-is-a-sample-read-by-two-readers.md) set the kinds, the size and the readers.
Claims are marked `[run]` where a command gave them, `[read]` where the author read the source, and `[my reading]` or
`[unverified]` where neither says it alone.

## In short

- **No reference of the sample is wrong.** 300 references of the seven kinds, drawn with a fixed seed from the 29,272
  that the analysis reports for the eight codebases of `fixtures/corpora.toml`, without those that records 0257 and 0259
  added, were read one by one against the source: 300 are right, 190 of them at `confirmed`, 107 at `probable` and 3 at
  `possible` `[read]`. Three of the sample as it was before record 0259 were less precise than they could be, and are not
  reported any more: the analysis names the fields in their place (section "Record 0259").
- **Two kinds are rare in the codebases, and the sample holds all of them.** The eight codebases hold one reference from
  a validation rule that is not active and 11 from lookup filters `[run]`. The other five kinds have 64 or 65 references
  each in the sample.
- **The search for missed names finds nothing new.** At the version of the gate, no place that the search covered at the
  close of Phase 4 is uncovered, and 5 more places of NPSP are covered, by the lists of texts of record 0180 `[run]`. The
  one cause of a miss without a trace stays as Phase 4 counted it: 31 names of fields, 19 in NPSP and 12 in EDA, that a
  describe helper takes out of a map of fields its class keeps. An answer about such a field does not hold the member
  that calls the helper, and does not say that it may miss it.
- **30 references are for the second reader**, the maintainer or a colleague, drawn from the 300 with another seed and
  listed below with a link to the line at the pinned commit. Nobody has read them yet.
- **With the model of the standard objects (records 0187 and 0188), 38 of the 300 go from `probable` to `confirmed`**,
  all standard fields of standard objects read or named in Apex, and nothing else of the sample moves `[run]`. The draw
  stays as it was made, without the model. Of the 30 for the second reader, numbers 4, 18, 149, 151 and 250 move, and the
  table gives the tier of each with the model. Section "With the model of the standard objects" lists them.
- **Record 0209 moved one reference of the sample**, a reference of Apex, for one of a Visualforce page that starts an
  Aura application. Both are right, and the 30 for the second reader stay the same references, 9 of them one number
  lower (section "Record 0209") `[run]`.
- **Record 0219 moved two references of the sample**, both names in texts, for two names in texts that a loop through a
  set of texts gives. All four are right. One of the 30 for the second reader went out and another of the sample came
  in, and 6 of the 30 have a lower number (section "Record 0219") `[run]`.
- **Record 0228 moved one reference of the sample**, a read of a standard field in Apex, for one of a page layout that
  shows a standard field. Both are right. The 30 for the second reader stay the same references, 6 of them one number
  lower (section "Record 0228") `[run]`.
- **Record 0234 moved nothing in the sample**: the 21 references it adds come after the last one that their kind took
  (section "Record 0234") `[run]`.
- **Record 0235 moved one reference of the sample**, a standard field that a text names, for another of that kind. Both
  are right. The 30 for the second reader stay the same references, 18 of them one number lower (section "Record
  0235") `[run]`.
- **Record 0259 moved four references of the sample**: three `possible` references to an object, whose fields the
  analysis names now, and one of a permission set went out, and four names in texts came in. All eight are right. One of
  the 30 for the second reader went out and another of the sample came in, and 12 of the 30 have another number (section
  "Record 0259") `[run]`.
- **The check of the sample of Phase 3 had fallen behind.** Record 0180 added 13 references that its draw did not hold,
  and its test failed where the codebases are downloaded, which CI does not do. They are listed in the test now, each
  read and right, and the test passes again, as do the counts of NPSP in the test of the codebases, which they moved
  too `[run]`.

## Conditions

- The eight codebases of `fixtures/corpora.toml`, each at its pinned commit. The file of the sample names the commits in
  its head.
- The folders: the package folders the manifest names. Each codebase is analysed in one process with `analyseSource`
  and every reader, as `apex-proof.ts` of Phase 3 analyses it. The folders outside the package that the listing of
  Phase 2 reads for flows (`FLOW_FOLDERS`: the recipes, the extra tests and a plugin of Nebula Logger, and a folder of
  settings of PMM) are left out, with their flows and their classes: Phase 3 took the references of those flows that
  only the reader of Apex makes, and this sample takes none of them. How many references of the seven kinds they hold
  was not counted. Record 0148 says that the sample is drawn from the snapshots of the codebases; it is drawn from the analysis a
  snapshot of those folders runs, without writing it to a workspace. That the two give the same references is
  `[unverified]`: no snapshot of a codebase was taken for this note.
- The code of the pull request that holds this note, on `main` at `9d0692c` (record 0180).
- `pnpm run corpora:gate` (`packages/engine/test/corpora/gate-sample.ts`) holds the commands this note rests on:
  `counts`, `draw`, `show` and `second`. `pnpm run corpora:proof missed` holds the search.
  `extraction-corpora-gate-sample.test.ts` holds the sample against the analysis when the codebases were downloaded.
- Nothing of the codebases is in this repository. The file of the sample holds, for each reference, the codebase, the
  path, the line and the column, the keys of its two ends, its kind, tier, resolution, reader, way and kinds of the gate,
  and the verdict. The listings that the commands print hold the source and are not kept.

## The seven kinds

A reference is of a kind as `kindsOf` of `gate-sample.ts` says, and can be of several:

| Kind | A reference of it | Record |
| --- | --- | --- |
| `standard-field` | to a field whose name has no suffix of a custom name, such as `Name` or `AccountId` | 0035 |
| `name-in-text` | with the way `text`: a name the analysis read in a text | 0035 |
| `lookup` | with the way `lookup`: from a lookup or master-detail field to the object it leads to | 0035 |
| `roll-up-summary` | from a roll-up summary field: to the field it sums, its foreign key and the fields of its filter | 0035 |
| `inactive-rule` | from a validation rule that is not active | 0035 leaves it out |
| `lookup-filter` | with the way `filter`, from a field that is no roll-up summary: a field of its lookup filter | 0035 leaves it out |
| `field-token` | with the way `token`, to a field: a token of a field in Apex | 0035 leaves it out |

Records 0035 and 0148 name a field reached through a token kept in another class. The kind `field-token` takes every token
of a field in Apex, which holds those: of the 65 of the sample, 15 stand in a variable or a property that keeps the token
and 50 in a method `[run]`.

`[run]` `pnpm run corpora:gate counts`. The references of each kind, by codebase:

| Kind | Apex Recipes | Nebula Logger | NPSP | PMM | V4S | Outbound Funds | Coral Cloud | EDA | All |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `standard-field` | 805 | 1,393 | 14,815 | 862 | 1,631 | 213 | 222 | 5,699 | 25,640 |
| `name-in-text` | 54 | 105 | 2,090 | 62 | 199 | 4 | 9 | 662 | 3,185 |
| `lookup` | 8 | 17 | 77 | 26 | 10 | 15 | 6 | 69 | 228 |
| `roll-up-summary` | 0 | 23 | 6 | 0 | 29 | 9 | 7 | 0 | 74 |
| `inactive-rule` | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| `lookup-filter` | 0 | 0 | 5 | 4 | 2 | 0 | 0 | 0 | 11 |
| `field-token` | 5 | 249 | 1,243 | 291 | 29 | 40 | 1 | 27 | 1,885 |
| Of any kind | 837 | 1,740 | 17,004 | 1,169 | 1,848 | 265 | 243 | 6,166 | 29,272 |

One of the 29,272 stands twice at its place with the same target and is drawn once. The one inactive rule is
`Plugins_are_not_supported` of the custom metadata type `LoggerPlugin__mdt` of Nebula Logger.

## The draw

`[run]` `pnpm run corpora:gate draw <file>`. Each reference gets a rank, the SHA-256 of the seed 4 and the reference (its
codebase, place, two ends, kind, type of target, tier, reader and way). Then, until the sample holds 300, the kind that
holds the fewest references of the sample, and of those the one with the fewest references in the codebases, takes the
first reference in the order of the ranks that is of it and not yet taken. A reference counts for every kind it is of.
The sample is in [reference-sample.tsv](reference-sample.tsv), in the order of its references.

The ranks are a hash so that the sample stays when the analysis changes: a reference that later work adds or drops moves
no other in the order. The sample changes only where such a reference ranks before the last one a kind it is of took:
then it comes in or goes out, and since the take is balanced over the kinds, the last reference that each of its kinds
took, and the 300th, can change with it. Taking out one reference of the sample as a trial moved two out and two in. The
sample of Phase 3 was drawn with a shuffle, which reorders every reference after one that is added, so its test lists
each reference added since its draw.

The sample was first drawn with a shuffle as in Phase 3, and its 300 references were read, all right. It was drawn again
with the ranks before this note: 90 references are in both draws, and their verdicts were taken over, and the 210 others
were read. The file of the first draw is not kept; commit `47f5b37` of the pull request holds the second draw with the 90
verdicts taken over and 210 empty `[run]`.

| Kind | `confirmed` | `probable` | `possible` | In the sample | In the codebases |
| --- | ---: | ---: | ---: | ---: | ---: |
| `standard-field` | 3 | 61 | 0 | 64 | 25,640 |
| `name-in-text` | 0 | 62 | 3 | 65 | 3,185 |
| `lookup` | 65 | 0 | 0 | 65 | 228 |
| `roll-up-summary` | 65 | 0 | 0 | 65 | 74 |
| `inactive-rule` | 1 | 0 | 0 | 1 | 1 |
| `lookup-filter` | 11 | 0 | 0 | 11 | 11 |
| `field-token` | 46 | 19 | 0 | 65 | 1,885 |
| References | 190 | 107 | 3 | 300 | 29,272 |

36 references are of two kinds: 18 standard fields in a text, 17 tokens of a standard field and one standard field of a
lookup filter. By codebase: NPSP 128, EDA 42, V4S 40, Nebula Logger 39, PMM 23, Outbound Funds 14, Coral Cloud 9 and
Apex Recipes 5. By reader: 149 of Apex, 144 of XML, 6 of JavaScript and 1 of markup. By resolution: 183 `resolved`, 113
`external` (a name of Salesforce or of a package that no file defines) and 4 `unresolved`. By way: 65 `lookup`, 65
`token`, 65 `text`, 50 `summary`, 26 `filter`, 15 `field`, 11 `soql`, 1 `permission`, 1 `display-field` and 1
`listed-field`.

## How it was read

`pnpm run corpora:gate show <file> [first] [last]` prints each reference with its attributes, the line where the member
it stands in is declared, the lines of source around its place with a mark under its column, and the file that defines
its target, or that no file of the codebase does. Each of the 300 was read. Where the lines shown did not settle it, the
file was opened: the object of a query that a method builds and gives back, what a method does with the text it is
handed (`put` or `get` of a record), the fields of a field set of V4S, the controller of an Aura component, the type of
a variable, and whether a custom object exists in the codebase. A verdict is `right` where the source does what the
reference says, at that place, to that target, and the tier is one the decision records give it, as in Phase 3.

## The verdicts

**All 300 are right** `[read]`. Three that the sample held before record 0259, right as well, were less precise than they
could be: each was a `possible` reference to an object where the code names a field through `String.valueOf` of its
token or `replace` of a text. The analysis names those fields now (section "Record 0259").

The review of the pull request found one of the three, which the author had read as right without a note, so other such
references may stand among the 300 `[my reading]`. The file notes seven others: number 109 is at the call that gives the
start of a name whose rest is a field of a custom setting (record 0091); numbers 115, 116, 173 and 174 are of
`PerfLog__c`, which no file of NPSP defines, so they are `unresolved`, and the tests run their query only where the
object exists; number 255 is a field of a lookup filter that is not active, which its file names all the same; number
266 is a property that the text of a query binds.

What the sample says and does not say:

- With 107 references at `probable` and 3 at `possible`, a share of 0 wrong rests on few references. A kind that is rare
  in the codebases is over-represented on purpose, so the sample does not say how the 29,272 divide.
- The draw gives a share to each kind, not to a reader or a way. 61 of the 64 standard fields are of Apex at `probable`.
  The sample holds no reference of a formula (65 standard fields in the codebases) or of a flow (15), one of the 842 of
  a page layout, one of the 27 of markup and 5 of JavaScript.
- A reference the analysis does not report cannot be drawn: the search below is for those.

## The second reader

`[run]` `pnpm run corpora:gate second docs/research/gate/reference-sample.tsv`: the 30 references of the 300 with the
first ranks with the seed 5. Each link opens the file at the line, at the commit the manifest pins. The column says where
on the line the name starts, counted from 1. A reference is right where the code or the file does there what the
reference says: a member `reads` or `writes` the field or the object, or `references` it (a token or a lookup), and the
tier is one the decision records give it. In Apex, a name in a text, or a field or an object that no file of the codebase
defines, is `probable` (records 0087 and 0090), and a part of a text that is not known `possible`. In a file of metadata,
a name that the file writes in its place is `confirmed`, also where no file of the codebase defines it (record 0041), as
the lookups to `Opportunity` and `Case` below are. Where the two readers differ, this note gives both readings, and the
verdict is decided with the maintainer (record 0148).

Of the 30, 16 are of XML and 14 of Apex; 20 are `confirmed` and 10 `probable`. By kind: 10 roll-up summaries, 7 standard fields, 7 tokens of fields, 6 lookups and 4
names in texts, and none of a rule that is not active or of a lookup filter, which the seed did not draw.

| n | Where | From | Says | To | Tier | Way | Kinds | With the model |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | apex-recipes, [InvocableMethodRecipes_Tests.cls:61:42](https://github.com/trailheadapps/apex-recipes/blob/5d31e01c2b09b0c07e520e96706b562c7425a936/force-app/tests/Invocable%20Recipes/InvocableMethodRecipes_Tests.cls#L61) | `ApexClass:invocablemethodrecipes_tests#method:endtoendinvocablemethodtesttaskpositive()` | writes | `CustomField:task.subject` | probable | field | standard-field | confirmed |
| 18 | eda, [ACCT_AdministrativeNameRefresh_BATCH.cls:79:61](https://github.com/SalesforceFoundation/EDA/blob/b311845eb082fc6b8fafdbcebdbe03cc570df3a6/force-app/main/default/classes/ACCT_AdministrativeNameRefresh_BATCH.cls#L79) | `ApexClass:acct_administrativenamerefresh_batch#method:finish(database.batchablecontext)` | reads | `CustomField:asyncapexjob.completeddate` | probable | soql | standard-field | confirmed |
| 25 | eda, [ADDR_Contact_TDTM.cls:459:33](https://github.com/SalesforceFoundation/EDA/blob/b311845eb082fc6b8fafdbcebdbe03cc570df3a6/force-app/main/default/classes/ADDR_Contact_TDTM.cls#L459) | `ApexClass:addr_contact_tdtm#method:propagateaddrinfodelete(list<contact>,dmlwrapper)` | reads | `CustomField:contact.current_address__c` | probable | text | name-in-text | probable |
| 30 | eda, [CCON_Faculty_TDTM.cls:170:37](https://github.com/SalesforceFoundation/EDA/blob/b311845eb082fc6b8fafdbcebdbe03cc570df3a6/force-app/main/default/classes/CCON_Faculty_TDTM.cls#L170) | `ApexClass:ccon_faculty_tdtm#method:run(list<sobject>,list<sobject>,tdtm_runnable.action,schema.describesobjectresult)` | reads | `CustomField:course_enrollment__c.recordtypeid` | probable | text | standard-field, name-in-text | probable |
| 45 | eda, [Course_Offering__c.field-meta.xml:9:18](https://github.com/SalesforceFoundation/EDA/blob/b311845eb082fc6b8fafdbcebdbe03cc570df3a6/force-app/main/default/objects/Course_Offering_Schedule__c/fields/Course_Offering__c.field-meta.xml#L9) | `CustomField:course_offering_schedule__c.course_offering__c` | references | `CustomObject:course_offering__c` | confirmed | lookup | lookup | confirmed |
| 49 | eda, [Plan_Requirement__c.field-meta.xml:9:18](https://github.com/SalesforceFoundation/EDA/blob/b311845eb082fc6b8fafdbcebdbe03cc570df3a6/force-app/main/default/objects/Plan_Requirement__c/fields/Plan_Requirement__c.field-meta.xml#L9) | `CustomField:plan_requirement__c.plan_requirement__c` | references | `CustomObject:plan_requirement__c` | confirmed | lookup | lookup | confirmed |
| 54 | eda, [Test__c.field-meta.xml:9:18](https://github.com/SalesforceFoundation/EDA/blob/b311845eb082fc6b8fafdbcebdbe03cc570df3a6/force-app/main/default/objects/Test_Score__c/fields/Test__c.field-meta.xml#L9) | `CustomField:test_score__c.test__c` | references | `CustomObject:test__c` | confirmed | lookup | lookup | confirmed |
| 58 | nebula-logger, [TargetSObjectType__c.field-meta.xml:7:18](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/main/configuration/objects/LoggerFieldMapping__mdt/fields/TargetSObjectType__c.field-meta.xml#L7) | `CustomField:loggerfieldmapping__mdt.targetsobjecttype__c` | references | `CustomObject:entitydefinition` | confirmed | lookup | lookup | confirmed |
| 69 | nebula-logger, [StartTime__c.field-meta.xml:9:36](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/main/log-management/objects/Log__c/fields/StartTime__c.field-meta.xml#L9) | `CustomField:log__c.starttime__c` | references | `CustomField:logentry__c.log__c` | confirmed | summary | roll-up-summary | confirmed |
| 71 | nebula-logger, [TotalDEBUGLogEntries__c.field-meta.xml:15:36](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/main/log-management/objects/Log__c/fields/TotalDEBUGLogEntries__c.field-meta.xml#L15) | `CustomField:log__c.totaldebuglogentries__c` | references | `CustomField:logentry__c.log__c` | confirmed | summary | roll-up-summary | confirmed |
| 73 | nebula-logger, [TotalERRORLogEntries__c.field-meta.xml:15:36](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/main/log-management/objects/Log__c/fields/TotalERRORLogEntries__c.field-meta.xml#L15) | `CustomField:log__c.totalerrorlogentries__c` | references | `CustomField:logentry__c.log__c` | confirmed | summary | roll-up-summary | confirmed |
| 80 | nebula-logger, [TotalINFOLogEntries__c.field-meta.xml:15:36](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/main/log-management/objects/Log__c/fields/TotalINFOLogEntries__c.field-meta.xml#L15) | `CustomField:log__c.totalinfologentries__c` | references | `CustomField:logentry__c.log__c` | confirmed | summary | roll-up-summary | confirmed |
| 82 | nebula-logger, [TotalLimitsCpuTimeUsed__c.field-meta.xml:9:36](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/main/log-management/objects/Log__c/fields/TotalLimitsCpuTimeUsed__c.field-meta.xml#L9) | `CustomField:log__c.totallimitscputimeused__c` | references | `CustomField:logentry__c.log__c` | confirmed | summary | roll-up-summary | confirmed |
| 92 | nebula-logger, [LogEntryEventBuilder_Tests.cls:2455:77](https://github.com/jongpie/NebulaLogger/blob/b792ac8d8b4eb31b14a164a24951c3cb4125a616/nebula-logger/core/tests/logger-engine/classes/LogEntryEventBuilder_Tests.cls#L2455) | `ApexClass:logentryeventbuilder_tests#method:it_should_truncate_rest_response_body_field_when_string_is_too_long()` | references | `CustomField:logentryevent__e.restresponsebody__c` | confirmed | token | field-token | confirmed |
| 120 | npsp, [BGE_DataImportBatchEntry_CTRL.cls:213:34](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/classes/BGE_DataImportBatchEntry_CTRL.cls#L213) | `ApexClass:bge_dataimportbatchentry_ctrl#method:getopportunitieswithopppayments(id)` | reads | `CustomField:opportunity.primary_contact__c` | probable | text | name-in-text | probable |
| 124 | npsp, [BGE_DataImportBatchEntry_CTRL_TEST.cls:523:31](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/classes/BGE_DataImportBatchEntry_CTRL_TEST.cls#L523) | `ApexClass:bge_dataimportbatchentry_ctrl_test#method:givenactivefieldisunmappedwhenloadedthencolumnnotincludedonbgeform(bge_dataimportbatchentry_ctrl_test.bdifieldmappingmock)` | references | `CustomField:dataimport__c.payment_check_reference_number__c` | confirmed | token | field-token | confirmed |
| 137 | npsp, [DeceasedBatch.cls:45:53](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/classes/DeceasedBatch.cls#L45) | `ApexClass:deceasedbatch#method:start(database.batchablecontext)` | reads | `CustomField:account.all_members_deceased__c` | probable | text | name-in-text | probable |
| 149 | npsp, [MTCH_FindGifts_CTRL.cls:485:51](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/classes/MTCH_FindGifts_CTRL.cls#L485) | `ApexClass:mtch_findgifts_ctrl#method:getcurrentuserhasaccess()` | references | `CustomField:opportunitycontactrole.isprimary` | probable | token | standard-field, field-token | confirmed |
| 151 | npsp, [PMT_PaymentCreator_TEST.cls:1125:13](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/classes/PMT_PaymentCreator_TEST.cls#L1125) | `ApexClass:pmt_paymentcreator_test#method:testopportunityautoclosingwithoutmulticurrency()` | writes | `CustomField:opportunity.name` | probable | field | standard-field | confirmed |
| 157 | npsp, [RD2_ChangeLogService.cls:171:47](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/classes/RD2_ChangeLogService.cls#L171) | `ApexClass:rd2_changelogservice#inner:changelogcomparer/var:rd2changelogfields` | references | `CustomField:recurringdonationchangelog__c.previousinstallmentperiod__c` | confirmed | token | field-token | confirmed |
| 178 | npsp, [Opportunity__c.field-meta.xml:8:18](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/objects/Account_Soft_Credit__c/fields/Opportunity__c.field-meta.xml#L8) | `CustomField:account_soft_credit__c.opportunity__c` | references | `CustomObject:opportunity` | confirmed | lookup | lookup | confirmed |
| 200 | npsp, [Case__c.field-meta.xml:7:18](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/objects/Engagement_Plan__c/fields/Case__c.field-meta.xml#L7) | `CustomField:engagement_plan__c.case__c` | references | `CustomObject:case` | confirmed | lookup | lookup | confirmed |
| 205 | npsp, [Next_Grant_Deadline_Due_Date__c.field-meta.xml:15:34](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/objects/Opportunity/fields/Next_Grant_Deadline_Due_Date__c.field-meta.xml#L15) | `CustomField:opportunity.next_grant_deadline_due_date__c` | reads | `CustomField:grant_deadline__c.grant_deliverable_close_date__c` | confirmed | filter | roll-up-summary | confirmed |
| 206 | npsp, [Next_Grant_Deadline_Due_Date__c.field-meta.xml:8:40](https://github.com/SalesforceFoundation/NPSP/blob/f5072b44781e7f31cb396c6919cfa7d0ead0ec6a/force-app/main/default/objects/Opportunity/fields/Next_Grant_Deadline_Due_Date__c.field-meta.xml#L8) | `CustomField:opportunity.next_grant_deadline_due_date__c` | reads | `CustomField:grant_deadline__c.grant_deadline_due_date__c` | confirmed | summary | roll-up-summary | confirmed |
| 225 | outbound-funds, [DatabaseService_TEST.cls:131:52](https://github.com/SalesforceFoundation/OutboundFundsModule/blob/8acc96b477ee6978c90123b96408737068946b35/force-app/main/default/classes/services/tests/DatabaseService_TEST.cls#L131) | `ApexClass:databaseservice_test#method:testinsertrecordsenforcefls_missingfieldlevelpermission()` | references | `CustomField:account.accountnumber` | probable | token | standard-field, field-token | probable |
| 229 | outbound-funds, [Total_Cancelled__c.field-meta.xml:6:38](https://github.com/SalesforceFoundation/OutboundFundsModule/blob/8acc96b477ee6978c90123b96408737068946b35/force-app/main/default/objects/Funding_Request__c/fields/Total_Cancelled__c.field-meta.xml#L6) | `CustomField:funding_request__c.total_cancelled__c` | reads | `CustomField:disbursement__c.amount__c` | confirmed | summary | roll-up-summary | confirmed |
| 246 | pmm, [ServiceDeliveryRollupsService.cls:11:40](https://github.com/SalesforceFoundation/PMM/blob/4c5f3c79b930485f1fafb65b5acd6e1becf8a071/force-app/main/default/classes/ServiceDeliveryRollupsService.cls#L11) | `ApexClass:servicedeliveryrollupsservice#var:num_absent_field_by_sobject_type` | references | `CustomField:contact.numabsentservicedeliveries__c` | confirmed | token | field-token | confirmed |
| 250 | pmm, [ServiceScheduleModel.cls:102:28](https://github.com/SalesforceFoundation/PMM/blob/4c5f3c79b930485f1fafb65b5acd6e1becf8a071/force-app/main/default/classes/ServiceScheduleModel.cls#L102) | `ApexClass:serviceschedulemodel#var:contactfields` | references | `CustomField:contact.email` | probable | token | standard-field, field-token | confirmed |
| 280 | volunteers-for-salesforce, [Contact.object:1888:45](https://github.com/SalesforceFoundation/Volunteers-for-Salesforce/blob/332a6756de3654d8f1f669230a193acfe3a4ad59/src/objects/Contact.object#L1888) | `CustomField:contact.first_volunteer_date__c` | reads | `CustomField:volunteer_hours__c.start_date__c` | confirmed | summary | roll-up-summary | confirmed |
| 281 | volunteers-for-salesforce, [Contact.object:1890:39](https://github.com/SalesforceFoundation/Volunteers-for-Salesforce/blob/332a6756de3654d8f1f669230a193acfe3a4ad59/src/objects/Contact.object#L1890) | `CustomField:contact.first_volunteer_date__c` | reads | `CustomField:volunteer_hours__c.status__c` | confirmed | filter | roll-up-summary | confirmed |

## The search for missed names

`[run]` `pnpm run corpora:proof missed npsp eda --all`, as in Phase 3
([public-codebases.md](../phase-3/public-codebases.md#the-search-for-missed-names)) and Phase 4
([describe-helpers.md](../phase-4/describe-helpers.md)), at the version of the gate and at the commit of the close of
Phase 4 (`e42d44c`). The search takes every word of the classes and triggers that ends like a custom name and stands
outside a comment, and counts a place as covered where a reference of Apex starts at it, where a warning stands at it,
or where a warning of its line names the word among the names it did not follow. Each place that is not covered is
sorted into a reason by the text of its line.

| | NPSP | EDA |
| --- | ---: | ---: |
| Words with a custom ending | 39,304 | 17,673 |
| of them in quotes | 3,391 | 507 |
| Not covered, at the close of Phase 4 | 2,705 | 404 |
| Not covered, at the gate | 2,700 | 404 |
| of them in a class the analysis marks as a test | 1,167 | 322 |
| Covered at the close of Phase 4 and not at the gate | 0 | 0 |

`[run]` The listings of both versions were compared place by place. The 5 places of NPSP covered now are the names of
fields in the set of texts that `EP_Task_UTIL.initializeMaps` declares, fills in with `addAll` and joins into a query of
`Engagement_Plan_Template__c`, which record 0180 follows.

**Outside quotes**, by reason:

| Reason | NPSP | of them in tests | EDA | of them in tests |
| --- | ---: | ---: | ---: | ---: |
| A field after an index of a child relationship of no known object | 21 | 4 | 0 | 0 |
| A field of a subquery through a child relationship of no known object | 17 | 17 | 0 | 0 |
| The object before a child relationship in a subquery | 0 | 0 | 30 | 19 |
| A class literal of a token | 2 | 0 | 0 | 0 |

**In quotes**, by reason:

| Reason | NPSP | of them in tests | EDA | of them in tests |
| --- | ---: | ---: | ---: | ---: |
| A key or an element of a collection | 1,548 | 509 | 49 | 45 |
| Handed to a method that adds the prefix of the package | 321 | 178 | 77 | 74 |
| The value of a field of a record | 181 | 157 | 61 | 22 |
| A part of a query or a list of fields | 154 | 22 | 35 | 19 |
| A sentence | 94 | 94 | 57 | 57 |
| An argument of a call that the analysis does not read as a name | 80 | 54 | 1 | 1 |
| Kept in a variable | 69 | 22 | 17 | 17 |
| A value an assertion expects | 56 | 56 | 22 | 22 |
| A part of a query or a list of fields, near a path of a text that was not followed | 44 | 6 | 6 | 0 |
| A merge field of a format | 39 | 28 | 0 | 0 |
| Compared with a value | 36 | 14 | 0 | 0 |
| The end of a text whose start is not known | 32 | 4 | 49 | 46 |
| A value of a choice | 4 | 2 | 0 | 0 |
| Given back by a method | 2 | 0 | 0 | 0 |
| All | 2,660 | 1,146 | 374 | 303 |

What the reasons are was read in Phase 3, 15 places of each, and in Phase 4 for the places on a line that calls a
describe helper. The places not covered at the gate are among those of Phase 4, and those of Phase 4 among those of
Phase 3, so their readings hold, and no new sample of a reason was read for this note `[my reading]`. In short: most are
texts that hold a name as data (keys of maps, messages, values to compare), and the rest are names the code uses in ways
record 0090 does not follow, where the analysis reports the object or warns where the code at last reads or writes by
the name.

**The misses without a trace.** `[run]` 31 places not covered stand on a line that calls `UTIL_Describe` of NPSP or EDA,
and each is the name of a field, the second argument of a helper, as in Phase 4:

| Helper method | NPSP | EDA |
| --- | ---: | ---: |
| `getFieldLabel` | 16 | |
| `getFieldLabelSafe` | 1 | |
| `getDefaultSelectOption` | 1 | |
| `getLightningSelectOptions` | 1 | |
| `getFieldDescribe` | | 7 |
| `getpicklistEntriesLabelToAPIMap` | | 4 |
| `getPicklistEntriesApiToLabelMap` | | 1 |

The helpers take such a field out of maps of fields that their class keeps and fills from the describe of an object.
The object of the same call gets the warning of record 0112, since the helper takes it out of the map `gd`, and the
warning names the object and not the field. So an answer about such a field does not hold the member that calls the
helper, and does not say that it may miss it. These are the misses of the kinds of record 0035 that this note publishes,
with that cause. The gate counts them and does not correct them: a rule for maps of fields that a class fills from a
describe is not in the plan, and record 0112 leaves it to the maintainer. The count is a lower bound: a name can reach a
helper in a way no line shows, through a constant, a variable or another method.

## With the model of the standard objects

Since 13 December 2026 a repository is analysed with the model of the standard objects that the engine ships (record
0187). The sample was drawn without it. The model adds references, which can rank before one of the sample, and moves
tiers, which the rank hashes, so the sample is not drawn again: `extraction-corpora-gate-sample.test.ts` holds the draw
against the analysis without the model, and what the analysis reports against the analysis with it, each reference by
its place, its ends, its kind, reader and way, with its resolution, its kinds and the tier the model gives it (record
0188). The file of the sample keeps the tier each was drawn with, and the commands of `pnpm run corpora:gate` analyse
without the model, as the sample was drawn, so that they print what this note records.

`[run]` With the model, 38 references go from `probable` to `confirmed`, all of the kind `standard-field`, 15 of them
tokens of fields: numbers 4, 18, 20, 27, 28, 31, 32, 34, 61, 89, 96, 111, 122, 127, 130, 139, 149, 151, 154, 160, 163,
168, 171, 175, 176, 214 to 216, 222, 223, 238 to 241, 250, 261, 268 and 269. Nothing else of the sample moves, and
each stays right: a field the model holds keeps the tier of its syntax, as a field a file defines does `[read]`. Of the
30 for the second reader, 4 (`Task.Subject`), 18 (`AsyncApexJob.CompletedDate`), 149 (a token of
`OpportunityContactRole.IsPrimary`), 151 (`Opportunity.Name`) and 250 (a token of `Contact.Email`) move.

The plan expected 41 of the 61 references of Apex of the kind `standard-field` at `probable` to move, those on standard
objects outside texts, and 6 of the 7 of that kind among the 30. 39 and 5 did. One of the 39 went out of the sample
with record 0228, so 38 of the 60 such references that the sample holds now move. Number 225, a token of
`Account.AccountNumber`, stays `probable`, as the model lacks the field, and number 272, a token of
`Campaign.RecordTypeId`, as a campaign has no record type in a fresh org. Number 30, `RecordTypeId` of an object of the
codebase named in a text, stays `probable`, as the plan said. [model-moves.md](model-moves.md) has what the model moves
in the codebases, and the fields it lacks.

## Record 0209

Record 0209 reads the calls of Lightning Out of Visualforce, and adds 25 references with the way `text` to NPSP and EDA,
all of the kind `name-in-text`: the codebases held 28,284 references of the seven kinds then, 3,039 of them names in
texts, where they held 28,259 and 3,014 `[run]`. One of the 25 ranks before the last reference that its kind took, so it
came into the sample and that one went out, as the draw says a reference that later work adds can do.
`pnpm run corpora:gate draw` gave the sample of the file then, and `extraction-corpora-gate-sample.test.ts` held it
`[run]`.

- **In came number 213**, NPSP, `STG_PanelRD2StatusMapping.page:36:42`, a reference of the page to the Aura application
  `RD2_EnablementApp`, `probable`. The page calls `$Lightning.use(namespace + ":RD2_EnablementApp", ...)`, where
  `namespace` is the namespace its controller gives, or `c`, and the codebase defines the application: it is right
  `[read]`.
- **Out went the earlier number 139**, NPSP, `CallableDispatchService_ERR_TEST.cls:218:53`, a type of a test that a text
  names, which was right.
- **The numbers 140 to 213 of the earlier file became 139 to 212.** Nothing else of the sample moved. The 30 for the
  second reader stayed the same references, and 9 of them got a number one lower. Records 0219, 0228 and 0235 moved
  numbers again: the tables and lists of this note give the numbers of now.

## Record 0219

Record 0219 reads at each call a list of texts that a method only reads, and gives the variable of a loop through a list
that is followed each item. It adds 153 references with the way `text` and takes 15 away, in Apex Recipes, NPSP and V4S,
all of the kind `name-in-text`, and 42 of the added ones also of the kind `standard-field`. The 15 are `possible`
references to an object in a method, 14 of them reads, whose calls now name the fields. The codebases hold 28,422
references of the seven kinds now, 3,177 of them names in texts `[run]`. Two of them rank before the last reference that
the kind `name-in-text` took, so they came into the sample and the last two of that kind went out. `pnpm run
corpora:gate draw` gives the sample of the file now, and `extraction-corpora-gate-sample.test.ts` holds it `[run]`.

- **In came number 144**, NPSP, `HH_Container_LCTRL.cls:813:63`, a read of `Address__c.MailingPostalCode__c`,
  `probable`. The method declares a set of names of fields with this one among them, goes through it in a loop that
  adds each to the text of a query, and ends the query with `from Address__c`: it is right `[read]`.
- **In came number 164**, NPSP, `RD_AddDonationsBTN_CTRL.cls:80:49`, a read of
  `npe03__Recurring_Donation__c.npe03__Donor_Name__c`, `probable`, `external`. The member runs the query that
  `RD_RecurringDonations.strQueryRDNoWhere` gives back, which a loop builds of a set of names of fields with this one
  among them, `from npe03__Recurring_Donation__c`, an object of a package that the codebase uses and whose field no
  file defines. The name stands at the call, as record 0090 places the characters of a text that a method gives back:
  it is right `[read]`.
- **Out went the earlier numbers 101 and 123**, NPSP, `BGE_BatchGiftEntryTabHelper.js:164:21`, a reference of an Aura
  component to another that a text names, and `BGE_DataImportBatchEntry_CTRL.cls:213:34`, a read of
  `Opportunity.Primary_Contact__c` in a text, both right. The analysis still reports both `[run]`.
- **The numbers 102 to 122 of the earlier file are 101 to 121 now, 124 to 145 are 122 to 143, and 146 to 164 are 145
  to 163.** Nothing else of the sample moved.
- **The second reader.** The earlier number 123 was one of the 30, so the second seed draws number 94 in its place,
  Nebula Logger, `LogEntryEventBuilder_Tests.cls:2455:77`, a token of the field `LogEntryEvent__e.RestResponseBody__c`,
  `confirmed`, which the reading of the 300 found right. Six of the 30 have a lower number: 127, 139, 150, 153, 158 and
  160 are 125, 137, 149, 152, 157 and 159. Records 0228 and 0235 moved numbers again (sections of those
  records), and the table above gives the 30 of now.

## Record 0228

Record 0228 reads page layouts, and adds 842 references of the kind `standard-field` to the eight codebases, all
`confirmed`: 821 fields that a layout shows, with the way `listed-field`, 19 lookup fields whose records a mini view
shows, with the way `related-record`, and 2 that a related list is sorted by, with the way `sort`. The codebases hold 29,264 references of the seven kinds now, 25,606 of them standard fields, where they
held 28,422 and 24,764 `[run]`. One of the 842 ranks before the last reference that its kind took, so it came into the
sample and that one went out. `pnpm run corpora:gate draw` gives the sample of the file now, and
`extraction-corpora-gate-sample.test.ts` holds it `[run]`.

- **In came number 177**, NPSP, `Opportunity-In-Kind Gift Layout.layout-meta.xml:51:24`, a read of
  `Opportunity.StageName` by the layout, `confirmed`, `external`. The file is a layout of `Opportunity`, the object
  that its name gives before the first hyphen, and the place is the `field` of an item of a section, `StageName`: it is
  right `[read]`. No file of NPSP defines the field, so it is `external`, and `confirmed` as a name that a file of
  metadata writes in its place (record 0041).
- **Out went the earlier number 112**, NPSP, `BDI_DataImport_TEST2.cls:1529:49`, a read of `Contact.Name` in a test,
  `probable`, which was right.
- **The numbers 113 to 177 of the earlier file are 112 to 176 now.** Nothing else of the sample moved. The sections of
  records 0209 and 0219 give the numbers of their time: the two references that record 0219 brought in, 144 and 164,
  are 143 and 163 now.
- **The second reader.** The 30 stay the same references, and six of them have a number one lower: 125, 137, 149, 152,
  157 and 159 are 124, 136, 148, 151, 156 and 158. Record 0235 moved numbers again, and the table above gives the 30 of
  now.
- **With the model of the standard objects.** The reference that went out was one of the 39 that the model moves to
  `confirmed`, so 38 of the sample move now. The one that came in is `confirmed` with and without the model.
- **A count of this note was wrong before.** The limits said that the sample holds 6 references of JavaScript. The file
  held 5 then, as the line by reader said, and holds 5 now `[run]`: the limits say 5.
- **What a layout shows through a field it does not name is no part of the sample.** The 7 references of the way
  `related-record` to the field through which a related list shows a column of another object lead to custom fields,
  and are of none of the seven kinds `[run]`.

## Record 0234

Record 0234 lets a call say of a query what the method that runs it does not say. It adds 21 references of the kind
`name-in-text` in NPSP, all `possible` and to the object of a query of which some fields are not known, and takes none
away. The codebases hold 29,285 references of the seven kinds now, 3,198 of them names in texts `[run]`. None of the 21
ranks before the last reference that its kind took, so the sample and the 30 of the second reader stay as they were:
`extraction-corpora-gate-sample.test.ts` holds it `[run]`. The 21 were read, and all are right `[read]`. They are listed
in [since-the-draw.tsv](../phase-3/since-the-draw.tsv), since the sample of Phase 3 was drawn without them.

## Record 0235

Record 0235 follows a list, a set or a map of lists that a variable of a class holds. It adds 22 references of the kind
`name-in-text` in NPSP, all `probable`, 17 of them also of the kind `standard-field`, and takes 5 away, `possible`
references to an object in the two methods that now name its fields. The codebases hold 29,302 references of the seven
kinds now, 25,623 of them standard fields and 3,215 names in texts `[run]`. All 22 were read, and all are right
`[read]`: they are listed in [since-the-draw.tsv](../phase-3/since-the-draw.tsv) with the 5. One of them ranks before
the last reference that its two kinds took, so it came into the sample and that one went out.

- **In came number 164**, NPSP, `REL_RelationshipsViewer_CTRL.cls:170:57`, a read of `Contact.Title`, `probable`,
  `external`. A static list of the class, which nothing in the codebase changes, names the field, and the method joins
  the list into the text of a query `FROM Contact`: it is right `[read]`.
- **Out went the earlier number 20**, EDA, `ACCT_IndividualAccounts_TDTM.cls:188:67`, a read of
  `Contact.OtherCountryCode` in a text, which was right. The analysis still reports it `[run]`.
- **The numbers 21 to 164 of the earlier file are 20 to 163 now.** Nothing else of the sample moved. The sections above
  give the numbers of their time.
- **The second reader.** The 30 stay the same references, and eighteen of them have a number one lower: 26, 31, 46, 50,
  55, 59, 71, 73, 75, 82, 84, 94, 124, 136, 148, 151, 156 and 158 are 25, 30, 45, 49, 54, 58, 70, 72, 74, 81, 83, 93,
  123, 135, 147, 150, 155 and 157. Record 0259 moved numbers again, and the table above gives the 30 of now.
- **The sample of Phase 3 loses one reference**: its number 304, the `possible` read of `npe4__Relationship__c` at line
  190 of the same class, whose fields the analysis names now. `extraction-corpora-sample.test.ts` asks that it is not
  reported any more, and puts it back for the draw.

## What was corrected

`extraction-corpora-sample.test.ts` holds the sample of Phase 3 against the analysis where the codebases are downloaded,
and its last check, that the file is the draw of its seed from what the analysis reports, failed since record 0180
(pull request 244): the analysis reports 13 references of NPSP that the draw did not hold, and the shuffle of Phase 3
reorders every reference after one that is added, so 378 of its 400 lines differed. `[run]` A script compared what the
readers of Phase 3 report at `9242afc`, where the check last passed, and at `9d0692c`: 13 references more, none fewer, all
reads of fields of record 0180 at `probable` with the way `text`. They are in `ADDED_SINCE_THE_DRAW` of the test now, as
the references of record 0130 were, and the check passes. Each was read, and each is right `[read]`: the fields of the set
of `EP_Task_UTIL.initializeMaps` above, `Account.Name` of the set that `BDI_DataImportService.getSoqlSelectForAccount`
joins, four fields of payments of the set that `BDI_Donations.buildPaymentQuery` joins, and `RecordType.DeveloperName`,
through `Opportunity.RecordTypeId`, of the list of clauses that `CRLP_Query_SEL.buildCommonQueryFilterOnOpportunity`
joins, each at the call of the method that gives the text back (record 0091). For the same 13, the counts of NPSP in
`extraction-corpora.test.ts` had fallen behind too: the references with the way `text` are 1,938, not 1,925, and the
names in texts found at the step `built` 944, not 931 `[run]`. CI does not download the codebases, so nothing showed
either before this note.

## Record 0257 (31 December 2026)

Record 0257 follows records of any object into the methods that take them, and adds 3,172 references to the eight
codebases `[run]`. A shuffle over all of them would draw another sample, so the draws of both samples are held against
the analysis without them: [since-the-samples.txt](since-the-samples.txt) has a hash of each, written by
`pnpm run corpora:proof added`, and the tests check that each is still reported. They were not read one by one. The
record says which were, and a separate review read more. The 20 references that the record took away are in
[since-the-draw.tsv](../phase-3/since-the-draw.tsv).

## Record 0259 (31 December 2026)

Record 0259 follows what a class keeps in its variables. It adds 8,826 references to the eight codebases, and they are
held apart from the draws as those of record 0257 are, by their hashes in [since-the-samples.txt](since-the-samples.txt)
`[run]`. They were not read one by one either: the record says which were. It also takes references away, 50 of them of
those that the draws hold, listed in [since-the-draw.tsv](../phase-3/since-the-draw.tsv). A script looked for what stands
in place of each `[run]`: the names of the fields, at the same place, where the code writes the names or at the call that
hands them over, a `possible` reference to the same object at another line of the member, or, for two calls of a
constructor of which the types did not tell which, the `confirmed` call of one. Without the references that the two
records added, the codebases hold 29,272 of the seven kinds, 25,640 of them standard fields and 3,185 names in texts
`[run]`. Three of the references that went stood in the sample, so it was drawn again: four references went out, and four
came in.

- **Out went the three less precise ones**, which the analysis does not report any more: it names the fields in their
  place, `probable`, at the same places `[run]`. The earlier number 61, Nebula Logger,
  `RelatedLogEntriesController.cls:100:78`, was a `possible` reference to `LogEntry__c`, and is `Timestamp__c` of it
  now. Number 149, NPSP, `OPP_OpportunityContactRoles_TDTM.cls:202:40`, was a `possible` read of `Opportunity`, and is
  `Honoree_Name__c` and `Notification_Recipient_Name__c` now. Number 155, NPSP, `RD2_ChangeLog.cls:153:58`, was a
  `possible` read of `RecurringDonationChangeLog__c`, and is `PreviousPlannedInstallments__c` now. The four names are
  right `[read]`.
- **Out went the earlier number 4 too**, Apex Recipes, `Apex_Recipes.permissionset-meta.xml:365:24`, a grant of
  `Contact.MobilePhone`, which was right. The analysis still reports it `[run]`.
- **In came number 19**, EDA, `ACCT_IndividualAccounts_TDTM.cls:188:67`, a read of `Contact.OtherCountryCode`,
  `probable`, `external`. The sample held it before record 0235. The method adds the name to the text of its query in a
  branch that the settings of the org decide: it is right `[read]`.
- **In came number 99**, NPSP, `BGE_BatchGiftEntryTabHelper.js:164:21`, a reference of the Aura component to
  `modalFooter`, `probable`. The sample held it before record 0219. `$A.createComponents` is given `'c:modalFooter'`: it
  is right `[read]`.
- **In came number 120**, NPSP, `BGE_DataImportBatchEntry_CTRL.cls:213:34`, a read of `Opportunity.Primary_Contact__c`,
  `probable`. The sample held it before record 0219. The method puts one of two names into the `WHERE` of its query
  `FROM Opportunity`, this one where the id it is given is of a contact: it is right `[read]`.
- **In came number 136**, NPSP, `CallableDispatchService_ERR_TEST.cls:218:53`, a use of the class `Callable_API`,
  `probable`. `Type.forName('Callable_API')` names it: it is right `[read]`.
- **The numbers of the earlier file.** 5 to 19 are 4 to 18 now, 62 to 99 are 61 to 98, 120 to 134 are 121 to 135, 135 to
  148 are 137 to 150, and 150 to 154 are 151 to 155. The sections above give the numbers of their time.
- **The second reader.** The earlier number 155 was one of the 30, so the second seed draws number 120 in its place.
  Twelve of the others have another number: 5, 19, 70, 72, 74, 81, 83, 93, 123, 135, 147 and 150 are 4, 18, 69, 71, 73,
  80, 82, 92, 124, 137, 149 and 151 now.
- **With the model of the standard objects**, the same 38 references go from `probable` to `confirmed` as before.

## Record 0261 (1 January 2027)

Record 0261 reads an object in the member that makes it, and keeps together what one record of custom metadata gives it.
As the draws see the eight codebases, without the model of the standard objects, it adds 178 references, which are held
apart from the draws as those of records 0257 and 0259 are, by their hashes in
[since-the-samples.txt](since-the-samples.txt) `[run]`. It takes 157 away: 125 of those that record 0259 added and 15 of
those that record 0257 added, whose hashes left the file, and 17 that the draws hold, listed in
[since-the-draw.tsv](../phase-3/since-the-draw.tsv) `[run]`. None of the 157 stood in the sample, and the draw is as it
was `[run]`. The places were read beside their code `[read]`:

- **The 17 of the draws** are `possible` reads and writes of `Contact` in a test class of EDA,
  `AFFL_MultiRecordType_TEST.cls`, where its tests hand on or read the name of a field that an object of their test data
  keeps. The analysis names the field now, `Primary_Organization__c`, `probable`, at the place where the test makes that
  object, with a `possible` reference to `Contact` beside it for the prefix of the namespace. The constructor of the
  object fills the variable with that name: it is right.
- **Most of the 125 were fields on the object of another use of a class**: the named credential of another client at
  two callouts of Apex Recipes, whose own are found at the texts that name them now, also in three tests; the fields
  and the guessed relationships of one summary object of the rollups of NPSP on the three others; the conditions of one
  query of recurring donations beside the object of another; and the id of an event of Nebula Logger where only a
  builder of another object asks for a mock id.
- **Five of the 125 go by points 10 and 11 of the record**, where a query of more than 16 forms is asked of each piece
  what holds it to the object. `CurrencyIsoCode` of `DuplicateRecordSet` at `CON_ContactMerge_CTRL.cls:1338` and of
  `Account` and `Contact` at `UTIL_Finder.cls:222` of NPSP: the three members make the query builder and never ask for
  that field, which the builder adds only where a call does. And at `Finder.cls:22` of PMM, which counts with the
  builder that any caller hands it, `CreatedDate` of `Contact` and a `Status__c` of no object: the conditions of the
  builders of other objects, while the builder of contacts names four other fields. The model of the standard objects
  knows `CurrencyIsoCode` and `CreatedDate` on these objects, so with it four of the five are still read: a field that
  its object has is not sorted out.
- **The 15 of record 0257, and three of the 178,** are of one method of NPSP, `fillMapWrapper` of
  `ALLO_Allocations_TDTM.cls`, which asks of each record it is handed
  `parent instanceof Opportunity && parent.get('CampaignId') != null`, and the same of two more fields. Point 12 of the
  record reads what stands after `&&` under the condition before it, so the method reads `CampaignId` and
  `npe03__Recurring_Donation__c` of `Opportunity` and `npe01__Opportunity__c` of `npe01__OppPayment__c` itself, at
  lines 1116 to 1120: the three are right. Before, six calls of it read the fields with the object of the records
  they hand over, six of the 15 times on the object of another line, as `npe01__Opportunity__c` of `Opportunity`.
- **Eight of the 178 are wrong, by limits that stay.** `AsyncApexJob.CurrencyIsoCode` at `TEST_SObjectGateway.cls:417`
  and `:433` of NPSP: the member makes its query builder there, the object is right, and the builder adds the field only
  where a call asks for it, which these do not (record 0259: a list of a class holds what every method of the class
  adds). And `Name` and `RecordTypeId` of three objects of the field mappings at `GE_Template.cls:528` of NPSP, which are
  pairs of no mapping: every custom object has these fields, so nothing sorts them out (point 6 of the record).
- **33 more are of code that never runs so**, at two methods of a rule of a filter of NPSP, `setValueLabel()` and
  `getPickistLabel()` of `CRLP_RollupCMT.FilterRule`. Only a rule that `CRLP_RollupUI_SVC` makes from a record runs
  them, and a test. The 33 are the objects and the fields that `CRLP_DefaultConfigBuilder_SVC` gives the rules it
  makes, as `Opportunity` and `IsWon`, which these methods never read for them: a text that several members give, each
  to an object that it makes, is read of the object of another member too (a limit of the record).
- **With the model**, which is how a repository is analysed, the record adds 178 references and takes 131 away.

## Record 0263 (2 January 2027)

Record 0263 reads a class that uses what its object holds again at each use of it. As the draws see the eight
codebases, without the model of the standard objects, it adds 638 references: 482 of NPSP, 109 of EDA, 36 of PMM and 11
of Nebula Logger. They are held apart from the draws as those of the records before are, by their hashes in
[since-the-samples.txt](since-the-samples.txt) `[run]`. It takes 440 away: 398 of those that record 0259 added, 39 of
record 0261 and 2 of record 0257, whose hashes left the file, and one that the draws hold, listed in
[since-the-draw.tsv](../phase-3/since-the-draw.tsv) `[run]`. None of them stood in the sample, and the draw is as it was
`[run]`. The places were read beside their code `[read]`:

- **The one of the draws** is the `possible` read of `DataImport__c` at `BDI_AdditionalObjectService.cls:340` of NPSP.
  The names of the query are read now, `probable`, and nothing of it is left open.
- **246 of the 440 stood in one class of NPSP, `BDI_FieldMapping`**, at lines 109, 110, 141 and 143, which reads a
  field of whatever object its user gives it. What a user gives is read at the user now: 121 references at
  `BDI_MappingServiceAdvanced.cls:308` and 5 at `BDI_MigrationMappingHelper.cls:81`, each with the object of its own
  mapping. The others were pairs of no mapping.
- **55 more are the three queries and the filter of `TDTM_Filter` of EDA**, which every trigger of the package runs on
  its own object. Each trigger has `possible` references to its own object there now.
- **The rollups of NPSP** read the query of the summary record at `CRLP_ApiService.cls:206`, 30 references where
  `CRLP_ApiExecuteRollups.cls:116` had 43. The 13 fewer are fields on the object of another summary. 33 of the class
  `CRLP_RollupCMT.FilterRule` are gone, which the section on record 0261 names as code that never runs so.
- **Nine writes of Nebula Logger were wrong and are gone**, at `LogEntryTagHandler_Tests.cls:29` and
  `LogHandler_Tests.cls:525`: a class of test data inserts the record it was made with, and had the objects of every
  other test. The ids at `LoggerMockDataCreator.cls:734` stand at the tests that ask for them.
- **New and right** are, among others, the fields of a household that `HH_Container_LCTRL` reads and updates, the names
  of a household at `AccountAdapter.cls:285`, `LegacyHouseholds.cls:403` and the services that call them, the records
  that `UnitOfWork` of NPSP saves, at the members that hand them to it, the objects that the inner classes of
  `LD_LeadConvertOverride_CTRL` insert, and the fields of three selectors of PMM.
- **57 of the 206 references at `HH_Container_LCTRL.cls:112` and `:469` and in its test are wrong.** They are fields
  of an address on `npo02__Household__c`, or of a household on `Account`: a local `Boolean` of no known value chooses
  the object there, and nothing ties the fields to it (a limit of the record).
- **Seven of PMM are wrong**: four fields of `Contact` and one of `ServiceDelivery__c` at `Finder.cls:30`, and
  `DeliveryDate__c` on `Contact` at `SystemAccess.cls:87` and `:119`. The builder of that package keeps a list of other
  builders, and what those hold is not told apart (a limit of the record).
- **With the model**, which is how a repository is analysed, the record adds 671 references and takes 466 away.

## Not done

- **The second reader has not read the 30 references.** Pass mark (3) is met for the reading of the author; the reading
  of the maintainer or a colleague goes into the test plan of the gate.
- **The sample was read by the author of the analysers.** The sub-agent that reviews the pull request reads some of them
  again, and the pull request says which.
- **The search sorts places by patterns of their text**, so the count of a reason is near, not exact, and the places
  were not followed one by one.
- **No snapshot of a codebase was taken**: the sample and the search rest on the analysis in one process (Conditions).
