# 0229. A Lightning email template names any object, and a template names an asset file in its body

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in a
  snapshot of an org of the maintainer's, which the gate corrects because the analysis missed dependencies, with the
  choices the author made in building it, which the maintainer can strike)
- Changes: [0077](0077-email-templates-report-types-and-quick-actions.md), in point 2: a merge field of a Lightning
  template whose first name is none the kind knows is read as a field of the object of that name, a Lightning template
  writes a merge field with two braces too, and the body of a template names an asset file

## Context

Record [0227](0227-the-folders-of-lightning-email-templates-have-a-second-name.md) lists the folders of Lightning email
templates, so a snapshot of an org holds those templates. The first snapshot of an org of the maintainer's own choosing
that held them showed what the reader of record [0077](0077-email-templates-report-types-and-quick-actions.md) does with
them. The cross-check missed pairs that the Dependency API reports from email templates: most to custom fields, the
others to asset files (`ContentAsset`). And the analysis left a warning `NAME_NOT_READ` for most merge fields of those
templates: "the template knows no" first name.

Record 0077 took the forms of a Lightning template from the documentation of Salesforce, and said so: the public
codebases hold no Lightning template, and nothing was verified on an org. By it a merge field starts with `Recipient`,
`Sender` or `Organization`, or with the name of the object that `relatedEntityType` of the template names, and any other
first name is not read.

The maintainer ran a script on the workspace that writes forms and counts, and no name of the org. It showed:

- Most Lightning templates of the org name no related record: their file has no `relatedEntityType`. They write merge
  fields with the name of an object first all the same, such as `{{{Case.Subject}}}`, with a standard object, a custom
  object or a custom metadata type in front.
- Every field of a missed pair stands in such a merge field of its template, in the body or in the subject, with the
  name of its object first. For a few, the template names a related record of another object.
- One of them stands between two braces, `{{Case.Subject}}`, in a template whose related record is of that object.
- Each asset file of a missed pair stands in the body of its template, where an image has its address: as an address
  `https://host/file-asset-public/Name?oid=...`, or as `{[devName:Name]}`, which the org hands out in the place of an
  address.

So Salesforce reads the first name of a merge field of a Lightning template as an object, whatever the related record is
of, and its own rows are the evidence. What the documentation says of an asset file: its name holds letters, digits and
underscores and begins with a letter, and an asset of a managed package is named `namespace__name` (the page "Access
Content Asset Files" of the guide of Lightning web components). The metadata of an asset file lists the email templates
it is related to (`relationships` on the page "ContentAsset" of the documentation of the Metadata API).

## Decision

1. **Any other first name of a Lightning template is an object.** In a template with the `uiType` `SFX` or `SFX_Sample`,
   `Recipient`, `Sender` and `Organization` are what they were (records 0077 and
   [0167](0167-a-field-of-the-recipient-of-a-lightning-template.md)). Any other first name that does not start with `$`
   is the name of an object, also where the template names no related record or one of another object. What follows it
   is read as in a classic template: a path of fields and relationships from that object, resolved against the model, at
   the tier a classic template has. An object or a field the snapshot does not know is `unresolved`, as everywhere. A
   merge field of one name, such as `{{{Greeting}}}`, names no field and gives nothing, and `Link` after an object is no
   field, as before. The warning "the template knows no" is left to a Visualforce template, whose first names are the
   two its markup declares.

2. **Two braces.** A Lightning template writes a merge field as `{{{Name.Field}}}` or as `{{Name.Field}}`. `{{` that no
   third brace follows opens one that closes at the next `}}`. It is not closed where a brace stands before that, as for
   three braces, and what it holds that is no name is the warning `NAME_NOT_READ`, as for three. A classic and a
   Visualforce template are read as before: braces alone open nothing there.

3. **An asset file in the body.** The body of a template of any kind refers to an asset file (`ContentAsset`, kind
   `references`) where it holds `/file-asset/Name` or `/file-asset-public/Name`, or `{[devName:Name]}`. The name begins
   with a letter and holds letters, digits and underscores. In an address it ends where the address does: at a `?`, a
   quote, a white space or the like. A name that goes on with a dot, a hyphen, a `%` or a further part of the path is
   none that is known, and gives nothing. The way of naming is `address` for both forms, and the tier is `probable`: an
   address says the name of the asset and not the org it is of, and the host in front of it can be that of another org;
   `{[devName:Name]}` says a name, and that it is the name of an asset file is taken from the rows of one org. The
   origin is `parser:xml`, as everything else of a template. A name the snapshot holds no asset file of is `unresolved`.

4. **The cross-check and the rules.** A pair from a template to an asset file is compared, as the pairs of a template to
   a custom field are: an org reported such pairs. A delete of an asset file that a template names has no line of
   `RULES`, so the template is `unknown`: what Salesforce does with such a delete was not measured.

## Consequences

- An answer about a field holds the Lightning email templates that name it in a merge field, and an answer about an
  asset file the templates that show it. Before, such a template left a warning for each merge field, and the
  cross-check an error for each pair that Salesforce reports.
- A template whose merge fields start with a name that is no object, such as a variable that the code hands to a
  template, gets `unresolved` references where it got warnings. The coverage counts them with the names that are not
  resolved.
- Not read: a merge field between braces alone in a template of the classic kind, which an org showed in a few
  templates, with no pair missed from them. The texts `alt` and `title` of an image, which can hold the name of an asset
  and say nothing of it. The list of email templates in the metadata of an asset file: `ContentAsset` is no analysed
  type, and `@jsforce/jsforce-node` 3.13.4, which the table of `engines/can-name.ts` is held against, declares no such
  list.
- Not measured: no org ran this code when the record was written. The fixture project holds no Lightning template and no
  asset file, so "Live org" says nothing of either, and the public codebases hold none, so the population of the gate
  sample is as it was. The form `/file-asset/Name`, which a user of the org opens, stood in no row of an org: it is read
  as the public form is. Whether the Dependency API reports every custom field such a template names, as one of a custom
  metadata type or of a user, is not known: a pair only the analysis has is no error.
- One case shows the form with two braces, and it is of the object of the related record.
