# 0228. Page layouts are read

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a gap that work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) found in an
  answer about an org of the maintainer's, with the maintainer's choice of 22 December 2026 to read page layouts now, in
  the gate, and the choices the author made in building it, which the maintainer can strike)
- Changes: [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md), in point 6: `Layout` is of the logic
  tier, so `KNOWN_TYPES` names four types of the presentation tier beside the tier, `FlexiPage`, `ListView`, `Report`
  and `SharingRules`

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

- **The type.** `Layout` of the Metadata API, as `@jsforce/jsforce-node` 3.13.4 declares it: sections of items, the
  related content, the mini view and the highlights of a console, a layout of several lines, related lists, buttons, two
  lists of actions, a feed and the components of a console.
- **Public layouts.** The eight codebases of `fixtures/corpora.toml` hold 138 layouts in the folders that the analysis
  reads. They hold sections, related lists of both kinds, buttons, links, both lists of actions, one feed and one
  component of Salesforce. None holds a Visualforce page, an s-control, a canvas app, the components of a console, a
  layout of several lines, the chart of a report, an asset of Analytics, a filter of a feed of its own, or the actions
  of a related list.
- **What an org reports.** A script that the maintainer ran over the workspace of that org counted, for the rows of the
  Dependency API that start at a layout, the type of their target and the element of the layout that names it. It kept
  no name of the org. The rows lead to custom fields, to Visualforce pages and to custom links, and to nothing else: no
  row leads to a quick action. Every field with a row stands where this record reads a field: in a section, in the mini
  view, in the highlights, in a column of a related list of a lookup field, or it is the lookup field of such a list. No
  row comes from a column of a related list of Salesforce. Not every field that a layout shows has a row, and which ones
  have none was not found out.
- **The test org.** It lists 168 layouts and hands out all of them, and its Dependency API gives 93 rows that start at a
  layout (run 78 of "Live org"), which no version compared. The fixture project holds no layout, so nothing says what
  those rows name.

## Decision

1. **`Layout` is an analysed type.** `extraction/layouts.ts` reads a layout from its file, with the reader of XML and
   the origin `parser:xml`, and every reference is `confirmed`: a file of metadata writes each name in its place (record
   [0041](0041-components-and-names-written-in-xml.md)). The type joins `analysis.types`, not the types read in part: of
   the fields that the Metadata API declares for a layout, every one that can name a component is read or leaves an
   issue. `excludeButtons` and `headers` hold codes of Salesforce, and the rest are settings. It joins the logic tier,
   as every type an analyser reads does (record [0068](0068-every-analysed-type-is-of-the-logic-tier.md)). A key takes
   the type as before: `KNOWN_TYPES` holds it through the tier, and names four types of the presentation tier beside the
   tier, not five.

2. **The object of a layout is the name before the first hyphen of its full name**, as in `Invoice__c-Invoice Layout`
   (`objectOfLayout`). Four names there are no object: `PersonAccount` shows an account, `CaseClose` and
   `CaseInteraction` a case, and `UserAlt` a user. `Global`, the layout of the global actions, shows no record, and
   neither does a name without a hyphen: a field or a button of such a layout is not followed, with a warning.

3. **A layout `reads` each field it shows**, with the way `listed-field`: the field of an item of a section or of the
   related content, the fields of the mini view and of the highlights of a console, the fields of a layout of several
   lines, the lookup fields whose records the mini view shows, and the lookup of a component of a console. The name is
   resolved as any name of a field of the object: `Name__pc` on an account is the field of `Contact`, and a custom field
   of a task or an event is the field of the activity. It is `reads` and not `writes`: a layout lets a user see or edit
   a field, and changes none by itself. Whether the item is `Edit`, `Readonly` or `Required` is not kept, since nothing
   of an answer depends on it.

4. **A related list of a lookup or a master-detail field** is named by the child object and the field,
   `Invoice_Line__c.Invoice__c`. The layout `references` that field, with the way `related-list`, reads each column of
   the list as a field of the child object (`listed-field`), and reads the field that the list is sorted by (`sort`). A
   column written with an object in front, as the other parent of a junction object, is a field of that object. A column
   that Salesforce names by a code in capitals, such as `NAME` or `OPPORTUNITY.AMOUNT`, names no field that can change
   or go, and gives nothing.

5. **The object of a related list of Salesforce is not guessed.** A name such as `RelatedContactList` does not say which
   object the list shows, and no table from such names to objects is known to be whole. A custom field among the columns
   of such a list is the warning `PATH_NOT_FOLLOWED`, a custom button of it the warning `NAME_NOT_READ`, and a column of
   another form gives nothing. The org of work package 5 reported no row from such a column.

6. **A layout refers to its buttons, links and actions.** A custom button or link is the `WebLink` of its object,
   `Object.Name`, with the way `button`: a link in an item or in the highlights and a button of the layout are of the
   object of the layout, and a button of a related list is of the child object. A quick action is named alone or with
   its object in front, with the way `action`: in the list of actions of Salesforce Classic, and in the list of
   Lightning Experience and the mobile app, where an action of the type `CustomButton` is a button. An action of the
   feed that Salesforce provides, such as `FeedItem.TextPost`, and an action of the types `StandardButton` and
   `ProductivityAction` name nothing of the project. An action of another type is the warning `NAME_NOT_READ`. The
   actions of a related list name the list as the layout does, and a button among them is of its child object.

7. **A layout refers to what it holds in an item**, with the way `layout-item`: a Visualforce page (`ApexPage`), an
   s-control (`Scontrol`) and a canvas app (`ConnectedApp`), also a page beside the feed and in a component of a
   console. The two components of Salesforce for the panel of the social accounts give nothing. Any other component, the
   chart of a report, which is named without its folder, an asset of Analytics and a filter of the feed of its own are
   not read, with the warning `NAME_NOT_READ`.

8. **Four lines of the rules judge a field on a layout** (`engines/rules.ts`). For a delete, a layout that shows the
   field, sorts a related list by it or shows the related list it makes is `reached`: Salesforce takes a field off every
   layout that shows it, and a related list goes with its lookup field. For a change of type, a layout that shows the
   field is `reached`. No line covers the field of a sort or of a related list for a change of type, nor a button, a
   quick action, a page, an s-control or a canvas app for a delete: the layout is `unknown` there, never `reached`. The
   source of the four lines is how Salesforce deletes and saves a component. No validation of the test org holds them,
   as the fixture project holds no layout, and `rules-validations.test.ts` lists them so.

9. **The rows of the Dependency API from a layout are compared**, as those of any type of `analysis.types`: a pair that
   Salesforce reports and the analysis lacks is the error `REFERENCE_MISSED`. A pair of a layout that no row reports is
   counted with the reason `other` and not listed, since nothing was measured of it on the test org, and the org of work
   package 5 reported a row for some fields that a layout shows and none for others. The cross-check gets no reason of
   its own for a layout before a run of "Live org" shows what the rows hold.

10. **How it is held.** The reader has tests of its own for every element it reads and every warning it leaves. Where
    the public codebases are downloaded, `extraction-corpora.test.ts` holds each of the 138 layouts, file by file,
    against a second count that reads the file with `fast-xml-parser` and applies the rules above in code of its own,
    and holds the totals of each codebase (`LAYOUTS`). The elements that no public layout holds are held by the written
    tests alone. The fixture project and its key are not changed.

## Consequences

- **An answer about a field, a button, a link, a quick action or a page holds the layouts that name it**, and behind
  each layout the profiles that assign it, which refer to the layout. An answer about a field of an object with many
  layouts is longer for it. For a delete of a field, a layout is `reached`, and so is the profile behind it.
- **A snapshot of an org judges layouts in the tier.** A layout that the org lists and does not hand out was a warning,
  and is an error that makes the snapshot `partial`, as the maintainer decided for every type of the tier. A layout of a
  managed package stays a warning (record [0076](0076-a-component-is-of-a-package-where-the-org-lists-it-as-one.md)).
- **An analysis that an earlier version made does not hold layouts.** The types an analysis read are kept with it, so
  `orglens analyse` reads them into a snapshot that is there.
- **The public codebases gain references.** The eight codebases hold 842 more references to standard fields, all of
  layouts, so the sample of the gate was drawn again: one reference of a layout came in, was read and is right, and one
  of Apex went out (`docs/research/gate/reference-sample.md`, section "Record 0228").
- **The first run of "Live org" with this version compares the 93 rows of the test org for the first time.** A row that
  the reader lacks shows there as `REFERENCE_MISSED`, and is corrected then. Only the maintainer starts that run.

Not done, and not known:

- **The object of a related list of Salesforce**, and so the custom columns and buttons of such lists. A table from the
  names of those lists to their objects needs runs against orgs.
- **A layout whose name starts with something that is neither an object nor one of the four names above**, as a layout
  of an add-in of a mail program may. Its fields are read as fields of an object of that name, which no file defines, so
  they are `unresolved` and say so.
- **Whether a custom link of a layout of a task or an event is of `Task`, of `Event` or of the activity.** It is read as
  written, of the object of the layout.
- **A quick action that a repository does not hold**, such as one of a package or one that Salesforce provides under a
  name of another form, is `unresolved`.
- **Why Salesforce reports no row for some fields that a layout shows.**
- **What Salesforce does with a layout when a button, a quick action, a page, an s-control or a canvas app it names is
  deleted**, and with a related list when the type of its field to sort by changes. A layout in the fixture project,
  deployed to the test org with validations of its own, would measure it, and would hold the four lines: that is a pull
  request of its own, since it changes the project, its key and what the tools of the tests deploy.
- **Lightning record pages, compact layouts and list views** are not read. They show fields too.
