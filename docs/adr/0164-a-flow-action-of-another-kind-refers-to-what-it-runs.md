# 0164. A flow action of another kind refers to what it runs

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the
  author made in it, which the maintainer can strike)
- Changed by: [0222](0222-a-flow-that-runs-a-batch-job-refers-to-its-definition.md), in its decision and its
  consequences, as a choice of its author: an action of the type `batchJobAction` refers to the definition of the batch
  job of its name

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) lists the pairs that the Dependency API
of a large org of the maintainer's own choosing reported and the analysis lacked. One kind of them is from a flow to
what an action of another kind than Apex runs: an outbound message, an Aura component, a quick action, a prompt template
and a Lightning web component. The second snapshot of that org showed each of these kinds, with the name of the action
and its `nameSegment` behind each pair. Each such pair is the error `REFERENCE_MISSED` of the analysis (record
[0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)). Work package 2 of the plan says that the gate
reads it: "Each gets a case of the fixture project and entries of key v5, and "Live org" measures whether the test org
reports it."

Point 18 of record [0061](0061-the-elements-of-a-flow.md) reads an action of the type `apex`, `flow` and `emailAlert`,
and gives an action of any other type no reference for what it starts. The check by hand of the flows of the public
codebases named one such action as a name that gives no reference on purpose: the prompt template of an action of Coral
Cloud ([public-codebases.md of Phase 2](../research/phase-2/public-codebases.md)).

The types of an action are the values of `InvocableActionType` in `@salesforce/types` 1.9.0, which the Salesforce
library brings, and a test holds those the reader reads against it. They hold `outboundMessage`, `quickAction`,
`component`, `lwcComponent` and `generatePromptResponse`.

## Decision

**An action of a flow of the type `outboundMessage`, `quickAction`, `component`, `lwcComponent` or
`generatePromptResponse` refers to what it runs, `confirmed`, with the origin `parser:flow` and the `via` `action`,
as an action of the type `emailAlert` refers to its alert** (`STARTS` of `extraction/flows.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **An outbound message and a quick action are named with their object**, as an alert is: `Invoice__c.Notify_Ledger`
   names the outbound message `Notify_Ledger` of the file of the workflow rules of `Invoice__c`, and
   `Invoice__c.New_Line` the quick action of that name. The reference stands at the name after the object. A global
   quick action, such as `LogACall`, has no object in its name, and a standard one of Salesforce that the snapshot does
   not hold is `unresolved`, as an Apex action whose class the snapshot does not hold.
2. **A local action names its component as a tag of Aura does**, `c:invoiceNudge`. Of the type `component`, the
   component is an Aura component, or a Lightning web component where the snapshot defines only that, as for a tag of
   Aura and an override of an action (records [0095](0095-aura-components.md) and
   [0070](0070-an-object-refers-to-what-overrides-its-actions.md)). Of the type `lwcComponent`, it is a Lightning web
   component. The reference stands at the name after the namespace. A component of another namespace than `c` is not
   known here: it is the warning `NAME_NOT_READ`, which says so, as a tag of another namespace is in the markup of Aura.
   A name without a namespace is `NAME_NOT_READ` too.
3. **That the type `lwcComponent` names its component as `component` does is not verified** `[unverified]`. No file
   here holds it, and the large org showed the pair to a Lightning web component with a name of the form `c:name`, but
   not the type of its action. Where the type writes the name in another form, the action is `NAME_NOT_READ`, so that
   it is seen and not missed without a word.
4. **A prompt template is named by its name alone**, as Coral Cloud shows: the action `Generate_Personalized_Schedule`
   of the flow `PersonalizedSchedule` names the template of that name, which the codebase holds.
5. **Each of them `references` what it runs**, as an alert does. Only an Apex class and a flow are `calls`, as before:
   a chain through a `calls` is marked `viaCalls`, and `--no-calls` leaves it out of the text (record
   [0111](0111-an-answer-can-be-limited-and-marks-what-calls-lead-to.md)), which is meant for code that calls code.
6. **The parameters of such an action are not read.** A quick action that creates a record is given the values of the
   fields of its layout as parameters named like the fields, such as `Quantity__c`, and `contextId`, the record it runs
   on. They are fields of the object the quick action creates records of, which the file of the flow does not name. The
   reader of flows reads a flow from its file alone, so reading them is work of the resolution, as for the parameters
   of an Apex action (record [0102](0102-an-apex-action-of-a-flow-calls-its-invocable-method.md)). It is not built. The
   value of a parameter is read as before.
7. **`nameSegment`, which repeats the name of the action, is not read**, as before, so that the name gives one
   reference.
8. **The fixture project holds the case** in three new components: the flow `Invoice_Desk_Actions`, a screen flow that
   runs the quick action `Invoice__c.New_Line` with the parameters `contextId` and `Quantity__c`, and then the Aura
   component `invoiceNudge` as a local action, which implements `lightning:availableForFlowActions` and does nothing,
   and the flow `Invoice_Ledger_Notice`, which runs after an invoice is created and sends the outbound message
   `Invoice__c.Notify_Ledger`. Key v5 keys their references. No prompt template and no Lightning web component as a
   local action is in the project: whether the test org has the generative features that a prompt template needs is
   not known, and the type of action of a Lightning web component is not verified (point 3). A failed deploy would cost
   the whole run.
9. **A commit of the history that deletes the quick action or the outbound message is refused** by the two flows, by
   the line of the rules for a flow (record [0122](0122-the-verdicts-of-a-change.md)): `delete-configuration` deletes
   both. Key v5 adds the two verdicts to that commit of version 4, and the test of the key allows a component that
   version 5 adds to have verdicts in a commit of version 4, as no file that version 4 keys changed. The validations of
   run 39 and run 51 of "Live org" were made before the two flows existed, so the test of the rules against them leaves
   out what the two flows refer to, until the step `validate` measures it again.

## Consequences

- An analysis of an org whose Dependency API reports such pairs has them, where the name is of the forms above and the
  snapshot holds what the action runs.
- Whether the test org reports the pairs of the two flows is not measured. The next "Live org" run with the step
  `deploy and read` deploys them and shows it: a pair it reports is `agreed`, and a pair it does not report is one only
  the analysis has, which is no error. If it reports a pair from `Invoice_Desk_Actions` to `Quantity__c` or to
  `Invoice_Line__c`, through the parameters of the quick action (point 6), that pair is missed and the run says so.
- The next run with the step `validate` shows whether Salesforce refuses the deletes of the quick action and the
  outbound message while the flows run them, as the key says.
- A local action of a component of a managed package, `ns:name`, is the warning `NAME_NOT_READ`, which has no name,
  so it bears on every answer about what refers to a component, as a tag of another namespace does in the markup of
  Aura (record 0095). Such a pair of the Dependency API stays `REFERENCE_MISSED`. Reading it as `ns__name` would make it
  `external` where the snapshot does not hold it, but how Salesforce names an Aura component of a package there is not
  verified `[unverified]`, and the large org showed only pairs of the form `c:name`.
- That the deploy of the two flows and the component succeeds is not verified. The local action has no
  `flowTransactionModel`, and the component no `access="global"`, which Salesforce asks of a component of a managed
  package. Where Salesforce writes an element back that the table of defaults does not explain, the step `read` of
  "Live org" shows the flow as changed.
- An action of another type, such as `externalService`, `submit` or `customNotificationAction`, still names nothing that
  is read. The large org showed no pair for one.
- `extraction-flows.test.ts` holds each type and each form of name, `fixture-key.test.ts` the references of the key, and
  the listing of the public codebases moved in one place, the prompt template of Coral Cloud, which was checked by hand.

## What run 53 showed

Run 53 of "Live org" ran the steps `deploy and read` on 10 December 2026 and stopped at the deploy: Salesforce checked
166 of the 167 components of the fixture project without an error, refused the flow `Invoice_Desk_Actions`, and made
nothing of the deploy. The public log kept only the everyday words of the message, and the maintainer read it in the
Setup of the test org: "Add_A_Line (Action) - The action 'QUICKACTION' only supports 'CurrentTransaction' in
'FlowTransactionModel'". The quick action of the flow asked for `Automatic`. It now asks for `CurrentTransaction`, which
changes no name the analysis reads and no place in the file. Whether Salesforce checks the local action of the same
flow only once the quick action passes is not known: the next run shows it.

## What runs 54 and 55 showed

Run 54 of "Live org" ran the steps `deploy and read` on 10 December 2026, on the fix of run 53. Salesforce took the two
flows and the Aura component as written, the local action too. The Dependency API reported each pair the key has from
them: from `Invoice_Desk_Actions` to the quick action `Invoice__c.New_Line` and to the Aura component `invoiceNudge`,
and from `Invoice_Ledger_Notice` to the outbound message `Invoice__c.Notify_Ledger`. The cross-check missed no pair.

The org handed the local action back with an element `flowTransactionModel`, which every other action of the project
already gives. The public log does not say its value. The file now gives `CurrentTransaction`, as the actions of the
project that run a quick action, an alert and an outbound message do: that the org writes that value is the reading of
the author `[unverified]`, and the next run with the step `read` shows it.

Run 55 ran the step `validate` the same day, with the two flows in the org. Salesforce refused to delete the quick
action, with a problem that names `Invoice_Desk_Actions`, as the key says. It took the delete of the outbound message,
which the key had `Invoice_Ledger_Notice` refuse by the line of the rules for any reference of a flow. So the rules have
a line of their own for a flow that sends an outbound message as an action: `breaks`, with run 55 as its source. That
the action then fails when the flow runs is the reading of the author: a check-only deploy cannot show it, and
Salesforce cannot take the action out of a version of a flow as it takes an action out of a workflow rule. The verdict
of the key is `breaks` too. Which other actions of a flow Salesforce lets go in this way was not measured: the local
action of the types `component` and `lwcComponent` and the prompt template keep the line of the flow, `refused`.
