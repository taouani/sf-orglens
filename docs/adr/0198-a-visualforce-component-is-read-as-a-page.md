# 0198. A Visualforce component is read as a page, and an email template is counted through the component it holds

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0079](0079-lightning-components-and-visualforce-pages-in-phase-3.md), its answer that Visualforce components
  stay outside the logic tier and are not analysed in Phase 3; [0096](0096-visualforce-pages.md), its point 10: a
  Visualforce component is read as a page is; [0100](0100-the-cross-check-compares-apex-components-and-pages.md), its
  point 1: the rows from a Visualforce component are compared, and no longer counted in `rowsNotAnalysed`;
  [0163](0163-a-visualforce-template-refers-to-the-components-it-holds.md), its point 4: `ApexComponent` is read in part
- Changed by: [0205](0205-a-visualforce-page-names-its-components-resources-and-pages.md), point 1: the rest of the file
  of a component is read for the Visualforce components it holds and the static resources and pages of its expressions
- Changed by: [0208](0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md), point 3: a pair from a page
  or a Visualforce component is counted through the components it holds and the pages it includes, as one from a
  template, and the steps go on past the first component

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left errors `REFERENCE_MISSED` from Visualforce
email templates, each of which holds a Visualforce component of the org as a tag, which record
[0163](0163-a-visualforce-template-refers-to-the-components-it-holds.md) reads. A script of the
maintainer printed the lines behind each pair. They are of three kinds (the names here are made up):

- **The controller of the component.** The template names no class. The component it holds does, in its first
  element: `<apex:component access="global" controller="Keeper">`. Salesforce reports the class for the template.
- **A field.** Most of them stand in an expression of the component, `{!lantern.Wick__c}`, of a record its controller
  gives it. A few stand in no line the script printed of the template or of the component `[my reading]`: the
  controller, or something else the component holds, can name them.
- **An object.** No line the script printed names one `[my reading]`.

Record [0096](0096-visualforce-pages.md) reads a page from its first element and says that a Visualforce component is
not read, though it names its controller as a page does (point 10). Record
[0079](0079-lightning-components-and-visualforce-pages-in-phase-3.md), the answer of the maintainer to question Q1 of
the plan of Phase 3, kept Visualforce components outside the logic tier and not analysed in Phase 3, and the roadmap
named them in no later phase. Record 0163 kept `ApexComponent` a target (point 4). So an answer about the class does not
hold the component or the template, which is a dependency missed, and the rule of work package 5 says that such a
fault is corrected in the gate.

## Decision

**A Visualforce component is read from its first element, as a page is. A pair Salesforce reports from an email
template to what a component it holds refers to is counted apart, and a field or an object of such a template is
counted as what an expression of the component names.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What is read.** The file `.component` of a Visualforce component is read with the reader of markup up to the end of
   its first start tag, as a page is (`readComponent` of `extraction/visualforce.ts`). Its first element is
   `apex:component`. The class of `controller` and each class of `extensions` are read as of a page: `confirmed`, with
   the origin `parser:markup` and the `via` `attribute`, the name of a class as Apex reads the name of a type, and the
   names of a component of a package in its namespace. A component has no standard controller, and the attribute
   `standardController` is not read. A first element of another name, a file that holds no element and a name that is
   not built like one are the warning `NAME_NOT_READ`, as for a page, and a file that holds only `(hidden)` the warning
   `CODE_HIDDEN` (record [0189](0189-a-hidden-file-of-a-lightning-component-is-not-read.md)). Nothing else of a
   component is read: no expression in braces, no attribute it declares and no other element.
2. **`ApexComponent` joins the logic tier and the types read in part.** A type joins the tier in the version that
   analyses it (record [0068](0068-every-analysed-type-is-of-the-logic-tier.md)). That changes the answer of record 0079
   for this type: a Visualforce component the org lists and does not hand out is an error that makes a snapshot partial,
   unless it is of a package, as for a page, and a configuration whose `exclude_types` names `ApexComponent` is refused,
   as one that names any type of the tier. The type is in `analysis.readInPart`, its rows of the Dependency API are
   compared at the level of the component, and a pair missed from it is a warning (record
   [0101](0101-the-answers-read-apex-and-components-and-pages-in-part.md)). A pair from it to a field or an object that
   the analysis lacks is what an expression names, which is not read, and is counted in `notRead`, as of a page. The
   table of `engines/can-name.ts` has a line for it with what an expression or another element of a component can name,
   as for a page. Whether Salesforce reports a pair from a Visualforce component to its controller was not measured: the
   component of the fixture project names none.
3. **A pair through a component the template holds is counted apart** (`throughComponent` of the cross-check). A pair
   Salesforce reports and the analysis lacks, from an email template to a component, is counted so where the template
   refers to a Visualforce component as a tag (`via` `tag`), the snapshot holds that component, and the references of
   the component name the target, or those of a class the component names do, its controller or one of its extensions,
   at any confidence. A reference to a part of an object, such as a field of it, names the object. Salesforce reports
   for a template what the components it holds name. The analysis has the reference from the template to the component
   and from the component on, so an answer about the target holds the template behind the component. Only one step is
   taken: what a class that the controller calls names, or a component that the component holds, is not looked at.
4. **A field or an object of such a template is not read** (`notRead`). A pair from an email template that holds a
   Visualforce component of the snapshot as a tag, to a field or an object that the analysis lacks and that the third
   point does not count, is what an expression of the component can name, where no file of the template holds the name
   of the field or of the object as a word (`names` of the input, as record
   [0193](0193-two-kinds-of-pair-that-no-file-names-are-counted-with-a-reason.md) reads it). A name the template holds
   is one the reader of templates should have read, and the pair stays missed, an error. The expressions of a page are
   counted so (record 0100), and so are those of a component (point 2): the template is counted so too. A pair to
   `AggregateResult` or `Name` is counted in `noMetadata` before, as from any component. That some of these pairs stand
   in no expression of the component the script printed is a limit of the reason `[my reading]`: the analysis cannot
   tell them apart, and an answer about the field names `ApexComponent` among the types read in part where the table of
   point 2 says a component can name a field.
5. **A comparison stored before this record** has no `throughComponent`, counted such a pair in `missed`, and is shown
   as it was stored with the list empty, until `analyse` compares again.

## Consequences

- An answer about a class holds each Visualforce component whose controller or extension it is, and behind it each
  email template that holds the component.
- `InvoiceLinesTable`, the Visualforce component of the fixture project, names no controller: it is read and refers to
  nothing. The answers of the fixture project list `ApexComponent` among the types read in part, and no longer among
  those not analysed: 20 golden files of the engine and 20 of the command line moved by that, with the counts of the
  types not analysed and read in part, and 17 answers of the command line gain the sentence of what is not read of a
  Visualforce component. The reader of markup counts 7 components, one more. Key v5 moves the component from its targets
  to what the gate reads.
- Of the public codebases, NPSP holds 19 Visualforce components and Volunteers for Salesforce 6. 10 and 4 of them name a
  controller, no component names extensions, and each of the 14 classes is one the codebase defines and stands at the
  place of its reference. A script that searched the first tag of each file found the same. No component gives a
  warning. The sample of Phase 3 counts them as a form added since the draw.
- The cross-check of the test org shows no new pair: the template of the fixture project names the fields Salesforce
  reports of it `[my reading]`.
- In the next snapshot of the org of work package 5, the pairs to the controllers and to what their code names are
  counted apart, and the other fields and objects of templates that hold a component are not read, with no error
  `[my reading]`. An answer about such a class holds the component and the template.
- Not done: the expressions of a component and of a page, the attributes a component declares, a component that a
  component holds, and what a class that the controller calls names. No line of the rules of `--change delete` covers
  the reference from a component to its controller, so the delete of the class gives the component the verdict
  `unknown`, as for a page.
