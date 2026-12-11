# 0174. The step dates changes a component of each type of the project

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (the change of the data rule that steps 2 and 3 of the faster refresh of record
  [0150](0150-the-refresh-is-made-faster-in-four-steps.md) announce, which the maintainer chose on 9 December 2026,
  with the choices the author made in building it, which the maintainer can strike)
- Changes: [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md), whose step "dates" changed five components,
  and [0033](0033-the-test-org.md), in what the test org is sent
- Changed by: [0176](0176-the-step-dates-changes-the-permission-sets-and-their-group.md), in point 3: the step
  "dates" changes the permission set `Invoice_Manager`, the muting permission set `Invoice_No_Create` and their group
  as well, and the step "refresh" sends the 23 of this record without them

## Context

Step 2 of record 0150 reads: "More types are taken over: each type whose date of change the test org shows to move.
That measure changes components of the new types in the test org, so the data rule of `CLAUDE.md` that holds
`measure-dates.ts` to five components changes, with a record." Step 3 "starts with a measure of whether the date of a
profile or a permission set moves, under the same change of the data rule."

The step "dates" of "Live org" changes five components of the fixture project in the test org and sends them back: a
class, a field of a custom object, a field of a standard object, a validation rule and a Lightning web component
(record 0106). In run 39 the date of each moved with each deploy, and the date of the object `Invoice__c` did not
([section 4 of the note of Phase 4](../research/phase-4/real-org.md)). A refresh takes over only classes and Lightning
web components (record [0133](0133-what-a-refresh-takes-over.md)), and retrieves every other type every time. No other
type was measured.

## Decision

**The step "dates" changes one component of each type of the fixture project that a refresh could take over, but the
permission set, its group and the muting permission set (point 3): 18 more than the five, the profile among them, 23
components of 22 types. The data rule of `CLAUDE.md` says so. Nothing of the
engine changes: which types a refresh takes over is step 2 itself, once a run shows which dates move.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The 18 components** (`CHANGES` of `packages/engine/test/live/measure-dates.ts`): the trigger
   `InvoiceLineTrigger`, the Visualforce page `InvoiceList` and component `InvoiceLinesTable`, the Aura component
   `invoiceNudge`, the application `Billing`, the label `Overdue_Notice`, the record `Billing_Rule.Default` of custom
   metadata, the custom permission `Approve_Large_Invoices`, the email template `Billing/Invoice_Overdue` and its folder
   `Billing`, the external credential `Billing_Gateway_Auth`, the named credential `Billing_Gateway`, the Lightning
   page `Invoice_Record_Page`, the global value set `Billing_Region`, the quick action `Invoice__c.New_Line`, the report
   type `Invoices_with_Lines`, the field update `Invoice_Line__c.Stamp_Tax_Code_Of_Invoice` of workflow rules and the
   profile `Billing_Clerk`. The trigger is another than the one the tests of a refresh change without a new date
   (`org-snapshot-refresh.test.ts`).
2. **How each is changed.** Code gets a comment: a line at the end of the trigger, a comment before the end tag of the
   page and of the Visualforce component, and a line inside the object that the controller of the Aura component is,
   since Aura reads that file as one expression, and a comment before it could end a `return`. The text of the email
   template gets a line at its end. Metadata gets ` (changed)` in a text no reference reads: the description, the
   label of the record of custom metadata, which has no description, the name of the folder, which is its label, and
   the short description of the label. Each is a text the fixture deploys already, so the deploy back sets it as it
   was. No element is added: whether a deploy without it takes it away again is not known `[unverified]`.
3. **Of the four types that give access, only the profile.** Step 3 needs to know whether their dates move. The profile
   is in no group. The permission set `Invoice_Viewer` and the muting permission set `Invoice_No_Create` are in the
   group `Billing_Team`, and a change of a set that a group holds makes Salesforce calculate the group again, which can
   leave it `Updating` for a while `[my reading]`: the refresh after the step could then not read the group whole, and
   the date of the group could move with the calculation and not with a change of its own. So the permission set, the
   group and the muting permission set are measured by step 3, which runs a refresh of its own anyway. A refresh
   retrieves all four every time, whatever their dates (record
   [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md)).
4. **What gets no measure.** Of the types the project holds: the tab of `Invoice__c`, whose only text is its motif, of
   which the values the org takes are not written down here; flows, since every deploy of a flow leaves a version of it
   in the org; the three types of point 3; the parts of an object other than a field and a validation rule, such as a
   record type or a field set, which come with their object, and an object is retrieved every time; and the parts of a
   file of workflow rules other than a field update, the rules, alerts, tasks and outbound messages, which come with
   their file. A type the project holds no component of, such as a layout, a report, a dashboard, a static resource or
   a document, is not measured either, since only the fixture project is deployed. A refresh retrieves each of them
   every time. Measuring such a type needs a component of it in the fixture project, which is a choice for the
   maintainer.
5. **What is sent.** Each component with the other files that are its own, as they are, and of an object a file with
   only its changed parts, as before. The file of the labels and the file of the workflow rules of `Invoice_Line__c`
   are sent whole: the first holds one label, and the second one field update and the rule that runs it. The file of
   the workflow rules of `Invoice__c` holds the outbound message whose made-up user only the deploy of the fixture
   project replaces, so its field updates are not the ones changed. The manifest names the 23, the folder as an email
   template, as the Metadata API names a folder in a manifest, and the labels and the workflow rules of
   `Invoice_Line__c` with the rule: 26 names. The step refuses to send a zip file whose files do not hold each change,
   or that holds one in the files sent back.
6. **What the step says.** It watches the date of each component whose file holds a changed part: the objects
   `Invoice__c` and `Account`, as before, the workflow rules of `Invoice_Line__c` and the labels. Their dates say
   nothing of a type by themselves, and the org refusing to list the workflow rules or the labels leaves only their
   line not known. A date that moved counts whatever Salesforce says of the component. A component that both listings
   around a deploy hold without a date has no date, which the summary names: a refresh cannot take such a type over. A
   type has the verdict of its component that says the most, so a field whose date did not move makes the type one
   whose date does not move. Where Salesforce says that a deploy left a component as it was, and its date did not
   move, the run does not show whether the date moves, and the step ends with a warning, not a failure, since a type
   Salesforce never says it changed would fail every run. It fails, as before, where a date is not known for another
   reason of the run: a listing that is missing, a type the org refused to list, a component a listing does not hold,
   or a date that one listing gives and the other does not.
7. **The step "refresh" sends the same 23**, as it sent the five, and expects each to be retrieved and to hold its
   change, since it takes over no type but classes and Lightning web components.

## Consequences

- One run of "dates" says of 22 types whether a refresh can trust their dates. Four of them are parts of the file of
  another component: the fields and the validation rule of an object, the label of the labels and the field update of
  the workflow rules. A part comes with the component of its file in a retrieve (record
  [0049](0049-a-part-by-its-own-name.md)), so step 2 decides for those how the date of the part and the
  date of that component, which the step prints, are read together. Step 2 adds the types whose date moved with both
  deploys to `DATED_TYPES`, in a pull request of its own, and step 3 starts from what the run says of the profile.
- Each run of "dates" and of "refresh" changes 23 components of the test org and sends them back, where it changed
  five. Both deploys are all or nothing: a component that Salesforce refuses fails the step, and the second deploy
  puts the project back.
- A large org holds types this run cannot measure, layouts and reports most of all `[my reading]`. A refresh keeps
  retrieving those every time.
