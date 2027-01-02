# model-moves

What the model of the standard objects moves in the analysis of the fixture project and of the eight public codebases,
recorded on 13 December 2026 for part C of work package 9 of the [plan of the correctness gate](../../plans/correctness-gate.md)
and pass mark 7: "no reference to a field the model lacks moves; each reference whose target changes, or that is new,
because the model says where a lookup or a child relationship leads, is listed and read, in the fixture project all of
them and in the codebases a sample of 50 drawn with a fixed seed, and none is wrong". Decision records
[0187](../../adr/0187-the-engine-ships-a-model-of-the-standard-objects.md) and
[0188](../../adr/0188-what-the-standard-model-moves-is-read.md) hold the model and what this note led to. Claims are
marked `[run]` where a command gave them, `[read]` where the author read the source, and `[my reading]` or
`[unverified]` where neither says it alone.

## In short

- **In the fixture project the model moves the 16 entries of key v5 on standard objects, and nothing else.** Each goes
  from `probable` to `confirmed` with the same target: `Account.Name`, `Contact.AccountId`, `Contact.Email`,
  `Contact.LastName`, `Event.WhatId`, `Task.OwnerId`, `Task.Subject` and `Task.WhatId` at 16 places `[run]`. All 16 were
  read and are right `[read]`. No target changes and nothing is added. Since record 0252 it also adds four of a report
  type.
- **In the codebases it moves only references of Apex, and since record 0252 one of a report type** `[run]`: 19,329
  tiers, all from `probable` to `confirmed`; 14 targets, 10 of them calls that the types now send to one overload of
  two, so that they lose their second end; 1,509 references at places that had none; and no place is left without one. No reference of a formula, a flow or another
  reader moves, and the digests of the formulas and flows of the codebases stay.
- **No reference that the analysis with the model gives to a field the model lacks moved** `[run]`. Four added
  references name such a field, all `probable`, one of them since record 0219.
- **All 14 changed targets were read, and are right with the fix of record 0188** `[read]`. One of them, and one added
  reference, were wrong before the fix: the short lists took `LastModifiedBy` of a flow definition view, a text, for the
  lookup of a user.
- **The 50 changed and added references drawn with the seed 6 are all right** `[read]`. Since record 0259 the draw holds one
  that is wrong, and one place of PMM is left without its reference, which the section on the record names.
- **The two samples read by hand keep their draws.** With the model, 20 of the 400 references of Phase 3 and 39 of the
  300 of the gate go from `probable` to `confirmed`, and nothing else of them moves `[run]`. Of the 30 for the second
  reader, numbers 5, 19, 151, 154 and 250 do. Records 0209, 0219, 0228, 0235 and 0259 later moved references of the gate's
  sample and their numbers, so these are 4, 18, 149, 151 and 250 now, and since record 0228 took one of the 39 out of the
  sample, 38 of the 300 move ([reference-sample.md](reference-sample.md), sections "Record 0209", "Record 0219" and
  "Record 0228"). The numbers of the gate below are those of 13 December.
- **Record 0219 adds 20 references and takes one away, all in NPSP** `[run]`, and the draw keeps 49 of its 50: one
  reference of Nebula Logger went out and one of NPSP came in, which was read and is right `[read]` (section "Record
  0219").
- **The model lacks some standard fields** that orgs have, such as `Account.AccountNumber`, so a reference to one stays
  `probable`. Why the scratch org did not describe them is `[unverified]`.

## Conditions

- The eight codebases of `fixtures/corpora.toml`, each at its pinned commit, from the package folders the manifest
  names, analysed in one process with `analyseSource` and every reader, as `apex-proof.ts` of Phase 3 analyses them. The
  folders outside the package that the listing of Phase 2 reads for flows (`FLOW_FOLDERS`) are left out, as in the sample
  of the gate. The fixture project from its package folder, `force-app`.
- Each is analysed twice, without the model and with every object of it (`standardObjectsFor` without an org), as a
  snapshot of a repository is.
- The code of the pull request that holds this note, on `main` at `8c2449b` (record 0187), with the fix of record 0188.
- `pnpm run corpora:model` (`packages/engine/test/corpora/model-moves.ts`) holds the commands this note rests on:
  `counts`, `fixture`, `draw` and `show`. A reference is held against those of the other analysis at the same place,
  from the same component, of the same kind, reader and way, with the same name as written. A move is `tier` where only
  the tier moved, `target` where a target or a resolution did, `new` where only the analysis with the model reports the
  reference, and `gone` where only the one without it does.
- `extraction-corpora-model-moves.test.ts` holds the moves of the fixture project in CI, and the numbers of each
  codebase, the draw and the verdicts where the codebases were downloaded. CI does not download them.
- Nothing of the codebases is in this repository. The file of the draw, [model-moves.tsv](model-moves.tsv), holds for
  each move the codebase, the path, the line and the column, the key of the component it is from, its kind, reader,
  way and name, its ends without and with the model, and the verdict. What `show` prints holds the source and is not
  kept.

## By codebase

`[run]` `pnpm run corpora:model counts`. "Warnings" are the `PATH_NOT_FOLLOWED` of the analysis without and with the
model.

| Codebase                  |   Tier | Target |   New | Warnings      |
| ------------------------- | -----: | -----: | ----: | ------------- |
| apex-recipes              |    579 |      0 |   148 | 49 to 41      |
| nebula-logger             |    806 |      6 |   399 | 160 to 119    |
| npsp                      | 12,108 |      8 |   528 | 2,365 to 2,292 |
| pmm                       |    225 |      0 |    32 | 85 to 78      |
| volunteers-for-salesforce |    784 |      0 |   113 | 361 to 359    |
| outbound-funds            |     83 |      0 |   142 | 13 to 9       |
| coral-cloud               |     69 |      0 |    28 | 0 to 0        |
| eda                       |  4,675 |      0 |   119 | 589 to 567    |
| **All**                   | 19,329 |     14 | 1,509 | 3,622 to 3,465 |

The tiers that move are of standard fields of standard objects that no file of a codebase defines and the model holds.
The added references are of three sorts `[run]`: an object only the model knows, by a name without a suffix, such as
`AsyncApexJob`, `PermissionSet`, `CronTrigger` or `ContentVersion`, which is `probable` in Apex (record 0187, point 3;
667 uses of a type, 81 tokens); a field of such an object, which the model checks; and a field behind a relationship the
model says where it leads, such as `CreatedBy` of a job or `ContentDocument` of a link. Of the 1,509, 699 are
`confirmed`, 809 `probable` and one `possible`. They name 57 objects, most of them objects of the setup, of jobs, of
files and of Chatter.

## The changed targets

`[read]` All 14. Each is of Apex.

| Codebase      | Where                                         | Without the model                                                  | With it                                     | Reading |
| ------------- | --------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------- | ------- |
| nebula-logger | `LogEntryMetadataViewerController_Tests.cls`, lines 19, 38, 57, 77 and 93 | a call `probable` to both overloads of a method of the test class, of `Schema.ApexClass` and of `Schema.ApexTrigger` | `confirmed` to the one the type of the argument chooses | Right: the model makes `ApexClass` and `ApexTrigger` objects, so the type of a variable tells the overloads apart. |
| nebula-logger | `LogManagementDataSelector.cls:197:9`         | `FlowDefinitionView.LastModifiedById`, `probable`                  | `FlowDefinitionView.LastModifiedBy`, `confirmed` | Right with the fix of record 0188: the query reads the text `LastModifiedBy`, which the short lists took for a relationship. |
| npsp          | `CON_ContactMerge_CTRL.cls`, lines 1351, 1356 and 1391; `TEST_SObjectGateway.cls`, lines 413 and 430 | a call `probable` to both overloads of `withFrom` of `UTIL_Query`, of `Schema.SObjectType` and of `String` | `confirmed` to the one of `Schema.SObjectType` | Right: `DuplicateRecordItem.sObjectType` and `AsyncApexJob.SObjectType` are tokens of objects the model knows. |
| npsp          | `HH_Container_TEST.cls`, lines 689 and 736; `RD2_EntryFormController_TEST.cls:216` | `FieldPermissions.ProfileId`, `probable`                           | `PermissionSet.ProfileId`, `confirmed`      | Right: `Parent.ProfileId` of a field permission; the short lists took `Parent` for the object itself, the model leads it to a permission set. |

Before the fix of record 0188, the model also added a reference at `LogEntryHandler.cls:167:59` of Nebula Logger to
`FlowDefinitionView.LastModifiedById`, where the code reads the text `LastModifiedBy` of a flow definition view: the
reading of the draw of a first run found it. With the fix the reference is to `FlowDefinitionView.LastModifiedBy`,
`confirmed`, and the four that moved from a field the model lacks to one it holds are the query above and the three
field permissions.

## The draw

`[run]` `pnpm run corpora:model draw`: the 50 of the 1,522 moves of the kinds `target` and `new` whose SHA-256 of the
seed 6 and their identity is the lowest, as the sample of the gate is drawn, so that a later analysis keeps the draw but
for what it adds or drops. The seed drew no `target`, as they are few, and all 14 were read above. By codebase: Nebula
Logger 14, NPSP 13, EDA 7, Outbound Funds 6, Apex Recipes 4, V4S 3, PMM 2 and Coral Cloud 1. By sort: 18 reads of a
field `confirmed`, 13 types and 5 `new` of an object only the model knows, `probable`, 3 tokens of such an object and
one of a field, 5 names in texts, `probable`, 3 fields of queries and 2 writes. 13 of them stand behind a relationship
the model says where it leads.

`[read]` `pnpm run corpora:model show`: each of the 50 was read against the code at its place. All 50 are right. A
reference is right where the code does there what the reference says, to the object or the field it names, at the tier
the records give it: a field the model holds keeps the tier of its syntax, an object only the model knows is
`probable`, and a name in a text is `probable` at most. The verdicts and short notes are in
[model-moves.tsv](model-moves.tsv). Nobody else has read them.

## Record 0219

`[run]` Record 0219 reads a list of texts that a method is handed again at each call of it. In NPSP a test class hands
a set of names of user permissions to a method that puts each, after the constant `Permissions`, on a permission set it
builds, so the analysis with the model has 20 more `writes` of fields of a permission set, `probable` with the way
`text`, at the two calls, and the method itself no longer writes the object `possible` where a part of its text is not
known. One of the 20, `PermissionsManageTranslation`, is a field the model lacks, and stays `probable`. No other codebase
moves, the tiers and the targets stay, and the warnings without and with the model grow alike, by 29 in Nebula Logger
and 4 in NPSP, as the record says of its warnings.

Drawn again from the 1,522, one of the 20 writes ranks among the 50 lowest of the seed, now number 35, and the one that
ranked last before goes out, number 19 of the draw before, a token of `ApexTrigger` in Nebula Logger; the numbers 20 to
35 before are one lower. `[read]` The new one is right: the test hands the set to the method, which writes
`PermissionsCreateDashboardFolders` where the describe of a permission set holds that field. The other 49 keep their
verdicts.

## Record 0252

`[run]` Record 0252 reads more forms of a report type. In the fixture project the model now adds four references of a
report type over the campaign history of a contact, the lookup field behind its join and three columns: without the
model nothing says which of the two objects has a column, and each leaves a warning. In Volunteers for Salesforce one
target changes: the column `CampaignMemberRecordType` of `Volunteer_Campaigns.reportType:220` is the lookup field
`CampaignMemberRecordTypeId` of a campaign, which the model knows as one, and was a field of the name as written
without it. `[read]` All five are right. So the targets are 15 in all, 1 in Volunteers for Salesforce, and that one is
the first move in a codebase that is not of Apex. The draw stays, and no other codebase moves.

## The samples with the model

The sample of Phase 3 and the sample of the gate were drawn without the model, and the model adds references and moves
tiers, which both draws depend on (record 0188). So each draw is held against the analysis without the model, as it was
drawn, and what the analysis reports with the model by place, with the tier the model gives where it moved one. The files
of the samples keep the tier each was drawn with.

- **Phase 3** `[run]`: 20 of the 400 go from `probable` to `confirmed`, numbers 16, 18, 20 to 23, 26, 46, 199, 202, 216,
  229, 260, 265, 317, 326, 364, 366, 367 and 373: fields of contacts, accounts, campaigns, opportunities, contact roles
  of opportunities and stages of opportunities, read, written or queried in Apex.
- **The gate** `[run]`: 39 of the 300 go from `probable` to `confirmed`, all of the kind `standard-field`, 15 of them
  tokens of fields: numbers 5, 19, 21, 28, 29, 32, 33, 35, 63, 91, 98, 113, 114, 125, 130, 133, 142, 151, 154, 157,
  164, 166, 170, 173, 177, 178, 214 to 216, 222, 223, 238 to 241, 250, 261, 268 and 269. Of the 30 for the second
  reader, 5, 19, 151, 154 and 250 are among them.
- The plan expected 41 of the 61 references of the gate of the kind `standard-field` that are of Apex and `probable` to
  move, those on standard objects outside texts, and 6 of the 7 of that kind among the 30. 39 and 5 did. The two that
  did not are number 225, a token of `Account.AccountNumber`, which the model lacks (below), and number 272, a token of
  `Campaign.RecordTypeId`: a campaign has no record type in a fresh org, so the model has no such field, as the plan
  said of `RecordTypeId`. The other 20 are names in texts, which stay `probable` at most (17), and standard fields of
  custom objects, which the model does not hold (3).

## What the model lacks

`[run]` Of the fields the author looked for on the objects most code names, the model of run 74 lacks, of an account,
`AccountNumber`, `Site`, `Rating`, `Sic`, `TickerSymbol` and `Ownership`, and of an opportunity `ExpectedRevenue` and
`TotalOpportunityQuantity`, which orgs of the edition have as far as the author knows `[my reading]`. It also lacks
fields of features the definition does not turn on, such as `CleanStatus`, `DunsNumber`, `Tradestyle`, `NaicsCode`,
`NaicsDesc` and `YearStarted` of an account, of the data services of Salesforce, and `OperatingHoursId`, of field
service `[my reading]`. A contact, a lead, a case and a campaign lack none of the standard fields looked for. The
describe of the scratch org did not give them. Why is `[unverified]`: the field-level security of the user of the
scratch org is the author's guess. Two more the tool of record 0186 left out on purpose, as each can lead to an object
whose name holds `__`: `FirstPublishLocationId` of a content version and `LinkedEntityId` of a link of a content
document. A reference to any of them stays as it was without the model, `probable`, and the three added references to
the last two are `probable` `[run]`. Record 0219 added a fourth, to `PermissionsManageTranslation` of a permission set,
which the model lacks too, `probable` `[run]`.

Record 0257 adds 37 moves of the kinds `target` and `new` in Nebula Logger, NPSP and EDA, each read and right `[read]`:
fields that their tests write into JSON, the objects of two triggers of EDA, and a list of Nebula Logger that holds
records of two objects. None of them ranks among the 50 of the draw.

## Record 0259

`[run]` Record 0259 follows what a class keeps in its variables, so more names in texts are found, also of standard
objects that no file of a project defines. It adds 99 `new` moves and 3 of the kind `target`: 86 of them in NPSP, 8 in
V4S, 5 in EDA, 2 in Outbound Funds and 1 in PMM. One `new` move of before is no more, the `possible` object of a
permission set whose fields are known now, and one move is `gone`, in PMM. Every one is `probable` or `possible`, as a
name in a text is.

`[read]` They were read by place, not one by one. These are what the code names: the ISO codes of `CurrencyType` in the
tests of allocations and of recurring donations, the items of a set of duplicates in the merge of contacts, with the
three `target` moves, the permissions that a test puts on a permission set, the record of permissions that a test class
of Outbound Funds keeps, and the links of documents in EDA. At one place of NPSP, `GE_Template.cls:528`, the fields of
accounts, contacts and opportunities come from the field mappings of its custom metadata: the names and the objects are
those of the mappings, but the two of one mapping are not always kept together, so some of the pairs are of no mapping,
such as `Account.FirstName`.

`[read]` Two groups are wrong, and the record says why ("What stays": what one method gives an object of a class goes
with what another one gives it). At six places NPSP's query builder is read with `CurrencyIsoCode` of a contact or an
account, which the builder adds only where a call asks for it, and these calls do not. The 8 of V4S are of the class
`Telemetry` and of the query builder it uses, where the object of one use stands beside the condition of another.

`[run]` In PMM the analysis with the model names the object `PermissionSetAssignment` where the finder counts, and no
longer a field `Status__c` on a contact, which no file defines and which the code does not read there: that is the move
`gone`. Why the model moves the one with the other was not traced `[unverified]`.

Drawn again from the 1,662 moves of now, four come in, numbers 27, 35, 36 and 48. Three are right, and number 48 is
wrong: the test counts accounts, and the analysis names `CreatedDate` of a campaign and a contact, of two other objects
of the class `Telemetry`. Four go out. The notes of numbers 26, 29 and 33 named the lines they repeat by numbers of an
earlier draw, and are corrected.

## Record 0261

`[run]` Record 0261 reads an object in the member that makes it. Of the moves of the kinds `target` and `new`, 7 `new`
ones of NPSP are no more and 5 came, 4 of NPSP and one of PMM, 15 of the kind `target` came, 14 of NPSP and one of
Nebula Logger, and one `target` move of NPSP is a `new` one now: 1,675 in all. None of them ranks among the 50 of the
draw, which stays as it is.

`[read]` Most of it is what the analysis without the model says, which only the draws use:

- The 14 `target` moves of NPSP are of fields that every object can have, `CurrencyIsoCode`, `OwnerId`, `CreatedById`,
  `LastModifiedById`, `RecordTypeId` and `Name`, at eight places of the rollups and at `GE_Template.cls:528`. Without the
  model a repository knows them on its custom objects only, and the record leaves a field out beside an object where
  the snapshot knows it on another object of the same use (its point 6). So the analysis without the model names them on
  the custom objects, and the analysis with it on accounts, contacts and opportunities too. Two of the 7 `new` moves
  that are no more were these at `GE_Template.cls:528`.
- The other five `new` moves that are no more are the `CurrencyIsoCode` of a contact or an account at five of the six
  places that the section on record 0259 names. The analysis with the model reads them as before, and the one without it
  reads them now too. They are still wrong. At the sixth, `UTIL_Finder.cls:222`, the analysis without the model does not
  read the field, which nothing holds together with the object of a query of more than 16 forms (points 10 and 11 of the
  record), and the move is as it was.
- The `target` move that is a `new` one now is `CurrencyIsoCode` at `CON_ContactMerge_CTRL.cls:1338`. The analysis
  without the model read it of the set of duplicates and no longer does, for the same reason, and the one with it reads
  it of the set and of its items, as before. The member does not ask its builder for the field: it is wrong there.
- The `new` move of PMM is `CreatedDate` of `Contact` at `Finder.cls:22`, where a class counts with the builder that any
  caller hands it. The condition is of the builders of two other objects. The analysis without the model no longer
  reads it of a contact, and the one with it does, since the model knows the field on a contact: it is wrong. The move
  that was `gone` there, a `Status__c` of no object, is no more: neither analysis reads it.
- The four `new` moves that came are the object `AsyncApexJob` and its `CurrencyIsoCode` at
  `TEST_SObjectGateway.cls:417` and `:433`. The member makes its query builder there, and the object is right. The
  field is wrong, as at the six places: the builder adds it only where a call asks for it, and these calls do not
  ("What stays" of record 0259: a list of a class holds what every method of the class adds).
- The `target` move of Nebula Logger is `User.Id` beside the ids of four objects of the project at
  `LoggerMockDataCreator.cls:734`, which the analysis without the model no longer names. A test of the project makes a
  builder of a user and asks it for a mock id: it is right.

## Record 0263

`[run]` Record 0263 reads a class that uses what its object holds again at each use of it. Of the moves of the kinds
`target` and `new`, 7 `target` ones of NPSP came and 6 `new` ones, 2 of EDA and 4 of Outbound Funds, and 5 `target`
ones, 4 of NPSP and one of Nebula Logger, and 4 `new` ones, 3 of EDA and one of PMM, are no more: 1,679 in all. One that
came ranks among the 50 of the draw, and no. 8 of it, a field of a job in `ERR_AsyncErrors.cls` of EDA, left it: the 50
were numbered anew.

`[read]` Each was read beside its code:

- The move that came into the draw, no. 39, is `Account.RecordTypeId` at `CRLP_ApiService.cls:206` of NPSP. The query of
  the summary record reads `RecordType.DeveloperName` where a rollup uses the record type, and the record can be an
  account: it is right. Without the model a repository knows the field on its custom objects only. Four of the other
  `target` moves that came stand at the same line and are the same for `OwnerId`, `CreatedById`, `LastModifiedById` and
  `CurrencyIsoCode`. They and two at `CRLP_ApiExecuteRollups.cls:135` and `CON_ContactMerge_CTRL.cls:1338` take the
  place of four at the class that ran the query for every use.
- The two of EDA are the objects of the triggers on `ContentDocumentLink` and `ContentVersion`, `possible`, which stand
  at the triggers now and not in the class that filters the records of every trigger, where three are no more.
- The four of Outbound Funds are `FieldPermissions`, `possible`, at `TestUser.cls:730` and `:1225`, where a class of
  test data makes a permission of an object or of a field: they are right.
- The `CreatedDate` of `Contact` at `Finder.cls:22` of PMM, which the section on record 0261 calls wrong, is no more,
  and so is the `User.Id` at `LoggerMockDataCreator.cls:734` of Nebula Logger, whose test has it now in both analyses.

## Not done

- The runs `read` and `codebases` of "Live org" with the model, which pass mark 7 asks to miss nothing more than before,
  were not part of this note. Runs 75 and 76 of 14 December 2026 missed no pair, on the test org and on both codebases
  ([test-org.md](test-org.md), section 18, and [codebases.md](codebases.md), section 3).
- Of the 1,509 added references, 50 were read, and of the 19,329 moved tiers, none was read one by one beyond the 16 of
  the fixture project and the 59 of the two samples: the tests of the readers and the key hold each case.
- No second reader read the 50.
- A snapshot of an org gets the model only for the objects the org was not asked to describe; how much it moves there
  was not measured on the codebases, whose snapshots on scratch orgs the run `codebases` takes.
- Why the scratch org did not describe the fields above, and whether a run of the step "standard" could take them in.
