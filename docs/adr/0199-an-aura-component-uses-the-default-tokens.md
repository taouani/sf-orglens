# 0199. An Aura component uses the default tokens, and is counted through the components it holds

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0095](0095-aura-components.md), its point 7: a style sheet of a bundle is read for the tokens it uses;
  [0100](0100-the-cross-check-compares-apex-components-and-pages.md), its point 7: a pair from an Aura component to a
  component that the analysis reaches through the components it holds, extends or names is counted apart, and is no
  longer a warning

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left warnings `REFERENCE_MISSED` from Aura components
to Aura components, after records [0191](0191-a-lightning-web-component-names-channels-assets-and-objects.md) to
[0195](0195-an-aura-component-names-static-resources-and-what-its-design-names.md) had read the forms that a script of
the maintainer showed for the other warnings. For each of these pairs the script printed no line of the files of the
source that names the target. They are of two kinds (the names here are made up):

- **To the bundle `defaultTokens`.** Salesforce documents it as the bundle of the tokens of a namespace: the style
  sheets of the components of the namespace take their tokens from it, `background: token(lampColor)` or the shorter
  `t(lampColor)`, and it makes the standard tokens available where it extends `force:base`. No file of a component
  names the bundle: its style sheet names a token. That the style sheets of these components use tokens is
  `[my reading]`: the script printed no style sheet.
- **To a component two steps away or more.** The component `lamp` holds `<c:wick/>`, and `wick` extends `taper` or
  holds it, and Salesforce reports `taper` for `lamp` as well, also where it reports nothing from `lamp` to `wick`.
  That the analysis reaches each such target through the references between components is `[my reading]` of the lines
  the script printed, which the next snapshot checks.

Record [0095](0095-aura-components.md) reads no style sheet of an Aura component (point 7), and record
[0100](0100-the-cross-check-compares-apex-components-and-pages.md) makes a pair missed from an Aura component a warning
(point 7). A warning `REFERENCE_MISSED` bears on an answer that holds its target, so such an answer is not complete. Of
the first kind, an answer about the bundle of the tokens does not hold the component, which is a dependency missed. Of
the second, the answer about the target holds the component, behind the component it holds.

## Decision

**A style sheet of an Aura component refers to the bundle of the tokens of its namespace where it uses a token. A pair
Salesforce reports from an Aura component to a component that the analysis reaches from it through references between
components is counted apart.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **What a style sheet is read for.** A file `.css` of an Aura component is read with a reader of its own that is no
   parser (`readTokens` of `extraction/styles.ts`, beside the reader of the imports of a style sheet of record
   [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md)). It steps over comments, strings and the
   text of `url(...)`, and takes a name that is exactly `token` or `t`, in small letters, followed at once by `(` as a
   use of a token: Salesforce documents the two in small letters, and whether it takes them in capitals is not known
   `[my reading]`. At the first use, the component refers to the bundle `defaultTokens` of its namespace
   (`readAuraStyle` of `extraction/aura.ts`), `confirmed`, with the origin `parser:javascript`, as a style sheet of a
   Lightning web component is read (record 0194, point 3), and the `via` `style`. One reference for a file is enough: a
   bundle is one target, and its tokens are no components. The name of the bundle does not stand in the file, so the
   reference stands at the name of the function: where the snapshot holds no such bundle, the reference is `unresolved`,
   and an answer shows the name as written, `t` or `token`. A component of a package (`ns__name`) names the bundle of
   its package (`ns__defaultTokens`). One that a snapshot holds without the prefix of its package names the bundle of
   the org. A comment or a string that is not closed is `FILE_NOT_READ`, and the file is read up to it. Nothing else of
   a style sheet is read.
2. **The style sheet does not count.** The rows of `parser:javascript` and `parser:markup` of the work of the analysis
   count an Aura component by its JavaScript and its markup, as before: a style sheet does not make the component read,
   as a style sheet of a Lightning web component whose code is hidden does not (record
   [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md)). A component whose markup and JavaScript
   hold only `(hidden)` keeps no attributes, the cross-check does not compare its rows, and the warning `CODE_HIDDEN`
   says that only the tokens its style sheets use are read. The style sheet is read as any file of a bundle is, though:
   one that is not UTF-8 is the error `XML_NOT_UTF8`, which makes the analysis incomplete, and one that holds only
   `(hidden)` is not read and counts in `CODE_HIDDEN`, as for a Lightning web component.
3. **A pair through the components of an Aura component is counted apart** (`throughBundle` of the cross-check). A pair
   Salesforce reports and the analysis lacks, from an Aura component to an Aura component or a Lightning web component,
   is counted so where the references the analysis found lead from it to the target through Aura components and
   Lightning web components alone, of any kind, `via` and confidence. Since the analysis lacks the pair, the target is
   two steps away or more. A class is no step: what the controller of a component names is not reached so. Only a pair
   from an Aura component is counted so: no snapshot showed such a pair from a Lightning web component. The analysis has
   every step, so an answer about what refers to the target holds the component, and the pair is no issue. The reason
   counts after `throughComponent` (record [0198](0198-a-visualforce-component-is-read-as-a-page.md)) and before
   `noMetadata`. The command line names the pairs in a list of their own, and the step "read" of "Live org" counts
   them.
4. **A comparison stored before this record** has no `throughBundle`, counted such a pair in `missed`, and is shown as
   it was stored with the list empty, until `analyse` compares again.

## Consequences

- An answer about the bundle `defaultTokens` holds each Aura component whose style sheet uses a token. An answer about a
  component that an Aura component reaches through others is complete where these warnings alone made it not complete,
  and holds the Aura component one level or more further than Salesforce reports it. A step may be of any confidence, as
  for the pairs of records [0159](0159-a-flow-reaches-the-object-of-a-lookup-through-the-field.md) and 0198: an answer
  with `--min-confidence` above that of a step leaves the Aura component out, and no warning says so any more.
- No line of the rules of `--change delete` covers the `via` `style`, so the delete of the bundle gives the component
  the verdict `unknown`. Whether Salesforce refuses that delete was not measured.
- The fixture project holds no style sheet of an Aura component. Of its two Aura components, one holds a Lightning web
  component that holds nothing, and the other holds nothing: key v5 and the answers of the fixture do not move, and
  neither does the mock org.
- Of the public codebases, NPSP alone holds a style sheet of an Aura component that uses a token, that of
  `HH_AddressMgr`, `token(colorBackgroundRowSelected)` as the second value of a `var(...)`, and its bundle
  `defaultTokens` extends `force:base`. The reference stands at `token` in that line and resolves to the bundle of the
  codebase. A search of every style sheet of an Aura component of the codebases for `token(` and `t(` found no other.
  The sample of Phase 3 counts it as a form added since the draw.
- In the next snapshot of the org of work package 5, the pairs to `defaultTokens` are references the analysis has, and
  the pairs to components two steps away or more are counted in `throughBundle`, with no warning `[my reading]`. A pair
  that is in neither stays a warning, with the lines a script can print.
- Not done: a Lightning web component can use a token of the bundle as `var(--c-name)`, which is not read. The file
  `.tokens` is not read: neither what it extends nor the bundles it imports with `aura:import`. Nor is the attribute
  `tokens` of an application, which can name more bundles of tokens `[my reading]`, and which no codebase holds, nor
  the other files of an Aura component that record 0095 names, `.auradoc` and `.svg`.
