# 0228. Page layouts are read

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a gap that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, with the maintainer's choice of 22 December 2026 to read page layouts now, in
  the gate, and the choices the author made in building it, which the maintainer can strike)
- Changes: [0004](0004-metadata-coverage-tiers.md), in one point: page layouts, which that record has in the
  presentation tier and after the correctness gate, are analysed in the gate and are of the logic tier
- Changes: [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md), in point 6: `Layout` is of the logic
  tier, so `KNOWN_TYPES` names four types of the presentation tier beside the tier, `FlexiPage`, `ListView`, `Report`
  and `SharingRules`
- Changed by: [0256](0256-small-forms-in-flows-layouts-and-modules-are-read.md), in points 6 and 7, as a choice of its author: a custom column of a related list of Salesforce is read on the object in the name of the list where that has the field, and an action such as `EmailMessage._Reply` gives nothing

## Context

In work package 5 of the correctness gate the maintainer asked what a delete of a custom field reaches in a snapshot of
an org of the maintainer's own choosing, and held the answer against what Salesforce shows for the field in Setup.
Salesforce named page layouts. The answer named none: `Layout` was a type that no analyser reads, and the answer said so
only as one line among the types it does not cover. A layout was a target, which a profile assigns (record
[0125](0125-what-profiles-and-permission-sets-grant.md)), and its key was among the types a key takes in any case.

The maintainer chose on 22 December 2026 to read page layouts now, in the gate: layouts become an analysed type, with
the fields, related lists, buttons and actions each one shows, and a delete of a field is judged as still working there.
Lightning record pages, compact layouts and list views, which the same question offered, were not chosen.

What was known when the reader was written:

- **The type.** `Layout` of the Metadata API, as `@jsforce/jsforce-node` 3.13.4 declares it and as the page "Layout" of
  the documentation of the Metadata API describes it: sections of items, the related content, the mini view and the
  highlights of a console, a layout of several lines, related lists, buttons, two lists of actions, a feed and the
  components of a console. The page says that the related objects of a mini view "are foreign key fields on the object
  for the layout", that the `page` of a component beside a feed and of a component of a console is the name of a
  Visualforce page, that the `lookup` of a component of a console is the name of a lookup field, that a component in an
  item is `sfa:socialCard`, and it names `CaseClose` as a layout of the page that closes a case.
- **Public layouts.** The eight codebases of `fixtures/corpora.toml` hold 138 layouts in the folders that the analysis
  reads. They hold sections, related lists of both kinds, columns of another object than the one a list shows, the
  related objects of a mini view, buttons, both lists of actions, one feed, one component of Salesforce and one layout
  of the name `CaseClose`. None holds a custom link, a Visualforce page, an s-control, a canvas app, the components of a
  console, a layout of several lines, the chart of a report, an asset of Analytics, a filter of a feed of its own, the
  actions of a related list, or an action of the feed that a file defines.
- **What an org reports.** A script that the maintainer ran over the workspace of that org counted, for the rows of the
  Dependency API that start at a layout, the type of their target and the element of the layout that names it. It kept
  no name of the org. The rows lead to custom fields, to Visualforce pages and to custom links, and to nothing else: no
  row leads to a quick action. Every field with a row stands where this record reads a field: in a section, in the mini
  view, in the highlights, in a column of a related list of a lookup field, among the related objects of a mini view, or
  it is the lookup field of such a list. Every page with a row and every link with a row stand in an item of a section.
  No row comes from a column of a related list of Salesforce. Not every field that a layout shows has a row, and which
  ones have none was not found out. The org holds layouts whose names start with `CaseClose`, `PersonAccount`,
  `UserAlt`, `Task` and `Event`, and the fields of their rows are of a case, of an account or a contact, of a user and
  of the activity, as point 2 has it.
- **The test org.** It lists 168 layouts and hands out all of them, and its Dependency API gives 93 rows that start at a
  layout (run 81 of "Live org", `docs/research/gate/test-org.md`, section 19), which no version compared. The fixture
  project holds no layout, so nothing says what those rows name.

## Decision

1. **`Layout` is an analysed type.** `extraction/layouts.ts` reads a layout from its file, with the reader of XML and
   the origin `parser:xml`. A name that the file writes is `confirmed` (record
   [0041](0041-components-and-names-written-in-xml.md)), and only the field of point 5 that the file does not write is
   less. The type joins `analysis.types`, not the types read in part: of the fields that the Metadata API declares for a
   layout, every one that can name a component is read or leaves an issue. `excludeButtons` and `headers` hold codes of
   Salesforce, and the rest are settings. It joins the logic tier, as every type an analyser reads does (record
   [0068](0068-every-analysed-type-is-of-the-logic-tier.md)), so `exclude_types` of a source can no longer leave it out:
   a file `orglens.toml` that names `Layout` there is refused. A key takes the type as before: `KNOWN_TYPES` holds it
   through the tier, and names four types of the presentation tier beside the tier, not five.

2. **The object of a layout is the name before the first hyphen of its full name**, as in `Invoice__c-Invoice Layout`
   (`objectOfLayout`). Four names there are no object: `PersonAccount` shows an account, `CaseClose` and
   `CaseInteraction` a case, and `UserAlt` a user. `Global`, the layout of the global actions, shows no record, and
   neither does a name without a hyphen: a field or a button of such a layout is not followed, with a warning. The
   documentation names `CaseClose`, the rows of the org of work package 5 show `CaseClose`, `PersonAccount` and
   `UserAlt`, and nothing that was read shows `CaseInteraction` or `Global`.

3. **A layout `reads` each field it shows**, with the way `listed-field`: the field of an item of a section or of the
   related content, the fields of the mini view and of the highlights of a console, and the fields of a layout of
   several lines. The name is resolved as any name of a field of the object: `Name__pc` on an account is the field of
   `Contact`, and a custom field of a task or an event is the field of the activity. It is `reads` and not `writes`: a
   layout lets a user see or edit a field, and changes none by itself. Whether the item is `Edit`, `Readonly` or
   `Required` is not kept, since nothing of an answer depends on it.

4. **A related list of a lookup or a master-detail field** is named by the child object and the field,
   `Invoice_Line__c.Invoice__c`. The layout `references` that field, with the way `related-list`, reads each column of
   the list as a field of the child object (`listed-field`), and reads the field that the list is sorted by (`sort`). A
   column written with an object in front, `Crate__c.Colour__c`, is a field of that object, which the records of the
   list belong to as well. A column that Salesforce names by a code in capitals, such as `NAME` or `OPPORTUNITY.AMOUNT`,
   names no field that can change or go, and gives nothing, also after the name of an object.

5. **A layout `references` a lookup field whose record it shows something of**, with the way `related-record`: such a
   field has to stay one that leads to a record. The related objects of the mini view and the `lookup` of a component of
   a console are fields of the object of the layout, written in the file, and `confirmed`. A column with an object in
   front is shown through a field of the child object that leads to that object, which the layout does not write: the
   files of the fields of the child object say where each leads, and which is a master-detail field (`lookups` of the
   model, the form `lookup-to`). Salesforce documents such a column for a junction object, an object with two
   master-detail fields: its related list on the one object can show the fields of the other ("Force.com Platform
   Fundamentals", the page on the related lists of a many-to-many relationship). So where one master-detail field leads
   to the object, besides the field the list is made of, the layout refers to it, `probable`, once for an object and a
   list. A lookup field that leads there, which is no master-detail field, is `possible`, and so is each of several
   fields: whether Salesforce shows such a column through a lookup field was not found out. Where only the field the
   list is made of leads there, the column shows the record of the layout, and nothing is added, nor for a column
   written with the name of the child object in front. The files name every field of a child object that leads to
   another only where it is a custom object and the snapshot holds the file of the field the list is made of: a field of
   Salesforce has no file, and a repository holds no file of a field of a package it adds fields to. So for a child
   object of Salesforce or of such a package, and for a user, a group or a record type, which the owner, the creator and
   the record type of every object lead to, a field that the files name is `possible`, and nothing is said where they
   name none: a field without a file cannot be deleted or changed in the snapshot. Where the files name every field and
   no master-detail field leads to the object of the column, the list can show the column through another field, as
   through the object a master-detail field leads to, two steps away. The warning `PATH_NOT_FOLLOWED` then names the
   other fields of the child object that lead to an object, not the field the list is made of, with the child object in
   `details.object` and the object of the column in `details.leadsTo`, so that it bears on an answer that holds a field
   of one of those names, of any object, as record [0074](0074-a-warning-counts-where-it-can-bear-on-the-answer.md) has
   it for every such warning.

6. **The object of a related list of Salesforce is not guessed.** A name such as `RelatedContactList` does not say which
   object the list shows, and no table from such names to objects is known to be whole. A custom field among the columns
   of such a list is the warning `PATH_NOT_FOLLOWED`, a custom button of it the warning `NAME_NOT_READ`, and a column of
   another form gives nothing. The org of work package 5 reported no row from such a column.

7. **A layout refers to its buttons, links and actions.** A custom button or link is the `WebLink` of its object,
   `Object.Name`, with the way `button`: a link in an item or in the highlights and a button of the layout are of the
   object of the layout, and a button of a related list is of the child object. A quick action is named alone or with
   its object in front, with the way `action`: in the list of actions of Salesforce Classic, and in the list of
   Lightning Experience and the mobile app, where an action of the type `CustomButton` is a button. An action of the
   feed, such as `FeedItem.TextPost`, is one that Salesforce provides: it is a reference only where a file of the
   snapshot defines a quick action of that name, and gives nothing otherwise. So an action of the feed that a project
   defines and the snapshot does not hold gives nothing either, where any other quick action without a file is
   `unresolved`: the two cannot be told apart. An action of the types `StandardButton` and `ProductivityAction` names
   nothing of the project. An action of another type, or of none, is the warning `NAME_NOT_READ`. The actions of a
   related list name the list as the layout does, and a button among them is of its child object.

8. **A layout refers to what it holds in an item**, with the way `layout-item`: a Visualforce page (`ApexPage`), an
   s-control (`Scontrol`) and a canvas app (`ConnectedApp`), also a page beside the feed, on either side, and in a
   component of a console. The card and the panels of Salesforce for the social accounts of a record, `sfa:socialCard`,
   `sfa:socialPanel` and `runtime_sales_social:socialPanel`, give nothing. Any other component, the chart of a report,
   which is named without its folder, an asset of Analytics and a filter of the feed of its own are not read, with the
   warning `NAME_NOT_READ`.

9. **Five lines of the rules judge a field on a layout** (`engines/rules.ts`). For a delete, a layout that shows the
   field, sorts a related list by it, shows the related list it makes or shows the record it leads to is `reached`:
   Salesforce takes a field off every layout that shows it, and a related list goes with its lookup field. For a change
   of type, a layout that shows the field is `reached`. No line covers a change of type of the field of a sort, of a
   related list or of a related record, each of which has to be of a type that fits what the layout does with it, nor a
   delete of a button, a quick action, a page, an s-control or a canvas app: the layout is `unknown` there, never
   `reached`. The source of the five lines is how Salesforce deletes and saves a component. No validation of the test
   org holds them, as the fixture project holds no layout, and `rules-validations.test.ts` lists them so.

10. **The rows of the Dependency API from a layout are compared**, as those of any type of `analysis.types`: a pair that
    Salesforce reports and the analysis lacks is the error `REFERENCE_MISSED`. A pair of a layout that no row reports is
    counted and not listed, with the reason `standard-field` where it leads to a standard field and `other` otherwise,
    since nothing was measured of it on the test org, and the org of work package 5 reported a row for some fields that
    a layout shows and none for others. The cross-check gets no reason of its own for a layout before a run of "Live
    org" shows what the rows hold.

11. **How it is held.** The reader has tests of its own for every element it reads and every warning it leaves. Where
    the public codebases are downloaded, `extraction-corpora.test.ts` holds each of the 138 layouts, file by file,
    against a second opinion that reads the file with `fast-xml-parser` and applies the rules above in code of its own:
    it gives each name with the way of its reference and the key of what it names, so a field read on the wrong object
    fails the file, and it reads where the fields of an object lead from the files of the fields with a regular
    expression. The test holds the totals of each codebase too (`LAYOUTS`). The elements that no public layout holds are
    held by the written tests alone. The fixture project and its key are not changed.

## Consequences

- **An answer about a field, a button, a link, a quick action or a page holds the layouts that name it**, and behind
  each layout the profiles that assign it, which refer to the layout. An answer about a field of an object with many
  layouts is longer for it. For a delete of a field, a layout is `reached`, and so is the profile behind it.
- **For a delete of a button, a link, a quick action or a page, a layout that names it is `unknown`**, and a profile
  found only through that layout takes the verdict. A command with `--fail-on unknown` can end with `3` for such a
  delete where it ended with `0`.
- **A snapshot of an org judges layouts in the tier.** A layout that the org lists and does not hand out was a warning,
  and is an error that makes the snapshot `partial`, as the maintainer decided for every type of the tier. A layout of a
  managed package stays a warning (record [0076](0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)). A
  source whose `exclude_types` names `Layout` is refused until the name is taken out.
- **An analysis that an earlier version made does not hold layouts.** The types an analysis read are kept with it, so
  `orglens analyse` reads them into a snapshot that is there.
- **A layout can leave warnings that bear on answers.** `NAME_NOT_READ` of a layout, of a component or a button the
  reader does not follow, bears on every answer about what refers to a component, as that code does for any type, so an
  answer of a snapshot with such a layout is not complete. `PATH_NOT_FOLLOWED` of a layout bears only where the answer
  holds a field of a name it lists.
- **The public codebases gain references.** The eight codebases hold 842 more references to standard fields, all of
  layouts, so the sample of the gate was drawn again: one reference of a layout came in, was read and is right, and one
  of Apex went out (`docs/research/gate/reference-sample.md`, section "Record 0228"). Their layouts hold 7 references to
  a field through which a related list shows columns of another object, each to a master-detail field and `probable`,
  and 5 columns of an object that no field of the child object leads to, each with the warning. None of their lists
  shows such a column where only a lookup field leads to the object.
- **The first run of "Live org" with this version compares the 93 rows of the test org for the first time.** A row that
  the reader lacks shows there as `REFERENCE_MISSED`, which makes every answer of that snapshot say that it may miss
  something, and is corrected then. The steps that cross-check apex-recipes and nebula-logger on a scratch org compare
  the rows of the layouts they deploy too. Nebula Logger holds the two references of a list that shows a column through
  a master-detail field, so where its layouts are deployed, that run says whether Salesforce reports such a field. Only
  the maintainer starts those runs.

Not done, and not known:

- **The object of a related list of Salesforce**, and so the custom columns and buttons of such lists. A table from the
  names of those lists to their objects needs runs against orgs. A row of the Dependency API for such a column or
  button, or for a component, a chart or an asset that point 8 does not read, would be an error of the analysis: the org
  of work package 5 reported none, and what the test org reports is not known.
- **A layout whose name starts with something that is neither an object nor one of the four names above**, as a layout
  of an add-in of a mail program or of a member of a community may. Its fields are read as fields of an object of that
  name, which no file defines: a custom field of it is `unresolved`, any other `external`, and no issue says so.
- **Whether a custom link of a layout of a task, of an event or of a person account is of the object the layout shows or
  of the one that defines the link**, the activity or the contact. It is read as written, of the object of the layout,
  and is `unresolved` where the link is defined on the other.
- **Through which field a related list shows a column of another object**, where no master-detail field leads to that
  object: through a lookup field that leads there, which is `possible`, or through another field and the object it leads
  to. Salesforce documents the column for master-detail fields only, and no org was asked.
- **A field of Salesforce through which a related list shows another object.** It has no file, so it is not named, and
  where a custom field leads to the same object, that field is `possible` though the list may not go through it.
- **The form of the components of a console before version 30 of the API**, which the type declares apart. Only the form
  of the documentation is read.
- **Whether a warning of a column bears more widely than it needs to.** Its names are matched as fields of any object,
  as those of every `PATH_NOT_FOLLOWED` are, though the child object is known: an answer about a field of that name of
  another object is not complete either.
- **A quick action that a repository does not hold**, such as one of a package or one that Salesforce provides under a
  name of another form, is `unresolved`.
- **Why Salesforce reports no row for some fields that a layout shows.**
- **What Salesforce does with a layout when a button, a quick action, a page, an s-control or a canvas app it names is
  deleted**, and with a related list when the type of its field to sort by changes. A layout in the fixture project,
  deployed to the test org with validations of its own, would measure it, and would hold the five lines: that is a pull
  request of its own, since it changes the project, its key and what the tools of the tests deploy.
- **Lightning record pages, compact layouts and list views** are not read. They show fields too.

## What run 82 showed

Run 82 of "Live org" read the test org with this version on 22 December 2026, before the project held a layout. The 93
rows from its layouts were compared, which are 93 pairs, and the analysis has every one. So point 10 no longer holds
where it says that nothing was measured there. The analysis has about 2,300 pairs of the 168 layouts, and the Dependency
API reported no row for the others: 2,064 to standard fields and 140 to something else, whose types the log does not
show (`docs/research/gate/test-org.md`, section 20). The reasons `standard-field` and `other` stay.

## The layout of the fixture project

A second pull request wrote a page layout into the fixture project. Where the sections above say that the project holds
no layout, or that the project and its key are not changed, they say how it was before.

- **The layout.** `Invoice__c-Invoice Layout` shows fields of the invoice in two sections, four of them of Salesforce,
  and the Visualforce page `InvoiceDetail` in a third. Its mini view shows two fields, the lines as a related list and
  the record that a lookup field leads to. It has two related lists: the lines of the invoice, with three columns and
  one of them to sort by, and the invoices that replace the one it shows. Two fields came with it, which only the layout
  names: the lookup `Replaces__c` from an invoice to another and the text `Footnote__c`.
- **The key.** Version 5 holds the 23 references of the layout, by hand, and six places where a name must not be taken
  for something else: the three columns that Salesforce names by a code, the status of the line and that of the invoice,
  each in the list of the other's name, and the lookup field that is named like the object.
- **The history.** Three commits: `layouts` adds a layout of the lines and changes the one of the invoice,
  `delete-layout` deletes that one, and `layout-fields` deletes three fields that it shows and makes a fourth a long
  text. With the two older commits that delete or change a field the layout shows, the key gives the layout six
  verdicts, each `reached`, and each of the five lines of point 9 has a case there.
- **Not measured yet.** Whether Salesforce takes the layout as written, whether it hands it back so, which of its pairs
  the Dependency API reports, and what Salesforce answers to the five validations that the step `validate` makes of the
  two commits that delete or change something. `rules-validations.test.ts` names the two commits as not measured, and
  the mock org of the tests reports no row of the layout. The step `dates` changes no layout, so whether the date of
  change of one moves is not known, and a refresh retrieves every layout, as before.
- **What the next run is expected to show of the profiles.** An org writes into a profile the layouts it assigns: 85
  entries for `Billing_Clerk`, which the comparison explains as entries of components that the project does not define
  (record [0117](0117-what-run-40-changes-in-the-comparison.md)). As far as is known, Salesforce makes a layout of the
  name `Invoice__c-Invoice Layout` with the object, so one or more of the 85 name the layout that the project now
  defines, and the profile will count as changed otherwise. Which entries they are, one for the object or one for each
  of its record types too, the run shows, and they go into the profile and the key with it, as the user permissions of
  the profile did. For the same reason nothing of the project refers to the layout that `delete-layout` deletes, but the
  profiles of the org may: Salesforce may refuse the delete for them, or because the layout is the only one of its
  object `[unverified]`. The run shows it, and the key takes what Salesforce says.
- **What the layout does not hold**: a button, a link, a quick action, an s-control and a canvas app, a column of
  another object, and a related list of Salesforce. What Salesforce does with a layout that names one of the first five
  when it is deleted stays open. So does the delete of the page it holds, which no commit of the history makes.
- **A layout does not refer to its object.** The name of a layout says whose records it shows, and no element of its
  file does, so no reference is made of it, and the key has none. An answer about an object holds the layouts that show
  a field of it, also one of Salesforce, as a small repository written for it showed. A layout that shows no field of
  its object is not in that answer.

## What run 83 showed

Run 83 of "Live org" deployed the layout on 23 December 2026, read the test org with it and made the validations of the
history (`docs/research/gate/test-org.md`, section 21). It answers what the section above says is not measured:

- **Salesforce took the layout and hands it back as it is written.** The object had a layout of that name before, which
  the deploy changed `[my reading]`: the org lists as many layouts as before the deploy, and Salesforce counted two new
  components, which are the two fields.
- **Of the 16 pairs of the layout in the key, the Dependency API reports 9**: the page, each of the seven custom fields
  of the invoice that a section or the mini view shows, and the field that makes the related list of the lines. It
  reports none for a field of Salesforce, and none for the three fields that only a column of the related list names or
  sorts it by. The analysis missed none of the 102 rows from layouts. The mock org of the tests now reports the 9. No
  reason is made for a column: the org of work package 5 reported rows of fields that stand in one, and whether they
  stood in a section too was not asked. Why that org reported none for some fields a layout shows stays open.
- **The five lines of point 9 are held.** Salesforce would take the deletes of `Replaces__c`, `Status_Rank__c` and
  `Invoice_Line__c.Value_Text__c` and the change of `Footnote__c` to a long text while the layout is in the org. They
  have the run as their source now. The run holds a sixth line too, that of an Aura component that names a label in an
  expression, which record [0124](0124-the-rules-held-against-the-validations-of-the-test-org.md) left open, so 22 of
  the 64 lines are held by no validation. A check-only deploy does not show the layout after the change.
- **Salesforce refuses the delete of the only layout of an object**, with the everyday words "Cannot … the only …"
  `[my reading]`. That is of the layout itself and of nothing that refers to it, as the refusal of the delete of a
  record type is, and an answer of OrgLens says neither (`docs/cli.md`). The tool that makes the validations knows the
  two. It warns of one only where Salesforce takes its delete, refuses it in other words than the runs showed, or names
  a component that refers to it.
- **The org writes three assignments of the layout into the profile `Billing_Clerk`**, one without a record type and one
  for each of the two record types of the invoice, as the author reads the count. The profile of the project and the key
  hold them now. So the key has a component that refers to the layout which `delete-layout` deletes. No line of the
  rules judges it: the profile is `unknown`, in the engine and in the key, which has this one verdict of the kind. What
  Salesforce does with the assignment when it takes the delete of a layout, of an object with more than one, was not
  measured, and no document that says it was found.

The dates of change of a layout are still not measured: the step `dates` changes none.
