# 0229. A Lightning email template names an object by its name, and a template names an asset file in its body

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a fault that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in a
  snapshot of an org of the maintainer's, which the gate corrects because the analysis missed dependencies, with the
  choices the author made in building it, which the maintainer can strike)
- Changes: [0077](0077-email-templates-report-types-and-quick-actions.md), in point 2: a merge field of a Lightning
  template whose first name is none the kind knows is read as a field of the object of that name, where the snapshot
  knows such an object, a Lightning template writes a merge field with two braces too, and the body of a template names
  an asset file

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
it is related to, from version 51.0 (`relationships` on the page "ContentAsset" of the documentation of the Metadata
API). One public codebase, coral-cloud, shows the address of an asset file for a user of the org: its branding set holds
`/file-asset/Name?v=1` twice, and the asset files of both names are beside it.

## Decision

1. **Any other first name of a Lightning template is an object, where the snapshot knows an object of that name.** In a
   template with the `uiType` `SFX` or `SFX_Sample`, `Recipient`, `Sender` and `Organization` are what they were
   (records 0077 and [0167](0167-a-field-of-the-recipient-of-a-lightning-template.md)), and the name of the object of
   `relatedEntityType` is that object in any case, as before. Any other first name that does not start with `$` is the
   name of an object where the model of the snapshot knows one of that name (`isObject`): an object the snapshot holds a
   component of or a file names, any name that holds two underscores in a row, as that of a custom object (`Invoice__c`)
   or of a custom metadata type (`Billing_Rule__mdt`) does, a standard object of the short lists, or one the org lists,
   with which the objects of the model of the standard objects count (records
   [0168](0168-a-snapshot-of-an-org-asks-for-the-list-of-its-objects.md) and
   [0187](0187-the-engine-ships-a-model-of-the-standard-objects.md)). That holds also where the template names no
   related record, or one of another object. What follows the name is a path of fields and relationships from that
   object, resolved against the model, at the tier a classic template has. A field the snapshot does not know is
   `unresolved` or `external`, as everywhere. A first name that is no such object is not read, and the warning
   `NAME_NOT_READ` says that the snapshot knows no object of that name: what such a name stands for is not known, and a
   reference to a field of an object of that name would be a claim that nothing supports. The model exists only once
   every file was read, so the reader hands the name over with the question (`ifObject`), and `resolveReferences`
   answers it. A merge field of one name, such as `{{{Greeting}}}`, names no field and gives nothing, and `Link` after a
   first name is no field, as before: so `{{{Greeting.Link}}}` gives neither a reference nor the warning, whether the
   snapshot knows an object `Greeting` or not.

2. **Nothing else of a classic template is taken over.** `Sending_User`, `Receiving_User` and `ApprovalRequest` are
   first names of a classic template only, and so are the forms in which a classic template names the address of the
   owner of a record as a field of the record (`OwnerEmail`) and a lookup field of Salesforce by its relationship
   (`CreatedBy`). Nothing shows that a Lightning template writes them, so there a name after an object is taken for the
   field it is written as, and one of those first names is an object only where the snapshot knows one of that name.

3. **Two braces.** A Lightning template writes a merge field as `{{{Name.Field}}}` or as `{{Name.Field}}`. `{{` that no
   third brace follows opens one that closes at the next `}}`. It is not closed where a brace stands before that, as for
   three braces, and what it holds that is no name is the warning `NAME_NOT_READ`, as for three. The text is read once,
   whatever is left open in it. A Lightning template is read in the form of a classic one too (`{!Name.Field}`, record
   0077), so a text such as `{{!Name.Field}}` is read twice: between its two braces, where `!Name.Field` is no name and
   leaves the warning, and as `{!Name.Field}`, which is read. That was so for three braces before this record. A classic
   and a Visualforce template are read as before: braces alone open nothing there.

4. **An asset file in the body.** The body of a template of any kind refers to an asset file (`ContentAsset`, kind
   `references`) where it holds `/file-asset/Name` or `/file-asset-public/Name`, or `{[devName:Name]}`. The name begins
   with a letter and holds letters, digits and underscores. In an address it ends where the address does: at the end of
   the body, or before a `?`, a `#`, a quote, a white space, a `<`, a `>`, a `)` or a backslash, or before the entity of
   a quote or of an angle bracket, by its name or by its number in decimal (`&quot;`, `&apos;`, `&lt;`, `&gt;`, `&#34;`,
   `&#39;`, `&#60;`, `&#62;`), as markup that is written as text holds them. An `&` that starts no such entity ends
   none: after the name of an asset file it would be a part of the last part of the path, and no name holds it. The way
   of naming is `address` for both forms, and the tier is `probable`: an address says the name of the asset and not the
   org it is of, and the host in front of it can be that of another org; `{[devName:Name]}` says a name, and that it is
   the name of an asset file is taken from the rows of one org. The origin is `parser:xml`, as everything else of a
   template. A name the snapshot holds no asset file of is `unresolved`, and one with the prefix of a package,
   `ns__Name`, is `external`, as any name of a package the snapshot does not hold.

5. **An address in a form that is not known.** An address whose name goes on with any other character, as a dot, a
   hyphen, a `%`, an `&` or a letter of another alphabet, or with a further part of the path, and an address without a
   name, name an asset file in a form that is not known here. So does `{[devName:` that a name and `]}` do not follow.
   Nothing is read of them: the start of such a name is not taken for an asset. Each leaves the warning `NAME_NOT_READ`,
   which shows the address up to the next white space, quote or angle bracket and says that the body names an asset file
   in a form that is not known, at the place where the address starts. What only resembles one of the two forms, as
   `/file-assets/Name` or `{[other:Name]}`, is neither, and nothing is said of it.

6. **The cross-check, the rules and the types that are not analysed.** A pair from a template to an asset file is
   compared, as the pairs of a template to a custom field are: an org reported such pairs. A delete of an asset file
   that a template names has no line of `RULES`, so the template is `unknown`: what Salesforce does with such a delete
   was not measured. The line of `ContentAsset` in the table of `engines/can-name.ts` names `EmailTemplate` among the
   types an asset file can name, by the page of the documentation above and by no field of the library the table is held
   against, which declares none for it. The header of the table says so, and the fields of the line are as the library
   declares them. So where a snapshot holds asset files, `ContentAsset` stays among the types an answer about what
   refers to a component does not cover in more answers than before: in one that is about an email template or holds one
   among its results, as an answer about a field that a template shows does, and, since an email template is an analysed
   type, in any answer in which another type that is not analysed stays (record
   [0073](0073-an-answer-leaves-out-a-type-that-can-name-nothing-of-it.md)). A type too many keeps a type on that list,
   and a type too few would drop it.

## Consequences

- An answer about a field holds the Lightning email templates that name it in a merge field, and an answer about an
  asset file the templates that show it. Before, such a template left a warning for each merge field, and the
  cross-check an error for each pair that Salesforce reports.
- A merge field whose first name is no object the snapshot knows keeps a warning, in other words than before: it says
  what the merge field names, and that "the snapshot knows no object" of its first name. In a snapshot of a repository
  that is the case for a standard object that the repository holds no file of and that neither the short lists nor the
  model of the standard objects name. In a snapshot of an org, the list of the objects of the org says it, where the org
  gave one. The warning is made when the names are resolved, as the warning of a path that is not followed is, so it
  says the file and the line, and its details the column, and no element of the file of metadata. It bears on every
  answer about what refers to a component, as the warning it replaces did. It could bear only on an answer that holds a
  field of the name the merge field ends with: that is not done here.
- A first name that holds two underscores is an object for the model, whatever it is. So a name that the code hands to a
  template and that is written so, and the name of a relationship (`Account__r`) in the place of an object, give a
  reference that is `unresolved`, and not the warning.
- An address of an asset file in a form that is not known leaves a warning where it gave nothing before. How many such
  warnings a large org gives is not known.
- A text between two braces that is no name, as a block of a template language (`{{#each Lines}}`), is the warning
  `NAME_NOT_READ`, and two braces that nothing closes are `MERGE_FIELD_NOT_CLOSED`, where such a text gave nothing
  before. As any warning of a template, they keep an answer about what refers to a component from being `complete`, and
  do not set `mayMiss`.
- An analysis that an earlier version made holds what that version read. `orglens analyse` reads a snapshot that is
  there again, without the org.
- Not read: a merge field between braces alone in a template of the classic kind, which an org showed in a few
  templates, with no pair missed from them. The texts `alt` and `title` of an image, which can hold the name of an asset
  and say nothing of it. An address of an asset file in the file of metadata of a template, as in its subject or in its
  body of text alone (`textOnly`), where the merge fields are read. The list of email templates in the metadata of an
  asset file: `ContentAsset` is no analysed type.
- Not measured: no org ran this code when the record was written. The fixture project holds no Lightning template and no
  asset file, so "Live org" says nothing of either. The public codebases hold asset files and no email template that
  names one, and no Lightning template, so the population of the gate sample is as it was. The form `/file-asset/Name`,
  which a user of the org opens, stood in no row of an org: it is read as the public form is. No org showed an address
  that ends at an entity, or one in a form that is not known. Whether the Dependency API reports every custom field such
  a template names, as one of a custom metadata type or of a user, is not known: a pair only the analysis has is no
  error.
- Not measured either: the verdict of a delete of a field that a merge field names, `breaks`, was never held against a
  Lightning template, and now holds for every one that names the field. One case shows the form with two braces, and it
  is of the object of the related record, so that the tier `confirmed` of that form rests on it. Whether a Lightning
  template can write a path through a relationship, `{{{Case.Account.Name}}}`, is not known: it is read as one. How a
  template names a field of a record of a custom metadata type is not known either: a name of a record between the type
  and the field would be read as a relationship of the type that nothing defines, and the path would not be followed,
  with a warning.
