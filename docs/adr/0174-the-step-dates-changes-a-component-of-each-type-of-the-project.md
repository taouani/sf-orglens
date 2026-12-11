# 0174. The step dates changes a component of each type of the project

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (the change of the data rule that steps 2 and 3 of the faster refresh of record
  [0150](0150-the-refresh-is-made-faster-in-four-steps.md) announce, which the maintainer chose on 9 December 2026,
  with the choices the author made in building it, which the maintainer can strike)
- Changes: [0106](0106-a-snapshot-of-an-org-can-refresh-the-one-before.md), whose step "dates" changed five components,
  and [0033](0033-the-test-org.md), in what the test org is sent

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

**The step "dates" changes one component of each type of the fixture project that a refresh could take over, 20 more
than the five, and the four types that give access among them. The data rule of `CLAUDE.md` says so. Nothing of the
engine changes: which types a refresh takes over is step 2 itself, once a run shows which dates move.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The 20 components** (`CHANGES` of `packages/engine/test/live/measure-dates.ts`): the trigger
   `InvoiceLineTrigger`, the Visualforce page `InvoiceList` and component `InvoiceLinesTable`, the Aura component
   `invoiceNudge`, the application `Billing`, the label `Overdue_Notice`, the record `Billing_Rule.Default` of custom
   metadata, the custom permission `Approve_Large_Invoices`, the email template `Billing/Invoice_Overdue`, the external
   credential `Billing_Gateway_Auth`, the named credential `Billing_Gateway`, the Lightning page `Invoice_Record_Page`,
   the global value set `Billing_Region`, the quick action `Invoice__c.New_Line`, the report type
   `Invoices_with_Lines`, the field update `Invoice_Line__c.Stamp_Tax_Code_Of_Invoice` of workflow rules, the profile
   `Billing_Clerk`, the permission set `Invoice_Viewer`, the permission set group `Billing_Team` and the muting
   permission set `Invoice_No_Create`. The trigger is another than the one the tests of a refresh change without a new
   date (`org-snapshot-refresh.test.ts`).
2. **How each is changed.** Code gets a comment: a line at the end of the trigger, a comment before the end tag of the
   page and of the Visualforce component, and a line inside the object that the controller of the Aura component is,
   since Aura reads that file as one expression, and a comment before it could end a `return`. The text of the email
   template gets a line at its end. Metadata gets ` (changed)` in a text no reference reads: the description, the
   label of the record of custom metadata and of the muting permission set, which have no description, and the short
   description of the label. Each is a text the fixture deploys already, so the deploy back sets it as it was. No
   element is added: whether a deploy without it takes it away again is not known `[unverified]`.
3. **The four types that give access are in now.** Step 3 needs to know whether their dates move, and one run then
   measures both steps. A refresh retrieves them every time, whatever their dates (record
   [0105](0105-permissions-are-read-whole-by-a-retrieve-of-their-own.md)).
4. **What gets no measure.** Of the types the project holds: the tab of `Invoice__c`, whose file holds no text that can
   be changed and set back without adding an element; the folder of the email templates; flows, since every deploy of
   a flow leaves a version of it in the org; and the parts of an object other than a field and a validation rule, such
   as a record type or a field set, which come with their object, and an object is retrieved every time. A type the
   project holds no component of, such as a layout, a report, a dashboard, a static resource or a document, is not
   measured either, since only the fixture project is deployed. A refresh retrieves each of them every time. Measuring
   such a type needs a component of it in the fixture project, which is a choice for the maintainer.
5. **What is sent.** Each component with the other files that are its own, as they are, and of an object a file with
   only its changed parts, as before. The file of the labels and the file of the workflow rules of `Invoice_Line__c`
   are sent whole: the first holds one label, and the second one field update and the rule that runs it. The file of
   the workflow rules of `Invoice__c` holds the outbound message whose made-up user only the deploy of the fixture
   project replaces, so its field updates are not the ones changed. The manifest names the 25, the labels and the
   workflow rules of `Invoice_Line__c` with the rule, and the step refuses to send a zip file whose files do not hold
   each change, or that holds one in the files sent back.
6. **What the step says.** It watches the date of each component whose file holds a changed part: the objects
   `Invoice__c` and `Account`, as before, the workflow rules of `Invoice_Line__c` and the labels. A component the org
   lists without a date is a result, which the summary names: a refresh cannot take such a type over. It fails, as
   before, where a date is not known for a reason of the run: a listing that is missing, a type the org refused to list,
   a component a listing does not hold, or a deploy that Salesforce says left a component as it was.
7. **The step "refresh" sends the same 25**, as it sent the five, and expects each to be retrieved and to hold its
   change, since it takes over no type but classes and Lightning web components.

## Consequences

- One run of "dates" says which of 24 types a refresh can trust the date of, the four that give access among them.
  Step 2 adds those whose date moved with both deploys to `DATED_TYPES`, in a pull request of its own, and step 3
  starts from what the run says of the four.
- Each run of "dates" and of "refresh" changes 25 components of the test org and sends them back, where it changed
  five. Both deploys are all or nothing: a component that Salesforce refuses fails the step, and the second deploy
  puts the project back.
- A large org holds types this run cannot measure, layouts and reports most of all `[my reading]`. A refresh keeps
  retrieving those every time.
