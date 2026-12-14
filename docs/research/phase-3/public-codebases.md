# public-codebases

What the analysis of Phase 3 reports for the Apex, the Lightning components, the Visualforce pages and the Apex
actions of flows of the public codebases of `fixtures/corpora.toml`, held against their source, and how long and
how much memory the commands take on them. Recorded on 1 December 2026 (work package 9 of the
[Phase 3 plan](../../plans/phase-3.md)), with the code of the pull request that holds this note and the codebases at
the commits the manifest pins. The notes of Phase 1 ([public-codebases.md](../phase-1/public-codebases.md)) and
Phase 2 ([public-codebases.md](../phase-2/public-codebases.md)) did the same for formulas, rules, flows and
configuration. Their digests did not move, so their checks still hold and are not repeated.

## In short

- **Pass mark 2 holds.** Every one of the 2,155 classes and triggers of the eight codebases, 575,425 lines of Apex,
  is read without an error of the analysis. `[run]`
- **Pass mark 4 holds for the sample.** 400 references, drawn with a fixed seed from the 272,306 that the readers of
  Phase 3 report, at least 25 of each kind, tier and reader, were read one by one against the source and the
  declaration of their target. **None is wrong**: 0 of 334 at `confirmed`, 0 of 41 at `probable` and 0 of 25 at
  `possible`. Two are right and less precise than they could be: the analysis says that a member reads some field
  of an object, where the code names the field in a way it does not follow. `[read]`
- **The search for missed names, the second half of pass mark 4, explains its places by reason, not one by one.**
  Every place that no reference and no warning covers is sorted into a reason by patterns of its text, and 15 places
  of each reason were read, so the count of a reason is near, not exact. The search found one cause that the analysis
  had wrong, and it is corrected: `SObjectType.Invoice__c.fields.Amount__c`, without `Schema` in front, gave no
  reference. It stood at 159 places with a custom name in 32 classes of NPSP, 9 of them tests, at more with a
  standard name, which the search does not count, and nowhere in EDA. The resolver reads it now, as Apex does (record
  [0087](../../adr/0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md)). Most other places are texts
  that hold a name as data: keys of maps, messages, values to compare. The rest are names the code uses in ways the
  analysis does not follow, for causes the decision records already name, and where the samples followed the use,
  the analysis reports the object or warns there. One cause leaves no trace: a name handed to the describe helpers of
  NPSP and EDA, which keep the global describe in a variable of their class, is missed without a warning, at 91 places
  of NPSP and 46 of EDA at least. It is not corrected in this phase. Whether another cause leaves no trace was not
  checked place by place. `[read]`
- **Pass mark 5 holds.** 751 of the 766 edges of `apex-ls` to a method of Apex Recipes are calls of the analysis,
  98.0 percent, the share of the trial. The 15 others are `name()` of an enum value, which the analysis reads as the
  enum and not as a call. `[run]`
- **Pass mark 6 holds.** A snapshot of NPSP takes 17.0 to 20.2 seconds and at most 692 MiB. A made-up source of 1.6
  million lines of Apex takes 61 to 71 seconds and 1,649 MiB. The answers about what refers to a class are long: in
  NPSP the median holds 27 results, the ninetieth percentile 315 and the longest 4,551. `[run]`
- **The check was made by the author of the analysers**, the assistant that builds OrgLens with the maintainer, once.
  The sub-agent that reviewed the pull request read 40 of the 400 again, picked by its own seed across kinds, tiers and
  readers, and agreed with all 40, numbers 278 and 292 among them. No person read a reference: the reading of 20
  references of the sample by a person (question Q5 of the plan) goes into the test plan of the phase.

## Conditions

- The eight codebases of `fixtures/corpora.toml`, each at its pinned commit. The file of the sample names the
  commits in its head.
- The folders: the package folders the manifest names, as the test of the codebases reads them. The flows of Nebula
  Logger outside its package folder (`FLOW_FOLDERS` in `packages/engine/test/corpora/listing.ts`) are read with the
  package folder that holds the classes they call, for the references of their Apex actions.
- **The references of Phase 3** are those of the readers this phase adds: Apex (`parser:apex`), the JavaScript of
  Lightning web components and Aura components (`parser:javascript`), the markup of Lightning web components, Aura
  components and Visualforce pages (`parser:markup`), and the references of flows that the analysis makes only with
  the reader of Apex: those of the Apex actions of flows (record
  [0102](../../adr/0102-an-apex-action-of-a-flow-calls-its-invocable-method.md)). 52 of them, all in Nebula Logger.
- Nothing of the codebases is in this repository. The file of the sample holds, for each reference, the codebase,
  the path, the line and the column, the keys of its two ends, its kind, tier, resolution, reader and way, and the
  verdict. Keys and paths are names, not content. The listings that the commands print hold the source and are not
  kept.
- `pnpm run corpora:proof` (`packages/engine/test/corpora/apex-proof.ts`) holds every command this note rests on:
  `counts`, `draw`, `show`, `missed` and `calls`. `extraction-corpora-sample.test.ts` holds the sample against the
  analysis when the codebases were downloaded.
- One machine: Linux x64, a 4-core virtual machine with 15 GB of memory, warm file cache, Node.js v24.22.3. Windows
  and macOS were not measured.

## What the analysis reports

`[run]` `pnpm run corpora:proof counts`. Lines are those of the `.cls` and `.trigger` files, and a last line without a
line break counts too, which `wc -l` leaves out. The time is that of the analysis alone, in one process, without
reading the files and without the store.

| | Apex Recipes | Nebula Logger | NPSP | PMM | V4S | Outbound Funds | Coral Cloud | EDA | All |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Classes | 139 | 87 | 1,035 | 107 | 71 | 8 | 26 | 601 | 2,074 |
| Triggers | 3 | 6 | 26 | 2 | 7 | 0 | 0 | 37 | 81 |
| Lines of Apex | 17,748 | 46,380 | 318,013 | 23,057 | 16,737 | 3,654 | 1,871 | 147,965 | 575,425 |
| References of Phase 3 | 4,106 | 33,378 | 152,816 | 11,589 | 8,156 | 1,082 | 659 | 60,520 | 272,306 |
| of Apex | 4,095 | 33,275 | 150,364 | 11,206 | 8,135 | 1,066 | 627 | 59,606 | 268,374 |
| of JavaScript | 4 | 39 | 1,828 | 316 | 0 | 2 | 17 | 520 | 2,726 |
| of markup | 7 | 12 | 624 | 67 | 21 | 14 | 15 | 394 | 1,154 |
| of flows, through Apex | 0 | 52 | 0 | 0 | 0 | 0 | 0 | 0 | 52 |
| at `confirmed` | 3,329 | 31,132 | 127,633 | 11,011 | 7,004 | 945 | 551 | 52,519 | 234,124 |
| at `probable` | 776 | 2,236 | 24,914 | 578 | 1,107 | 135 | 108 | 7,941 | 37,795 |
| at `possible` | 1 | 10 | 269 | 0 | 45 | 2 | 0 | 60 | 387 |
| Warnings `PATH_NOT_FOLLOWED` | 53 | 127 | 1,434 | 83 | 68 | 13 | 0 | 189 | 1,967 |
| Analysis, seconds | 0.8 | 2.9 | 10.9 | 1.1 | 0.7 | 0.2 | 0.1 | 2.9 | |

- By kind, the 272,306 are 86,916 `reads`, 77,182 `calls`, 53,638 `uses-type`, 42,632 `writes`, 11,061
  `references`, 607 `extends`, 189 `implements` and 81 `triggers-on`. By resolution, 215,141 are `resolved`, 57,073
  `external` (a name of Salesforce or of a package that no file defines) and 92 `unresolved`, all at `probable`.
- No reference of Apex at `confirmed` names a field that no file defines, and none is `unresolved`. The test of the
  codebases holds both.
- NPSP also has 290 warnings `RELATIONSHIP_GUESSED`, and the codebases 6 `NAME_NOT_READ` and one
  `FORMULA_NOT_READ`, which Phases 1 and 2 already reported.
- The analysis of NPSP took 5.5 seconds when the resolver came (record 0087), and 10.9 seconds here, with the
  texts, the calls, the custom metadata, the components and the pages that came after it.

## The sample

**How it was drawn.** `pnpm run corpora:proof draw <file>` analyses every codebase and takes the references of
Phase 3. A reference that stands twice at one place with the same target, kind, tier, reader and way is taken once. They
are put in the order of what tells them apart (codebase, file, line, column, the two ends, kind, type of the target,
tier, reader and way) and shuffled with the seed 3. Then each kind, each tier and each reader, the smallest first,
takes the first references of the shuffled list until it holds 25, and the first references not yet taken fill the
sample up to 400. The sample is in [reference-sample.tsv](reference-sample.tsv), in the order of its references.

| Kind | `confirmed` | `probable` | `possible` | All |
| --- | --- | --- | --- | --- |
| `reads` | 56 | 18 | 16 | 90 |
| `writes` | 51 | 14 | 5 | 70 |
| `references` | 51 | 5 | 4 | 60 |
| `calls` | 49 | 4 | 0 | 53 |
| `uses-type` | 52 | 0 | 0 | 52 |
| `extends` | 25 | 0 | 0 | 25 |
| `implements` | 25 | 0 | 0 | 25 |
| `triggers-on` | 25 | 0 | 0 | 25 |
| All | 334 | 41 | 25 | 400 |

By reader: 325 of Apex, 25 of JavaScript, 25 of markup and 25 of flows. By codebase: NPSP 212, EDA 93, Nebula Logger
63, PMM 16, V4S 12, Apex Recipes 3, Outbound Funds 1 and Coral Cloud none. By way: 93 `field`, 75 `declaration`, 44
`type`, 43 `call`, 33 `text`, 21 `parameter`, 19 `import`, 16 `soql`, 14 `merge-field`, 12 `new`, 8 `tag`, 8
`token`, 7 `dml`, 4 `action` and 3 `attribute`.

**How it was read.** `pnpm run corpora:proof show <file>` prints each reference with its attributes, the line where
the member it stands in is declared, the lines of source around its place with a mark under its column, and the
line where its target is declared, or the file that defines it, or that no file of the codebase does. Each of the
400 was read. Where the lines shown did not settle it, the file was opened: the declared type of a variable or a
property, the overload a call chooses, the element of a flow a parameter belongs to, the object of a query that a
method builds, and the value a text holds. A verdict is `right` where the source does what the reference says, at
that place, to that target, and the tier is one the decision records give it.

**All 400 are right.** Two of them are less precise than they could be:

- Number 278, NPSP, a test of `PS_IntegrationService`:
  `….get('payments::sfdo.product').get(Schema.Payment_Services_Configuration__c.Id)`. The outer `get` is that of a
  record of `Payment_Services_Configuration__c`, taken from a map, and its argument is the token of the field `Id`. The
  analysis gives a `possible` read of the object, as for a text it does not know, where it could name the field. The
  field `Id` gives nothing in any case (record 0087), so no answer misses it.
- Number 292, NPSP, `RD2_RecurringDonationsOpp_TDTM`: `opp.get(CURRENCY_ISO_CODE_FIELD)`, where
  `CURRENCY_ISO_CODE_FIELD` is a `final` variable of an inner class that is not `static`, set from a constant of
  another class (`'CurrencyIsoCode'`). The analysis follows constants, which are `static final`, and gives a
  `possible` read of `Opportunity`. The field is `Opportunity.CurrencyIsoCode`.

What the sample says and does not say: the share of wrong references at each tier is 0 of the references read, and
with 41 at `probable` and 25 at `possible` that is a small number to rest a share on. A kind or a tier that is
rare in the codebases is over-represented on purpose, so the sample does not say how the 272,306 divide. The draw
gives a share to each kind, tier and reader, and none to a way or a resolution: the sample holds no reference with the
way `sosl` (22 of the 272,306) or `credential` (1), none that is `unresolved` (92), 4 of `action` and 3 of
`attribute`. A reference the analysis does not report cannot be drawn: the search below is for those.

**With the model of the standard objects** (added on 13 December 2026, records 0187 and 0188). A repository is analysed
with the model of the standard objects that the engine ships since then, and the sample was drawn without it. The
model adds references, which move every reference after them in the shuffle, so the sample is not drawn again:
`extraction-corpora-sample.test.ts` holds the draw against the analysis without the model, and what the analysis
reports against the analysis with it, each reference by its place, its ends, its kind, reader and way, with its
resolution and the tier the model gives it. `[run]` 20 of the 400 go from `probable` to `confirmed`, numbers 16, 18, 20
to 23, 26, 46, 199, 202, 216, 229, 260, 265, 317, 326, 364, 366, 367 and 373: fields of contacts, accounts, campaigns,
opportunities, contact roles of opportunities and stages of opportunities, which no file of the codebase defines and
the model holds, read, written or queried in Apex. Nothing else of the sample moves, and each stays right. The file of
the sample keeps the tier each was drawn with, and the commands of `pnpm run corpora:proof` analyse without the model,
as the proof was made, so that they print what this note records. [model-moves.md](../gate/model-moves.md) has what the
model moves in the codebases.

## The search for missed names

`[run]` `pnpm run corpora:proof missed npsp eda`, as the trial searched
([apex-trial.md](../phase-0/apex-trial.md#a-check-for-references-that-are-missed)). The search takes every word of the
classes and triggers that ends like a custom name (`__c`, `__r`, `__e`, `__mdt`, `__x`, `__b`, `__share`, `__history`)
and stands outside a comment. A place is covered where a reference of Apex starts at it, where a warning of the analysis
stands at it, or where a warning of its line names the word among the names it did not follow. Each place that is not
covered is sorted into a reason by the text of its line around it, and 15 places of each reason, drawn with the seed,
were read with their source. The command prints the counts of the tables below, each with how many of its places stand
in a class that the analysis marks as a test. `--all` prints every place, and the other counts of this section (239,
160, 42 of 137, 91 and 46) were counted in that listing.

| | NPSP | EDA |
| --- | --- | --- |
| Words with a custom ending | 39,304 | 17,673 |
| of them in quotes | 3,391 | 507 |
| Not covered, before the correction of `SObjectType` | 3,001 | 455 |
| of them outside quotes | 199 | 30 |
| Not covered now | 2,842 | 455 |
| of them outside quotes | 40 | 30 |
| of them in a class the analysis marks as a test | 1,179 | 354 |

The search finds a name where it is written. The analysis puts a name of a text where the code uses the text: the
characters of a constant stand where a member uses the constant, and those of a text that a method gives back stand
at each call of the method (record [0090](../../adr/0090-the-resolver-of-apex-reads-names-in-texts.md)). Such a
name is read and still not covered where it is written. `RD_RecurringDonations.strQueryRDNoWhere` of NPSP builds a
query of `npe03__Recurring_Donation__c` and gives it back: the analysis reads the object at each of its four calls,
and the search counts the name in the method as not covered.

**Outside quotes.**

| Reason | NPSP | of them in tests | EDA | of them in tests | What it is |
| --- | --- | --- | --- | --- | --- |
| A field after an index of a child relationship of no known object | 21 | 4 | 0 | 0 | `thisOpp.npe01__OppPayment__r[0].npe01__Scheduled_Date__c`. The object of `npe01__OppPayment__r` is of a package that NPSP does not hold. The analysis warns `PATH_NOT_FOLLOWED` at the relationship, and the warning stands for the field after it, which it does not name. |
| A field of a subquery through a child relationship of no known object | 17 | 17 | 0 | 0 | The same in a query: the warning of the subquery stands for its fields (record 0090, point 6). |
| The object before a child relationship in a subquery | 0 | 0 | 30 | 19 | `(SELECT Id FROM Address__c.Accounts__r)` within a query `FROM Address__c`. The outer query reads the object, which is the same. Nothing is missed. |
| A class literal of a token | 2 | 0 | 0 | 0 | `DataImportBatch__c.SObjectType.class.getName()`, a text for a message of an error. It gives the name of the class `Schema.SObjectType` and reads nothing of the object when it runs, but the class does not compile without the object. The analysis gives no reference. |

**In quotes.**

| Reason | NPSP | of them in tests | EDA | of them in tests |
| --- | --- | --- | --- | --- |
| A key or an element of a collection | 1,579 | 512 | 49 | 45 |
| Handed to a method that adds the prefix of the package | 371 | 182 | 128 | 106 |
| The value of a field of a record | 181 | 157 | 61 | 22 |
| A part of a query or a list of fields | 154 | 22 | 35 | 19 |
| An argument of a call that the analysis does not read as a name | 137 | 57 | 1 | 1 |
| A sentence | 94 | 94 | 57 | 57 |
| Kept in a variable | 70 | 22 | 17 | 17 |
| A value an assertion expects | 58 | 58 | 22 | 22 |
| A part of a query or a list of fields, near a path of a text that was not followed | 44 | 6 | 6 | 0 |
| A merge field of a format | 39 | 28 | 0 | 0 |
| Compared with a value | 36 | 14 | 0 | 0 |
| The end of a text whose start is not known | 32 | 4 | 49 | 46 |
| A value of a choice | 5 | 2 | 0 | 0 |
| Given back by a method | 2 | 0 | 0 | 0 |
| All | 2,802 | 1,158 | 425 | 335 |

What the samples showed, by kind:

- **Words, not names the code uses.** A sentence is a message, most often that of an assertion
  (`'Address__c should be deletable'`). A value an assertion expects, or a value the code compares with
  (`handler.Object__c == 'npe01__OppPayment__c'`, `soql.contains('npo02__NumberOfClosedOpps__c')`), is data: the code
  reads nothing by it. These are 188 places of NPSP, 166 of them in tests, and 79 of EDA, all in tests.
- **Names the code keeps as data, which the analysis does not follow there.** A field in a list, a set or a map
  (`CRLP_DefaultConfigBuilder` holds the default configuration of the rollups of NPSP in maps, 239 places;
  `RLLP_OppRollup_UTIL` sets of fields, 160; selectors lists of fields for a builder of queries), a name kept in a
  variable of a class or in the value of a field of a record (`Object__c = 'Relationship__c'`, the object a trigger
  handler of EDA runs on; `Source_Field__c = 'npo02__TotalOppAmount__c'`, the field a level of NPSP reads), a part of a
  query that a method builds in a variable of its class or hands to a builder (`.withWhere('Verified__c = false')`), a
  name after a part that is not known (`prefix + 'Primary_Organization__c'`), and a name handed to
  `UTIL_Namespace.StrTokenNSPrefix`, which puts the namespace of the package, kept in a variable of the class, in front.
  Record 0090 says that these are not followed: a variable of a class that is no constant, a list or a map the code
  fills in, a field of a record (points 3 and 7). A merge field of a format is of the same kind: the formats that NPSP
  fills in to name a household (`'{!LastName} Family'`), a recurring donation or its opportunities (`RD2_NamingService`,
  `{!npe03__Amount__c}`) are texts whose names NPSP takes out and reads from the record when it runs, which the analysis
  does not follow either; 28 of the 39 are in tests. Where the code at last reads or writes by such a name, in a query,
  with `get` or `put` of a record, the analysis gives a `possible` reference to the object where it knows the object,
  and a `PATH_NOT_FOLLOWED` where it does not. `ContactSelector` of NPSP gives both: where its query runs, at line 62, a
  warning names the fields of the text that the method it calls builds at lines 70 to 72, and another stands where the
  query of a builder runs, whose object is not known there. The search counts a place up to 12 lines from a warning of a
  text as near it, which is why 44 places are "near" a warning. So an answer about such a field does not hold the
  member, and an answer about its object holds it or says that it may miss something. The samples showed this where the
  use was followed; it was not followed for each place.
- **Names handed to a describe helper, missed without a warning.**
  `UTIL_Describe.getObjectLabel('npe01__OppPayment__c')` of NPSP and
  `UTIL_Describe.getFieldDescribe('Contact', prefix + 'Primary_Organization__c')` of EDA name an object and a field that
  the helper describes. Both helpers keep the global describe and the describes of objects in variables of their class
  (`gd`, `objectDescribes`) and take the object out of them with `get`. The analysis follows the text into the helper
  (record [0091](../../adr/0091-the-resolver-of-apex-reads-texts-from-the-calls.md)), but a `get` of a map that a
  variable of a class holds is no describe to it, so nothing says that the call names an object, and no warning stands
  there. 91 places of NPSP and 46 of EDA that are not covered stand on a line that calls `UTIL_Describe` or
  `UTIL_Describe_API`. That is a lower bound: a name can reach a helper in a way no line shows, as the constant
  `RD_SOBJECT_NAME` of `STG_PanelRDHealthCheck` of NPSP, which is handed to the helper further down,
  `HH_Container_LCTRL.isDeletable`, which hands its argument on to it, and the calls within `UTIL_Describe` of EDA. An
  answer about such an object or field does not hold the member that calls the helper, and does not say that it may miss
  it. This is the one cause the samples showed that leaves no trace in an answer. The places were not followed one by
  one, so it need not be the only one. It is not corrected here: reading `get` of a map by its declared type,
  `Map<String, Schema.SObjectType>`, would be a new rule of the resolver, and the plan of the phase does not have it
  (see below).
- **An argument of a call** is mostly one of the two cases before: a describe helper of NPSP, which 42 of the 137 are,
  or a builder of test data (`new CMT_Field('Filter_Group__c', ...)`, which writes the text of a record of custom
  metadata for a test). `TDTM_ProcessControl.toggleTriggerState('npe01__OppPayment__c', ...)` names the object of a
  trigger handler as data.

## Calls against apex-ls

`[run]` The summaries of `apex-ls` 6.4.0 for Apex Recipes were made on Java 21 with the probe of the Phase 0 trial,
which is not in this repository (record [0018](../../adr/0018-apex-analysis-foundation.md)), and held against the
calls of the analysis with `pnpm run corpora:proof calls <summaries>`, as the trial held its own
([apex-trial.md](../phase-0/apex-trial.md#calls-compared-with-apex-ls-on-java)). An edge is the class it starts in,
the member (a constructor, an initialiser and the body of a trigger as one member without a name), the class of the
target, the name of the method and the number of its arguments. Only the edges of apex-ls to a type of the codebase
count.

| | Phase 0 trial | Phase 3 |
| --- | --- | --- |
| Edges of apex-ls to a method of the codebase | 766 | 766 |
| Of them, calls of the analysis | 751 (98.0%) | 751 (98.0%) |
| The others | 15 | the same 15 |
| Calls of the analysis, as edges | 859 | 1,024 |
| Edges only the analysis has | 108 | 273 |

- **The 15** are `name()` of an enum value of the codebase, 14 in `EncryptionRecipes` and one in `LogMessage`.
  Salesforce gives every enum value that method. The analysis reads `AesAlgorithm.AES256.name()` as a read of the
  enum (record [0089](../../adr/0089-the-resolver-of-apex-reads-calls.md)) and has no method `name` to call.
- **The 273 only the analysis has**: 194 are calls of a constructor, or of a class that declares none, which the
  summaries of apex-ls do not list as edges to a method. 4 start in a constructor, an initialiser or the body of a
  trigger, which apex-ls does not list either. 75 are the calls at `probable` that the analysis adds to each override
  and implementation a call can reach (record 0089). None is anything else. The trial had 104 and 4 of the first two
  and none of the third.

## The times and the memory

`[run]` `pnpm run bench:corpora npsp eda --apex-copies 4` ([bench/README.md](../../../bench/README.md)), three runs
of each command, each in a workspace of its own, with the built commands and the default heap of Node.js. The time is
that of the whole command, from the start of its process to its end, and the memory the most its process held, the
peak of its resident set, which holds Node.js, the parser and SQLite besides the heap. The made-up source is NPSP
with every class and trigger copied four times into a folder of its own under other names, so that each copy calls
the classes of its copy and reads and writes the fields of NPSP. Other work ran on the machine during part of the
runs, so a time may be higher than on a machine that does nothing else.

| | NPSP | EDA | NPSP, Apex copied 4 times |
| --- | --- | --- | --- |
| Files, megabytes | 12,056, 31.3 | 6,438, 13.4 | 20,544, 87.2 |
| Classes and triggers, lines of Apex | 1,061, 318,013 | 638, 147,965 | 5,305, 1,590,065 |
| Components, of them analysed | 29,761, 20,419 | 11,868, 7,008 | 106,161, 96,819 |
| References | 155,802 | 60,711 | 757,050 |
| Database, megabytes | 39.3 | 15.4 | 135.1 |
| `snapshot`, seconds | 16.99 to 20.24 | 6.72 to 7.91 | 61.04 to 70.94 |
| `analyse`, seconds | 15.99 to 16.72 | 5.84 to 6.23 | 53.04 to 59.33 |
| `coverage`, seconds | 0.19 to 0.23 | 0.14 to 0.20 | 0.21 to 0.30 |
| `impact` of the field with the longest answer, seconds | 0.20 to 0.33 | 0.20 to 0.23 | 0.48 to 0.62 |
| the same with `--json` | 0.22 to 0.33 | 0.22 to 0.23 | 0.49 to 0.64 |
| `impact` of a field with one result | 0.22 to 0.24 | 0.17 to 0.20 | 0.22 to 0.29 |
| `impact` of the class with the longest answer | 0.42 to 0.47 | 0.25 to 0.33 | 0.37 to 0.47 |
| Most memory of `snapshot`, MiB | 692 | 565 | 1,649 |
| of `analyse` | 685 | 485 | 1,620 |
| of `impact`, the most of the four questions | 141 | 99 | 196 |

The field with the longest answer is `npe01__Contacts_And_Orgs_Settings__c.Opp_RecTypes_Excluded_for_Payments__c` in
NPSP (1,759 results, 8,691 in the made-up source) and `Hierarchy_Settings__c.Account_Processor__c` in EDA (1,772).
The classes are `UTIL_CustomSettingsFacade` (4,551) and `UTIL_Describe` (2,102). Every snapshot was complete, its
analysis complete, and no file of Apex failed.

- **Pass mark 6 holds.** A snapshot of NPSP takes 17.0 to 20.2 seconds and at most 692 MiB, under 60 seconds and
  1.5 GB. The trial of Phase 0 held 430 to 436 MiB for the model of the files alone, in a process of its own.
- **Apex made a snapshot slower.** NPSP took 3.2 to 4.3 seconds in Phase 2, with 11,722 components. Now every
  member of a class is a component as well, and its 1,061 classes and triggers are parsed, resolved and stored with
  their references. The analysis alone takes 10.9 seconds of it (see above).
- **The made-up source of 1.6 million lines takes 61 to 71 seconds and 1,649 MiB**, 1.61 GiB. That is above both limits
  of pass mark 6, which are set for NPSP and not for this source. Five times the lines of NPSP take about three and a
  half times the time and 2.4 times the memory. It finished with the default heap of Node.js on a machine with 15 GB. On
  a machine with less memory, where Node.js gives the heap less, it was not run, and which part of the process holds the
  memory was not measured. The made-up source is no org: an org with this much Apex has more of everything else too.
- **Answers stay quick.** No `impact` took more than 0.5 seconds on NPSP and EDA, or 0.65 seconds on the made-up
  source, and none held more than 200 MiB.
- **Answers about classes are long.** The plan names the risk that calls make answers long, in a framework of triggers
  where almost everything calls almost everything. What refers to each class of NPSP was asked (1,032 of its 1,035
  classes; a name that fits two components, which 3 do, is not asked): the median answer holds 27 results, the ninetieth
  percentile 315, and the longest 4,551, which is `UTIL_CustomSettingsFacade`, the class that every part of NPSP asks
  for its settings. In EDA (600 of its 601 classes): 20, 138 and 2,102. The plan meets the risk with the depth of an
  answer, a limit and a word on which results come only through calls. Of these, `--depth` exists, with
  `--min-confidence`; no option limits the number of results, and no answer says which results come only through calls
  ([cli.md](../../cli.md)). Whether answers of this length can be read, and what to build for it, goes to the maintainer
  at the close of the phase, as the plan says.

## What was corrected

- `SObjectType.X` without `Schema`, above, in the resolver, with a case in the test of the resolver and a
  sentence in record 0087. The counts of the test of the codebases (`extraction-corpora.test.ts`) moved with it:
  NPSP 226 more references with the way `token` and 7 more `text`, PMM 18 and 12, V4S 14 and 19, and EDA 2 more
  `token`, of standard objects. Each new `text` is a field of a field set that the code names through such a token.

## What is not done

- **No person read the sample.** The author read the 400 once, and the sub-agent that reviewed the pull request read 40
  of them again, all with the same verdict. Question Q5 of the plan puts the reading of 20 references by a person into
  the test plan of the phase.
- **The two references that are not precise are not corrected.** A token of a field handed to `get` through the
  value of a map, and a `final` variable of a class that is not `static`, are not followed. Neither changes an
  answer about a field that the sample saw: the first is `Id`, which gives nothing, and the second is
  `CurrencyIsoCode`, a field of Salesforce. Both stay `possible` reads of their object, which an answer about the
  object holds.
- **Names handed to a describe helper are missed without a warning**, at 91 places of NPSP and 46 of EDA at least.
  Reading `get` of a map whose declared type is `Map<String, Schema.SObjectType>` as naming an object, `probable`, would
  read them through the calls, as record 0091 reads any text a method is handed. That is a new rule of the resolver with
  a decision record, outside the plan of this phase, and is left to the maintainer.
- **The class literal of a token** (`DataImportBatch__c.SObjectType.class`, 2 places of NPSP) gives no reference,
  though the class does not compile without the object.
- **The search looks where a name is written**, and the analysis puts a name of a text where the text is used. A place
  that is read elsewhere still counts as not covered, so the counts above are higher than what is missed.
- **The search counts only words with a custom ending.** A standard field or object that the analysis misses is not
  found by it, as the plan says. The sample covers the standard names the analysis reports, not those it misses.
- **The reasons of the search are sorted by patterns of text.** Their counts are near, not exact, and only a sample
  of each reason was read.
- **No org was measured.** The times and the memory are those of repositories on a disk. The made-up source is not
  an org: its copies of classes read and write the fields of NPSP, and none of its files is large.
