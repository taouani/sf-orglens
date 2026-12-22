# 0225. A selector of a style sheet of a Lightning web component names a component

- Status: Accepted
- Date: 2026-12-22
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md), point 5: the selectors of the
  rules of a style sheet are read too; point 1: the reader of the imports steps over the text of an address without
  quotes and counts round and square brackets

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the orgs of the
maintainer, large orgs that no test can hold. The snapshot of a second org left a warning `REFERENCE_MISSED` from a
Lightning web component to another. The maintainer searched the files of the first for the name of the second: it
stands only in the style sheet, in the selectors of rules, as `c-name { ... }` and `c-name::part(...) { ... }`. No
template of the first holds the tag, and no module of it imports the second.

A style sheet of a component styles the elements of the components its template holds, and those that stand in its
slots, by the name of their element. Record [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md)
read a style sheet for what it imports and for nothing else.

The package `@lwc/metadata` of Salesforce, which is public on npm and collects what the files of a Lightning web
component refer to, was read for this record in its version 16.0.0. Of a style sheet it gives the components the
selectors name: every name of an element with a hyphen, in the selector of every rule, as the component `name` of the
namespace before the first hyphen, but a name in the brackets of a pseudo-class whose name starts with `:nth`, of
`::part` and of `::highlight`. Whether the Dependency API of Salesforce is filled from it is not known here
`[my reading]`. The row of the org fits it.

## Decision

**A selector of a rule of a style sheet of a Lightning web component that names the element of a component of the
project, `c-name`, refers to the component `name`, `confirmed`, with the origin `parser:javascript` and the `via`
`selector`.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A second reader of a style sheet that is no parser, of the whole file** (`readSelectors` of
   `extraction/styles.ts`). It reads the file in pieces, each up to the `;` that ends a statement or a declaration, the
   `{` that opens a block or the `}` that closes one. It steps over comments, strings, escapes, the text of `url(...)`
   without quotes, and what stands in round or square brackets, so that none of the three characters ends a piece there.
   A piece that a `{` ends and that starts with no `@` is the selector of a rule, wherever it stands: in the file, in
   the block of an at-rule such as `@media`, `@supports` or `@layer`, or in the block of another rule. Two pieces that a
   `{` ends are no rule: a step of `@keyframes`, also with the prefix of a browser, which names a moment and no element,
   and what starts as a custom property is declared, a name that starts with `--` and a colon after it. In a block that
   is a declaration, whose value holds anything to its `;`, braces too, which are read as brackets. Outside every block
   it is nothing CSS knows: nothing of its block is read, and nothing is said of a name in it. Outside every block CSS
   takes everything up to the next `{` for the selector of a rule, so there a `}` ends no piece, and a `;` only one that
   starts with `@`, the statement of an at-rule. A `;` after the block of a rule and a `}` that closes nothing are of
   the selector after them (point 5), and what starts as a custom property is declared takes the next block, also after
   a `;`. Outside every block the marks `<!--` and `-->` are stepped over between two rules, as CSS does. Nothing of a
   declaration is read, and nothing of the words of an at-rule.
2. **What an element is in a selector.** A name is that of an element where no `.`, `#` or `:` stands at once before it,
   no round bracket at once after it and no single `|` after it, which makes it the prefix of a namespace of CSS, as
   `svg` in `svg|a`, outside square brackets. A comment stands between two tokens and is of neither. Of such names only
   those that start with a letter and hold a hyphen are taken: an element of HTML has no hyphen in its name, and the
   element of a component always has one. The reader gives the name as written, with the place of its first character.
3. **Brackets.** What stands in the round brackets of a pseudo-class that takes selectors is read as a selector: `:not`,
   `:is`, `:where`, `:has`, `:matches`, `:any` with and without the prefix of a browser, `:host`, `:host-context`,
   `::slotted`, `::cue`, `::cue-region` and `:current`. In the brackets of `:nth-child` and the like, what stands after
   the word `of` is read. What stands in the brackets of `::part`, `::highlight`, `:lang`, `:dir`, `:state`, the
   pseudo-elements of a view transition and `:active-view-transition-type` is a name or a word and no selector, and
   gives nothing. A name of an element of a component in any other round brackets, those of a pseudo-class that is not
   known here or of none, is the warning `NAME_NOT_READ`: it is not known here whether they hold a selector. Only a name
   that starts with `c-` is said so, since such brackets may hold what is no selector. Square brackets hold an
   attribute, and nothing is said of a name in them.
4. **What a name gives.** It is read in lower case, as HTML reads the name of an element and as the reader of templates
   reads a tag, but only the letters A to Z are folded, as HTML and CSS fold them. `c-name` refers to the component
   `name`, written in camel case, as a tag does: `c-wick-trim` is the component `wickTrim`. A component the snapshot
   does not hold is an `unresolved` reference, as for a tag. The element of a base component, `lightning-name`, gives
   nothing, and neither does one of the eight names with a hyphen that are of elements of SVG and MathML, as
   `font-face`, which HTML keeps from custom elements. An element of another namespace, such as that of a managed
   package, is the warning `NAME_NOT_READ`, as its tag in a template is: the component it names is not known here. Three
   more forms are the warning and no reference: `c-` before what is not built like the name of a component, a `c-` name
   after the `|` of a namespace of CSS, as `*|c-name`, and a name of an element written with an escape, whose characters
   do not each stand at their own column. The warnings of the selectors of a style sheet are given in the order of the
   file.
5. **A selector that no browser takes a rule from names no element, and neither does a rule in its block.** A selector
   that holds, outside brackets, a character that no selector holds is such a one: the `/` of a rule switched off with
   `//`, which is no comment of CSS, the `;` after the block of the rule before and a `}` that closes nothing (point 1),
   a string, an address without quotes, the mark `-->`, a bracket that no pseudo-class opens, and any other character
   but those of names, white space and `. # : , > + ~ * | &`. So is one that holds, in brackets too, a bracket that
   closes none that is open, as `:not(c-name])`. A block with no selector before it is no rule either. A browser drops
   such a rule with the rules in its block, so nothing of the selector is a reference, and nothing of the selectors of
   the rules in its block, however deep. A `c-` name in them is the warning `NAME_NOT_READ`, which names the character,
   or says that the block has no selector: whether Salesforce takes a reference from such a rule is not known here. The
   reader checks nothing else of a selector. One that a browser drops for another reason is read: for a pseudo-class it
   does not know, for a comma or a combinator with nothing after it, or for a character in brackets.
6. **The origin is `parser:javascript`, and the `via` is its own, `selector`.** The origin is that of the import of a
   style sheet (record [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md), point 3), for the
   reasons given there: a style sheet counts as a file of the JavaScript of its bundle. The `via` is not `tag`, since a
   selector does not put the component into the page, and the rule of a delete for a tag does not hold for it.
7. **No rule judges it.** A component that names another only in a selector gets the verdict `unknown` for the delete
   of the other. The test org was not asked whether Salesforce refuses such a delete: the fixture project holds no such
   selector. A selector that names a component which is gone styles nothing, and whether Salesforce checks it when the
   style sheet is saved is not known here.
8. **Where a style sheet is not closed.** A comment, a string or a bracket that is not closed stops the reader, the
   warning `FILE_NOT_READ` says where, and the rules before are kept. A selector in which it stops is not read, also
   where it names an element before that place, and a rule in whose block it stops was read. The reader of the imports
   now steps over the text of an address without quotes and counts round and square brackets, as this reader does.
   Before, a `/*` or a quote in the address of an import stopped it, though such an address holds no comment and no
   string, and it read an import after a bracket that is not closed, though such a bracket takes the rest of the file.
   So in the statements at the start of a file both readers stop at the same place, and the warning is given once. Where
   they would differ, it is given for the earlier place.
9. **A bundle whose code is not shown.** Where a file of the JavaScript or the markup of the bundle holds only
   `(hidden)`, what its style sheets name is kept as what they import is, and the bundle is not read (record
   [0194](0194-a-style-sheet-of-a-lightning-web-component-imports-another.md), point 3). The warning `CODE_HIDDEN` says
   that only the imports and the selectors of its style sheets were read.

Not done:

- The words of an at-rule are not read. `@scope (c-name)` holds a selector in its brackets, and it gives nothing. The
  package of Salesforce does not take it either `[my reading]`.
- The reader does not follow the package of Salesforce where the two differ. The package takes a name with a hyphen in
  the brackets of `:lang`, `:dir`, `:state` and of a pseudo-class it does not know for an element, and takes none after
  `of`. It walks a step of `@keyframes` as a rule too `[my reading]`, and a step can hold a name with a hyphen, as
  `entry-crossing 10%`. Here a name in such brackets and a step are no element, and a name after `of` is one. So an org
  can report a pair that the analysis lacks, from a name in such brackets, and the analysis can hold one the org does
  not report.
- A block that a browser takes for no rule is read as one where the reader cannot tell: after a declaration that lacks
  its `;`, where what stands before the block holds only what a selector holds, as `color: red` before a nested rule,
  and a block in the value of a property that is no custom one.
- A brace in round or square brackets opens no block here, though CSS takes it for one there too. A custom property is
  known by its two hyphens as written, not where one is written with an escape. A NUL character is no character of a
  name here, though CSS reads it as one.
- The block of an at-rule is read as that of a rule, also outside every rule: in the block of `@media` and the like,
  what starts as a custom property is declared is a declaration to its `;`. A parser that reads such a block as a list
  of rules, as lightningcss 1.33.0 does, differs there.
- A style sheet of an Aura component is read only for the tokens it uses (record
  [0199](0199-an-aura-component-uses-the-default-tokens.md)). Whether Salesforce takes the elements its selectors name
  for references was not measured.
- An address in `url(...)` is not read, as before.
- The cross-check gives no reason to a pair that only a selector names and Salesforce does not report: it is listed
  with the pairs only the analysis has.

## Consequences

- In the next analysis of the org of work package 5, the pair is found `[my reading]`.
- A selector that names a component the snapshot does not hold is an `unresolved` reference, as a tag of such a
  component is: a rule that styles nothing any more, or a component outside the folders of the source. An answer with
  `--outgoing` from the component that holds it is not complete.
- A style sheet is now read to its end, not only at its start. A string, a comment or a bracket that is not closed
  anywhere in it is the warning `FILE_NOT_READ`, and the style sheet counts as a file the reader of modules could not
  read. Before, only the start of the file could give it.
- A `;` after the block of a rule, a `}` too many and a note written with `//` outside every block take the rule after
  them with them, as in a browser: a `c-` name of it is a warning and no reference.
- A warning of a style sheet counts for an answer as a warning of a template does: while a snapshot holds one, an answer
  about what refers to a component is not complete. An element of the namespace of a managed package in a selector is
  such a warning, as its tag in a template is.
- The fixture project holds no selector of the element of a component, so the answer key does not move. Of the eight
  public codebases, one style sheet of Coral Cloud names three components in its rules, each of which the template of
  the same bundle holds too: three references more, and nothing else moves. Two elements of base components that a
  style sheet of NPSP names give nothing.
- `extraction-styles.test.ts` holds the reader: the names it takes and those it does not, rules in blocks, the value of
  a custom property, `@keyframes`, each pseudo-class and pseudo-element of the two lists, escapes, the marks of an HTML
  comment, the prefix of a namespace, a selector that holds what none holds and the rules in its block, a `;` and a `}`
  outside every block, a block with no selector, where it stops, and that it stops where the reader of the imports does,
  which counts brackets too. `extraction-lightning.test.ts` holds what the analysis makes of the names, with their
  places, their origin and their `via`, the warnings, a scoped style sheet, a bundle whose JavaScript holds `(hidden)`,
  and a style sheet that is not closed. A line of a test there that said that a selector is not read was changed.
  `engines-rules.test.ts` holds the verdict.
