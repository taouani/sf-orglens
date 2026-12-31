# Fixtures

Test data that is shared by the whole repository. Everything here was written for OrgLens. Nothing comes from a real
org, and nothing is copied from another project.

| Path                          | What it is                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `billing-sfdx/`               | A small Salesforce project in source format: invoices, their lines, and Apex.                          |
| `history/`                    | Commits over the project that add, change and delete components, to compare and to judge deletes with. |
| `expected/answer-key.v5.yaml` | The answer key: every reference an analyser must find in the project.                                  |
| `expected/answer-key.v4.yaml` | The key of Phase 4, kept so that the check can say what version 5 changed.                             |
| `expected/answer-key.v3.yaml` | The key of Phase 3, kept so that the check can say what version 4 changed.                             |
| `expected/answer-key.v2.yaml` | The key of Phase 2, kept so that the check can say what version 3 changed.                             |
| `expected/answer-key.v1.yaml` | The key of Phase 1, kept so that the check can say what version 2 changed.                             |
| `expected/answer-key.v0.yaml` | The key of Phase 0, kept as the key the Apex trial was scored with.                                    |
| `formula-probes.yaml`         | One small formula for every operator, literal and function, to test a parser with.                     |
| `merge-field-probes.yaml`     | Small texts and formulas of a flow with merge fields, to test their reader with.                       |
| `formula-negative/`           | Fields and a rule whose formulas cannot be deployed, and what is expected of them.                     |
| `flow-negative/`              | Three flows that cannot be deployed, and what is expected of them.                                     |
| `parser-negative/`            | Apex files that do not compile, for tests of error recovery. Not part of a project.                    |
| `corpora.toml`                | Public codebases, pinned by commit, that are downloaded on demand.                                     |
| `standard-model/`             | The definition of the scratch org the model of the standard objects is taken from (record 0186).       |

The decision behind the format is [record 0029](../docs/adr/0029-fixture-and-answer-key.md).

## The project

`billing-sfdx` has 180 components: 6 custom objects, 62 custom fields on them, on `Account` and on `User`, 11 validation
rules, 36 Apex classes and 3 triggers, 10 flows, the workflow rules of two objects (2 files with 4 rules and the 6
actions they start), 2 record types, a field set, 2 email templates with their folder, one of them of Visualforce with
the Visualforce component it holds, 4 report types, a quick action, 7 records of a custom metadata type, 2 Lightning web
components, 2 Aura components, one of which a flow runs as a local action, 2 Visualforce pages, a named credential with
the external credential it signs in with, a profile, 2 permission sets, a permission set group and a muting permission
set, an application with the Lightning page of the records of an invoice that it assigns, a page layout of the invoice,
and five components that are only there to be referred to: the file of custom labels with one label, a custom
permission, a global value set and the tab of the invoice. Four of the objects are targets too: a custom setting, a
custom metadata type, `Tax_Code__c` and the platform event `Invoice_Paid__e`. It is small on purpose. Each file is there
for a case that an analyser can get wrong:

- formulas on formulas, across a lookup, through the owner, with a comment and with a field name inside text;
- two roll-up summaries and a lookup filter;
- an inactive validation rule, and a rule that names a field only in its message;
- a field `Status__c` on `Invoice__c` and another of the same name on `Invoice_Line__c`, and a lookup field
  `Invoice__c` that is named like the object;
- queries with fields in `SELECT`, `WHERE`, `ORDER BY`, `GROUP BY` and `HAVING`, a sub-query, an aggregate with aliases,
  an aggregate that groups by the status of the invoice of a line, `TYPEOF`, a search, and queries built as text from
  literals, from constants of another class, from parameters and from a field that a helper picks by the object it is
  handed;
- `get` and `put` by name, each with a literal, a constant, a field token and a variable;
- a trigger with a handler class, an inner class, a property with a body, `switch on` a record, and a local
  variable that is named like an object;
- `Unused_Field__c`, which nothing refers to. Its name stands in comments and in text only.

Phase 1 added 35 components, and changed no file that was there. The new fields and rules are these cases:

- a formula across three relationships, the last of them the owner of an account (`Account_Owner_Email__c`), the
  parent of an account, and a hierarchy field of the user;
- the global variables: `$Setup` with a custom setting, `$Label`, `$Permission`, `$CustomMetadata` with a record,
  `$User` with a standard and a custom field, `$Profile`, `$UserRole`, `$Organization`, and
  `$ObjectType` inside `VLOOKUP`;
- `CASE`, `INCLUDES` and `TEXT` on picklists, `ISCHANGED` and `PRIORVALUE` on a picklist in a rule
  (`Paid_Cannot_Be_Reopened`), a dependent picklist with its controlling field, and two picklists
  that take their values from a global value set;
- a name in a comment, in text with double quotes, in text with single quotes, and after a quote that a backslash
  keeps inside the text (`Status_Notice__c`);
- a field `Value__c` beside the function `VALUE`, and `ACCOUNT__R` written in capitals;
- `Owner:User` and `Owner:Queue`, a default value that is a formula, a lookup filter that names `$User` and a
  field of the record that holds the lookup, and a roll-up summary with two filter lines.

The project is valid as far as the Salesforce source library can tell: the check resolves every file to a component.
The live-org workflow deployed the 52 components of Phase 0 to a Developer Edition org on 12 November 2026.
Salesforce accepted them on the first try, so the Apex compiles. **The Apex test was not run**, so nothing proves
that it passes. What the runs showed is in [`real-org.md`](../docs/research/phase-0/real-org.md).

**The 35 components of Phase 1 are in the test org since 15 November 2026.** Salesforce accepted all 87
components on the second try. The Apex test was not run then either. The first try was refused for two of the 87
components, and Salesforce changed nothing in the org:

- the rule `Void_Needs_Admin`, which compared `$RecordType.Name`. `Invoice__c` had no record type then. The line
  is removed. A probe still has it, and so does a rule that Phase 2 added with the record types of the object.
- the field `Region__c`, whose default value was `TEXT($User.Billing_Region__c)`. Salesforce reported no problem
  for the formula field `Is_My_Region__c`, which holds the same call. The default value is now `$User.Department`.

The log of the refused run did not show what Salesforce said about the two, because its messages had no form the
step knew. **Why each was refused is therefore my reading, and not verified.** That Salesforce accepts the
corrected files shows that they are valid, and not that the reading is right. The step now shows the everyday
words of such a message.

What the runs showed, and which pairs of the key the Dependency API reports (129 of 189), is in
[`real-org.md` of Phase 1](../docs/research/phase-1/real-org.md).

Phase 2 added 31 components, and changed no file that was there. Two fields that nothing referred to are referred
to now. The new files are these cases:

- a flow that runs before an invoice is saved (`Invoice_Before_Save`): an entry condition that is a formula, a
  decision on `$Record`, a path through two relationships, a global variable in a condition and one in a formula,
  assignments to fields of `$Record`, and a custom error whose message holds a merge field and, beside it, the
  name of a field as plain text;
- a flow that runs after the save and three days after a date field (`Invoice_After_Save`): a scheduled path, a
  condition on `$Record__Prior`, a query for lines with filters, a sort field and a list of queried fields, a
  loop, an update of a collection, an update of the record behind a relationship, an email alert, and a subflow
  whose output a later condition reads. Which object that output is of stands in the other flow, so the place is
  an unknown;
- the subflow (`Invoice_Recalculate`): a record variable, formulas over it and over a loop variable, an assignment
  that adds to a field, and a condition logic that is written out;
- a screen flow (`Invoice_Review_Screen`): a field of a record on a screen, a display text with merge fields
  (`Owner:User` among them), a validation of an input, a choice set that is filled from records, a text template,
  an Apex action, and an element each that creates, updates by filter and deletes records;
- a flow that runs on a schedule and was never activated (`Invoice_Purge_Void`), and a process of the Process
  Builder (`Invoice_Sent_Process`), which Salesforce stores as a flow of its own shape;
- workflow rules with criteria lines and with a formula, an inactive rule, a time trigger from a date field, a
  field update with a literal and one with a formula, a field update on the parent of the record, an email alert
  with a user field, a contact field and the owner as recipients, an outbound message and a task;
- a record type that turns picklist values off, and whose name a validation rule and a flow compare
  `RecordType.DeveloperName` with, and a second one that allows every value and that nothing names;
- a field set with a field across a relationship;
- records of a custom metadata type that name a field and an object in five ways: through a field of the kind
  that points at a field definition, whose value is the name of the field alone, through one that points at an
  object definition, as text that is exactly `Object.Field`, as text that is exactly the name of a field of the
  object the record names, and inside a sentence;
- an email template with merge fields of the record, of the recipient, of the user and of the organisation, and
  with the name of a field as plain text.

Work package 8 of Phase 2 added two components more, on 25 November 2026 (decision record 0077), and changed no
file that was there:

- a report type on `Invoice__c` that joins its lines through the child relationship `Lines__r`, and lists a
  standard field, a field across a lookup, which a report type names by the lookup field (`Account__c.Tier__c`),
  the owner, which it names by the relationship (`Owner`), and two fields of the line;
- a quick action of `Invoice__c` that creates a line: its object, the lookup of the line to the invoice it runs
  on, three predefined values, one of them a literal and one a formula that names a field of the invoice, and a
  layout with two fields.

**The 31 components went to Salesforce for the first time on 23 November 2026**, with the rest of the project in
one deploy. Salesforce counted all 118 components, found no error in 116 and refused two flows, so nothing was
deployed. Whether it names every error of a deploy in one go, I do not know. Of the two messages only the everyday
words came out (`docs/live-org-setup.md` says why).

- `Invoice_Review_Screen`: the field of a record on its screen was bound to `Amount__c`, a currency field, and had
  a name of its own. The words that came out: "field … unknown (A … field of type … reference the field … because
  its … type … supported on this object. … or … the …". The field is now bound to `Tax_Code_Name__c`, a text
  field, and has no name. That is the shape of the one public example I found, in Nebula Logger. It binds two
  fields of the user, a text field and one that is a long text as far as I know, and it takes them from the record
  an element that gets records stores by itself, not from a record variable, as here. That the type was the reason
  is my reading of "its … type … supported". The words "on this object" may mean that the object counts as well.
  Two things were changed at once, the type and the name. The second deploy found no error in the flow, and does
  not say which of the two it was.
- `Invoice_Before_Save`: the words that came out: "field … unknown (When the … field is set to … the … field …
  supported.)". The flow was not changed on a guess. The tool that deploys got a form for such a message, written
  from those words, and the second deploy, on the same day, printed it:
  `field integrity exception: unknown (When the TriggerType field is set to "RecordBeforeSave", the $Record.Account__r.Is_Key_Account__c field isn't supported.)`
  That path stood in the formula `Default_Tax_Rate` and nowhere else in the flow. The message says that this one
  path is not supported in a flow that runs before the save, and not why. Three readings fit it: a formula of
  such a flow may not cross a relationship from `$Record`, or the path may not end at a formula field, which
  `Is_Key_Account__c` is, or no path across a relationship is supported and Salesforce names one problem of a flow
  at a time. The formula now reads `Tax_Code_Name__c`, a text field of the invoice itself, which the first two
  readings allow, and the flow no longer refers to `Account.Is_Key_Account__c`. A formula of a flow that crosses a
  relationship is left in the process only (`Invoice_Sent_Process`). Three other paths across a relationship stand
  in the flow, in two assignments and in a decision, none of them to a formula field. The third deploy accepted
  them, with the custom error and the formula the flow starts by, so the third reading is ruled out.

The second deploy counted 118 components, found no error in 117 and refused that one flow. **The third deploy, on
the same day, took all 118, and the project is in the test org.** What Salesforce accepted with it, as far as one
org says anything: the process of the Process Builder and the workflow rules, which the setup pages no longer
create, the time trigger of a workflow rule and the scheduled path of a flow, and the outbound message with the
user of the login in the place of the made-up user name (`integration.user@billing-fixture.invalid`).
`docs/research/phase-2/real-org.md` has the runs and what the org says about the project.

Three things are not as a person would build them, and Salesforce accepted them. `Get_Invoice` of the
screen flow stores five fields of the invoice, and later elements read four others of the same record. The flow
would show nothing for them when it runs. The screen has a field of the record and a choice for the same thing,
the tax code, of which the update takes the choice. And `Save_Invoice` writes `Amount__c` back as `Get_Invoice`
read it, since no field of the screen changes it any more. For an analysis that reads the file none of them makes
a difference.

The tool that deploys can also send `Invoice_Recalculate` once more, in a step of its own, as a draft that reads
`Paid_Date__c` where the file here reads `Due_Date__c`, so that the test org holds an active version of a flow and
a newer draft (`docs/live-org-setup.md`). The key is about the file here, which the project sends as the active
version. Asked for the flow by its name, the org hands out the draft after that step, so the key does not
describe that flow as the test org hands it out for its name since 23 November 2026: it lacks the reference to
`Paid_Date__c`. Asked for the name with the number of the active version, the org hands out the version the key
is about (`docs/research/phase-2/real-org.md`).

Phase 3 added 28 components in its first work package, and changed no file that was there. One field that nothing
referred to is referred to now (`Late_Fee__c`). The new files are these cases:

- an abstract class with an abstract method and two virtual ones, of which one has the name of the abstract method
  and a parameter of another type (`InvoicePricing.price` of an invoice and of a line), a subclass that implements
  the abstract method, overrides the other one with a call of `super`, and calls the inherited overload and the
  two overloads of the inherited `round`, one with a number literal (`StandardPricing`), and a test that calls the
  subclass through the abstract class, with an argument whose type decides the overload (`InvoicePricingTest`);
- an interface with two implementations (`InvoiceNotifier`, `EmailNotifier`, `TaskNotifier`), a call through it,
  two constructors, and `Type.forName` with the name of a class in a literal and in a parameter
  (`InvoiceNotifications`);
- the child relationships of a standard object (`Contacts`) and of custom lookups (`Invoices__r`, `Lines__r`,
  `Primary_Accounts__r`), in sub-queries and in loops, beside a path through the lookup the other way
  (`AccountInvoices`), and a field of the account with the name of a child relationship of it (`Invoices__c`,
  which nothing refers to), so that a `__r` taken for a lookup finds a field;
- queries built in steps with `+=`, from a list of clauses that is joined, from a list of fields that is a
  parameter, from the text another method returns, from a field name that a record of the custom metadata type
  holds, and from the fields of a field set that is named by a literal, `Database.countQueryWithBinds` with a map
  of bind values, and a search with `Search.query` (`InvoiceQueries`);
- DML on a list of `SObject`, `Database.insert` with options, `EventBus.publish` of the platform event
  `Invoice_Paid__e` with its field, `getInstance` and `getOrgDefaults` of the custom setting, a describe by the
  name of an object, and `switch on` a field (`InvoiceEvents`);
- a class that a trigger declares (`InvoiceLineTrigger`), a queueable class that a schedulable class enqueues
  (`InvoiceReminderJob`, `InvoiceReminderSchedule`), and an invocable action with a variable of the type `SObject`
  (`RecordObjectAction`), which a new flow calls with a record of `Invoice__c` (`Invoice_Object_Name`);
- a controller and an extension of two Visualforce pages: one page has the controller, the other the standard
  controller of `Invoice__c`, and both have the extension (`InvoiceList`, `InvoiceDetail`);
- a Lightning web component that imports two methods of a class, an object, a field, a field across a lookup, a
  label and a custom permission, shows fields in a form, and holds another component of the project
  (`invoiceSummary`, `invoiceBadge`);
- an Aura component with an Apex controller, attributes of an object type, `force:recordData` with fields, a
  label in its markup and in its JavaScript, and the methods of the controller called from its JavaScript
  (`invoicePanel`);
- the named credential `Billing_Gateway` on the reserved domain `example.com`, which the callout of
  `InvoiceCalloutService` names, and the external credential it signs in with (`Billing_Gateway_Auth`);
- a record of the custom metadata type whose text is the name of a field that a query of `InvoiceQueries` reads
  (`Invoice_Late_Fee`).

**Salesforce accepted the 28 components at the first deploy**, on 26 November 2026, with the 120 that were there:
the Apex compiles, and the named credential, the external credential and the number field `Account.Invoices__c`
are taken as they are. `docs/research/phase-3/real-org.md` has the run and which pairs of the key the Dependency
API reports.

Phase 4 added 9 components in its second work package, and changed no file that was there. The new files are these
cases:

- two permission sets that give access of every kind Phase 4 reads (`Invoice_Manager`, `Invoice_Viewer`): an object
  with every action but "View All Fields", one with four and a standard object with one, a field with read and edit,
  a formula field and a standard field with read only, three classes, two pages, a custom permission, a custom
  metadata type, a flow, two record types, the tab as visible and as available, and the application. Three of their entries give nothing: a class that
  is not enabled, a field with neither read nor edit, and a custom permission that is not enabled. One object has
  "View All Fields", which reads every field of the object without naming one;
- a permission set group of both (`Billing_Team`) with a muting permission set that takes the right to create an
  invoice away (`Invoice_No_Create`). The description of the group names the muting permission set in text;
- a custom profile (`Billing_Clerk`) with the user licence `Salesforce`: an object, two fields, a class, a page, a
  custom metadata type, the application, the tab on by default, one record type that is visible and the default and
  one that is not visible, and the five user permissions that the test org held for the profile beyond what its file
  gave, which run 41 of "Live org" named (decision record 0117). They name no component;
- the tab of `Invoice__c`, which the permissions name, outside the logic tier and only a target;
- the Lightning application `Billing`, which the permissions name too. It assigns the Lightning page of the records of
  an invoice, `Invoice_Record_Page`, to invoices on the desktop, and shows the tab of `Invoice__c` (version 5 of the
  key, decision record 0160);
- a class `with sharing` that reads and writes invoices in each way Apex has to run with the access of the user
  (`InvoiceAccess`): a query `WITH SECURITY_ENFORCED`, `stripInaccessible` around a query and before an update, a
  check of `isAccessible` before a query and of `isCreateable` before an insert, and `Database.delete` with
  `AccessLevel.USER_MODE`; beside them a check of another object before a query, and a check in another method;
- a class `without sharing` that the first calls (`InvoiceArchive`), with a query `WITH SYSTEM_MODE`, an inner class
  that declares no keyword and one `with sharing`, and two methods that name the custom label `Overdue_Notice` and the
  Visualforce page `InvoiceDetail` as Apex names them, `Label.Overdue_Notice` and `Page.InvoiceDetail` (decision
  record 0136). They count among the references of Phase 3, which reads Apex.

**The 9 components have not been deployed yet.** Three things in them I could not check without the test org:
whether a deploy can create a profile there, whether a permission set takes `flowAccesses` for a flow that does not
restrict who runs it, and whether the org takes "View All Fields" (`viewAllFields`). By the plan of Phase 4, a
profile that a deploy cannot create becomes a file of the repository only. What the first deploy says is written
here when it has run.

The correctness gate added 20 components, and changed one file that was there: a trigger whose statement starts with
`Trigger.new` (`InvoiceLineLimit`), which the grammar of the parser reads only once the reader repairs it (issue 112,
decision record 0155), a class whose private helper `send` is handed the address of a request and has the name of the
method of `Http` it calls (`InvoiceGatewayClient`, issue 125, decision record 0156), a class that updates the records of
a query it writes as a text (`InvoiceResaver`, issue 173, decision record 0157), a flow that runs before a line is saved
and names the lookup field `Invoice__c` of the line and no field of the invoice (`Invoice_Line_Orphan`, decision record
0159), so that the test org can show whether Salesforce reports the object the field leads to, a Lightning page of
invoices (`Invoice_Record_Page`) that the application `Billing`, the file it changed, assigns to the records of invoices
(decision record 0160), and a Visualforce component (`InvoiceLinesTable`) with a Visualforce email template that holds
it as a tag (`Invoice_Lines_Summary`, decision record 0163), so that the test org can show whether Salesforce reports
the component for the template, and two flows whose actions are of other kinds than Apex (decision record 0164):
`Invoice_Desk_Actions`, a screen flow that runs the quick action `Invoice__c.New_Line` and the Aura component
`invoiceNudge`, which does nothing, as a local action, and `Invoice_Ledger_Notice`, which sends the outbound message
`Invoice__c.Notify_Ledger` after an invoice is created, and a class whose aggregate query groups the lines of invoices
by the status of their invoice (`InvoiceLineTally`), so that the test org can show whether Salesforce reports the field
of the same name of the line, which the query does not name (work package 2 of the plan of the correctness gate), and a
class whose helper picks the field that leads to the account by the object it is handed (`InvoiceAccountFilter`,
decision record 0170), so that a query of one object names only the field of that object, and a class that runs a query
for each record of the custom metadata type, of the object one field of the record names and the field another names
(`BillingRuleRows`, decision record 0171), with the text field `From_Object__c` of the type and the two records
`Invoice_Status` and `Line_Amount` that give it a value, so that a query names the field of a record only with the
object of the same record, and a class whose helper gives back the list of the fields of an invoice or a whole query of
them, as a flag of its call chooses (`InvoiceColumns`, decision record 0173), so that a query that puts the list into a
text of its own never reads the whole query as a list of fields, and a page layout of the invoice
(`Invoice__c-Invoice Layout`, decision record 0228) with two fields that only the layout names, the lookup `Replaces__c`
from an invoice to another and the text `Footnote__c`. The layout shows fields of the invoice, four of them of
Salesforce, and the page `InvoiceDetail` in its sections, two fields, a related list and the record of the lookup field
in its mini view, the lines of the invoice as a related list with its columns and the field it is sorted by, and the
invoices that replace the one it shows as another. Runs 48 and 50 of "Live org" deployed the first five, run 54 the next
five, and run 58 `InvoiceLineTally` and `InvoiceAccountFilter`: the test org reports the field of the same name of the
line for the first (decision record 0172), and nothing of the second. Run 59 deployed `BillingRuleRows` with the field
and the two records, and run 61 `InvoiceColumns`. Run 83 deployed the layout and its two fields, and the test org handed
the layout back as it is written. It wrote three assignments of the layout into the profile `Billing_Clerk`. The log
gives their number only. They are read as one for records without a record type and one for each of the two record types
of an invoice, and the profile of the project holds them so.

Decision record 0252 added three report types, one for each form of a join or a table that the reader of report types
learned with it: the cases a user owns, joined by the object and its lookup field (`Cases_of_a_User`, `Case$OwnerId`),
the activities of an account (`Activities_of_an_Account`), and the campaign history of a contact
(`Campaigns_of_a_Contact`), whose columns are fields of the campaign or of the campaign member. No run of "Live org" has
deployed them yet.

## The answer key

The key was written by hand, by reading the files, before any analyser existed. Version 2 has one exception: the
entries of the report type and the quick action were written in the pull request that added their analysers (work
package 8 of Phase 2). Version 3 was written before any analyser of Apex, of a Lightning component, of an Aura
component or of a page existed in the engine. The Apex trial of Phase 0 reads Apex, and was not run on it. Its eight
new entries of Phase 2, five of the record `Invoice_Late_Fee` and three of the flow `Invoice_Object_Name`, were
written while the analysers of Phase 2 existed, and the tests of impact answers hold them against those analysers.
They were written by reading the files first, all the same. The key is the measure analysers are scored with, so it
must not be produced by one. Change it by hand, in the same pull request as the file it describes, and never to make
an analyser pass.

It has nine parts:

- `components`: what the project contains, by type and full name.
- `standard`: targets that Salesforce provides, such as `Account` or the `Name` of an invoice. They have no file here.
- `unreferenced`: the fields of the project that nothing refers to.
- `references`: the expected references, grouped by file and by the member they start from.
- `negatives`: places where a reference to a named target must never be reported. A negative with `until` holds
  for the analysers up to the phase it names: the place is a reference that no analyser reads yet.
- `unknowns`: places where the target cannot be known from the source, and an analyser has to say so. There is one
  entry for each name whose target is not known.
- `sharing` (since version 4): the keyword of sharing each Apex class declares.
- `modes` (since version 4): the queries and DML statements that run with the access of the user, or after a check
  of it.
- `changes` (since version 4): what each commit of the history changes, and what Salesforce does with what refers to
  what a delete or a change of type takes away. Since version 5 also what refers to a member that a changed class
  loses.

One reference looks like this:

```yaml
- file: force-app/main/default/classes/InvoiceService.cls
  phase: 3
  members:
    - from: ApexClass:invoiceservice#method:markpaid(id)
      refs:
        - { line: 21, match: Invoice__c, nth: 2, kind: reads, to: CustomObject:invoice__c, via: soql }
        - { line: 25, match: Status__c, kind: writes, to: CustomField:invoice__c.status__c, via: field }
        - { line: 27, match: update, kind: writes, to: CustomObject:invoice__c, via: dml, op: update }
```

| Field           | Meaning                                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `from`          | The component key of the member the reference starts from: a method, a property, a field, a rule, or the component of a file of markup.                                                                                                                                   |
| `line`, `match` | Where it stands: the whole word `match` on that line. The column is worked out from the file.                                                                                                                                                                             |
| `nth`           | Which occurrence of the word on the line, when there are several. Default `1`.                                                                                                                                                                                            |
| `kind`          | `reads`, `writes`, `references`, `extends`, `implements`, `uses-type`, `triggers-on`, `calls` or `grants`.                                                                                                                                                                |
| `to`            | The component key of the target: a component, or a member of an Apex class (`ApexClass:invoiceservice#method:markpaid(id)`).                                                                                                                                              |
| `via`           | How the source names the target, see below.                                                                                                                                                                                                                               |
| `tier`          | `confirmed` (default), `probable` or `possible`.                                                                                                                                                                                                                          |
| `op`            | For a DML statement: `insert`, `update`, `upsert`, `delete`, `undelete`, `merge`, and `publish` for `EventBus.publish`. For a record element of a flow: `lookup`, `create`, `update`, `delete`.                                                                           |
| `access`        | For a grant: what it gives, as a list in a fixed order (see "What is keyed in the files of Phase 4").                                                                                                                                                                     |
| `muted`         | `true` for a grant that a muting permission set takes away.                                                                                                                                                                                                               |
| `stretch`       | `true` for a reference that is hard to find. Missing it costs no recall, finding it costs no precision.                                                                                                                                                                   |
| `note`          | Why the entry is there, for the reader.                                                                                                                                                                                                                                   |
| `phase`         | The roadmap phase whose analyser must find it: `1` for fields and rules, `2` for flows, workflow rules and the other metadata of Phase 2, `3` for Apex, markup and named credentials, `4` for permissions. It stands on the file, and on an entry whose phase is another. |

Values of `via`: `formula`, `filter`, `summary`, `lookup`, `display-field`, `controlling-field` and `value-set` in
the files of fields and rules; `field` (plain field access, also of a member of a class), `soql`, `sosl`, `dml`,
`token` (a field or object token, the object in front of one, or a describe call), `text` (a name that stands in text:
a query built as a string, or `get` and `put` by name) and `declaration` in Apex. The files of Phase 2 have these more:

| `via`          | Where the name stands                                                                                                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `object`       | The object of a record element, of a start block, of a choice set or of a record variable, and the object of the record or the recipient of a Visualforce email template.                                                   |
| `record`       | The resource a record element writes or deletes (`inputReference`): the reference is to its object.                                                                                                                         |
| `path`         | A reference of a flow that is no merge field: `$Record.Account__r.Tier__c` in a condition, or the field an assignment element writes. Also the relationship a field update on a parent goes through.                        |
| `merge-field`  | `{!...}` in a text: a message, a display text, a text template, the body of an email template.                                                                                                                              |
| `assignment`   | The field a record element of a flow sets by its name (`inputAssignments`), and the field a field update writes.                                                                                                            |
| `output`       | A field a query of a flow asks for or stores.                                                                                                                                                                               |
| `sort`         | The field a query, a choice set or a related list of a page layout is sorted by.                                                                                                                                            |
| `time`         | The date field a scheduled path, a time trigger or the due date of a task counts from.                                                                                                                                      |
| `action`       | What a flow or a workflow rule starts: an Apex class, a subflow, an alert, a field update, an outbound message, a task, a quick action, a local action, a prompt template.                                                  |
| `template`     | The email template of an alert.                                                                                                                                                                                             |
| `listed-field` | A field in a list: of a field set, of an outbound message, of the recipients of an alert, of the picklists of a record type, of the values of a record of a custom metadata type, of a page layout or a related list on it. |
| `value`        | A value of such a record in a field that is a relationship to the definition of a field or of an object.                                                                                                                    |
| `record-of`    | The type a record of a custom metadata type is of.                                                                                                                                                                          |

`formula` is also the formula of a flow and of a workflow rule, `filter` also a line of a filter of a flow and a
criteria line of a workflow rule, and `display-field` also the field a custom error of a flow is shown at. `text`
is also a value of a record of a custom metadata type that is exactly the name of a field, and a value that a
condition of a flow compares with the name of a record type.

Version 3 has these more, for Apex, for markup and for the files around them:

| `via`        | Where the name stands                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `call`       | The name of a method in a call, in Apex.                                                                                                                                |
| `new`        | The type after `new`: a call of a constructor, or of the class where it declares none, and a use of an object as a type.                                                |
| `type`       | A type anywhere else in Apex: of a variable, a parameter, a property or a method, in a cast, after `instanceof`, in `when` and as the argument of a generic type.       |
| `credential` | The named credential of a callout (`'callout:Billing_Gateway/...'`), and the external credential a named credential signs in with.                                      |
| `import`     | A module that a Lightning web component imports: `@salesforce/apex`, `@salesforce/schema`, `@salesforce/label` and `@salesforce/customPermission`.                      |
| `tag`        | A component of the project that the markup of another one holds: `<c-invoice-badge>`, `<c:invoiceBadge>`.                                                               |
| `attribute`  | The value of an attribute of markup: the controller of a page or of an Aura component, the object and the fields of a base component, the type of an attribute of Aura. |
| `parameter`  | A parameter of an Apex action that a flow sets by its name: the invocable variable of the class.                                                                        |

In markup, `merge-field` is also `{!$Label.c.Name}` of an Aura component, and `text` a name that its JavaScript
holds in a literal: `'c.pay'` for a method of its controller and `'$Label.c.Name'` for a label.

Version 4 has two more, for the files of permissions:

| `via`        | Where the name stands                                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `permission` | The name of what an element of a profile, a permission set or a muting permission set gives access to, in its element. |
| `group`      | A permission set or a muting permission set that a permission set group holds.                                         |

Version 5 has six more, two for the file of an application, three for a page layout and one for a profile that assigns
it:

| `via`             | Where the name stands                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `action-override` | The page an application assigns in an override of an action of an object (`content`), and the object the override is for (`pageOrSobjectType`). |
| `tab`             | A tab an application shows.                                                                                                                     |
| `related-list`    | The lookup or master-detail field that makes a related list of a page layout (`relatedList`), after its object.                                 |
| `related-record`  | A lookup field whose record the mini view of a page layout shows (`relatedObjects`).                                                            |
| `layout-item`     | A Visualforce page in a section of a page layout (`page`).                                                                                      |
| `layout`          | The page layout that a profile assigns (`layout` in `layoutAssignments`).                                                                       |

### What is keyed

Within these rules the key is complete: an analyser that reports a reference of these kinds that the key does not
have is wrong.

- Every use of a field in a formula, a filter, a roll-up, a query, a search or Apex code, as `reads` or `writes`.
  `a.X__c += 1` is one of each.
- A step through a relationship is a read of the lookup field: `Account__r.Tier__c` reads `Invoice__c.Account__c` and
  `Account.Tier__c`. A child relationship (`Lines__r`) is a `references` to the lookup field that defines it.
- The object after `FROM`, in a sub-query, in `RETURNING` and after `WHEN` in a `TYPEOF` is a `reads` of the object.
- A DML statement is a `writes` of the object, located at its keyword. `Database.upsert(...)` and the other methods
  of `Database` that write records count as DML statements, located at the name of the method.
- Field and object tokens, describe calls, the external id of an `upsert`, the target of a lookup, the field a
  validation rule shows its message at, and the key of a roll-up are `references`.
- `get` and `put` with a field token are a read and a write of the field, `via: token` and `confirmed`: the compiler
  has checked the token.
- `extends` to a class of the project, `implements` to an interface of the project, and the object of a trigger.
- A field behind a global variable of a formula is a `reads` of that field: `$Setup.Billing_Settings__c.Grace_Days__c`
  reads the field of the custom setting, `$User.Department` the field of the user, `$Profile.Name` the name of the
  profile. The same holds for `$UserRole` and `$Organization`, and for a field that `VLOOKUP` names
  with `$ObjectType.Tax_Code__c.Fields.Rate__c`.
- `$CustomMetadata.Billing_Rule__mdt.Default.Max_Amount__c` is a `reads` of the field of the type and a `references`
  to the record `Default`. `$Label` and `$Permission` are a `references` to the label and to the permission.
- The default value of a field is a formula, `via: formula`. The controlling field of a dependent picklist and the
  global value set of a picklist are `references`, `via: controlling-field` and `via: value-set`.
- A name that stands in text is `probable` when the object is known. When the object is known and the field comes
  from a variable, the reference goes to the object and is `possible`. When the object is not known, the place is an
  unknown, also if the name of the field is a literal: `record.get('Risk_Score__c')` on a record of unknown type
  names no target, even while only one object has a field of that name.
- The place of a name in text is the word in the expression that builds the text: the name inside the literal, or
  the name of the constant or variable that is joined in. It is not the place where a constant is declared, and not
  the call that runs the query.

Two references are different references when they stand at different places. The place, with its column, is part of
what a reference is: `'... FROM Invoice__c ORDER BY ' + fieldName` holds a `probable` read of the object at
`Invoice__c` and a `possible` one at `fieldName`.

### What is not keyed

- The field `Id`. It cannot be changed or deleted.
- An object that only qualifies a field outside Apex (`Invoice__c.Amount__c` in a report type is a reference to the
  field), and in a field access of Apex, where a variable stands in front of the field.
- In Apex: system classes and interfaces and their methods (`Database`, `Queueable`, `Http.send`), local variables
  and parameters, and a value in a `when` of a `switch` on a field, which is a picklist value.
- Picklist values.
- The object behind a global variable or in `$ObjectType`, and the custom metadata type in `$CustomMetadata`: the
  reference goes to the field, as it does for `Invoice__c.Amount__c` in Apex.
- The hierarchy field of the user names no object in its file, so it has no entry of its own. A formula that goes
  through it reads it.
- The global variables that name nothing that can change: `$Api`, `$System`, `$Flow`.
- In a flow: the name of an action beside the name that is keyed, the object in the name of an alert, an outbound
  message or a quick action (`Invoice__c.Invoice_Overdue_Alert` is a reference to the alert), the namespace `c` of a
  local action (`c:invoiceNudge` is a reference to the component), and the parameters of a quick action, which name
  fields of the object it creates records of.
- In a file of workflow rules: a recipient or an assignee that is the owner of the record, which names no field
  in its file. In the name of an email template, the folder (`Billing/Invoice_Overdue` is a reference to the
  template).
- The name of a record type in the text of a formula of a field or of a rule
  (`$RecordType.DeveloperName = 'Credit_Note'`). No phase reads a text of such a formula for a name yet. The
  place has no negative either, so a report of it is counted neither for nor against an analyser. Whether it
  should be keyed is a question for the maintainer.
- In a profile or a permission set: the user permissions, such as "View All Data", which name no component
  (decision record 0105). The fixture has only the five of the profile `Billing_Clerk` that the test org gives it. The
  object of a tab and the tabs of an application, which are of the presentation tier, as the tab and the application
  are.

Version 0 of the key did not key global variables. Version 1 does, also in the rule of Phase 0 that names
`$Profile.Name`. Version 2 adds what Phase 2 reads. Version 3 adds what Phase 3 reads: in the Apex that was there,
the kinds that versions 0 to 2 did not key, and everything of the new files. Everything of an older version is in
the next one unchanged, and the Apex part of versions 0 to 2 is the same entry for entry, and in version 3 too: the
check compares the files. Where version 3 says more about a line of version 2, it does so with entries of its own,
and its header lists the one such entry that stands in a file of flows. Version 4 adds what Phase 4 reads: the
permissions, the sharing of every class and the modes of the statements that run as the user, with the new files.
It says about every file of version 3 what version 3 says, entry for entry: no such file changed. A later pull
request of the same work package adds the history of changes and the verdicts of what breaks.

Later versions of the fixture add components with the phases that read them.

### What is keyed in the files of Phase 2

- A reference of a flow starts from the element or the resource it stands in: `Flow:invoice_before_save#element:
check_amount`. The start block with its scheduled paths is `#element:flow-start`. What stands outside every
  element starts from the flow. A reference of a file of workflow rules starts from the rule or the action it
  stands in, each of which is a component of its own.
- The object of a record-triggered flow or of a process is `triggers-on`. The object of an element that reads,
  creates, updates or deletes records is `references` with the `op` of the element. So is the object of a flow
  that runs on a schedule, with `op: lookup`: it reads the records it runs for. The object a record variable declares
  (`objectType`) is `references` without `op`, in version 5 only (decision record 0196).
- A subflow and an Apex action are `calls`, from the element to the flow or to the class. An email alert, an outbound
  message, a quick action, a local action and a prompt template a flow runs are a `references` to it. The actions of a
  workflow rule and of its time triggers are `references` from the rule: to a field update, an alert, an outbound
  message and a task.
- A field a flow or a field update sets is `writes`. A field an assignment adds to or subtracts from is one of
  each, and so is a field of a record that a screen shows for input.
- A step through a relationship is a read of the lookup field, as in a formula. `$Record.Account__r` as the record
  an element updates is a read of the lookup field and a `references` to the object behind it.
- The field of a field set, of a recipient of an alert and of an outbound message is `reads`. The picklist of a
  record type and the field a record of a custom metadata type gives a value for are `references`.
- A merge field of an email template is `reads`, in the subject and in the body, whose file is no XML. The first
  name of a merge field of a classic template is an object, or a user (`User`, `Sending_User`,
  `Receiving_User`), or the org (`Organization`). The body of a Visualforce template is markup: its attributes
  `relatedToType` and `recipientType` are a `references` to an object, `via: object`, and a tag `<c:Name>` is a
  `references` to the Visualforce component of the project of that name, `via: tag` (decision record 0163).
- A report type is a `references` to its object, `via: object`, to the lookup field that defines each child
  relationship it joins, `via: join`, and to each field it lists, `via: listed-field`. A column that goes through
  a lookup field, such as `Account__c.Tier__c`, is a `reads` of the lookup field. The table of a column says
  whose field it is: `Invoice__c.Lines__r` is the line. It names the relationships again that the joins name, and
  has no entry of its own: the join is the reference to the lookup field. `Owner` is the field `OwnerId`. A join
  `Case$OwnerId` is the cases whose lookup field `OwnerId` leads to the object, and a reference to that field, and the
  join `Activities` is a reference to the object `Activity`. The table `Account.Contacts.CampaignMembers` is the campaign
  history of the contact: a column of it is a field of the campaign or of the campaign member. One that only one of them
  has is `probable`, and one that both have is an entry for each, `possible` (version 5, decision record 0252). No file
  of the project defines the two objects, so the tier of a reader that knows them can be better.
- A quick action is a `references` to the object of the records it creates, `via: object`. Each field it sets,
  and the lookup field of the new record to the record it runs on (`targetParentField`), is `writes`,
  `via: assignment`. A field its layout shows is `reads`, `via: listed-field`, and one the user types in
  (`uiBehavior` `Edit` or `Required`) is one of each, as a field of a screen of a flow is. The formula of a
  predefined value names a field of the record the action runs on by its object, `Invoice__c.Amount__c`, and is
  `reads`, `via: formula`. The fields are of the object the action creates records of, or of its own object where
  it updates the record it runs on.
- A page layout (version 5, decision record 0228) is of the object its name gives before the hyphen. Each field it shows
  is `reads`, `via: listed-field`, in a section, in the mini view and as a column of a related list, which is a field of
  the object the list shows. The field a list is sorted by is `reads`, `via: sort`. The lookup field that makes a
  related list is a `references`, `via: related-list`, and so is the lookup field whose record the mini view shows,
  `via: related-record`, and the Visualforce page in a section, `via: layout-item`. A column written as a code of
  Salesforce, such as `NAME`, is no reference, and has a negative.
- A record of a custom metadata type is a `references` to its type. No element of its file names the type, so
  the place is the root element of the file.
- A value of such a record in a field that is a relationship to a definition is `confirmed`, `via: value`. For an
  object the value is its name. For a field it is the name of the field alone, as Salesforce stores it: the
  object is the value the record gives the controlling field of the relationship, which the file of the field
  names. A value in a text field is `probable`, `via: text`, when it is exactly `Object.Field`, or exactly the
  name of a field of an object the same record names. A name inside a sentence is not keyed, and has a negative.
- A value that a condition compares with `RecordType.DeveloperName` is a `probable` reference to the record type
  of that name.

### What is keyed in the files of Phase 3

- A call of a method of the project is `calls`, to the method with its signature: the overload that the types of
  the arguments decide, an inherited method, `super`, and a method of an inner class or of a class a trigger
  declares. A call through an interface is a `calls` of the method of the interface, and of each implementation in
  the project as `probable`. A call of a virtual or an abstract method is a `calls` of the method it names, and of
  each override in a class of the project that extends that class as `probable`. `new` of a class of the project
  calls its constructor, or the class where it declares none. A member that names itself, as a property whose
  getter reads and sets its own value, has no reference to itself.
- A use of an object or a class of the project, or of a standard object, as a type is `uses-type`: of a variable, a
  parameter, a property or a method, in a cast, after `instanceof`, after `when` in a `switch` on a type, after `new`
  of an object, and as the argument of a generic type such as `List<Invoice__c>`. `new` of a class is a `calls`, as
  the bullet above says. `Type.forName` with the name of a class in a literal is a `probable` use
  of the class, `via: text`.
- A read or a write of a variable or a property of a class of the project is `reads` or `writes`, `via: field`:
  of the own class, with or without `this`, of an inner class, and a constant of another class. A bind variable of
  a query that is such a member is `via: soql`.
- The object in front of a field token, of a describe and of a method of a custom setting or of a custom metadata
  type (`Billing_Settings__c.getInstance()`) is a `references`, `via: token`.
- A custom label that Apex names, `Label.Overdue_Notice`, and a Visualforce page, `Page.InvoiceDetail`, are a
  `references`, `via: token` (decision record 0136).
- A text that begins with `callout:` in a method that sends a request is a `probable` `references` to the named
  credential, `via: credential`. The named credential refers to the external credential it signs in with,
  `confirmed`.
- A record of a custom metadata type and a field set that a method names by a literal are `probable` `references`,
  `via: text`. A query whose fields come from such a record or from such a field set reads the fields that the
  record names or the field set lists, `probable`, at the place the name comes in: the field of the record that
  holds it, or the name of the field set. The text of a query that another method gives back is read at the call
  of that method.
- `EventBus.publish` is a `writes` of the platform event, with `op: publish`.
- A Lightning web component refers to what it imports, `via: import`: a method of a class is `calls`, an object, a
  field, a label and a custom permission are `references`. A path across a lookup refers to the lookup field and to
  the field at its end. The JavaScript is not followed beyond the imports.
- In markup, the object and the fields of a base component are `probable` `references`, `via: attribute`, and so are
  the fields of `force:recordData`, whose object is the type of the attribute that it fills. The controller of an
  Aura component, the controller, the extensions and the standard controller of a page, and the type of an
  attribute of an Aura component are `confirmed`. A component of the project in a tag is a `references`,
  `via: tag`.
- The JavaScript of an Aura component calls a method of its Apex controller by `'c.name'`, a `probable` `calls`,
  `via: text`. A label in its markup is `via: merge-field`, and in its JavaScript `via: text`, `probable`.
- An Apex action of a flow is a `calls` of the invocable method beside the class, which version 2 names, and a
  parameter that the flow sets is a `writes` of the invocable variable of the class, `via: parameter`. Both are of
  Phase 3.
- An expression of markup (`{!v.invoice.Name}`, `{row.Status__c}`) and a merge field of a page are not read in this
  phase (decision record 0079), and neither is the path of an attribute in the JavaScript of an Aura component
  (`'v.invoice.Account__c'`). Each such place of the project has a negative with `until: 3`: it holds for the
  analysers up to Phase 3, and a later version of the key may turn it into a reference. Every other negative holds
  in every version.

### What is keyed in the files of Phase 4

- A profile, a permission set and a muting permission set `grants` what each of their elements gives access to,
  `via: permission`, from the component of the file, at the name in the element: an object, a field, a class, a page,
  a tab, an application, a custom permission, a record type, a flow and a custom metadata type, which is an object.
  A field and a record type are named with their object in front; the word is the part after the dot. The object in
  front is no grant of the object, and has a negative at each such place. So has the object at each tab of the
  object, which is named after it.
- `access` lists what an element gives, in this order: of an object `create`, `read`, `edit`, `delete`, `view-all`,
  `modify-all` and `view-all-fields`; of a field `read` and `edit`; of a tab `visible` or `available` in a permission
  set, and `default-on` or `default-off` in a profile; of an application and of a record type `visible`, and
  `default` where a profile makes it the default. A grant of a class, a page, a custom permission, a flow or a custom
  metadata type gives the one access there is, and has no list.
- An element that gives nothing is no grant, and has a negative: a class or a custom permission that is not enabled,
  a field with neither read nor edit, a record type that is not visible. So would a tab that is `None` or `Hidden`.
- A muting permission set `grants` what it takes away, with `muted: true`. Its elements say it with the same flags
  as those of a permission set.
- A permission set group is a `references` to each permission set and muting permission set it holds,
  `via: group`.
- A profile is a `references` to the page layout of each assignment, `via: layout`, at the whole name of the layout
  (version 5). The record type of an assignment is not keyed: the profile gives no access to it there.
- `sharing` lists every class of the project, an inner class and a class a trigger declares among them, at its name
  where it is declared, with the keyword it declares: `with`, `without`, `inherited`, or `none` where it declares
  none. An inner class does not take the keyword of the class around it (decision record 0108). An interface and an
  enum declare no sharing and are not listed.
- `modes` lists each query and DML statement that runs with the access of the user, `runs: user`, or after a check
  of it, `runs: checked`, at the place where the key has the reference to its object: the object of a query, in its
  text where the query is built as text, and the keyword or the method of a DML statement. `how` says by what, and
  `mark` where that stands: `user-mode` for `WITH USER_MODE`, `access-level` for `AccessLevel.USER_MODE`,
  `security-enforced`, `strip-inaccessible`, `as-user` for `update as user`, and `check` for `isAccessible()`,
  `isCreateable()`, `isUpdateable()` and `isDeletable()`. A check counts where it is of the object of the statement,
  in its member and before it (decision record 0108). `stripInaccessible` before an update counts in the member of
  the update, where the records it gives back are the ones the update writes.
- Every other query and DML statement runs in system mode without a check, and an analyser must not mark it. The
  entries with `runs: system` have a word that could be taken for a mark and say why it is none: a check of another
  object, a check in another method, and `WITH SYSTEM_MODE` (`how: system-mode`).

### What is keyed in the history

`history/history.yaml` is a history of commits over the project, written by hand. `base` is the project as it is.
Each other commit names its parent and changes the files of its parent: it writes the files of
`history/<commit>/` (`files: true`), replaces a text that stands exactly once in a file (`edit`), and deletes files
and folders (`delete`). The tests read it with `packages/engine/test/helpers/fixture-history.ts`, which gives the
files of each commit or writes the history into a Git repository with a branch for each commit.

- `add` adds discounts: an object with a field, a record type, a validation rule and a field set, a lookup to it from
  invoices, and a component of every other type that the project had in version 4 of the key. `change` follows it, and
  changes a component of each of those types. It also touches four without changing what they mean: an apostrophe of a
  formula written as an entity, a comment, two entries of a permission set in the other order, and a class without the
  line end at its end.
- `change-type` makes the due date of an invoice a text, and five commits each delete components of one kind:
  `delete-schema`, `delete-code`, `delete-configuration`, `delete-access` and `delete-rest`. They start from `base`,
  so that the references of the key are the references of their parent, and the test org, which holds `base`, can
  validate each of them.
- `change-members` (version 5) takes members away from classes it keeps. `markPaid(Id)` of `InvoiceService` takes the
  name `settle`, and the action and the controller call it by the new name, while the test of the class still calls it
  by the old one. `graceDays()` of `InvoiceEvents` gains a parameter, and its caller gives it one. The constant
  `STATUS_PAID` of `InvoiceConstants` becomes a property of the same name, which its readers read as before. It starts
  from `base` too. The test org does not validate it: the tool of the validations sends no changed class.
- `pages` and `delete-page` (version 5) do for the Lightning page what `add`, `change` and `delete-rest` do for the
  other types. `pages` adds a page of the records of an invoice line and changes the label of the page of the records
  of an invoice. `delete-page` deletes that page with the application that assigns it. Both start from `base`.
- `components` and `delete-component` (version 5) do the same for the Visualforce component. `components` adds a
  component and changes the text of the one the Visualforce email template holds. `delete-component` deletes that
  component with the template that holds it. Both start from `base`.
- `layouts`, `delete-layout` and `layout-fields` (version 5) are of the page layout. `layouts` adds a layout of the
  lines and changes the height of the page in the layout of the invoice. `delete-layout` deletes that layout, which only
  the profile that assigns it refers to. `layout-fields` deletes three fields that the layout shows, one of them the
  lookup field that makes a related list and one the field a list is sorted by, and makes a fourth, `Footnote__c`, a
  long text. All three start from `base`.

`changes` has one entry for each commit, in the order of the history:

- `added` and `removed` are the components that the Salesforce source library finds in the files of the commit and
  not in those of its parent, or the other way round.
- `changed` and `same` are the components whose files the commit changes. A component is `changed` when its files
  change what they mean to Salesforce, and the `same` when they do not, as a comparison compares them (record 0103).
  What a file of XML means is its elements, their attributes and their texts, without the comments, the white space
  between elements and the white space at the ends of a text, which Salesforce does not keep. Salesforce keeps no
  order of the entries of a profile, a permission set, a muting permission set or a group either. What any other
  file means is its text without the line end at its end. A rule or an action of a file of workflow rules, and a label, is changed by its own block; the file of workflow
  rules and the file of labels change when one of their blocks does. `what` says in words what changes.
- `parts` lists the members of a class or a trigger, and the elements of a flow, whose own lines or blocks change,
  come or go. A line of a class outside every member, such as its declaration or the events of a trigger, belongs
  to no part. `removed` (version 5) lists those of the parts that the commit takes away.
- `type` says of a field whose data type the commit changes the type before and after.
- `verdicts`: a commit that deletes components or changes the type of a field has a verdict for each component that
  a reference of the key leads from to what the commit takes away, the component or a member, a field or a rule of
  it, and that the commit leaves as it is. `of` is the outermost component the commit takes away: a reference to a
  field of an object that a commit deletes counts as one to the object. A component with several such references has
  one verdict, the strongest of them.
- A commit that takes a member away from a class it keeps has a verdict for each component that a reference of the
  key leads from to the member, and that the commit does not take away itself, also where the commit changes it
  (version 5). `of` is the member. The verdict reads the second commit, as `orglens impact --base --head` does
  (decision record 0153), and `alone` says the verdict of the change asked about alone, where it differs.

A verdict is one of four (decision record 0107):

- `refused`: Salesforce does not save the change while the component refers to what it takes away. A deploy that
  deletes it or changes its type fails.
- `breaks`: Salesforce saves the change, and the component fails when it runs, or shows nothing where it showed a
  value.
- `reached`: Salesforce saves the change, and the component still works, or Salesforce changes it along: the
  permission to a field that is deleted goes with the field.
- `unknown` (version 5): neither a run nor a document that was found says what Salesforce does. One verdict is such:
  that of the profile that assigns the layout `delete-layout` deletes.

A commit of the history takes nothing away in a way of which the second commit cannot tell whether it still names it.
Each verdict is what the documentation of Salesforce says, or what follows from how Salesforce checks a component when
it is saved. The step "validate" of the workflow "Live org" validates, with a check-only deploy, each component that a
commit deletes or changes the type of, on its own, and the answer of Salesforce names what holds it
(`packages/engine/test/live/validate-changes.ts`, `docs/live-org-setup.md`). Where the run and the key disagree, the key
is corrected in the pull request that records the run. A check-only deploy cannot tell `breaks` from `reached`. These
are the rules, by the change, the component that refers and the way it names its target. Each way a component names a
target needs a rule, also where the rule is that nothing is known: the check refuses one that no rule covers.

On a delete:

- `refused`: Apex code that names it, as a field, in a query, as a token, as a type or in a call (Salesforce compiles
  Apex and keeps what it names); a flow, but for one that sends an outbound message; a formula of a field, a validation
  rule, a workflow rule or a quick action; a field set; the fields of an outbound message; an alert that sends a
  template; a record of custom metadata that points at a field; a picklist that takes its values from a global value
  set; a named credential that signs in with an external credential; a Lightning web component that imports it or holds
  it in its template; an Aura component that has it as controller, holds it, or names it in an expression of its markup.
- `breaks`: Apex that names it only in a text, as in a query built as text, a name in a string or a named credential in
  the address of a callout; a flow that compares a text with the name of a record type; a flow that sends an outbound
  message as an action: in run 55 of "Live org", Salesforce took the delete of the outbound message in a check-only
  validation while the flow was in the org, and the key reads that the action then fails when the flow runs, which is
  not verified; an Aura component that names it in the text of an attribute, such as the fields of `force:recordData`,
  or in its JavaScript; an email template that names it in a merge field, which then stays empty.
- `reached`: a report type that shows it as a column, which Salesforce takes out; a page layout that shows the field,
  sorts a related list by it, shows the related list it makes or the record it leads to, since Salesforce takes a field
  off every layout that shows it, and a related list goes with its lookup field: run 83 of "Live org" took the deletes
  of three such fields in check-only validations while the layout was in the org; a profile or a permission set that
  grants it, where the permission goes with it; a workflow rule that runs it as an action, and a permission set group
  that holds it, a permission set or a muting permission set. In run 39 of "Live org", Salesforce took such a delete in
  a check-only validation. The key reads that the rule or the group then loses what the deleted component did and
  nothing else, as a profile loses the permission to a deleted field. That is not verified: a check-only deploy cannot
  show it. A group without its muting permission set gives what the set took away.
- `unknown`: a profile that assigns the layout. Salesforce refuses the delete of the only layout of an object, which run
  83 showed, and what becomes of the assignment when it takes the delete of another was not shown.

On a member that a changed class loses, read with the second commit (version 5): `reached` where the second commit
changes the component so that it no longer names the member, or where it names a member of the same kind and name in
its place, such as the method with a parameter more or the property that takes the place of a constant, and the
verdict of a delete otherwise. A component that the second commit leaves calling the member is `refused`: Salesforce
compiles every class that depends on a class it saves, and does not save a change that leaves one calling a method
that is gone. `alone` is the verdict of a delete.

On the change of a type, which is that of a date to a text and that of a text to a long text:

- `refused`: Apex code, a formula of a field, a flow, the time trigger of a workflow rule and the due date of a
  task.
- `breaks`: Apex that compares it with a date in the text of a query.
- `reached`: an email template, a field set, a page layout that shows the field, a field of a Lightning web component, a
  profile or a permission set, and an outbound message.

What Salesforce does: it refuses to delete a component that saved Apex or a version of a flow names, with the problem
that the component is referenced elsewhere. That it does not change the type of a field that Apex or a flow names
follows from how it compiles them against the types of the fields they name. Apex that builds a query as text is not
checked when it is saved. The other rules are what follows from how Salesforce saves each kind of component, and the run
on the test org measures them. An earlier version of this file named two help articles of Salesforce by number as the
source of the first two rules. They could not be found again on 2 December 2026, and no rule rests on them. Run 39 of
"Live org" (2 December 2026) validated the change of type and the deletes of the history, in 33 validations. It
contradicted two rules, which said `refused` for a workflow rule that runs an action and for a group that holds a
permission set: both are `reached` now. `docs/research/phase-4/real-org.md` says what each validation showed. Run 55 (10
December 2026) made the 37 validations of the history again, while the org held the flows of decision record 0164 and
the Visualforce component of decision record 0163. It contradicted one rule, which said `refused` for a flow that sends
an outbound message: it is `breaks` now. Section 6 of `docs/research/gate/test-org.md` says what it showed. Run 83 (23
December 2026) made the 42 validations of the history with the page layout, and contradicted no rule (section 21 of that
note).

What the history does not key:

- A verdict needs a reference of the key. Where the key has none, a component gets no verdict, though Salesforce may
  refuse the delete for it or the component may break. Two places of the project are such. The page `InvoiceList`
  names `Amount__c` through the variable of a table, a place the key holds as a negative with `until: 3`, and
  Salesforce probably refuses to delete a field a page names. The validation rule `Credit_Note_Is_Negative` compares
  the name of the record type with a text, which the key of Phase 1 holds as no reference, and the rule stops
  working once the record type `Credit_Note` is deleted.
- What refers to a record type or a flow with an active version, on a delete through the Metadata API. Run 39 of
  "Live org" refused both deletes with words that name nothing that refers to them: "Cannot … record type … API"
  and "insufficient access … on … id". The key reads that the API refuses both deletes for a reason of its own, which
  is not verified; for the flow, the words do not show the cause. The validations then say nothing of what refers to
  them: the subflow that `Invoice_After_Save` starts, and the flow that compares a text with the name of
  `Credit_Note`. The verdicts of the key for these stay as the rules give them.
- What Salesforce refuses to delete whatever refers to it. A verdict is of what refers to a component. Of two components
  that commits delete, the runs showed that Salesforce refuses the component itself: the record type `Credit_Note`, and
  the layout of the invoice, which is the only one of its object. The tool that makes the validations knows the two
  (`REFUSED_BY_ITSELF` in `packages/engine/test/live/validate-changes.ts`), and warns only where Salesforce takes such a
  delete.
- What refers to the Visualforce component `InvoiceLinesTable`: the commit `delete-component` takes the email template
  that holds it away with it, so the key has no verdict for the template. Run 55 of "Live org" validated the delete of
  the component alone, and Salesforce refused it with a problem that names the template. The rules of the engine have
  that line (decision record 0163).
- A change of the API version of a component, a component that moves to another file, and what a change does to a
  component of a managed package.

### What is marked as stretch

An entry is `stretch` when finding it needs one of three things, and for no other reason:

- following a value through a local variable or a collection: a list of names joined into a query, an object that
  reaches a describe call through two variables;
- knowing where a relationship that Salesforce provides points, which no file of the project says: that the
  manager of a user is a user, the owner of an account a user, the parent of an account an account, and the
  record type of an invoice a record type;
- knowing a name that only the formula language has for a standard field: `Owner:Queue.QueueName` is the name of
  a group.

Where a file of the project or the formula itself says where a relationship points, the entry is not stretch: a
hierarchy field points at a user, and `Owner:User` takes the owner as a user.

Where a list of names joined into a query is keyed as stretch, what an analyser reports that does not follow the
list is keyed too, as stretch: a `possible` read of the object at the list, since the object is known and the
fields are not. An analyser that follows the list and one that does not both lose nothing by it.

Fewer than 3 in 100 entries may be stretch. The check counts them.

Version 5 takes the mark off an entry once the analysis finds it, as the plan of the correctness gate asks: the fields
behind the standard relationships and the name of a queue, through short tables of the model, the field whose describe
a member reaches through two local variables, and the names of a list that a query joins (decision record 0180). Of the 14 of version 4, the 2
`possible` reads of the object at a list are left: they are what an analyser reports that does not follow the list. An older
version keeps its marks, since its phase was scored with them: version 5 may drop a mark that an older version has,
and the check allows that and nothing else.

A name held in a constant of another class is not stretch: following a constant is a requirement. Nine of the 181
Apex entries of version 2 that are not stretch need it, just under 5 percent, so an analyser that could not follow a
constant was at the edge of the pass mark of the trial for recall on this count alone. In version 3 the same nine
are 9 of 546, since no entry it adds needs a constant: the read of the constant itself is an entry of its own. How
the entries are weighed is fixed with the scoring harness of the Apex trial.

## The check

`packages/engine/test/fixture-key.test.ts` runs with the other tests on all three operating systems. It needs no
analyser. It checks that:

- the components the key lists are exactly the ones the Salesforce source library finds in the folder, and no file
  of the project is left without a component;
- every place exists: the line has the word, as a whole word, as often as `nth` says;
- every reference and every unknown starts from the member its line belongs to. The members are read from the
  declarations of the file, with their signatures, also of a class that a trigger declares;
- every reference points at a component of the project, at a member that its Apex declares, or at a listed standard
  target;
- no place is in a comment, and each place is in the kind of text its entry says: in a query, in a literal, in code;
- every place of a field or a rule stands directly in the element its entry says (a formula, a line of a filter, a
  roll-up, the target of a lookup), not just somewhere inside it, and a place in a formula stands in no comment and
  in no text of it;
- the kind of such an entry follows from its place: `reads` for a field in a formula, in a line of a filter and as
  the field a roll-up sums, `references` for everything else;
- the word of an entry stands for its target: it is its name, a DML keyword, a child relationship of the project, or
  a constant of the project whose value holds the name. Of a member it is the name of the method without its
  parameters, or the name of the class for a constructor, and of a tag the name of the component in kebab case. In
  Apex it can also be a call of a method that gives back the text of a query, the name of a record that holds the
  name, or the name of a field set that lists the field. Only a name that comes from a variable is `possible`;
- the kind fits: a plain field access is a write exactly when an assignment follows it, `extends` points at a class
  and `implements` at an interface, both at their declaration, a call stands before a bracket and points at a
  method, `new` points at a constructor or at a class that declares none, a use as a type stands neither before a
  bracket nor after `new`, and the name of an object in front of a variable is not taken for a reference;
- every name of an object or a class of the project, and of a standard object the key lists, that Apex code holds
  has a reference, a negative or an unknown at its place, apart from its declaration, a name after a dot and a class in front of one, so that no use as a
  type is left out;
- every place in markup and in its JavaScript stands where its `via` says: an import names the module of its kind
  and, for a method, the class of its target; an attribute is a value of the attribute or one in its list; a tag
  begins with `c-` or `c:`; a label in markup stands in `{!$Label.c.` and a name in JavaScript in a literal that
  begins with `c.` or `$Label.c.`. A method named by `'c.'` is of the controller of the component;
- the list of unreferenced fields is the list of fields no entry points at;
- no reference contradicts a negative or an unknown, a negative names a known object and the word on its line, a
  negative has `until` exactly where it says that its place is not read, and the tiers and operations follow the
  rules above. A probable call of an override or an implementation points at a class that extends or implements
  the class of the confirmed call at the same place, by the key's own `extends` and `implements`;
- every reference of a flow or of a file of workflow rules starts from the element, the rule or the action its line
  stands in, and stands in an element of the kind its `via` says. A merge field stands between `{!` and `}`;
- the operation of an entry for a record element is the one of the element, and `calls` and `triggers-on` point at
  what they can point at;
- a value of a record of a custom metadata type is `value` in a field that is a relationship and `text` in every
  other field, the object of a process is the value at the top of its file, and a text that names a record type
  is compared with `RecordType.DeveloperName`;
- every element of a profile, a permission set and a muting permission set that gives access has a grant at its
  name with what it gives, and every element that gives nothing a negative; every grant stands at such an element
  and grants what it names; the object in front of a field or a record type, and the object of a tab, has a negative;
  every permission set and muting permission set a group holds has a reference; and a grant points at a type that
  can be granted, has a list of what it gives exactly where its target has more than one access, and is muted
  exactly in a muting permission set;
- every class that the Apex of the project declares has its keyword of sharing, the one its declaration says, at
  its name;
- every mode stands at a query or a DML statement of the key from the same member, and its mark is a word of its
  kind: a mark of a statement that runs as the user or after a check stands in its member, a check before the
  statement. A check counts exactly where it is of the object of the statement and in its member. Every such word
  in code, in a member that has a query or a DML statement, is the mark of a mode;
- the history of commits is what `changes` says. The components that each commit adds and removes are the ones the
  Salesforce source library finds; the components it changes and the ones it leaves the same are the ones whose files it
  touches, by what the files mean as said above; the parts are the members and elements whose own lines or blocks
  change; the types are those of the field files. Each commit that deletes or changes a type starts from `base`, and has
  a verdict for exactly each component that a reference of the key leads from to what it takes away, which the commit
  does not change itself, by the rules above. A commit that takes members away from classes it keeps starts from `base`
  too, and has a verdict for each component that refers to such a member and is not taken away itself; its `alone` is
  the verdict of the rules, and a verdict that differs from it is `reached`, where the commit puts a member of the same
  kind and name in the place of the member, or changes the component and the member is a method or a constructor. Every
  type of the project is added, removed and changed by some commit, apart from the file of labels, which no commit can
  add while the project has it;
- the numbers this page quotes are the numbers of the key: 1,082 references (113 of Phase 1, 290 of Phase 2, 636 of
  Phase 3 and 43 of Phase 4, of which 37 grants), 2 of them stretch, 133 negatives and 9 unknowns, in 180 components,
  the sharing of 40 classes and the modes of 13 statements, and 16 commits with 138 verdicts;
- versions 0 to 4 of the key still name places that exist and have nothing that version 5 has not, but for the stretch
  mark of the 12 entries version 5 takes it off (decision record 0180). The Apex part of versions 0 and 1 is that of
  version 2. Versions 2 to 5 say nothing else about a file of fields or rules than version 1 does, versions 3 to 5 say
  the same as version 2 about the entries of Phase 2 in the files that version 2 has, versions 4 and 5 say about every
  file of version 3 what version 3 says, entry for entry, and version 5 says about every file of version 4 and about
  each of its 8 commits what version 4 says, but for the verdicts of components that version 5 adds, which a commit of
  version 4 can take away from (decision record 0164). Each comparison with version 5 leaves out the five references to
  the object of a record variable that version 5 adds to files of Phase 2, which no older version holds, since no reader
  of an older phase read them (decision record 0196), and the three to the layout that the profile assigns since the
  project holds the layout (decision record 0228);
- the three flows of `flow-negative/` are what their `expected.yaml` says, as far as text can tell: the places
  exist, the XML reader of the engine reads two of them and refuses the third, every reference starts from the
  element its line stands in and follows the rules above for its element, its kind and its operation, and the
  element of an unknown kind is one no flow of the project has.

When a line of the project moves, the check fails and names the entry. The files of the project are stored with LF
line endings on every system and are not formatted by Prettier, because the key records their lines.

The check reads the files only as text. It cannot tell which of two objects a field of the same name belongs to,
which object a DML statement writes, whether an entry deserves its stretch mark, or whether an entry is missing.
That is what the second reading of the key and the code review are for. Of 20 defects planted in version 0 of the
key one at a time, the check found 17. The three it let pass are of these kinds. No defect was planted in the
entries that version 1 added.

For version 2 the code review planted twelve defects, one at a time, in the entries of Phase 2 and in
`flow-negative/`, and the check let seven of them pass. Its rules were made stricter for those seven. I then
planted thirteen, the seven among them: a wrong operation on three kinds of record element, a text keyed as a
value and a value as a text, a filter field keyed as a field a query stores, the object of a process keyed in a
formula, the file that must not be read made into XML, and five in `expected.yaml` of `flow-negative/`. The check
refuses each of the thirteen. What it still cannot tell for these files:

- which object a field of the same name belongs to, and whether an entry is missing;
- whether a field in a filter, in an output assignment or in a path is of the object the key says. It checks the
  word and the element, not the record the element is about;
- for `via: record`, it takes a relationship `X__r` to lead to the object `X`, which holds for the one relationship
  the key has such an entry for, to a standard object, and for no custom one.

The code review read every entry of Phase 2 against its file and found none wrong and none missing. Besides that
reading, nobody but me has read them.

For version 3 I planted 16 defects in the entries of Phase 3, one at a time: a use as a type left out, a call of an
override through its superclass made `confirmed`, an import keyed to a label in the place of a method, `new` keyed
as a type, a call of a constructor the class does not declare, a call keyed to a method of another class, a field of
`force:recordData` made `confirmed`, the controller of the Aura component keyed to another class, the parameter of
the flow keyed as a read, the call of the invocable method put in Phase 2, the named credential of the callout made
`confirmed`, a field that the field set only makes available keyed as read, a field that the text of another method
does not hold, a bind variable keyed as a write, a tag keyed to another component, and a call by `'c.'` keyed to a
method of another class. The check refuses each of the 16. Writing it found one error in the key, which was
corrected: on line 20 of `InvoicePricingTest` the call of `price` was keyed at the variable of the same name before
it.

The code review of the pull request read every entry of Phase 3 against its file and found none wrong. It planted 22
defects, and the check let seven pass: two of the limits below, three calls of an override or an implementation
keyed to a class that does not extend or implement the class of the call (the tiers of the two swapped, and a
method of the same signature in a class that implements nothing), a field token of an object keyed as a read, and a
child relationship keyed as a read. The check was made stricter for those five, and refuses each of them. The review
found that a call through the interface had no negative for the method of the same signature in a class that
implements nothing (`InvoiceCalloutService.send`), that the client-side action `pay` of the Aura component had the
name of the Apex method it calls, which Salesforce advises against because `'c.pay'` then names the client-side
action, and that a query joined from a list had no entry for what an analyser that does not follow the list
reports. The negative was added, the action renamed to `payInvoice`, and a `possible` read of the object, `stretch`,
was added at the list (`clauses` in `InvoiceQueries`, `fields` in `InvoiceSelector`). What the check still cannot
tell for these files:

- which overload a call chooses: it checks the name of the method, not its parameters. Nor which of two members of
  the same name a word is;
- whether an entry is missing, apart from the uses as a type, and whether a member is read or written, apart from a
  plain assignment;
- whether a call through an interface lists every implementation, which object a platform event that is published
  is, and whether a field of markup or of `force:recordData` is of the object the key says.

For version 4 I planted eight defects, one at a time: a field that the permission set lets read keyed as read and
edit, an inner class left out of `sharing`, a statement after `stripInaccessible` left out of `modes`, the negative
of a class that is not enabled left out, a statement after a check keyed as one that runs as the user, a check of
another object and one in another method keyed as counting, and a call of a method keyed as a `references`. The
first form of the check let three of them pass: the statement after a check and the two checks that do not count.
It was made stricter, and refuses each of the eight. What the check cannot tell for these files:

- whether the access an element gives is what the org gives: only the deploy and the retrieve of the test org say
  that;
- whether `stripInaccessible` acts on the records a statement writes. It checks that the mark stands in the member
  of the statement, not where the records go;
- whether an entry of a mode is missing for a statement that a mark of another form makes run as the user. It knows
  the words of the forms above.

For the history I planted eighteen defects, one at a time: an added component left out, a component left the same
left out, a changed one left out, a part left out, a wrong part, a part keyed in the declaration of a trigger, a
wrong type, a verdict made `breaks` that the rules make `refused` and one made `refused` that they make `reached`, a
verdict left out, a verdict of a field of an object that the commit deletes, a change of a second method that the
parts do not list, a change of the file of a class only, a change of meaning in a file keyed as the same, a commit
with verdicts that starts from `add`, a rule changed, a rule that no verdict uses, and a rule left out. The check
refuses each of the eighteen. What it cannot tell:

- whether `what` says right what changes;
- whether a verdict is what Salesforce does. It checks that the verdicts follow the rules above. Only the
  validations on the test org say whether Salesforce refuses a delete;
- whether a commit that deletes misses a component that refers to what it deletes without a reference of the key,
  such as an application that lists a tab, which the history deletes with the tab, or the two places named under
  "What the history does not key";
- whether the rule of an Aura component that names a target in its JavaScript is right. The component of the
  project that does so names the same target in its markup too, which decides.

### What the project does not cover

- A value of a record of a custom metadata type that is the bare name of a field, in a record that names no
  object. By the plan it is no reference. No record has such a value, so nothing here forbids an analyser to guess
  from the name alone. The tests of that analyser have to hold the case.
- A workflow rule whose name has spaces, and one with a filter logic. Both are common in real orgs.
- The unknown in `Invoice_After_Save`, at the output of the subflow, can be known from the other flow. It is an
  unknown because no phase follows a subflow yet. The entry changes when one does.
- Of permissions: user permissions in a permission set, and any that the test org does not give a profile, the access to
  a custom setting, to an external data source or to a field of a standard object that cannot be edited, a permission
  set with a licence or that is activated in a session, a profile with login hours or ranges of IP addresses, and a
  group that holds a permission set of a managed package. The tests of the readers of work package 6 hold what of these
  they read.
- Of a page layout: a custom button or link, a quick action, an s-control, a canvas app, a page beside the feed or in a
  console, a column of another object than the one its list shows, a related list of Salesforce, and a component that is
  not read. The tests of the reader hold them.
- Of sharing and checks: `with sharing` on a class that a class without a keyword extends, a check through
  `Schema.describeSObjects`, `UserRecordAccess` or a field's `isUpdateable()`, and `stripInaccessible` on records a
  statement gets from another method.

## Formula probes

`formula-probes.yaml` holds 178 small formulas: one for every operator, every kind of literal, every kind of name
and every function. A parser of formulas must read each without a problem. Each probe lists by hand the names its
formula holds, and `packages/engine/test/formula-fixtures.test.ts` compares that list with what a simple scan of
the text finds. `extraction-formula.test.ts` reads each probe with the reader of the engine.

- The operators, the literals and the characters of a name are taken from the grammar of the open-source formula
  engine of Salesforce (`github.com/salesforce/formula-engine`, commit `118bbca8`).
- The 104 functions are the ones the help page "Formula Operators and Functions by Context" lists. The page was
  fetched on 15 November 2026, and the fetch gave only its first two thirds as written. Of the 104 names, 85 were
  read as written. 17 stand only in a summary of the rest of the page and also in the formula engine. Two,
  `PICKLISTCOUNT` and `TRUNC`, stand only in that summary. Each probe says where its name was seen.
- The probes are not deployed, so Salesforce has not checked them. The kinds of their arguments are plausible and
  not verified. Nine functions are marked as not usable in a field or a rule, from the same summary.
- One thing has no probe: a text that runs over two lines. The grammar of the engine refuses it and the formula
  editor of Salesforce may accept it. Which holds is not verified, so no file here takes a side.

## Merge-field probes

`merge-field-probes.yaml` holds 42 small texts and 37 small formulas as a flow writes them, with merge fields:
`{!varInvoice.Name}`. Each text lists by hand what stands in each of its merge fields, how many are not closed,
and which are not read as a name. Each formula lists its names, and which of them stand outside braces.
`packages/engine/test/extraction-merge-fields.test.ts` reads each probe with the readers of the engine, and holds
the list of each text against what a regular expression finds.

- The probes cover what the plan of Phase 2 asks for: a merge field at the start and at the end of a text, two in
  a row, one that is not closed, and a brace that is no merge field.
- The file says what the first name of a merge field is in the probes, as a flow knows it of its resources: a
  record of `Invoice__c` or of `Invoice_Line__c`, or a value that is no record.
- The probes are not deployed, so Salesforce has not checked them. Four things in them are not verified, and
  each probe of them says so in a note: white space in the braces, a name outside braces in a formula of a flow that
  is of no variable, one in braces without the mark `!`, and a merge field in a text of such a formula.
- A merge field of an email template or of a page may hold a whole formula. One probe shows that it is found
  and not read. Nothing else of that kind is probed.

## Formulas that cannot be deployed

`formula-negative/` holds nine fields and one rule of `Invoice__c` in the layout of the project, and
`expected.yaml`, which says of each whether its formula parses and what is expected of the names in it. Five
formulas do not parse. Five name something that is not there: a field, a relationship, a field of the parent, a
label, and two fields of a package. No file has the name of a file of the project, so a test lays the folder over a
copy of the project (`extraction-analyse-formula.test.ts`). They are written so that Salesforce refuses them, which
is not verified: none was sent to Salesforce.

## Flows that cannot be deployed

`flow-negative/` holds three flows in the layout of the project, and `expected.yaml`, which says what is expected
of each. One names fields, a relationship, an object and a resource that do not exist, beside names that do. One
holds an element of a kind that no flow has, with merge fields in it. One ends in the middle of an element. No file
has the name of a file of the project, so a test lays the folder over a copy of the project. They are written so
that Salesforce refuses them, which is not verified: none was sent to Salesforce. The test of the analyser of
flows (`packages/engine/test/extraction-flows.test.ts`) reads them, and holds what it finds against
`expected.yaml`. It finds one unresolved name more than that file lists: the field that an element sets on the
object that does not exist.

## Public codebases

`corpora.toml` lists eight public codebases with their repository, licence and a full commit id. `pnpm run
corpora:fetch` downloads each at that commit into `.corpora`, which Git ignores, and with the commits before it along
the first parents where the codebase has a `depth`: apex-recipes and nebula-logger have 21, the pinned commit and 20
before it, for `pnpm run corpora:history`, which asks `orglens impact --base --head` for each of the 20 and holds the
answer against the files Git names ([`public-history.md`](../docs/research/phase-4/public-history.md)). No file of them is stored in this
repository. No test needs them. They are for measurements: robustness, speed and memory of the parsers, and samples
that are checked by hand. `pnpm run corpora:listing` prints what such a check reads, in two parts: every formula
field, default value, validation rule, lookup filter and roll-up summary, and then every flow with its elements,
every rule and action of a file of workflow rules, every record type and every field set, each with the references
OrgLens reports for it. `pnpm run bench:corpora` times the commands on them
([`bench/README.md`](../bench/README.md)).
