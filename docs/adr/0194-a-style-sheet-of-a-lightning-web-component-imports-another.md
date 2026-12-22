# 0194. A style sheet of a Lightning web component imports another

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0094](0094-lightning-web-components.md), point 6: a style sheet of a bundle is read for what it imports;
  [0189](0189-a-hidden-file-of-a-lightning-component-is-not-read.md), point 2: a style sheet that holds only `(hidden)`
  is looked at and counted
- Changed by: [0225](0225-a-selector-of-a-style-sheet-names-a-component.md), in points 1 and 5, as choices of the author
  of that record, which the maintainer can strike: the selectors of the rules of a style sheet are read too, for the
  components they name by the name of their element, and the reader of the imports steps over the text of an address
  without quotes, in which a `/*` or a quote opens nothing

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its second snapshot left four warnings `REFERENCE_MISSED` from a
Lightning web component to another. In each, the first line of the style sheet of the first component imports the
style sheet of the second, `@import 'c/name';`, and no file the readers read names the second. A script of the
maintainer showed the lines as forms.

Salesforce lets components share styles this way: a component that holds only a style sheet and its file of metadata,
whose style sheet others import by the name of the component, with the namespace `c`. The compiler of Lightning web
components makes such an import an import of the module of that component `[my reading]`, and the Dependency API
reports the pair.

The readers of record [0094](0094-lightning-web-components.md) read the JavaScript of a bundle for its imports and its
templates for their tags and a few attributes. No reader of the engine read a style sheet.

## Decision

**A style sheet of a Lightning web component is read for what it imports. `@import 'c/name'` refers to the component
`name`, `confirmed`, with the origin `parser:javascript` and the `via` `import`, as an import of its module does.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A reader of its own that is no parser, of the start of the file** (`extraction/styles.ts`). CSS takes an
   `@import` only before every other rule, after `@charset` and statements of `@layer` at most, and one that stands
   later imports nothing. So the reader reads the statements at the start of the file, steps over white space, comments
   and `<!--` and `-->` between them, and ends at the first statement of another kind or at a block. Within a statement
   it steps over strings, comments and escapes, so that a `;` or a `{` in them does not end it. Of an `@import` it
   takes a string in either quotes. Where a comment or a string is not closed, it stops, the warning `FILE_NOT_READ`
   says where, and what it read before is kept, as the readers of JavaScript and markup do.
2. **Only `@import` in small letters is an import.** CSS reads the word of an at-rule in any case. Whether the compiler
   of Lightning web components does too is not known here `[my reading]`, so an `@IMPORT` or `@Import` gives nothing
   and is the warning `NAME_NOT_READ`, which says that it was not read.
3. **The origin is `parser:javascript`.** The store keeps each origin as a number of a vocabulary of its own, and the
   coverage of an analysis has a row for each, so a new origin would change the storage and the output for one form. The
   import is an import of a module once the component is compiled, and the reader of modules counts it: a style sheet
   counts as a file of the JavaScript of its bundle, for the components that reader read and for the files it could not
   read to their end or at all. A bundle of which only a style sheet is read is read: it has the attributes `{}`, and
   the cross-check compares its rows (record [0100](0100-the-cross-check-compares-apex-components-and-pages.md)). One
   exception: where a file of the JavaScript or the markup of the bundle holds only `(hidden)` (record
   [0189](0189-a-hidden-file-of-a-lightning-component-is-not-read.md)), its style sheets do not make it read. What they
   import is kept, the bundle keeps no attributes, the coverage does not count it, and the warning `CODE_HIDDEN` says
   that only the imports of its style sheets were read: the cross-check would otherwise compare the rows of what the
   code that is not shown names.
4. **What gives nothing, and what is not read.** An import of a style sheet of the same bundle (`./name.css`) gives
   nothing, as an import of a module of the same bundle does. An import of another namespace (`ns/name`), a name that
   is not built like one, a name written with an escape and an `@import` that names no style sheet by a string, as
   `@import url(...)`, are the warning `NAME_NOT_READ`. A style sheet below a folder `__tests__` is not read. A style
   sheet is read whatever its name ends with before `.css`, so a scoped style sheet (`name.scoped.css`) is read too.
5. **Nothing else of a style sheet is read.** An address in `url(...)` can name a static resource or an asset file, and
   is not read. The table of what is not read (`engines/can-name.ts`) says so in the line of Lightning web components,
   whose list of types does not change.
6. **Verdicts follow the line `import`.** The line of `RULES` for an import from a Lightning web component makes the
   delete of the imported component `refused`. That Salesforce refuses the delete of a component whose style sheet
   another imports was not asked of the test org `[my reading]`.

## Consequences

- In the next snapshot of the org of work package 5, the four pairs are found `[my reading]`.
- A file that holds only `(hidden)` (record [0189](0189-a-hidden-file-of-a-lightning-component-is-not-read.md)) is
  counted in the warning `CODE_HIDDEN` where it is a style sheet too, so the count of such a warning of a component of a
  managed package can grow by one.
- A style sheet that is not UTF-8 is now the error `XML_NOT_UTF8` of its component, as a module or a template that is
  not is, and it makes the analysis incomplete. Before, a style sheet was not read, and such a file gave nothing.
- The row `parser:javascript` of the coverage counts a bundle of which only a style sheet was read.
- Neither the fixture project nor the eight public codebases hold a style sheet of a Lightning web component that
  imports another, so the Dependency API of the test org was not asked about such a pair. `extraction-styles.test.ts`
  holds the reader, with what ends the start of a file, and `extraction-lightning.test.ts` holds what the analysis makes
  of its imports, with their places and their origin, the forms that are not read, a component that holds only a style
  sheet, a style sheet that is not closed, a scoped one, one that is not UTF-8 and one of a bundle whose JavaScript
  holds `(hidden)`.
