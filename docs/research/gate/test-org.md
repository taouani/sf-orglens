# What the test org showed in the runs of the gate

The runs of "Live org" made while the correctness gate is built, and what each showed of a change of the gate. Each
claim is marked with the run it comes from, or `[my reading]` where the log does not say it alone. The log of a run
counts what is not of the fixture project and does not name it.

## 1. Run 48: the three components of the gate in the test org (records 0155, 0156 and 0157)

Run 48 ran the step `deploy and read` on 10 December 2026 at 09:59 UTC, at the commit of pull request 215 (`27190bc`).
It is the first run with the trigger and the two classes that work package 2 of the gate added to the fixture project.

**The deploy** `[run 48]`. It ended as `Succeeded` after 57 seconds. Salesforce counted 160 components of the fixture
project and deployed 160, with errors in 0. Of them, 3 were new in the org, 32 were changed and 125 were as they were.
The log counts the new ones and does not name them. That they are the trigger `InvoiceLineLimit` (record 0155) and the
classes `InvoiceGatewayClient` (record 0156) and `InvoiceResaver` (record 0157), the three components the project gained
since the run before, is my reading `[my reading]`. Salesforce took the trigger whose statement starts with `Trigger.`.

**The read** `[run 48]`. The snapshot took 291.0 seconds and was `partial`, as in runs 42 to 46, for components that are
none of the fixture project. The fixture project was whole in it: 160 components listed by the org and retrieved. Of its
files, 116 were the same as in the repository, 77 the same but for defaults the table of the engine explains, and 1
different only by the user of the outbound message. The comparison of the engine found 79 components the same, 79 the
same but for defaults and 2 changed only by the user of the outbound message, as in run 42.

**The cross-check** `[run 48]`. The Dependency API gave 729 rows in 26 requests, and no answer showed that a row was
missing. 347 rows were compared, which are 346 pairs of components: the analysis has 335, has 6 as a reference to a part
of the object Salesforce names, does not read 3 that an expression names, gives nothing on purpose for 2 to a type of
Apex that holds no metadata, and missed 0.

- **Record 0155.** The test org reports both pairs of the trigger `InvoiceLineLimit`: to the object it is on and to the
  field `Status__c` of the line that it reads. The analysis has both.
- **Record 0156.** No pair of `InvoiceGatewayClient` is missed, and the references that only the analysis has, of a kind
  Salesforce reports, hold none of it: no call of another class reaches its private static method `send`.
- **Record 0157.** The test org does not report the pair from `InvoiceResaver` to `Invoice__c`, which DML writes on
  records that only a text names. The step lists it with the references only the analysis has, which is no error. As
  in run 31 for the pairs that only a text names, the Dependency API reports nothing of it.

The step ended with its warning that the snapshot of the org is not complete and the fixture project is whole in it,
and with no error.
