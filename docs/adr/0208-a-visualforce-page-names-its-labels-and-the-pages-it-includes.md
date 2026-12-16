# 0208. A Visualforce page names the labels of its expressions and the pages it includes

- Status: Accepted
- Date: 2026-12-16
- Decisions: none (an answer of the maintainer in work package 5 of the correctness gate, of 16 December 2026, "Read
  them now", to the question "Read labels, included pages and nested expressions in Visualforce pages now?", with the
  choices the author made in building it, which the maintainer can strike)
- Changes: [0205](0205-a-visualforce-page-names-its-components-resources-and-pages.md), point 3, whose reading that
  Salesforce does not save an expression in an expression was wrong, and its list of what is not done: `$Label`, the
  page of `apex:include` and the template of `apex:composition` are read;
  [0198](0198-a-visualforce-component-is-read-as-a-page.md), point 3: a pair from a page or a Visualforce component is
  counted through the components it holds and the pages it includes, as one from an email template, and the steps go
  on; [0100](0100-the-cross-check-compares-apex-components-and-pages.md), point 1: such a pair is counted in
  `throughComponent`; [0096](0096-visualforce-pages.md), point 10: labels and included pages are read
- Changed by: [0209](0209-a-visualforce-page-names-what-it-starts-with-lightning-out.md), in its list of what is not
  done: `$Lightning.use` and `$Lightning.createComponent` are read

## Context

Record [0205](0205-a-visualforce-page-names-its-components-resources-and-pages.md) read of the rest of a Visualforce
page and of a Visualforce component three forms: a tag `<c:Name>`, `$Resource.Name` and `$Page.Name`. It left out
`$Label`, the page that `apex:include` includes and the template of `apex:composition`, and it took an expression that
holds another, as `{!IF({!a} != null, {!a}, '')}`, for an expression that is not closed, with the reading that
Salesforce does not save such a page.

The next snapshot of the org of work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) held the rows
of pages again (record [0203](0203-a-group-whose-query-fails-is-asked-for-in-halves.md)), and the cross-check missed
pairs from pages and Visualforce components, each a warning: most to labels, the others to pages, static resources,
classes and an Aura component. A script printed the lines of the files that name each target:

- **Labels.** Most stand as `{!$Label.Name}` in an expression of the page. The others stand in no line of the page, and
  those the script showed are of a page that includes other pages with `apex:include`.
- **Pages.** Each stands in `pageName` of `apex:include` or in `template` of `apex:composition`, as a name.
- **Static resources, classes and pages that no line names.** Each page of such a static resource includes other pages.
  The class and the pages of the pages of a site stand, as far as the author knows the pages Salesforce gives a site, in
  the Visualforce component such a page holds, and the resource of a Visualforce component in a component it holds
  `[my reading]`: the script did not print the tags of the files, nor the lines of the pages they include.
- **Expressions.** Some pages of the org write an expression in an expression, which record 0205 warned about with
  `MERGE_FIELD_NOT_CLOSED`. Salesforce saved them, so the reading of point 3 of record 0205 was wrong.

The maintainer chose to read the labels, the included pages and the expressions in expressions now.

## Decision

**Of a Visualforce page and of a Visualforce component whose first element was read, `$Label.Name` in an expression
refers to the label, with the `via` `merge-field`, and `pageName` of `apex:include` and `template` of
`apex:composition` refer to the page they name, with the `via` `attribute`, each `confirmed`, with the origin
`parser:markup`. An expression in an expression is a part of it. The cross-check counts a pair from a page or a
component to what a component it holds or a page it includes names, also further on, as it counts one from an email
template.**

1. **Labels.** `$Label.Name` is read as `$Resource.Name` is (record 0205, point 2): in any case of letters, wherever the
   expression stands but in a string, where nothing of a name stands right before the `$` and no point, bracket or name
   character after the name. `$Label.ns__Name` is the label of a package with its prefix, as NPSP writes the labels of
   the packages it builds on. `$Label.ns.Name` is the label `ns__Name`, as Apex reads `Label.ns.Name`, and
   `$Label.c.Name` the label `Name`, as an Aura component writes it (record [0095](0095-aura-components.md)): whether
   Visualforce takes these two forms was not checked, and no public codebase writes them `[my reading]`. A label of a
   namespace of Salesforce, of the list of record
   [0163](0163-a-visualforce-template-refers-to-the-components-it-holds.md), as `$Label.site.site_login` of the pages
   Salesforce gives a site, gives nothing: it is no custom label of the org. `$Label` in another form, alone, with a
   bracket, with three names or with a point or a bracket after the name, is the warning `NAME_NOT_READ`. A page of a
   package names a label of its package without the prefix, as record 0205 has it for the other names.
2. **Included pages.** `pageName` of `apex:include` and `template` of `apex:composition`, the names of the element and
   of the attribute in any case of letters, refer to the page whose name they hold, as `controller` refers to its class.
   A value that holds an expression, as `{!$Site.Template}` or `{!$Page.Name}`, is read as an expression, and each
   `$Page.Name` in it refers to a page the page includes, with the `via` `attribute`, also in a condition such as
   `{!IF(a, $Page.One, $Page.Two)}`, where it includes one of them. An empty value names nothing. A value of another
   form, as `/apex/Name` or `ns.Name`, is the warning `NAME_NOT_READ`. An element in a comment, a script or a style is
   not read, as a tag is not.
3. **An expression in an expression.** A `{!` outside a string in an expression opens an expression in it, which ends at
   its own `}`, and the expression around it ends at the `}` after that. What the inner expression names is read as a
   part of the outer one. A `{` that opens no expression still ends the expression around it as not closed, as before.
   An expression that is not closed, followed before any such `{` by a closed one and a `}` outside a string, is read
   with them as one expression: the reader cannot tell it from an expression in an expression, so no warning says that
   it is not closed.
4. **The cross-check** (`throughComponent`). A pair Salesforce reports and the analysis lacks, from a page or a
   Visualforce component, is counted so where the analysis reaches the target from it through the Visualforce components
   of the snapshot it holds as a tag (`via` `tag`) and the pages of the snapshot it includes (`via` `attribute` to a
   page), in one step or more, as for an email template (record 0198, point 3): one of them refers to the target, or a
   class one of them names does. The steps go on for a template too. A page that a page names with `$Page` outside
   `pageName` and `template`, such as the target of a link, is not included, and what it names is not counted so. The
   analysis has every step, so an answer about the target holds the page or the component behind them. Whether the pages
   and the components that the pages of the org include and hold name each such target was not checked: the next
   analysis of the org counts each pair the analysis reaches so, and a pair it does not reach stays missed.
5. **Choices of the author, which the maintainer can strike.**
   - **The namespaces of Salesforce for labels** are those of its tags, of which only `site` is known to the author to
     hold labels `[my reading]`.
   - **Expressions in comments** are read, as record 0205 has it. Volunteers for Salesforce names in a comment of a page
     a label that the codebase does not define, so the reference is `unresolved`. Whether Salesforce checks the names of
     an expression in a comment when it saves a page was not measured.
   - **More than one step.** The pairs of the org go one step: to what a page it includes or a component it holds names.
     That Salesforce reports a pair through more steps was not measured. The analysis has each step, so such a pair
     says nothing that an answer misses.
   - **`$Label.ns.Name` and `$Label.c.Name`** are read as Apex and Aura write a label, though no public codebase writes
     them in a page and whether Visualforce takes them was not checked.
   - **A page of a condition** in `pageName` or `template` is included, though the page includes only one of them.
   - **`confirmed`**, also where nothing of the snapshot defines the label or the page, as for the other names of a
     page.
   - **No line of the rules of `--change delete`.** The delete of a label or of an included page gives the page that
     names it the verdict `unknown`, as for the names of record 0205.

## Consequences

- The fixture project holds no such form, so key v5 and the golden files do not move.
- Of the public codebases, NPSP holds 844 labels in expressions of its pages and components, 829 of its own and 15 of
  the packages it builds on, which are `external`, and 45 included pages. Volunteers for Salesforce holds 170 labels,
  one of them in a comment, which it does not define, and 3 included pages, and EDA one label. The one label of Coral
  Cloud is of the namespace `site` and gives nothing. Every other label and page is one the codebase defines. A script
  that searched the package folders with a regular expression found as many of each, and every reference stands at its
  place. No codebase writes an expression in an expression. The sample of Phase 3 counts them as a form added since the
  draw.
- The test of the template of record 0198 counts three pairs more through a component: one from the template to a class
  that a component of the component it holds names, one from that component to the same class, and one from a page that
  holds the component to the controller of the component. The text of the cross-check of `orglens snapshot` and
  `orglens analyse`, and of the step "read" of "Live org", says that the count is of templates, pages and components.
- The lines of `ApexPage` and `ApexComponent` in `engines/can-name.ts` say what is read now. Their types stay:
  `$Label` and `$Page` of another form are not read.
- Not done: `$Lightning.use` and `$Lightning.createComponent`, which the org showed once, `$ObjectType`, `$Setup`,
  `$Permission`, `$Action`, every other form of an expression and `flow:interview`. The next snapshot of the org of
  work package 5, or its analysis by this version, shows which pairs of pages are left.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
