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
