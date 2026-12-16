# 0205. A Visualforce page names the components it holds and the static resources and pages of its expressions

- Status: Accepted
- Date: 2026-12-15
- Decisions: none (an answer of the maintainer in work package 5 of the correctness gate, of 15 December 2026, "Read
  them now", to the question "Read $Page, $Resource and c: tags in Visualforce pages and components now?", with the
  choices the author made in building it, which the maintainer can strike)
- Changes: [0096](0096-visualforce-pages.md), points 1 and 8: the reader no longer ends after the first start tag, and
  point 10: a Visualforce component a page holds and the static resources and pages of its expressions are read;
  [0198](0198-a-visualforce-component-is-read-as-a-page.md), point 1: a Visualforce component is read for the same
  three forms
- Changed by: [0208](0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md), in point 3 and in what is
  not done, on the maintainer's answer: an expression in an expression is a part of it, since Salesforce saves such a
  page, and `$Label`, the page of `apex:include` and the template of `apex:composition` are read

## Context

Records [0096](0096-visualforce-pages.md) and [0198](0198-a-visualforce-component-is-read-as-a-page.md) read of a
Visualforce page and of a Visualforce component the first element alone: the classes of `controller` and `extensions`,
and of a page the object of `standardController`. Nothing else of the file was read, so a page or a component that
holds another component, `<c:Name>`, or names a static resource, `{!$Resource.Name}`, or a page, `{!$Page.Name}`, in an
expression, referred to none of them. An answer about such a component, resource or page missed the page or the
component, and only the type read in part said that something could be missing.

The latest snapshot of the org of work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) compares
the rows of the Dependency API from Visualforce components since record 0198, and Salesforce reported pairs from them of
each of the three forms that the analysis lacked: a component held as a tag, static resources and pages of expressions.
Each was a warning of a missed pair. The rows of pages did not come back in that snapshot, as their query failed (record
[0203](0203-a-group-whose-query-fails-is-asked-for-in-halves.md)), and a snapshot before it held many more such
pairs from pages `[my reading]`. The maintainer chose to read the three forms now.

## Decision

**Of a Visualforce page and of a Visualforce component whose first element was read, the rest of the file is read for
three forms, and for nothing else: a tag `<c:Name>` refers to the Visualforce component `Name`, with the `via` `tag`,
and `$Resource.Name` and `$Page.Name` in an expression `{!...}` refer to the static resource and to the page, with the
`via` `merge-field`. Each is `confirmed`, with the origin `parser:markup`.**

1. **Tags.** The reader of markup (`extraction/markup.ts`) reads the whole file. An element `c:Name` in any case of
   letters, where `Name` is built like one name, refers to the component `Name`, at the place of the name. An element of
   a namespace of Salesforce, as `apex:`, `chatter:` or `flow:`, gives nothing, by the list that the reader of email
   templates holds (`OF_SALESFORCE`, record [0163](0163-a-visualforce-template-refers-to-the-components-it-holds.md)).
   An element of another namespace, and `c:` with a name of another form, as `c:Lamp.Wick`, is the warning
   `NAME_NOT_READ`, as in the body of a template. A tag in a comment, a script or a style is not read, as the reader of
   markup steps over them.
2. **Expressions.** Each expression `{!...}` of the text is read, wherever it stands: in the value of an attribute,
   in a text, in a script and in a comment. `$Resource.Name` and `$Page.Name` are read in any case of letters, where
   nothing of a name stands right before the `$` and no point, bracket or name character after the name. A string in an
   expression, in quotes or in quotes written as entities, `&quot;`, `&apos;`, `&#34;`, `&#39;`, `&#x22;` and `&#x27;`,
   names nothing, and a backslash in it escapes the next character. `$Resource` or `$Page` in another form, as
   `$Resource['Name']`, `$Resource.Name.css` or `$Resource` alone, is the warning `NAME_NOT_READ`, as in an Aura
   component (record [0195](0195-an-aura-component-names-static-resources-and-what-its-design-names.md)), and the
   warning shows the text from the `$` to the end of the expression or of its line. `URLFOR($Resource.Name, 'path')`
   names the resource: the path is a string.
3. **An expression that is not closed.** An expression ends at its `}` outside a string. One that meets a `{` outside a
   string first, or the end of what is read, as after a quote that is not closed, is not closed: nothing of it is read,
   the warning `MERGE_FIELD_NOT_CLOSED` says so at its `{!`, as for a merge field of a flow or a template, and the next
   expression is looked for after its `{!`. Salesforce does not save such a page `[my reading]`.
4. **The names.** A name is resolved as the other names of the page: a page of a package (`ns__Page`) names what is of
   its package without the prefix, so `<c:Name>` is the component `ns__Name` there, and a name with a prefix of its own
   is taken as written. A component, a resource or a page that the snapshot does not hold is `unresolved`, and
   `external` where its name has the prefix of a package.
5. **Where the reader stops.** Where the reader of markup cannot read the file to its end, in a comment or a tag that
   is not closed after the first start tag, the tags and the expressions before that place are read, and the warning
   `FILE_NOT_READ` says where it stopped. The first start tag is read on its own as before, so its references stay. Such
   a file counts for the row of `parser:markup` as a file that was not read.
6. **Choices of the author, which the maintainer can strike.**
   - **Expressions in comments and scripts.** The author knows Visualforce to evaluate an expression in an HTML comment
     and in a script, and to save a page only where what it names exists, and did not measure it against an org
     `[my reading]`. A tag in a comment is not read, as Visualforce does not take it as a component `[my reading]`.
   - **Any case of letters**, for the namespace `c`, `$Resource` and `$Page`, as Visualforce reads the names of an
     expression `[my reading]`.
   - **`confirmed`**, also where nothing of the snapshot defines the target, as for the object of a page (record 0096).
   - **A tag of another namespace stays a warning**, also of the namespace of a package, as in the body of a template:
     what Salesforce hands out as the markup of a page of a package was not measured.
   - **No line of the rules of `--change delete`.** The delete of a component, a resource or a page gives the page or
     the component that names it the verdict `unknown`, as for its controller. Salesforce refuses such a delete as far
     as the author knows `[my reading]`, and no validation of the test org measured it.

## Consequences

- The fixture project holds no such form, so key v5 and the golden files do not move.
- Of the public codebases, NPSP holds 316 tags of Visualforce components, 52 static resources and 2 pages of
  expressions in its package folders, and Volunteers for Salesforce 14, 51 and 9. Each of the 444 references was checked
  by a script against the text at its place, each target is one the codebase defines, and a search of the files found
  the same forms, with one more static resource in a file outside the package folders. No page and no component of them
  gives a warning. The sample of Phase 3 counts them as a form added since the draw, and the forms of records 0195 and
  0198 no longer take a reference of a page or a component of this form.
- The cross-check finds the pairs Salesforce reports of these forms. A pair from an email template to what a component
  it holds names is counted through the component (record 0198), now also to a component, a resource or a page.
- The line of `ApexPage` and of `ApexComponent` in the table of what is not read of a type (`engines/can-name.ts`) says
  what is read now. The types it names stay: `apex:include` names a page, a tag of another namespace a component, and
  `$Resource` of another form or an address `/resource/...` a static resource.
- `quoteAt`, which tells a quote of a string of an expression, also one written as an entity, moves from the reader of
  Aura components to the reader of markup, which both readers use. It now knows the entities `&#x22;` and `&#x27;` too,
  also with a capital `X`, so a string an Aura component writes with them names nothing either. No public codebase
  writes them in an expression.
- Not done: `$Label`, `$ObjectType`, `$Setup`, `$Permission`, `$Action` and every other form of an expression, the
  page that `apex:include` includes, a template of `apex:composition` and a flow of `flow:interview`. The reader of Aura
  components still reads no expression after one that is not closed in the same value or text, as record 0195 has it.
  The next snapshot of the org of work package 5 holds the rows of pages again, and shows which of them the analysis
  still misses.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
