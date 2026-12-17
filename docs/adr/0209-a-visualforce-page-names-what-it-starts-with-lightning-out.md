# 0209. A Visualforce page names what it starts with Lightning Out

- Status: Accepted
- Date: 2026-12-16
- Decisions: none (the rule of work package 5 of the correctness gate, `docs/plans/correctness-gate.md`, that a fault
  that misses a dependency is corrected in the gate, with the choices the author made in building it, which the
  maintainer can strike)
- Changes: [0208](0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md), in its list of what is not
  done: `$Lightning.use` and `$Lightning.createComponent` are read; [0096](0096-visualforce-pages.md), point 10: the
  scripts of a page are read for these two calls
- Changed by: [0210](0210-a-page-of-a-package-names-its-own-package-in-lightning-out.md), in points 3 and 5 and in
  its list of what is not done: a page of a package names a component of its package by the namespace of the package

## Context

Record [0208](0208-a-visualforce-page-names-its-labels-and-the-pages-it-includes.md) left out `$Lightning.use` and
`$Lightning.createComponent`, the calls of Lightning Out with which the script of a Visualforce page starts an Aura
application and creates a Lightning component in it. The analysis of the org of work package 5 by record 0208 left one
pair of the Dependency API from a page to an Aura application missed, and the only line of the page that names the
application is such a call, `$Lightning.use("c:Name", ...)`. A pair the analysis misses is a fault the gate corrects.

The public codebases write the same calls with a namespace the code builds, as a package does that is installed under
its own namespace and also deployed without one: `namespace + ":Name"`, `"{!namespace}" + ":Name"` and
`"{!namespace}:Name"`, where `namespace` is a variable of the script and `{!namespace}` an expression of the page. NPSP
has 23 such calls and EDA 2, and one more call of NPSP names its component by a variable alone.

## Decision

**The first argument of `$Lightning.use` and of `$Lightning.createComponent` in a Visualforce page or a Visualforce
component, wherever the call stands, refers to the Aura application the page starts and to the component it creates,
with the origin `parser:markup` and the `via` `text`: `confirmed` where a string names it with the namespace `c`, and
`probable` where the code builds the namespace.**

1. **The call.** `$Lightning` followed by `.use(` or `.createComponent(`, with any white space between the words, and
   with no character of a name or `$` right before it, as JavaScript writes it, in a script, an attribute, a comment
   or a string. The words are read as written, since JavaScript tells small and capital letters apart.
2. **The argument.** The first argument ends at a `,` or a `)` outside strings, comments and brackets, and is read as
   parts joined by `+`. A comment of JavaScript, `//` or `/* */`, is no part of it. It names a component where it is
   one string `ns:Name`, one string `{!...}:Name`, or ends with a string `:Name` after other parts. A string is in
   single or double quotes and holds no escape. A name and a namespace are of the form of Aura: a letter, then
   letters, digits and single underscores, not at the end.
3. **The namespace.** `c`, in any case of letters, is the namespace of the page: the name is resolved as the other names
   of a page are (record [0205](0205-a-visualforce-page-names-its-components-resources-and-pages.md)), so a page of a
   package names the component of its package. A namespace of Aura's own, the list of record
   [0095](0095-aura-components.md), as `lightning:button`, gives nothing. Another namespace is the warning
   `NAME_NOT_READ`. A namespace that the code builds is taken as the page's own, and the reference is `probable`.
4. **The target.** `$Lightning.use` starts an Aura application, so its name is of an `AuraDefinitionBundle`.
   `$Lightning.createComponent` creates an Aura component or a Lightning web component: its name is of an Aura
   component, or of a Lightning web component where the snapshot defines only that, as for a tag of Aura.
5. **What is not read.** A first argument of another form, as a variable, `"c:" + name`, a template string, a string
   with an escape or one that an attribute writes with `&quot;`, a call with no argument and a call whose first
   argument has no end that the reader finds, since the file ends first or a bracket closes that the argument did not
   open, are the warning `NAME_NOT_READ`, at the `$` of the call. The warning shows the first line of the argument. A
   page of a package that names a component of its own package by the namespace of the package, `ns:Name`, gets the
   warning too, as a tag of Aura of that form does. A call made in another way, through another name of `$Lightning`,
   as `$Lightning?.use` or `$Lightning['use']`, gives no warning, since the reader finds no call. Nothing of a static
   resource is read.
6. **Choices of the author, which the maintainer can strike.**
   - **`confirmed` for `c:Name`.** The string is what the call is given, as the value of `controller` is.
   - **`probable` for a namespace the code builds.** In an org the code runs under one namespace, its own or none,
     so the component of that name of the page's own namespace is the one it starts `[my reading]`.
   - **Calls in comments and in strings are read**, as the expressions of record 0205 are read in comments: the
     reader does not tell where a script, a comment or a string of JavaScript stands. A call there can be code taken
     out of use, or code that the page writes and runs later, and its name is `confirmed` all the same.
   - **The `via` `text`**, as for a name that a string of an Aura component holds (record 0095): no new `via`. The
     cross-check gives no reason to a pair of a page, so a pair the analysis has and Salesforce does not report is
     counted among the pairs only the analysis has.
   - **No line of the rules of `--change delete`.** The delete of such an application or component gives the page the
     verdict `unknown`, as for the other names of a page.

## Consequences

- The fixture project holds no such call, so key v5 and the golden files do not move.
- Of the public codebases, NPSP gives 15 references to Aura applications and components and 8 to Lightning web
  components, and EDA 2 to an Aura application and an Aura component, each `probable`, each to one the codebase
  defines. The call of NPSP that names its component by a variable is the warning `NAME_NOT_READ`. A regular expression
  over the package folders found the same calls and names, and a script found each name at its place. The sample of
  Phase 3 counts them as a form added since the draw.
- The lines of `ApexPage` and `ApexComponent` in `engines/can-name.ts` say what is read now. Their types stay: a call
  that names its component in another form, as by a variable, is not read.
- One of the references of NPSP ranks into the sample of the correctness gate, which the author read by hand, before the
  last reference its kind took: it came in and that one went out, and the numbers 140 to 213 of the sample are one lower
  (`docs/research/gate/reference-sample.md`, section "Record 0209"). Both are right, and the 30 for the second reader
  stay the same references.
- The next analysis of the org of work package 5 shows whether the one pair from a page to an Aura application is found.
- Not done: what the Aura application or the component is given, a call of Lightning Out in a static resource or made in
  another way, a component that a page of a package names by the namespace of its package, `$ObjectType`, `$Setup`,
  `$Permission`, `$Action`, every other form of an expression and `flow:interview`.

## Earlier prototypes

[legacy.md](legacy.md) states what became of the six decision records kept by one of the earlier prototypes.
