# 0124. The rules held against the validations of the test org

- Status: Accepted
- Date: 2026-12-03
- Decisions: none (builds part C of work package 5 of the Phase 4 plan and point 3 of record 0107, with the choices
  the author made in it, which the maintainer can strike)

## Context

Record [0107](0107-the-rules-of-what-breaks-come-from-the-documentation.md) holds what the maintainer chose for
question Q6 of the [Phase 4 plan](../plans/phase-4.md): the rules of what breaks come from the documentation of
Salesforce, and the test org validates a deploy that deletes a component or changes a type for each rule, without
making it. Pass mark 7 of the plan asks that every rule the validations cover agrees with what Salesforce says.
Record [0122](0122-the-verdicts-of-a-change.md) built the rules as one table of the engine (`engines/rules.ts`,
`RULES`), whose lines a test holds against the 118 verdicts of answer key v4.

Run 39 of "Live org" validated the 33 deletes and the change of type of the history of the fixture project
(`fixtures/history`), each on its own (`packages/engine/test/live/validate-changes.ts`, section 5 of
[the note of the test org](../research/phase-4/real-org.md)). The step held what Salesforce answered against key v4,
and the key was corrected where Salesforce was right: it takes the delete of an action a workflow rule runs, and of a
permission set or a muting permission set a group holds. The step shows of a problem only what record
[0033](0033-the-test-org.md) lets the public log hold, and names the components of the fixture project that a problem
names.

A check-only deploy says whether Salesforce would take a change. It cannot tell `breaks` from `reached`, and a refusal
holds a line only where it says which component refuses it. Salesforce names some of them, and in many problems none.

## Decision

1. **What run 39 said is held in a test** (`packages/engine/test/rules-validations.test.ts`, `RUN_39`): for each of
   the 33 validations, whether Salesforce would take the change, and which components of the fixture project that
   refer to what it takes away its problems named, as the public log of the run lists them. The test fails where the
   validations of the history are no longer those 33.
2. **A validation is held against the rules** by the references of key v4 to what it takes away, or to a part of it,
   from the components the org holds while it is made, each judged by the line of `RULES` for its change:
   - Salesforce would take the change: no reference is `refused`, and each line that judged one is **held**.
   - Salesforce would refuse it, and its problems name components: each of them is `refused`, and each line that
     judged one of their references so is **held**. A line that judged another component `refused` is **held in
     part**.
   - Salesforce would refuse it, and its problems name none: a reference is `refused`, and each line that judged one
     so is **held in part**, since the problems do not say which component refuses it.
   - Salesforce would refuse it whatever refers to it: the validation holds no line.

   A line is **contradicted** where a validation Salesforce would take has a reference it judges `refused`, where a
   component the problems name is not `refused`, or where Salesforce refuses a change and no line does.

3. **No line is contradicted**, so pass mark 7 is met by run 39. Of the 54 lines of `RULES`, 14 are held, 20 are held
   in part only, and 20 are held by no validation. The test pins all three lists, and fails where a change of a line
   contradicts what run 39 said.

The validations, as run 39 answered them:

| Validation                                    | Answer                                                                                                                        |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1, the type of `Invoice__c.Due_Date__c`       | refused, without a name                                                                                                       |
| 2, the field `Invoice__c.Amount__c`           | refused, without a name                                                                                                       |
| 3, the object `Tax_Code__c`                   | refused, names a validation rule                                                                                              |
| 4, the global value set                       | refused, names the two fields, in words                                                                                       |
| 5, the class `InvoiceController`              | refused, names the two components of Lightning                                                                                |
| 6, the trigger                                | taken                                                                                                                         |
| 7, the page `InvoiceList`                     | taken                                                                                                                         |
| 8, the Lightning web component `invoiceBadge` | refused, names the two components of Lightning                                                                                |
| 9, the named credential                       | taken                                                                                                                         |
| 10, the flow `Invoice_Recalculate`            | refused, without a name                                                                                                       |
| 11, the email template                        | refused, names the email alert, in words                                                                                      |
| 12, the record of custom metadata             | refused, names a validation rule                                                                                              |
| 13 and 14, the field set and the quick action | taken                                                                                                                         |
| 15, the record type                           | refused whatever refers to it                                                                                                 |
| 16 to 21                                      | taken: the report type, the validation rule, the workflow rule with its field update, and the three actions of workflow rules |
| 22, the email folder with the template        | refused, names the email alert, in words                                                                                      |
| 23, the custom label                          | refused, names the Lightning web component                                                                                    |
| 24 to 26                                      | taken: the permission set, the muting permission set and the profile                                                          |
| 27, the custom permission                     | refused, names the Lightning web component                                                                                    |
| 28, the Aura component                        | taken                                                                                                                         |
| 29, the email alert                           | refused, names the flow `Invoice_After_Save`                                                                                  |
| 30, the permission set group                  | taken                                                                                                                         |
| 31, the external credential                   | refused, without a name                                                                                                       |
| 32 and 33, the tab and the application        | taken                                                                                                                         |

The lines, as record 0122 lists them, with the validations that hold them:

| Change | Refers              | Way                        | Target      | Verdict   | Run 39                                                                            |
| ------ | ------------------- | -------------------------- | ----------- | --------- | --------------------------------------------------------------------------------- |
| delete | Apex                | `field`                    | any         | `refused` | in part by 2                                                                      |
| delete | Apex                | `soql`                     | any         | `refused` | in part by 2 and 3                                                                |
| delete | Apex                | `sosl`                     | any         | `refused` | none                                                                              |
| delete | Apex                | `token`                    | any         | `refused` | in part by 2 and 3                                                                |
| delete | Apex                | `type`                     | any         | `refused` | in part by 3                                                                      |
| delete | Apex                | `new`, `call`              | any         | `refused` | none                                                                              |
| delete | Apex                | `dml`, `declaration`       | any         | `refused` | none                                                                              |
| delete | Apex                | `text`                     | any         | `breaks`  | held by 13                                                                        |
| delete | Apex                | `credential`               | any         | `breaks`  | held by 9                                                                         |
| delete | Aura component      | `attribute`                | ApexClass   | `refused` | held by 5                                                                         |
| delete | Aura component      | `attribute`                | CustomField | `breaks`  | none                                                                              |
| delete | Aura component      | `merge-field`, `tag`       | any         | `refused` | `tag` held by 8, `merge-field` in part by 23                                      |
| delete | Aura component      | `text`                     | any         | `breaks`  | none                                                                              |
| delete | Lightning web comp. | `import`, `tag`            | any         | `refused` | `import` held by 5, 23 and 27, and in part by 2, `tag` held by 8                  |
| delete | CustomField         | `formula`, `value-set`     | any         | `refused` | `value-set` held by 4, `formula` in part by 2 and 23                              |
| delete | CustomMetadata      | `value`                    | any         | `refused` | in part by 2                                                                      |
| delete | FieldSet            | `listed-field`             | any         | `refused` | in part by 2                                                                      |
| delete | EmailTemplate       | `merge-field`              | any         | `breaks`  | none                                                                              |
| delete | Flow                | every way                  | any         | `refused` | held by 29, and in part by 2, 3, 10, 23 and 27                                    |
| delete | Flow                | `text`                     | any         | `breaks`  | none                                                                              |
| delete | NamedCredential     | `credential`               | any         | `refused` | in part by 31                                                                     |
| delete | QuickAction         | `formula`                  | any         | `refused` | in part by 2                                                                      |
| delete | ReportType          | `listed-field`             | any         | `reached` | none                                                                              |
| delete | ValidationRule      | `formula`, `display-field` | any         | `refused` | `formula` held by 3 and 12, and in part by 2 and 27, `display-field` in part by 2 |
| delete | WorkflowAlert       | `template`                 | any         | `refused` | held by 11 and 22                                                                 |
| delete | WorkflowOutbound…   | `listed-field`             | any         | `refused` | in part by 2                                                                      |
| delete | WorkflowRule        | `filter`, `formula`        | any         | `refused` | in part by 2                                                                      |
| delete | WorkflowRule        | `action`                   | any         | `reached` | held by 19, 20 and 21                                                             |
| delete | Profile, perm. set  | `permission`               | any         | `reached` | held by 32 and 33, and for a permission set by 7                                  |
| delete | MutingPermissionSet | `permission`               | any         | `reached` | none                                                                              |
| delete | PermissionSetGroup  | `group`                    | any         | `reached` | held by 24 and 25                                                                 |
| type   | Apex                | `field`, `soql`            | any         | `refused` | in part by 1                                                                      |
| type   | Apex                | `sosl`, `token`            | any         | `refused` | none                                                                              |
| type   | Apex                | `text`                     | any         | `breaks`  | none                                                                              |
| type   | CustomField         | `formula`                  | any         | `refused` | in part by 1                                                                      |
| type   | Flow                | every way                  | any         | `refused` | in part by 1                                                                      |
| type   | WorkflowRule, task  | `time`                     | any         | `refused` | in part by 1                                                                      |
| type   | EmailTemplate       | `merge-field`              | any         | `reached` | none                                                                              |
| type   | FieldSet            | `listed-field`             | any         | `reached` | none                                                                              |
| type   | Lightning web comp. | `attribute`                | any         | `reached` | none                                                                              |
| type   | WorkflowOutbound…   | `listed-field`             | any         | `reached` | none                                                                              |
| type   | Profile, perm. set  | `permission`               | any         | `reached` | none                                                                              |

## What goes further than the plan

These are choices of the author, which the maintainer can strike:

- **Validation 15 holds no line.** Salesforce refused the delete of the record type with the words "Cannot … record
  type … API", and named nothing. I read that the Metadata API does not delete a record type, whatever refers to it
  `[my reading]`. If it refused the delete because of what refers to it, the line for a text of a flow, which says
  `breaks`, and the line for a permission set, which says `reached`, would be contradicted for a record type.
- **A name in words counts as a name.** Validations 4, 11 and 22 name their components only by their labels, such as
  "Billing Region" for the two fields of the global value set, as the step counts them.
- **A refusal that names no component holds a line in part, and decides nothing.** It contradicts no line that says
  `refused`, and it would contradict every line if no reference were `refused`. Of the four, validation 1 (the change
  of type) and 10 (the flow) were refused with words that do not say why, and the refusal of 10 may come from the
  active version of the flow `[my reading]`.
- **The answers of run 39 are held as the log has them**, and no new run of "Live org" was made. The step "validate"
  still holds the validations against key v4, whose verdicts a test of the rules holds against the lines.

## What is not done

- **20 lines are held by no validation**, and 20 more only in part. A line that says `breaks` or `reached` is held only
  where Salesforce takes the whole change, and a line that says `refused` only where the problems name a component it
  judges. Most deletes of the history are refused because of many components at once, such as the field
  `Invoice__c.Amount__c` with 39. To hold each line, the history would need, for each, a change of something that only
  one component refers to, in the way of the line. That is not built, and would change the fixture project and key v4.
- **No line of a change of type is held.** The only change of type of the history was refused with words that do not
  say why, and no problem named a component.
- **Whether a delete that is made does what its validation says** is not measured, as section 7 of the note says.

## Consequences

- Pass mark 7 is met: no line of the rules contradicts what Salesforce said of a validation of run 39. A change of a
  line that does fails the test.
- 14 lines are held by Salesforce itself. The others rest on their source in record 0122.
- It builds point 3 of record 0107 and the last part of work package 5. `RULES` does not change.
