# 0163. A Visualforce email template refers to the Visualforce components it holds

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (a known gap that work package 2 of the plan of the correctness gate reads, with the choices the
  author made in it, which the maintainer can strike)
- Changed by: [0198](0198-a-visualforce-component-is-read-as-a-page.md), in point 4, as a choice of its author: `ApexComponent` is read in part and of the logic tier, and the answers of the fixture project list it among the types read in part

## Context

In the test of Phase 4 on a large org of the maintainer's own choosing (finding 11 of the
[plan of the correctness gate](../plans/correctness-gate.md)), the Dependency API reported pairs from a Visualforce
email template to a Visualforce component that the analysis lacked. Record
[0077](0077-email-templates-report-types-and-quick-actions.md) reads the merge fields of the body of a template and, of
a Visualforce template, the objects that the attributes `recipientType` and `relatedToType` of its markup name. Nothing
else of the markup is read, and a tag `<c:Name>` names a Visualforce component of the org (`ApexComponent`), which the
template shows where the tag stands. `EmailTemplate` is among the types the analysis reads, so each such pair is the
error `REFERENCE_MISSED` of the analysis. The plan reads it: the pair belongs in an impact answer about the component.

The fixture project held one email template, of the classic kind, and no Visualforce component.

## Decision

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The body of a template of the type `visualforce` is read with the reader of markup** (`extraction/markup.ts`,
   record [0094](0094-lightning-web-components.md)), beside its merge fields. A tag `<c:Name>`, with the namespace `c`
   in any case, refers to the Visualforce component `Name`, `confirmed`, with the `via` `tag` and the origin
   `parser:xml`, as everything else of a template (`extraction/email-templates.ts`). A component the snapshot does not
   hold is an `unresolved` reference, as a name of any other kind that no component of the snapshot has.
2. **A tag of a namespace of Salesforce gives nothing**: `analytics`, `apex`, `chatter`, `chatteranswers`, `flow`,
   `ideas`, `knowledge`, `liveagent`, `messaging`, `site`, `social`, `support`, `topics` and `wave`. A tag of another
   namespace, which names a component of a managed package, and a tag of the namespace `c` whose name is not built as
   the name of a component, are the warning `NAME_NOT_READ` of the template, as a tag of an Aura component of another
   namespace is (record [0095](0095-aura-components.md)). Where the reader of markup cannot read the body on, at a
   comment, a tag or a section of CDATA that is not closed, the warning `NAME_NOT_READ` shows the line where it starts
   and says which of the three it is, since a tag after that place is not read. It is no `FILE_NOT_READ`, as for the
   markup of a Lightning web component, an Aura component or a page: the merge fields of the body are read whole all the
   same, and only the tags after that place are not known. A tag without a namespace, such as `<p>`, names nothing, and
   neither does an end tag, a tag in a comment or the text of an attribute.
3. **Nothing else of the markup is read.** The attributes of a tag are read only as the merge fields they hold. The
   body of a template of another kind is no markup, and a tag in it names nothing. What an element `script` or `style`
   holds is no markup to the reader, as in a Lightning web component, so a tag `<c:Name>` written there names nothing
   and gives no warning. Whether Visualforce reads such a tag there is not verified `[unverified]`.
4. **`ApexComponent` stays a target, and nothing of it is analysed.** A Visualforce component is not read, as before
   (record [0096](0096-visualforce-pages.md)). An answer about what refers to a component of a snapshot that holds a
   Visualforce component lists `ApexComponent` among the types not analysed: what its markup names is not read, and
   the table of `engines/can-name.ts` has no line for it.
5. **The fixture project holds a Visualforce component, `InvoiceLinesTable`, and a Visualforce email template,
   `Billing/Invoice_Lines_Summary`, that holds it.** The template is about a record of `Invoice__c`, for a recipient
   who is a contact, and names a field of each in a merge field. Two commits of the history, which key v5 adds, do for
   the component what the commits of version 4 do for every other type: `components` adds a component,
   `InvoiceTotalsBox`, and changes the text of `InvoiceLinesTable`, and `delete-component` deletes `InvoiceLinesTable`
   with the template that holds it. Both start from `base`. Key v5 holds the references of the template, and what the
   step `validate` of "Live org" says of the delete is not measured yet.
6. **The rules of what breaks get no line for a template that holds a component** (record
   [0122](0122-the-verdicts-of-a-change.md)): an answer about the delete of a component gives the template `unknown`,
   as for any reference no line covers. The markup of a Lightning web component and of an Aura component refuses the
   delete of what a tag names, and a template may do the same, but nothing measured it. The step `validate` asks the
   test org to delete the component alone while the template holds it, and a line follows what it answers.

## Consequences

- `extraction-templates-and-actions.test.ts` holds the reader on templates written for the purpose: a tag of the
  project in any case, with its end tag, a component the snapshot does not hold, tags of Salesforce, a tag of another
  namespace and one whose name is no name, a tag in a comment and in the text of an attribute, a comment, a tag and a
  section of CDATA that are not closed, and a template of another kind. `fixture-key.test.ts` holds the
  places of the references of the markup of a template: the objects in the two attributes of its first element, and a
  component as a tag.
- The cross-check compares the rows from a template as before (record 0077), so a pair from a Visualforce template to
  a component of the namespace `c` that the snapshot holds is no longer missed.
- Every answer of the fixture project lists `ApexComponent` among the types not analysed. The answers about the
  component, about `Invoice__c` and its field `Name`, and about `Contact` and its field `LastName`, hold the template.
- Not verified: whether the test org reports the pair from the template to the component, and the pair from the
  template to `Invoice__c`, as it does for the template of the classic kind `[unverified]`. A run of "Live org" with the
  step `deploy and read` deploys the component and the template, and its log shows the pairs of the fixture project.
  Whether the test org takes them as written is not verified either: the deploy of the project fails if it refuses
  one, and the run shows it. Whether Salesforce refuses to delete a component that a template holds was not measured:
  the step `validate` asks the test org to delete the component alone, while the template still holds it, and its log
  says what Salesforce answers.
- Not verified: whether a large org holds templates that hold components of a managed package. Each such tag is a
  warning, and a pair the Dependency API reports to such a component stays the error `REFERENCE_MISSED` until it is
  read. Work package 5 shows it.
- None of the 31 email templates of the eight public codebases is of the type `visualforce`, so the analysis of the
  codebases does not change.

## What runs 54 and 55 showed

Run 54 of "Live org" ran the steps `deploy and read` on 10 December 2026. Salesforce took the component and the template
as written. The Dependency API reported the pair from the template to the component, and the pairs to the objects of the
two attributes of its first element, `Contact` and `Invoice__c`. It did not report the two standard fields its merge
fields read, `Contact.LastName` and `Invoice__c.Name`, as for the template of the classic kind (record
[0077](0077-email-templates-report-types-and-quick-actions.md)). The cross-check missed no pair.

The org handed the template back with an element `apiVersion` that the file of the project did not have, and with a text
of the markup that differs from the file as a whole. The public log says no more of either. The file now gives
`apiVersion` 65.0, the version of every other file of the project: that the org writes that version is the reading of
the author `[unverified]`, and the next run with the step `read` shows it. Why the text differs is not known. The step
`read` now says of a text that differs as a whole whether it differs only in white space, or how many lines each side
has and which is the first that differs, in numbers alone.

Run 55 ran the step `validate` the same day. Salesforce refused to delete the component alone while the template held
it, with two problems: one whose everyday words name nothing, "A … access … must be set to … when it is being used by a
…", and one that names the template. It took the delete of the template. So point 6 no longer holds: the rules of what
breaks have a line for a template that holds a component, `refused`, with run 55 as its source, and an answer about the
delete of the component gives the template that verdict. The key has no verdict for it, since the commit
`delete-component` takes the template away with the component. `rules-validations.test.ts` holds the line against the
answer of run 55, and the mock org of `live-org-tools.test.ts` answers as the test org did.
