---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A selector of a style sheet of a Lightning web component that names the element of a component of the project, as
`c-name { ... }` or `c-name::part(...) { ... }`, refers to that component, `confirmed`, with the `via` `selector`.
Before, a style sheet was read only for what it imports, so a component that another names only in its style sheet was
missing from the answer about it. A selector is read wherever its rule stands, also in `@media` and in another rule, and
in the brackets of a pseudo-class that takes selectors, such as `:not(...)` and `::slotted(...)`. A class, an id, the
name of a part and the element of a base component give nothing, and an element of another namespace is the warning
`NAME_NOT_READ`. So is the element of a component in a rule that a browser does not take, which gives no reference: one
whose selector holds what no selector of CSS does, as a rule switched off with `//` or the rule after a `;` that follows
a block, a rule in the block of such a rule, and one in a block that has no selector. For the delete of the component, a
reference by a selector is judged `unknown`. A style sheet is now read to its end, so a string, a comment or a bracket
that is not closed anywhere in it is the warning `FILE_NOT_READ`. In an `@import`, the text of `url(...)` without quotes
is stepped over, so a `/*` or a quote in it no longer stops the reading of the file, and no import is read after a
bracket that is not closed (decision record 0225).
