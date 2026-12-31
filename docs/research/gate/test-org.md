# What the test org showed in the runs of the gate

The runs of "Live org" made while the correctness gate is built ([plan](../../plans/correctness-gate.md)), and what each
showed of a change of the gate. Each claim is marked with the run it comes from, or `[my reading]` where the log does
not say it alone. The log of a run counts what is not of the fixture project and does not name it.

## 1. Run 48: the three components of the gate in the test org (records 0155, 0156 and 0157)

Run 48 ran the step `deploy and read` on 10 December 2026 at 09:59 UTC, at the commit of pull request 215 (`27190bc`).
It is the first run with the trigger and the two classes that work package 2 of the gate added to the fixture project:
the run before it, run 47, only logged in, at an older commit `[my reading]`.

**The deploy** `[run 48]`. It ended as `Succeeded` after 57 seconds. Salesforce counted 160 components of the fixture
project, deployed 160 and found no errors. Of them, 3 were new in the org, 32 were changed and 125 were as they were.
The log counts the new ones and does not name them. They are the trigger `InvoiceLineLimit` (record
[0155](../../adr/0155-the-reader-repairs-a-statement-that-starts-with-trigger.md)) and the classes
`InvoiceGatewayClient` (record [0156](../../adr/0156-a-call-on-a-value-reaches-fewer-methods-of-the-snapshot.md)) and
`InvoiceResaver` (record [0157](../../adr/0157-dml-on-records-of-a-text-writes-as-the-text-reads.md)), the three
components the project gained since run 39, the last run that deployed it `[my reading]`: from that commit to `27190bc`
the project gained their six files and lost none. Salesforce took the trigger whose statement starts with `Trigger.`.

**The read** `[run 48]`. The snapshot took 291.0 seconds and was `partial` because of 6 components that are not of the
fixture project, 2 fields, 2 objects and 2 record types that the org lists and does not hand out. Run 42 counted 6 such
components too ([section 10 of the note of Phase 4](../phase-4/real-org.md)). The fixture project was whole in it: 160
components listed by the org and retrieved. Of its 194 files, 63 were the same byte for byte. By what they mean, 116
were the same as in the repository, 77 the same but for defaults the table of the engine explains, and 1 different only
by the user of the outbound message. The comparison of the engine found 79 components the same, 79 the same but for
defaults and 2 changed only by the user of the outbound message. Run 42 found 76, 79 and 2 of 157 components, and 110,
77 and 1 of 188 files ([section 10 of the note of Phase 4](../phase-4/real-org.md)): the three new components and their
six files are the same `[my reading]`.

**The cross-check** `[run 48]`. The Dependency API gave 729 rows in 26 requests, and no answer showed that a row was
missing. 347 rows were compared, which are 346 pairs of components: the analysis has 335, has 6 as a reference to a part
of the object Salesforce names, does not read 3 that an expression names, gives nothing on purpose for 2 to a type of
Apex that holds no metadata, and missed 0.

- **Record 0155.** The test org reports both pairs of the trigger `InvoiceLineLimit`: to the object it is on and to the
  field `Status__c` of the line that it reads. The analysis misses neither, so it read the trigger as the org hands it
  out, and not as `APEX_MALFORMED`.
- **Record 0156.** The test org reports no pair of `InvoiceGatewayClient`, and the references that only the analysis
  has, of a kind Salesforce reports, hold none of it. What the record changes is not shown by the run: the log counts
  the warnings of the analysis (`PATH_NOT_FOLLOWED`: 28) and names no component of them.
- **Record 0157.** The test org does not report the pair from `InvoiceResaver` to `Invoice__c`, which DML writes on
  records that only a text names. The step lists it with the references only the analysis has, which is no error. The
  test org reports no pair that only a text names: the log lists each of the 29 pairs of the key whose only way is
  `text` as missing in the rows, as run 31 found for those of Phase 3 ([the note of Phase 3](../phase-3/real-org.md),
  section 3).
- **Record [0136](../../adr/0136-apex-names-labels-pages-and-what-it-cannot-read.md).** Run 48 is the first deploy
  since the class `InvoiceArchive` gained the two methods that name the custom label `Overdue_Notice` and the page
  `InvoiceDetail` as tokens. The test org reports both pairs, and the analysis has both.
- **Record [0160](../../adr/0160-the-pages-an-application-assigns-are-read.md).** Run 48 read the test org before the
  version that reads applications. The Dependency API gave 9 rows from applications, 3 of applications the org lists and
  6 of applications it does not list, and the step did not compare them: they are among the 106 rows from a type that
  was not analysed then, with 93 of layouts. It gave 9 rows to Lightning pages, and no row to a tab, though the
  application `Billing` of the fixture project shows the tab of `Invoice__c`. The log names no component outside the
  fixture project, so it does not show which pairs these rows are, nor whether the rows to pages are those of the
  applications. Once applications are read, the 3 rows of listed applications are compared, and a pair the analysis
  misses there makes the step `read` fail. The 6 rows of applications the org does not list are counted with the rows
  whose component is not matched `[my reading]`.

The step ended with its two warnings, as in run 42, and with no error: the snapshot of the org is not complete and the
fixture project is whole in it, and fields of the project are not in the descriptions the org gave of their objects, 51
of 59, among them `Invoice_Line__c.Status__c`, which the trigger reads. The test org still reports the pair of the
trigger and that field.

## 2. Run 49: what the chunks of a snapshot change (record 0154)

Run 49 ran the step `chunks` on 10 December 2026 at 10:33 UTC, at the commit of pull request 216 (`3574e1f`). The step
takes three whole snapshots of the test org, the first and the third with the chunks a snapshot plans and the second
with smaller ones, and compares them with `orglens compare` (`packages/engine/test/live/chunks-org.ts`, record
[0154](../../adr/0154-a-translation-differs-with-its-chunk.md)).

**The snapshots** `[run 49]`. Each was `partial`, as every snapshot of the test org is (section 1). The org listed 1,798
components each time. The first took 176.1 seconds in 2 chunks of a weight of 3,000 at most, 3 after the splits of
failed retrieves; the second 203.7 seconds in 5 chunks of a weight of 1,000 at most, 6 after the splits; the third 163.1
seconds in the same chunks as the first.

**What the chunks change** `[run 49]`. 52 components differ for the chunks alone: the second snapshot holds them
otherwise than the first and the third, which hold them alike. They are translations, `CustomFieldTranslation` 49,
`CustomObjectTranslation` 2 and `Translations` 1, and 49 of them are held by one side only. The log counts 14
differences of their files in all. The comparison of the first and the second snapshot counts the same 52 in
`retrieveDependent`, so every such difference is of a type that record 0154 lists, and the step printed no warning of a
type outside the lists.

**What the org changes** `[run 49]`. The org handed out 1 component otherwise in the first and the third snapshot, whose
chunks were planned alike, with 3 differences of its files: a component of the type `CleanDataService`, which is outside
the logic tier and not analysed. In runs 45 and 46 a component of that type differed in the same way ([sections 13 and
14 of the note of Phase 4](../phase-4/real-org.md)): a snapshot of the test org can differ from another in it without a
change of the org and without a change of the chunks.

This is the difference between snapshots of one org that the point "What a chunk changes" of work package 1 of the
[plan](../../plans/correctness-gate.md) waits for: my reading of run 45, that an org hands out a translation with only
the entries of what else its retrieve asks for, holds here for the three types `[my reading]`. The plan brings the
choice between retrieving a translation with what it translates and leaving the type out of the comparison to the
maintainer with these numbers, and step 1 of the faster refresh (record
[0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md)) waits for it.

## 3. Run 50: the flow through a lookup and the page of an application (records 0159 and 0160)

Run 50 ran the step `deploy and read` on 10 December 2026, started at 15:52 UTC, at the commit of pull request 219
(`9b97e6e`). It is the first run with the flow `Invoice_Line_Orphan`, which record
[0159](../../adr/0159-a-flow-reaches-the-object-of-a-lookup-through-the-field.md) added to the fixture project, and the
Lightning page `Invoice_Record_Page`, which the application `Billing` assigns since record
[0160](../../adr/0160-the-pages-an-application-assigns-are-read.md), and the first read by the versions that count a
pair of a flow through a lookup and read applications.

**The deploy** `[run 50]`. It ended as `Succeeded` after 52 seconds. Salesforce counted 162 components of the fixture
project, deployed 162 and found no errors. Of them, 2 were new in the org, 32 were changed and 128 were as they were.
The two new ones are the flow and the page, the two components the project gained since run 48 `[my reading]`.

**The read** `[run 50]`. The snapshot took 262.2 seconds and was `partial` because of 6 components that are not of the
fixture project, as in run 48 (section 1). The fixture project was whole in it: 162 components listed by the org and
retrieved. Of its 196 files, 64 were the same byte for byte. By what they mean, 117 were the same as in the
repository, 78 the same but for defaults the table of the engine explains, and 1 different only by the user of the
outbound message. The comparison of the engine found 80 components the same, 80 the same but for defaults and 2 changed
only by the user of the outbound message. 51 of the 59 fields of the project were not in the descriptions the org gave
of their objects, as in run 48: the warning is the same.

**The cross-check** `[run 50]`. The Dependency API gave 791 rows in 26 requests, and no answer showed that a row was
missing. 355 rows were compared, which are 354 pairs of components: the analysis has 341, has 6 as a reference to a part
of the object Salesforce names, does not read 3 that an expression names, gives nothing on purpose for 2 to a type of
Apex that holds no metadata, has 1 from a flow through a lookup field that leads to the object, has 1 from an object to
a page through an application that assigns it, and missed 0.

- **Record 0159.** The test org reports the pair from the flow `Invoice_Line_Orphan` to the object `Invoice__c`, which
  the flow reaches only through the lookup field of the line. The step counts it with the pairs through a lookup.
- **Record 0160.** The test org reports the pair from the object `Invoice__c` to the page `Invoice_Record_Page`, which
  the application assigns to its records, and no pair from the application to the page. The step counts the first with
  the pairs through an application, and lists the reference from the application to the page with the references only
  the analysis has, which is no error. The log counts 3 rows from applications the org lists and 6 from applications it
  does not list. The 6 are the rows with an end that is no listed component, and the 3 are among the rows compared, none
  of them missed `[my reading]`: the log adds up to its 791 rows that way. Of the references only the analysis has, 3
  more are from applications that are not of the fixture project to a Lightning page: the test org reports no pair from
  an application to the page it assigns `[my reading]`.

## 4. Run 51: the validations of the commit `delete-page` (record 0162)

Run 51 ran the step `validate` on 10 December 2026 at 16:00 UTC, at the same commit as run 50. It sent 35 check-only
deploys in 7 minutes: the 33 of run 39 ([section 5 of the note of Phase 4](../phase-4/real-org.md)), and 2 of the commit
`delete-page`, which key v5 added with record 0160. Salesforce made nothing of them.

**28 of the 35 ended as the key says, 5 in part and 2 not** `[run 51]`. Of the 33 validations of run 39, 27 ended as the
key says, 5 in part and 1 not, where run 39 read with the corrected key would give 28, 4 and 1. Salesforce took and
refused the same ones as in run 39. The one that moved is validation 3, the delete of the object `Tax_Code__c`: the step
found the validation rule `Invoice__c.Tax_Rate_Matches_Code` in the whole text of its problem in run 39, and no
component of the project in run 51, so it is in part as the key says, with 1, 2, 10 and 31. The everyday words the log
shows of the problem are alike in both runs, and why the step found the rule only once is not known. Validation 15, the
record type, is not as the key says, as in run 39. The two of `delete-page`:

- 34, the delete of the page `Invoice_Record_Page` alone: **Salesforce refused it** with one problem of a form the step
  does not know. Its everyday words are "You … an … the … in … and … to … it. … in …", and it names the page and no
  component that refers to it. The key has no verdict for it: the only component that refers to the page is the
  application, which the commit deletes as well, and which is still in the org when the page is validated alone. I
  read that Salesforce does not delete a Lightning page while an application assigns it `[my reading]`: the words do
  not say so, and the page is assigned by nothing else of the project.
- 35, the delete of the application `Billing` alone: Salesforce took it, as the key says. The two permission sets and
  the profile that make the application visible are reached.

The rules of the engine had no line for an application, so an answer about the delete of the page gave the application
`unknown`. Record [0162](../../adr/0162-an-application-refuses-the-delete-of-the-page-it-assigns.md) adds two: an
application refuses the delete of the Lightning page it assigns, which validation 34 holds in part, and lets the tab it
shows go, which validation 32 holds, in run 39 and in run 51. The step `validate` now counts a component that the commit
takes away as well and that the rules have refuse a validation as one that refuses it, so that validation 34 is in
part as the key says from the next run on `[my reading]`.

## 5. Run 52: the chunks once a translation is retrieved with what it translates (record 0161)

Run 52 ran the step `chunks` on 10 December 2026 at 17:49 UTC, at the commit of pull request 221 (`6ea75b6`), which
holds record [0161](../../adr/0161-a-translation-is-retrieved-again-with-what-it-translates.md): after the chunks and the
retrieve of the access components, a snapshot of an org retrieves every translation again with what it translates. The
step is the one of run 49 (section 2), and warns of every type of which a component differs for the chunks alone where
the comparison does not count it.

**The snapshots** `[run 52]`. Each was `partial`. The org listed 1,802 components each time. The first took 320.2
seconds in 2 chunks of a weight of 3,000 at most, 3 after the splits of failed retrieves; the second 243.2 seconds in 5
chunks of a weight of 1,000 at most, 6 after the splits; the third 239.9 seconds in the same chunks as the first. Each
took longer than in run 49, by 40 to 144 seconds: the retrieves of the translations are new, and the log does not say
how long they took, nor whether the org answered more slowly that day.

**What the chunks change** `[run 52]`. No component differs for the chunks alone: the second snapshot holds each
component as the first or the third does, where 52 translations differed in run 49. The comparison of the first and
the second snapshot counts no translation that differs, and the step printed no warning.

**What the org changes** `[run 52]`. The org handed out 1 component otherwise in the first and the third snapshot,
whose chunks were planned alike, with 6 differences of its files: a component of the type `CleanDataService`, as in runs
45, 46 and 49.

So the translations no longer depend on the chunks in the test org, and nothing else does that the three snapshots
show. Step 1 of the faster refresh (record [0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md)) follows,
as record [0165](../../adr/0165-the-chunks-are-planned-by-the-sizes-of-the-snapshot-before.md).

## 6. Runs 53 to 55: the flow actions, the Visualforce component and the validations (records 0163 and 0164)

Run 53 ran the step `deploy and read` on 10 December 2026 at 20:33 UTC, at the commit of pull request 223 (`7ed9628`),
which holds record [0164](../../adr/0164-a-flow-action-of-another-kind-refers-to-what-it-runs.md). Runs 54 and 55 ran
the steps `deploy and read` and `validate` at 22:34 and 22:47 UTC, at the commit of pull request 225 (`5505bc5`), which
fixes what run 53 showed.

**Run 53** `[run 53]`. The deploy failed and Salesforce made nothing of it: it checked 166 of the 167 components of the
fixture project without an error and refused the flow `Invoice_Desk_Actions`. The log shows only the everyday words of
the problem. The maintainer read it in the Setup of the test org, outside the log: the quick action of the flow asked
for the transaction model `Automatic`, and Salesforce allows only `CurrentTransaction` for one. Pull request 225 gives
the action `CurrentTransaction`, and record 0164 says so.

**The deploy of run 54** `[run 54]`. It ended as `Succeeded` after 76 seconds: 167 components counted and deployed, of
which 5 were new in the org, 32 changed and 130 as they were. The new ones are the two flows and the Aura component of
record 0164 and the Visualforce component and the template of record
[0163](../../adr/0163-a-visualforce-template-refers-to-the-components-it-holds.md) `[my reading]`: the log counts them
and does not name them.

**The read of run 54** `[run 54]`. The snapshot took 356.5 seconds in 3 chunks and was `partial`, as in run 48, for
components that are not of the fixture project. By what they mean, 122 files of the fixture project were the same as in
the repository, 79 the same but for defaults, 1 different only by the user of the outbound message, and 3 different
otherwise:

- the text of the template `Invoice_Lines_Summary`, as a whole, which the log could not describe further;
- the file of the same template, with an element `apiVersion` the org added, which the table of defaults does not
  explain;
- the flow `Invoice_Desk_Actions`, with an element `flowTransactionModel` the org added to its local action
  `Nudge_The_Clerk`, which the table does not explain either.

The comparison of the engine found the same two components changed otherwise, and the others the same, the same but for
defaults or changed only by the user. The file of the template now gives `apiVersion` 65.0 and the local action
`CurrentTransaction`, as the other files and actions of the project do. Whether the org writes those values is not known
`[my reading]`, and the step `read` now describes a text that differs as a whole by its lines, in numbers alone, so that
the next run says more of the template.

**The cross-check of run 54** `[run 54]`. The Dependency API gave 859 rows in 26 requests. 363 rows were compared, which
are 361 pairs: the analysis has 348, has 6 as a reference to a part of the object Salesforce names, does not read 3 that
an expression names, gives nothing on purpose for 2 to a type of Apex that holds no metadata, has 1 through a lookup and
1 through an application, and missed 0. The org reports the pairs of the flows to the quick action, the Aura component
and the outbound message they run, and the pair of the template to the component it holds, as records 0163 and 0164
expected. Of the template, it reports the objects `Contact` and `Invoice__c` and not the two standard fields that its
merge fields read.

**The validations of run 55** `[run 55]`. The step made 37 validations, of 8 commits, in 12 minutes. 28 ended as the key
says, 6 in part as the key says (1, 2, 3, 10, 31 and 34: Salesforce refused them, and the problems name none of the
components that refuse them), and 3 not as the key says:

- 15, the delete of the record type `Credit_Note`: Salesforce refused it whatever refers to it, as in runs 39 and 51.
- 20, the delete of the outbound message `Notify_Ledger`: Salesforce took it, while the flow `Invoice_Ledger_Notice`,
  which sends it, was in the org and the key had the flow refuse it.
- 36, the delete of the Visualforce component `InvoiceLinesTable` alone: Salesforce refused it, and a problem names the
  template that holds it. The key has no verdict for the template, which the commit `delete-component` deletes as well,
  and the rules had no line for it.

Validation 14, the delete of the quick action `New_Line`, was refused with a problem that names `Invoice_Desk_Actions`,
as the key says: runs 39 and 51 took it, before the org held the flow. Validation 22 names the template
`Invoice_Lines_Summary` beside the alert, as a template the email folder holds `[my reading]`: the commit
`delete-configuration` deletes the folder and leaves that template in it, so the folder is not empty either, which can
refuse its delete on its own. The line of the alert still holds, since the problems name the alert. Moving the template
to a folder of its own would keep validation 22 to what it measured before. Validation 3 named no component, where run
39 named the validation rule that refuses it. The others answered as in runs 39 and 51 `[run 55]`.

So the rules of the engine take two lines from run 55: a template refuses the delete of the Visualforce component it
holds (record 0163), and a flow that sends an outbound message as an action lets it be deleted, and breaks (record
0164). Key v5 gives the flow `breaks`. `rules-validations.test.ts` now holds the rules against what run 55 said of all
37 validations, with the names of run 39 for validation 3.

## 7. Run 56: a refresh whose chunks are planned by the sizes of the snapshot before (record 0165)

Run 56 ran the step `refresh` on 10 December 2026 at 23:01 UTC, at `5505bc5`, which holds record
[0165](../../adr/0165-the-chunks-are-planned-by-the-sizes-of-the-snapshot-before.md), step 1 of the faster refresh: a
snapshot of an org that follows another of the same org plans its chunks by the sizes its components had there.

**The snapshots** `[run 56]`. Each was `partial`, and the org listed 1,811 components each time. The first snapshot, in
a workspace with no snapshot before it, planned its chunks by the estimates of the types and took 547.2 seconds in 2
chunks. Five components of the fixture project were then deployed changed. The refresh took over 32 components, 31
classes and 1 Lightning web component, planned the chunks of the others by the sizes of the first snapshot, which held
1,384 of the 1,422 components to retrieve by name, and took 369.1 seconds in 2 chunks. The whole snapshot planned its
chunks by the sizes of the refresh, which held 1,416 of the 1,454, and took 226.3 seconds in 2 chunks. The five files
were then deployed back as the repository holds them.

**What the refresh holds** `[run 56]`. It holds each of the five changes, in the same file as the whole snapshot. Both
hold 5,194 files, and the analysis of each has 5,342 components and 32,469 references. One path differs, of the
component of the type `CleanDataService` that the org handed out otherwise in the first and the whole snapshot, as in
runs 45, 46, 49 and 52, and the step warns of it as it does whenever the org changes a component. So a refresh whose
chunks are planned by other sizes than those of the whole snapshot holds what the whole snapshot holds where the org did
not change, as record 0165 expected `[my reading]`.

**The times** `[my reading]`. The sizes changed no number of chunks in the test org: each snapshot retrieved in 2
chunks, as with the estimates, so the run does not show whether planning by sizes is faster. The first snapshot took
more than twice as long as the whole one in the same number of chunks, and run 54 took 356.5 seconds for its snapshot
`[run 54]`: the time of a retrieve in the test org varies by more than the chunks could change. In run 45 the refresh
took 294.5 seconds and the whole snapshot 204.4 `[run 45]`. A refresh still retrieves what it does not take over, here
1,779 of 1,811 components. Steps 2 to 4 of record [0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md) are
what make it faster.

## 8. Run 58: the aggregate query, the helper of an object and the list of the objects (records 0168, 0170 and 0172)

Run 58 ran the steps `deploy and read` on 11 December 2026 at 07:05 UTC, at `7981557`, which holds the list of the
objects of an org (record [0168](../../adr/0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md)) and two
classes the test org had not held: `InvoiceLineTally`, whose aggregate query groups the lines of invoices by the status
of their invoice (pull request 229), and `InvoiceAccountFilter`, whose helper picks the field that leads to the account
by the object it is handed (record [0170](../../adr/0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md)).

**The deploy** `[run 58]`. It ended as `Succeeded` after 86 seconds: 169 components counted and deployed, of which 2
were new in the org, 37 changed and 130 as they were. The two new ones are the two classes `[my reading]`: the log counts
them and does not name them.

**The read** `[run 58]`. The snapshot took 292.5 seconds and was `partial`, as in runs 48 and 54, for components that
are not of the fixture project. By what they mean, one file of the fixture project differs from the repository where the
table of defaults does not explain it: the text of the template `Invoice_Lines_Summary`, which the step now says differs
only in white space. The comparison of the engine found that template changed otherwise, and 6 components the same with
references that only one of the two analyses found, which make no difference (record
[0117](../../adr/0117-what-run-40-changes-in-the-comparison.md)). Of them, the three classes `InvoiceLineTally`,
`InvoiceTriggerHandler` and `ParserTorture` hold `uses-type`, and the last two `reads` too, to an object the step does
not name, which only the analysis of the org has.

**The list of the objects** `[run 58]`. The org listed 1,752 objects in one request, in 0.6 seconds. The 13 objects the
mock org of the tests lists are all on it, and 1,739 objects only the org lists. The list holds `AggregateResult`, the
type of the rows of a query with an aggregate function `[my reading]`: it is the only name the three classes use as a
type or read that no file of the project and no short list of the model makes an object, and the cross-check agreed the
three pairs Salesforce reports from them to it, where run 54 counted two such pairs in `noMetadata`. So the list made
`AggregateResult` an object to the analysis of the org, which record 0168 left open. Record
[0172](../../adr/0172-a-field-of-the-object-of-an-aggregate-query.md) takes it, and `Name`, off the list for every
reader.

**The cross-check** `[run 58]`. The Dependency API gave 929 rows in 26 requests, and no answer shows that a row is
missing. 369 rows were compared, which are 367 pairs: the analysis has 354, has 7 as a reference to a part of the object
Salesforce names, does not read 3 that an expression names, gives nothing on purpose for 0 to a type of Apex that holds
no metadata, has 1 through a lookup and 1 through an application, and missed 1:
`ApexClass:invoicelinetally -> CustomField:invoice_line__c.status__c`.

Of `InvoiceLineTally`, the API reported six pairs: the object of the lines, the lookup of the line to its invoice and
the status of the invoice, which key v5 holds, the invoice, which the analysis has through its status, `AggregateResult`,
and the status of the line, which the query does not name. So Salesforce reports a field of the object of an aggregate
query that has the name of a field the query reads through a relationship, as finding 11 of the plan took a pair of the
large org to be `[my reading]`. Record 0172 counts such a pair apart, in `ofAggregate`, where the code reads the field
of the same name through a lookup of that object, which a file of the lookup shows, and the mock org reports the
three pairs that key v5 does not hold. With it, the analysis of run 58 would miss nothing `[my reading]`.

Of `InvoiceAccountFilter`, the API reported no pair: the class names every field and object in texts, which the API does
not see, as the mock org expected. Key v5 holds 186 pairs of its entries of Phase 2, of which the API reports 91, and
269 of its entries of Phase 3, of which it reports 204.

## 9. Run 59: the aggregate query counted apart, and the classes of the values that go together (record 0172)

Run 59 ran the steps `deploy and read` on 11 December 2026 at 10:52 UTC, at `def7e2c`, which holds record
[0172](../../adr/0172-a-field-of-the-object-of-an-aggregate-query.md) and the class `BillingRuleRows` of record
[0171](../../adr/0171-the-fields-of-one-record-of-custom-metadata-go-together.md).

**The deploy** `[run 59]`. It ended as `Succeeded` after 60 seconds: 173 components counted and deployed, of which 4
were new in the org, 38 changed and 131 as they were.

**The read** `[run 59]`. The snapshot took 293.0 seconds and was `partial`, as in run 58, for components that are not of
the fixture project. The org listed 1,817 components. As in run 58, one file of the fixture project differs from the
repository where the table of defaults does not explain it, the text of the template `Invoice_Lines_Summary`, only in
white space, and the comparison of the engine found that template changed and 3 components the same with references
that only one of the two analyses found, a profile and two record types.

**The cross-check** `[run 59]`. The Dependency API gave 998 rows in 26 requests, and no answer shows that a row is
missing. 374 rows were compared, which are 372 pairs: the analysis has 356, has 7 as a reference to a part of the object
Salesforce names, does not read 3 that an expression names, gives nothing on purpose for 3 to a type of Apex that holds
no metadata, has 1 through a lookup and 1 through an application, counts apart 1 to a field of the object of an
aggregate query, `ApexClass:invoicelinetally -> CustomField:invoice_line__c.status__c`, and missed 0. So the pair that
run 58 missed is counted apart, as record 0172 expected, and the three pairs to `AggregateResult` are counted as of no
metadata. Read once more with every answer cut off at 30 rows, the rows took 161 requests, came to the
same 998, and the engine called the reading whole.

Of `BillingRuleRows`, the API reported the custom metadata type and the two fields of it that the class reads, and none
of the four objects and fields that the records of the type name in texts, as the mock org reports them.

## 10. Run 60: which dates of change move (records 0174 and 0175)

Run 60 ran the step `dates` on 11 December 2026 at 13:55 UTC, at `852cd4d`, which holds record
[0174](../../adr/0174-the-step-dates-changes-a-component-of-each-type-of-the-project.md): the step changes 23
components of the fixture project, one of each type of the project that a refresh could take over, with two fields and
the profile, and none of the permission set, its group and the muting permission set, which step 3 measures. It sends
them to the test org, and sends them back as the repository holds them, with a listing of the org before and after each
deploy.

**The deploys** `[run 60]`. Both ended as `Succeeded`, after 16 and 25 seconds: 26 components counted and deployed each
time, of which 24 changed and 2 as they were. The org listed 1,817 components of 336 types, 915 with a date of change,
in each of the three listings, and refused to list `ContentWorkspace` each time.

**The dates** `[run 60]`. 23 dates moved from each listing to the next, and no component got a new id, came or went.

- The date moved with both deploys for `ApexClass`, `ApexComponent`, `ApexPage`, `ApexTrigger`,
  `AuraDefinitionBundle`, `CustomApplication`, `CustomField` (of a custom object and of a standard object),
  `CustomLabel`, `CustomPermission`, `EmailFolder`, `EmailTemplate`, `ExternalCredential`, `FlexiPage`,
  `LightningComponentBundle`, `NamedCredential`, `Profile`, `QuickAction`, `ReportType`, `ValidationRule` and
  `WorkflowFieldUpdate`, and Salesforce named each in the answers of both deploys as changed.
- The date of the global value set `Billing_Region` did not move with either deploy, and Salesforce named it in neither
  answer, though its description changed. The step warns of it.
- The org lists the record of custom metadata `Billing_Rule.Default` without a date. Salesforce named it changed in both
  answers.
- Of the components whose file holds a changed part, the date of the object `Invoice__c` did not move with its field and
  its validation rule, and Salesforce named it in neither answer. The object `Account` and the file of the labels have
  no date. The date of the workflow rules of `Invoice_Line__c` moved with their field update.
- The date of the object `Invoice_Line__c` moved with both deploys too, though no file of its folder was sent. The quick
  action `Invoice__c.New_Line` creates its records, and its workflow rules were sent. Which of the two moved it is not
  known `[unverified]`.

The step asked the org 1,032 times and took 60.7 seconds.

**What it changes** `[my reading]`. A refresh took over classes and Lightning web components only (record 0133).
Record [0175](../../adr/0175-a-refresh-takes-over-the-types-whose-dates-moved-in-run-60.md) adds the 13 other types
whose date moved and that a retrieve asks for by their own name. In the listing of run 60 the 15 types hold 176 of the
1,817 components, where the two held 48. The parts of an object, a label and a field update stay out, since the
component a retrieve asks for is their file, and the global value set, the record of custom metadata and the profile
stay out too. Whether a refresh of these types holds what a whole snapshot holds is for a run of the step `refresh`.

## 11. Run 61: the class of the third way of values that go together (record 0173)

Run 61 ran the steps `deploy and read` on 11 December 2026 at 15:40 UTC, at `6e50caa`, the first run that deployed the
class `InvoiceColumns` of record [0173](../../adr/0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md).

**The deploy** `[run 61]`. It ended as `Succeeded` after 53 seconds: 174 components counted and deployed, of which 1
was new in the org, 40 changed and 133 as they were, with no error. The new one is the class `[my reading]`: the log
counts it and does not name it, and the class is the only component the project gained since run 59.

**The read** `[run 61]`. The snapshot took 273.2 seconds and was `partial`, as in run 59: the chunks had ended after
133.5 seconds, the retrieve of the access components took 107.1 seconds, and the descriptions of the objects 16.7. The
org listed 1,818 components, and the 174 of the fixture project were listed and retrieved. As in run 59, the one file
that differs from the repository where the table of defaults does not explain it is the text of the template
`Invoice_Lines_Summary`, only in white space.

**The cross-check** `[run 61]`. The Dependency API gave 1,062 rows in 26 requests, and no answer shows that a row is
missing. 584 rows are of versions of flows that the snapshot does not hold, where run 59 counted 520: they are the 64
rows more. The org holds 58 versions of 8 flows of the project that are neither active nor the latest, where run 59
counted 50, so the deploy of run 61 left one more of each `[my reading]`. 374 rows were compared, which are 372 pairs,
counted as in run 59, and the analysis missed 0. Read once more with every answer cut off at 30 rows, the rows took 169
requests, came to the same 1,062, and the engine called the reading whole.

Of `InvoiceColumns`, the API reported no pair: not the three key v5 holds, the fields `Invoice__c.Amount__c` and
`Invoice__c.Status__c` and the object `Invoice__c`, which the class names in texts only, as the mock org expected.

## 12. Run 62: a refresh that takes over 15 types (record 0175)

Run 62 ran the step `refresh` on 11 December 2026 at 15:51 UTC, at `6e50caa`, which holds record
[0175](../../adr/0175-a-refresh-takes-over-the-types-whose-dates-moved-in-run-60.md), step 2 of the faster refresh: a
refresh takes over 15 types where the org lists a component with the id and the date it had.

**The snapshots** `[run 62]`. Each was `partial`, and the org listed 1,818 components each time. The first snapshot took
221.1 seconds in 2 chunks, planned by the estimates of the types. The 23 components of the step `dates` were then
deployed changed, 26 components in all, in 16 seconds. The refresh took 354.0 seconds. It took over 148 components and
retrieved the others in 2 chunks, planned by the sizes of the first snapshot, which held 1,274 of the 1,312 components
to retrieve by name. The whole snapshot took 238.8 seconds in 2 chunks, planned by the sizes of the refresh, which held
1,422 of the 1,460. The 26 were then deployed back as the repository holds them, in 13 seconds.

**What was taken over** `[run 62]`. 148 components: `ApexClass` 35, `ApexPage` 1, `ApexTrigger` 2,
`AuraDefinitionBundle` 1, `CustomApplication` 32, `EmailTemplate` 29, `FlexiPage` 14, `LightningComponentBundle` 1,
`QuickAction` 21 and `ReportType` 12. The refresh of run 56 took over 32 (section 7). Of the other 41 components of the
fixture project of these types, which the step does not change, the refresh took over 41, and each of the 23 changed
components was retrieved, holds its change and is the same as in the whole snapshot.

Ten of the 15 types were taken over. The other five hold only the component the step changes `[my reading]`: the test
org lists one component each of `ApexComponent`, `CustomPermission`, `ExternalCredential` and `NamedCredential`, and of
`EmailFolder` only the folder `Billing` has a date. So the run does not show a component of these five types taken
over, nor the folder taken over under the name the org lists it with (record 0175 point 3), which only the tests hold.
Outside the fixture project, 13 components of the ten types were retrieved and not taken over: `ApexClass` 4,
`CustomApplication` 1, `FlexiPage` 1 and `LightningComponentBundle` 7 `[my reading]`, from the counts of runs 61 and 62.
The log does not say why. It counts 78 components of a package with a namespace, and a refresh retrieves a component of
an installed package every time, so they may be of a package `[unverified]`, though record 0133 says that the test org
holds no installed package.

**What the refresh holds** `[run 62]`. Both snapshots hold 5,206 files, and the analysis of each has 5,360 components
and 32,511 references. Each type is listed, retrieved and analysed alike. The org changed 28 components between the
first and the whole snapshot: the 23 the step changed, the files of the labels and of the workflow rules that hold two
of them, and outside the fixture project one each of `CleanDataService`, `ProfilePasswordPolicy` and
`ProfileSessionSetting`. Only the component of the type `CleanDataService` differs between the refresh and the whole
snapshot, in one path, as the org handed it out otherwise in runs 45, 46, 49, 52 and 56 (section 7). The step printed
its warning that the run does not show pass mark 4 of Phase 4 for what the org changed, and no line of the pass mark, as
in run 56. So the refresh holds what the whole snapshot holds where the org did not change, and step 2 is accepted by
the rule of record [0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md) that record 0175 repeats, as
section 7 read run 56 for step 1 `[my reading]`.

**The times** `[my reading]`. The refresh retrieved 1,312 components by name, where the whole snapshot retrieved 1,460,
and still took 115 seconds longer, as the refresh of run 56 took 143 seconds longer than its whole snapshot. In both
runs the refresh came right after the deploy of the changed files and the whole snapshot after the refresh. Why the
refresh took longer is not known `[unverified]`: the step logs only the time of each snapshot. A refresh still
retrieves every type it does not take over, the objects, the layouts and the permissions with every component they can
give access to among them, and asks for the descriptions of the objects, as a whole snapshot does. Step 3 of record
0150 makes the retrieve of the permissions only where something that gives access changed, but the step `refresh`
changes the profile `Billing_Clerk` each time, so its tools change with step 3. No snapshot of the step asks the
Dependency API, so step 4 does not change its times.

## 13. Run 63: the dates of the four types that give access (record 0176)

Run 63 ran the step `dates` on 11 December 2026 at 18:11 UTC, at `da7dd5f`, which holds record
[0176](../../adr/0176-the-step-dates-changes-the-permission-sets-and-their-group.md): the step changes 26 components,
the 23 of run 60, the permission set `Invoice_Manager`, the muting permission set `Invoice_No_Create` and the group
`Billing_Team`, which holds both permission sets and the muting permission set.

**The deploys** `[run 63]`. Both ended as `Succeeded`, after 25 and 32 seconds: 29 components counted and deployed each
time, of which 27 changed and 2 as they were, with no error. Whether Salesforce calculated the group again is not in
the log, and no deploy was refused or delayed by it. The org listed 1,818 components of 336 types, 916 with a date of
change, in each of the three listings, and refused to list `ContentWorkspace` each time.

**The dates** `[run 63]`. 26 dates moved from each listing to the next, and no component got a new id, came or went.
The dates of `MutingPermissionSet`, `PermissionSet`, `PermissionSetGroup` and `Profile` moved with both deploys, and
Salesforce named each changed in both answers. The other types moved as in run 60: the date of the global value set
`Billing_Region` again did not move, the record of custom metadata has no date, and the date of the object `Invoice__c`
did not move with its parts. The org listed 45 profiles, 8 permission sets, 23 groups and 1 muting permission set, each
with a date. The step asked the org 1,032 times and took 82.4 seconds.

**What it changes** `[my reading]`. Each of the four types shows its date to move with a change of its own, as step 3
of record [0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md) needs. The three changed in one deploy,
so the run does not tell the date of the group moving with its own change from one moving with a change of a set it
holds (record 0176, point 3). Step 3 retrieves the four types together where one of them changed, so that does not
matter to it.

## 14. Run 64: what takes the time of a refresh (record 0176)

Run 64 ran the step `refresh` on 11 December 2026 at 18:13 UTC, at `da7dd5f`, the first run that prints how long each
part of a snapshot took.

**The snapshots** `[run 64]`. Each was `partial`, and the org listed 1,818 components each time. The 23 components were
deployed changed, 26 in all, in 13 seconds, and back in 19. As in run 62, the refresh took over 148 components, the 41
other components of the fixture project of the types a refresh takes over among them, and retrieved each of the 23
changed ones, which hold their change and are the same as in the whole snapshot. Both hold 5,206 files, and the
analysis of each has 5,360 components and 32,511 references. Only the component of the type `CleanDataService` differs
between the refresh and the whole snapshot, in one path, which the org handed out otherwise in the first and the whole
snapshot, as in run 62 (section 12), and the step printed its warning.

**The times** `[run 64]`. In seconds, for the first snapshot, the refresh and the whole snapshot:

| Part                                                         | First | Refresh | Whole |
| ------------------------------------------------------------ | ----: | ------: | ----: |
| To open the workspace and log in                             |   0.2 |     0.4 |   0.4 |
| To list the org                                              |   5.0 |     5.3 |   7.4 |
| To plan the chunks, store the listing and take over files    |   0.0 |     0.1 |   0.0 |
| To retrieve the chunks                                       | 115.3 |   148.0 |  77.2 |
| To retrieve the access components and translations again     | 108.7 |   105.0 |  98.7 |
| To describe and list the objects and end the snapshot        |  17.1 |    17.2 |  11.3 |
| To analyse and store                                         |   1.8 |     1.3 |   1.2 |
| In all                                                       | 248.1 |   277.3 | 196.2 |

The refresh retrieved 1,312 components by name in 2 chunks, and the whole snapshot 1,460 in 2 chunks.

**What it changes** `[my reading]`. The retrieve of the four types with what they can give access to, and of the
translations, takes about 100 seconds of every snapshot of the test org, about half of the whole snapshot. Step 3 of
record 0150 spares the retrieve of the four types where nothing that gives access changed (record
[0177](../../adr/0177-a-refresh-takes-over-the-access-components.md)). The translations are still retrieved, and no run
measured the two apart, so the saving is less than the 100 seconds by an amount not known. The refresh took longer than the whole snapshot
in its chunks alone, though it asked for fewer components: 148.0 seconds against 77.2. Why is not known
`[unverified]`. The refresh came right after the deploy of the changed files, and the whole snapshot after the refresh,
as in runs 56 and 62. The step of record 0177 takes a second refresh, in which nothing changed, and a second whole
snapshot after it, which compares two snapshots that no deploy comes right before.

## 15. Run 65: a refresh that takes over the access components (record 0177)

Run 65 ran the step `refresh` on 11 December 2026 at 21:23 UTC, at `8676242`, which holds record
[0177](../../adr/0177-a-refresh-takes-over-the-access-components.md): a refresh takes over the profiles, permission
sets, permission set groups and muting permission sets where nothing that gives access changed. The step takes a
second refresh and a second whole snapshot after the first pair, before it sends the files back.

**The first pair** `[run 65]`. Each snapshot was `partial`, and the org listed 1,818 components each time. The 23
components were deployed changed, 26 in all. As in runs 62 and 64, the refresh took over 148 components, the 41 other
components of the fixture project of the types a refresh takes over among them, and retrieved each changed one, which
holds its change and is the same as in the whole snapshot. It retrieved the four types again, since the org listed the
profile of the project with another date. Only the component of the type `CleanDataService` differs between the refresh
and the whole snapshot, and the step printed its warning. The org changed 28 components between the first and the
whole snapshot, as in run 62: the 23, the files of the labels and of the workflow rules that hold two of them, and one
each of `CleanDataService`, `ProfilePasswordPolicy` and `ProfileSessionSetting`.

**The second pair** `[run 65]`. The org changed nothing between the first and the second whole snapshot but the
component of the type `CleanDataService`. The second refresh took over 240 components: the 77 of the four types,
`Profile` 45, `PermissionSet` 8, `PermissionSetGroup` 23 and `MutingPermissionSet` 1, and each of the 56 components of
the fixture project of the types a refresh takes over. Both hold 5,206 files, and the analysis of each has 5,360
components and 32,511 references. But 3 paths differ: one of the component of the type `CleanDataService`, and one each
of a component of the types `ProfilePasswordPolicy` and `ProfileSessionSetting`, which the first and the second whole
snapshot hold alike and both snapshots retrieved. The step failed pass mark 6 of the
[plan of the gate](../../plans/correctness-gate.md) on those two. The test org lists one component of each of the two
types `[run 61]`.

**The times** `[run 65]`. In seconds, for the five snapshots:

| Part                                                         | First | Refresh | Whole | Second refresh | Second whole |
| ------------------------------------------------------------ | ----: | ------: | ----: | -------------: | -----------: |
| To open the workspace and log in                             |   0.6 |     1.0 |   0.6 |            0.6 |          0.9 |
| To list the org                                              |  11.0 |    11.5 |  11.3 |           10.9 |         10.9 |
| To plan the chunks, store the listing and take over files    |   0.0 |     0.1 |   0.0 |            0.1 |          0.0 |
| To retrieve the chunks                                       | 130.3 |   205.0 |  92.2 |           49.9 |         89.5 |
| To retrieve the access components and translations again     | 114.0 |   123.0 | 113.1 |           37.7 |        104.3 |
| To describe and list the objects and end the snapshot        |  25.0 |    24.9 |  20.5 |           23.6 |         21.8 |
| To analyse and store                                         |   1.3 |     0.9 |   0.8 |            0.9 |          0.8 |
| In all                                                       | 282.2 |   366.4 | 238.7 |          123.5 |        228.5 |

The second refresh retrieved 1,220 components by name in 2 chunks, and the second whole snapshot 1,460 in 2 chunks.

**What it changes** `[my reading]`. The second refresh took less than the second whole snapshot in both parts it
spares: 37.7 seconds against 104.3 to retrieve the translations alone, against the four types and the translations,
and 49.9 against 89.5 to retrieve the chunks, which no longer held the profiles and permission sets. So the retrieve of
the four types took about 67 seconds of the second whole snapshot, if the translations took as long in both. The two
settings of a profile hold a password policy and the settings of a session. A chunk of a whole snapshot holds them with
the profiles, as the chunks follow the order of the types, and the chunks of the second refresh held no profile. Run
45 showed the same two types differ between a refresh and a whole snapshot whose chunks were planned otherwise (record
[0133](../../adr/0133-what-a-refresh-takes-over.md)). So, as I read the two runs, the org hands out such a setting
otherwise from a retrieve that holds no profile. What differed, the log does not show `[unverified]`. Record
[0178](../../adr/0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md) retrieves them again in every
snapshot, with every profile the snapshot holds. Step 3 waits for a run of the step `refresh` with it.

## 16. Run 66: the settings of profiles retrieved again with the profiles (record 0178)

Run 66 ran the step `refresh` on 11 December 2026 at 23:08 UTC, at `3ec9e3c`, which holds record
[0178](../../adr/0178-the-settings-of-a-profile-are-retrieved-again-with-the-profiles.md): every snapshot of an org
retrieves the settings of the profiles again, with every profile it holds, after the translations.

**The first pair** `[run 66]`. Each snapshot was `partial`, and the org listed 1,818 components each time. The 23
components were deployed changed, 26 in all. As in runs 62, 64 and 65, the refresh took over 148 components, the 41
other components of the fixture project of the types a refresh takes over among them, and retrieved each changed one,
which holds its change and is the same as in the whole snapshot. It retrieved the four types again, since the org listed
the profile of the project with another date. Only the component of the type `CleanDataService` differs between the
refresh and the whole snapshot, in one path, and the org changed it between the first and the whole snapshot: the step
printed its warning. The org changed 26 components between the first and the whole snapshot: the 23, the files of the
labels and of the workflow rules that hold two of them, and the component of the type `CleanDataService`. Neither
`ProfilePasswordPolicy` nor `ProfileSessionSetting` is among them, as they were in runs 62 and 65.

**The second pair** `[run 66]`. The org changed nothing between the first and the second whole snapshot but the
component of the type `CleanDataService`. The second refresh took over 240 components, the 77 of the four types and each
of the 56 components of the fixture project of the types a refresh takes over among them. Both hold 5,206 files, and the
analysis of each has 5,360 components and 32,511 references. Only the path of the component of the type
`CleanDataService` differs, which the org changed in between. So the second refresh holds what the second whole snapshot
holds where the org did not change anything, and the run shows pass mark 6 of the
[plan of the gate](../../plans/correctness-gate.md) for step 3 of record
[0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md), with the warning for that component. Step 3 is
accepted.

**The times** `[run 66]`. In seconds, for the five snapshots:

| Part                                                                       | First | Refresh | Whole | Second refresh | Second whole |
| -------------------------------------------------------------------------- | ----: | ------: | ----: | -------------: | -----------: |
| To open the workspace and log in                                           |   0.7 |     0.6 |   0.6 |            0.8 |          0.6 |
| To list the org                                                            |  11.8 |    10.7 |  11.5 |           11.4 |         11.0 |
| To plan the chunks, store the listing and take over files                  |   0.0 |     0.1 |   0.0 |            0.1 |          0.0 |
| To retrieve the chunks                                                     | 183.3 |   144.4 |  92.5 |           83.8 |        101.3 |
| To retrieve the access components, translations and settings of profiles   | 133.8 |   129.9 | 123.4 |           68.8 |        117.6 |
| To describe and list the objects and end the snapshot                      |  25.2 |    23.9 |  22.4 |           20.8 |         22.4 |
| To analyse and store                                                       |   1.8 |     1.2 |   1.3 |            1.2 |          1.2 |
| In all                                                                     | 356.6 |   310.8 | 251.8 |          186.8 |        254.1 |

The second refresh retrieved 1,220 components by name in 2 chunks, and the second whole snapshot 1,460 in 2 chunks.

**What it changes** `[my reading]`. With the settings of the profiles retrieved with every profile, a refresh that takes
the four types over holds them as a whole snapshot does. The pass of the settings costs the second refresh about 31
seconds: 68.8 seconds against 37.7 in run 65 to retrieve the translations and, now, the settings, if the translations
took as long in both runs. The second refresh took 186.8 seconds against 254.1 for the second whole snapshot. No snapshot
of the step asked the Dependency API, so the cross-check is not in these times. Step 4 of record 0150, the cross-check
of a refresh, is built in record
[0179](../../adr/0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md), with which every snapshot
of the step asks the Dependency API.

## 17. Run 67: a refresh that keeps the rows of the Dependency API (record 0179)

Run 67 ran the step `refresh` on 12 December 2026 at 07:38 UTC, at `9086550`, which holds record
[0179](../../adr/0179-a-refresh-keeps-the-rows-of-the-dependency-api-of-what-it-took-over.md): a refresh keeps the rows
of the Dependency API of the components it took over whose rows the snapshot before read whole, and every snapshot of the
step asks the Dependency API. The maintainer chose on 12 December 2026 to keep the rows type by type, as point 2 of the
record says.

**The first pair** `[run 67]`. Each snapshot was `partial`, and the org listed 1,818 components each time. The 23
components were deployed changed, 26 in all: 24 were changed and 2 were as they were. As in runs 62, 64, 65 and 66, the
refresh took over 148 components, the 41 other components of the fixture project of the types a refresh takes over among
them, and retrieved each changed one, which holds its change and is the same as in the whole snapshot. It retrieved the
four types that give access again, since the org listed the profile of the project with another id or date of change.
It kept 195 rows
of the Dependency API of 104 of the components it took over: ApexClass 35, ApexPage 1, ApexTrigger 2,
AuraDefinitionBundle 1, EmailTemplate 29, FlexiPage 14, LightningComponentBundle 1 and QuickAction 21. The cross-check of
the refresh and that of the whole snapshot were `whole`, with 1,062 rows after 26 requests each. No row is held by one of
them only, and neither misses a pair. Only the component of the type `CleanDataService` differs between the refresh and
the whole snapshot, in one path, and the org changed it between the first and the whole snapshot: the step printed its
warning. The org changed 26 components between the first and the whole snapshot: the 23, the files of the labels and of
the workflow rules that hold two of them, and the component of the type `CleanDataService`. As in run 66, neither
`ProfilePasswordPolicy` nor `ProfileSessionSetting` is among them.

**The second pair** `[run 67]`. The org changed nothing between the first and the second whole snapshot but the
component of the type `CleanDataService`. The second refresh took over 240 components, the 77 of the four types and each
of the 56 components of the fixture project of the types a refresh takes over among them. It kept 227 rows of 112 of
them: ApexClass 36, ApexComponent 1, ApexPage 2, ApexTrigger 3, AuraDefinitionBundle 2, EmailTemplate 30, FlexiPage 14,
LightningComponentBundle 2 and QuickAction 22. Both cross-checks were `whole`, with 1,062 rows after 26 requests each,
no row held by one of them only and no pair missed. Both snapshots hold 5,206 files, and the analysis of each has 5,360
components and 32,511 references. Only the path of the component of the type `CleanDataService` differs, which the org
changed in between. The second refresh took 174.5 seconds, and the second whole snapshot 207.8. So the second refresh
holds what the second whole snapshot holds where the org did not change anything, also in the rows of the Dependency
API, in less time, and the run shows pass mark 6 of the [plan of the gate](../../plans/correctness-gate.md) for step 4 of
record [0150](../../adr/0150-the-refresh-is-made-faster-in-four-steps.md), with the warning for that component.

**Step 4 accepted** `[my reading]`. Record 0179 says that a run of the step "refresh" with it accepts step 4 where pass
mark 6 holds, and it holds. Steps 1 to 3 were accepted by runs 56, 62 and 66 (sections 7, 12 and 16), so the four steps
of the faster refresh are accepted.

**What was kept** `[my reading]`. Of the components a refresh took over, the applications, the report types, the custom
permissions, the credentials, the email folder and the four types that give access kept no rows. The log does not say
why. Point 3 of record 0179 keeps the rows of a type only where the reading before read it whole, and a reading asks for
a type by its name only where a row showed it, the type is on the list `REFERRING_TYPES` of `sources/dependency-api.ts`,
which holds none of these types, or a refresh keeps rows of it. A type of which the org reports no row comes with the
rest, and is not among the types read whole. That the test org reports no row from these types is shown for the four
types that give access, the report types and the credentials (records 0125, 0077 and 0097) and for an application to a
tab (run 48), and not measured for the others `[unverified]`. The counts agree with it: a component without a row is
kept with none and counted, the reading before the second refresh was `whole` and so put nothing in doubt, and still no
application was counted. So such a component keeps nothing, and costs nothing either, since the rest is asked for anyway.
Of the 15 Lightning pages the second refresh took over, 14 kept their rows. The log does not say which page did not, or
why. Since the reading before was `whole` and 14 pages of the type kept their rows, what did not hold is the last
condition of point 3: a row of that page is to something other than a standard object that the org did not list with the
same id in both snapshots. The first refresh kept the rows of all 14 pages it took over, and the one page more the second
refresh took over is `Invoice_Record_Page`, which the first refresh retrieved changed, so it is likely that page, but the
log does not show it.

**The times** `[run 67]`. In seconds, for the five snapshots:

| Part                                                                       | First | Refresh | Whole | Second refresh | Second whole |
| -------------------------------------------------------------------------- | ----: | ------: | ----: | -------------: | -----------: |
| To open the workspace and log in                                           |   0.4 |     0.3 |   0.3 |            0.4 |          0.3 |
| To list the org                                                            |   6.0 |     4.8 |   4.2 |            4.2 |          5.0 |
| To plan the chunks, store the listing and take over files                  |   0.0 |     0.1 |   0.0 |            0.1 |          0.0 |
| To retrieve the chunks                                                     | 138.1 |   182.8 |  91.4 |           63.7 |         73.0 |
| To retrieve the access components, translations and settings of profiles   | 112.8 |   125.0 | 139.1 |           71.6 |        107.1 |
| To ask the Dependency API                                                  |  10.4 |    12.6 |  13.4 |           11.2 |         11.8 |
| To describe and list the objects and end the snapshot                      |  14.1 |    15.1 |  10.4 |           22.2 |          9.2 |
| To analyse and store                                                       |   1.8 |     1.4 |   1.4 |            1.3 |          1.3 |
| In all                                                                     | 283.6 |   342.1 | 260.2 |          174.5 |        207.8 |

The second refresh retrieved 1,220 components by name in 2 chunks, and the second whole snapshot 1,460 in 2 chunks. As
in runs 62, 64, 65 and 66, the first refresh took longer than the whole snapshot after it, here by 81.9 seconds. As in
runs 64 to 66, where the parts were timed, the difference is in the chunks, here more than all of it: 182.8 seconds
against 91.4. The log does not say why.

**What it changes** `[my reading]`. On the test org no type is near the limit, so a refresh asks the Dependency API as
often as a whole snapshot, 26 requests, and the part takes as long, 11 to 13 seconds: step 4 spares no time here, as
record 0179 says. What the run shows is narrower: on the test org, the rows the two refreshes kept, of 104 and of 112
components whose dates did not move, were the rows the org gave the whole snapshots minutes later. Record 0150 had left
that unmeasured. Every type was asked for again, so the rows kept were held against fresh answers as well. Of a type
near the limit, where only the rows of one component kept are asked for again and a changed row may go unseen, the run
shows nothing. Where step 4 spares time is a large org, whose types near the limit a refresh asks for per group of the
components it does not keep, and that is not measured.

## 18. Runs 75 and 77: the model of the standard objects, and 7 files that hold only `(hidden)` (records 0187 to 0189)

Run 75 ran the step `read` on 14 December 2026 at 06:34 UTC, at the commit of pull request 258 (`a7c3755`), the first
with the model of the standard objects (records
[0187](../../adr/0187-the-engine-ships-a-model-of-the-standard-objects.md) and
[0188](../../adr/0188-what-the-standard-model-moves-is-read.md)). The step `read` before it was run 61, at `6e50caa`.
Between the two the engine gained records 0177 to 0188 and newer Salesforce libraries (pull request 254). Run 77 ran the
same step at 08:13 UTC the same day, at the commit of pull request 259 (`1d61148`), which changes only what the step
prints.

**The snapshot** `[runs 61, 75 and 77]`. Each was `partial`, as every snapshot of the test org is (section 1), and took
273.2, 318.5 and 380.5 seconds. Each time the org listed 1,818 components, of which 1,593 came back, with 3,525 parts it
does not list and 78 components of a package with a namespace. The fixture project was whole in each, its 174 components
and 216 files compared as in run 61: of the components, 86 the same, 85 the same but for defaults, 2 changed only by the
user of the outbound message and 1 otherwise.

**The cross-check** `[runs 61, 75 and 77]`. The Dependency API gave 1,062 rows in 26 requests each time, and no answer
showed that a row was missing. 374 rows were compared, which are 372 pairs: the analysis has 356, has 7 as a reference
to a part of the object, does not read 3 that an expression names, gives nothing on purpose for 3, has 1 through a
lookup field, 1 through an application and 1 to a field of the object of an aggregate query, and missed 0. So with the
model the analysis of the test org misses nothing more than before, as pass mark 7 of the [plan of the
gate](../../plans/correctness-gate.md) asks of the step `read`.

**What moved** `[runs 61 and 75]`. Of the references of kinds the Dependency API does not report, `standard-field` went
from 359 to 377 and `name-in-text` from 34 to 36, and no other kind moved. The warnings `PATH_NOT_FOLLOWED` went from 28
to 11. The log counts them and names none, so which record moved which is not shown. The model reaches a snapshot of an
org only for an object the org was not asked to describe and lists. The org was asked to describe the 395 objects the
snapshot holds a file of, among them the standard objects of the snapshot, such as a contact. So the model reaches few
objects here, if any, and these moves can as well come from the other records between the two runs `[my reading]`. The 2
names in texts are more likely of record [0180](../../adr/0180-the-resolver-follows-the-items-of-a-joined-list.md),
which reads the items of a list that a query joins `[my reading]`. The tiers the model moves are not counted by the log.

**Seven errors** `[runs 75 and 77]`. Run 75 had 7 errors `XML_MALFORMED` in the analysis, which run 61 did not have, and
the step said that its comparison was not complete for them too. The log of run 75 could not place them. Pull request
259 made the step print where each lies and the form of its text, and run 77 printed one line for all 7: in `lwc`, 2
levels deep, a name that ends in `.js-meta.xml`, line 1, column 1, a text that holds only `(hidden)`, 8 bytes on 1 line.
So they are files of metadata of Lightning web components, which record
[0183](../../adr/0183-five-readings-that-the-two-codebases-showed-missing.md) began to read for their data sources, and
which Salesforce hands out as it hands out the code of a class of a managed package. The test org holds 7 Lightning web
components only the org holds, and the note `RETRIEVED_WITHOUT_PREFIX` says that 7 of an installed package came back
without its prefix: that the 7 files are theirs is `[my reading]`. Record
[0189](../../adr/0189-a-hidden-file-of-a-lightning-component-is-not-read.md) reads no file of such a component that
holds only `(hidden)`, with the warning `CODE_HIDDEN`, and the step counts the files of that warning. The next run of
the step `read` shows whether the 7 errors are gone, and how many files of the 7 components hold `(hidden)`.

**Run 78** `[run 78]`. It ran the step `read` on 14 December 2026 at 09:43 UTC, at the commit of pull request 260
(`38c860e`), which holds record 0189. The analysis of the test org had no error `XML_MALFORMED`, and 7 warnings
`CODE_HIDDEN` in their place, about 18 files: the step writes "about" of every code, and this count is exact
(`details.count`). The log gives no type of the 7 components. The folders `aura` and `pages` of the snapshot hold 7 and
4 files, as many as the fixture project has there, and the snapshot holds every file of the project, and the org holds 7
Lightning web components that are not of the project, so the 7 are those `[my reading]`. A component has one file of
metadata, so at least 11 of the 18 files are of their JavaScript or their templates, exactly 11 where the 7 files of run
77 are among them `[my reading]`. The log does not say which, nor whether any file of the JavaScript or the markup of a
component was read. The folder `lwc` holds 30 files, 6 of them of the fixture project, so the 7 components have 24 files
`[my reading]`, of which a reader reads at most those of JavaScript, markup and metadata. The step no longer says that
the comparison is not complete because of the analysis, only because the snapshot is partial. Every number that the
paragraphs *The snapshot*, *The cross-check* and *What moved* give for run 77 is the same in run 78, among them the 0
pairs the cross-check missed, but the time of the snapshot, 282.4 seconds. The log counts 49 observations, as in run 77:
7 warnings took the place of 7 errors.

## 19. Run 81: the second folder name, the components the org did not list, and the layouts (records 0226 to 0228)

Run 81 ran the step `read` on 22 December 2026 at 18:49 UTC, at the commit of pull request 304 (`d7d6b4e`). It is the
first run with record [0226](../../adr/0226-a-component-the-org-did-not-list-is-named.md), which names a component the
org did not list, and with record [0227](../../adr/0227-the-folders-of-lightning-email-templates-have-a-second-name.md),
which lists the folders of email templates under a second name. Runs 79 and 80 were started by the schedule, which only
logs in.

**The second name** `[run 81]`. The listing of the test org is as in run 78: 2 folders of email templates, of which 1
came back and the other is `unfiled$public`, and 30 email templates, all retrieved. No listing failed but that of
`ContentWorkspace`, as before. The snapshot was `partial`, as before, and held the same 1,818 listed components and
5,206 files. So a listing under `EmailTemplateFolder` did not fail the listing of this org and added no folder and no
template. The log does not say whether the org answered the second name with a list or refused it with `INVALID_TYPE`:
record 0227 takes both for an org without such folders. The snapshot made 434 requests to the Metadata API where that of
run 78 made 421. The log does not say what each was, and the pull requests 261 to 304 lie between the two runs, so the
13 are not explained here. What a retrieve hands out of a folder of a Lightning email template is not measured by this
run: the listing shows no such folder in the test org.

**The components the org did not list** `[run 81]`. The analysis has 6 warnings `NOT_LISTED`, all of the type
`CustomApplication`: 6 rows of the Dependency API come from applications that the org did not list, as 6 pairs to a
component the org listed, and the reading shows of every type that it read every row of such components. The log counts
55 observations where run 78 counted 49: the 6 more are these `[my reading]`.

**The layouts** `[run 81]`. The org lists 168 layouts and hands out all 168. 98 rows of the Dependency API are not
compared because they come from a component of a type that is not analysed: 93 from a layout, 2 from a lookup filter and
1 each from a Lightning page, a version of a prompt and a custom link. Run 78 gave the same two numbers of layouts.
Record [0228](../../adr/0228-page-layouts-are-read.md) analyses layouts, so the first run of the step with it compares
the 93 rows, which no run did.

**The cross-check** `[run 81]`. 374 rows were compared, which are 372 pairs, the analysis has 356 of them, and it missed
0, as in run 78.

**What else differs from run 78, and was not looked into** `[run 81]`. The org was asked to describe 396 objects where
it was 395, and described 348 where it was 347, with 8,069 fields where it was 8,027. The warnings `CODE_HIDDEN` are
about 24 files where they were about 18. One reference of a flow to an object has two ways where it had one, and the
analysis has 31 references of the kind `standard-object` where it had 30.

## 20. Run 82: the rows of the layouts are compared (record 0228)

Run 82 ran the step `read` on 22 December 2026 at 22:28 UTC, at the commit of pull request 305 (`3aac2e0`), the first
with a reader of page layouts. The fixture project held no layout then.

**The rows** `[run 82]`. 467 rows were compared where run 81 compared 374: the 93 more are the 93 rows of the layouts,
which are 93 pairs. The analysis has all of them, 449 pairs where it had 356, and it missed 0. What the rows name is not
shown, since the layouts are not of the fixture project. The org lists 168 layouts and handed out all of them, as
before.

**What Salesforce does not report** `[run 82]`. The analysis has 2,064 pairs more of the kind `standard-field`, 2,441
where it had 377, and 140 of the kind `other`, of which it had none. They are of layouts, since nothing else changed in
what is read `[my reading]`: so of about 2,300 pairs of a layout that the analysis has, the Dependency API reports 93.
To which types the 140 lead is not shown.

**The warnings** `[run 82]`. The analysis has 4 warnings `NAME_NOT_READ` where it had none, which are of layouts too
`[my reading]`. The log does not say what they name.

**What did not change** `[run 82]`. The 5 rows that are left of types that are not analysed, 2 from a lookup filter and
1 each from a Lightning page, a version of a prompt and a custom link, the snapshot, its files, the comparison with the
fixture project and every other number of the cross-check are those of run 81. The snapshot took 269.1 seconds and 419
requests to the Metadata API, where that of run 81 took 345.2 and 434.

## 21. Run 83: the page layout of the project in the test org, and its validations (record 0228)

Run 83 ran the steps `deploy, read, access, dates and validate` on 23 December 2026 at 07:16 UTC, at the commit of pull
request 309 (`102db2d`). It is the first run with the page layout `Invoice__c-Invoice Layout` in the fixture project.

**The deploy** `[run 83]`. Salesforce counted 177 components, deployed 177 and found no errors: 2 are new in the org, 41
were changed and 134 were as they were. The project gained three components since the last deploy, the two fields
`Replaces__c` and `Footnote__c` and the layout. The org lists 168 layouts, as in runs 81 and 82. So Salesforce had made
a layout of that name with the object, and the deploy changed it `[my reading]`.

**The layout comes back as it is written** `[run 83]`. No difference between the 219 files of the project and those of
the org is of the layout. 2 files differ where the table of defaults does not explain it: the text of the template
`Invoice_Lines_Summary`, only in white space, as before, and the profile `Billing_Clerk`, to which the org adds 85
entries `layoutAssignments`, of which the table explains 82, as entries of layouts the project does not define, and not
the other 3. The log says of the 3 only that they lead to the layout of the invoice. The object has two record types, so
they are the assignment without a record type and one for each of the two `[my reading]`. The profile and the key now
hold the three.

**The rows of the layout** `[run 83]`. 476 rows were compared, which are 474 pairs, 9 more than in run 82, and the 9 are
of this layout. The analysis has all 102 pairs of the layouts, and it missed 0 of any type. Of the 16 pairs that the key
has of the layout, the Dependency API reports these 9: the page `InvoiceDetail`, the seven custom fields of the invoice
that a section or the mini view shows, among them `Replaces__c`, which makes a related list too, and the field
`Invoice_Line__c.Invoice__c`, which makes the related list of the lines. It reports none for the four fields of
Salesforce that the layout shows, as of any other type, and none for the three fields of the line that only the related
list shows, as columns or to sort by. The org of work package 5 reported rows of fields that stand in such a column.
Whether a section named them too was not asked, so no reason of its own is made for a column, and such a pair stays one
of the reason `other` (143 pairs where run 82 had 140).

**The validations** `[run 83]`. The step made 42 validations, of 10 commits, in 4 minutes. 33 ended as the key says, 7
in part (1, 2, 3, 10, 27, 31 and 34) and 2 not as the key says (15 and 38). Those of the layout are the last five:

- 39, the change of `Footnote__c` from a text to a long text, and 40 to 42, the deletes of `Replaces__c`,
  `Status_Rank__c` and `Invoice_Line__c.Value_Text__c`: Salesforce would take each of them while the layout is in the
  org. The layout shows the four fields, makes a related list of the second, shows the record it leads to, and sorts a
  list by the last. So the five lines of the rules for a layout hold, and `reached` stays the verdict of each. A
  validation does not show the layout after the delete.
- 38, the delete of the layout: Salesforce would refuse it, with the everyday words "Cannot … the only …". I read that
  it is the only layout of its object, and that Salesforce keeps one for every object, whatever refers to it
  `[my reading]`. The key had nothing that refers to the layout. It now has the profile, with the verdict `unknown`:
  what becomes of the assignment when Salesforce does delete a layout, of an object with more than one, is not shown.
- 15, the delete of the record type `Credit_Note`: refused whatever refers to it, as in runs 39, 51 and 55.

The first 37 validations answered as in run 55, and their problems name the same components of the project, but for two.
Those of 23, the delete of the label `Overdue_Notice`, name the Aura component `invoicePanel` where those of runs 39 and
55 named the Lightning web component `invoiceSummary`. Those of 27, the delete of the custom permission, name none where
those of runs 39 and 55 named `invoiceSummary`. So the problems of a refusal name only some of the components that
refuse it, and not the same in each run `[my reading]`. That Salesforce refuses the label for `invoicePanel` was open
since run 39 (record [0124](../../adr/0124-the-rules-held-against-the-validations-of-the-test-org.md)), and the line of
the rules for the expression that names it is held now. The step now knows of 15 and 38 that Salesforce refuses the
component itself. It says so where the problems hold the words of the earlier runs and name nothing that refers to the
component, and warns of them otherwise.

**The dates** `[run 83]`. The dates of change moved as in run 63: for each type of the 29 changed components but the
global value set, whose date did not move, and the types to which the org gives no date.

## 22. Run 89: the report types of the project, and the work of the last two weeks (records 0252 to 0257)

The maintainer started this run on 31 December 2026 on `main` (`f06b24e`), with the steps that deploy the project and read
the org. It passed. It is the first one since three report types joined the project, and since the reports, the hidden
code, the wrong objects, the small forms and the records of any object changed (decision records 0252 to 0257).

**The deploy** `[run 89]`. Salesforce counted 180 components, deployed 180 and found no errors: 3 are new in the org, 40
changed, and 137 were as they are. So Salesforce takes the three report types as they are written, with the join of a
contact to its campaigns, the activities of an account, and the cases that a user owns.

**What came back** `[run 89]`. One of the 222 files of the project differs where the table of defaults does not explain it:
the text of the template `Invoice_Lines_Summary`, only in white space, as before. So the report types come back as they are
written.

**The cross-check** `[run 89]`. 476 rows were compared, which are 474 pairs, as many as in run 83, and the analysis missed
0. Another 712 rows are of other versions of flows. The Dependency API still reports no pair of a report type, so the new
readings of report types are held by the key alone. The snapshot is partial for the same reasons as in run 83.
Of the kinds of warnings of run 83 one is gone, `NAME_NOT_READ`, which had 4 observations there.
