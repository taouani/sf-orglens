---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A style sheet of an Aura component is read for the tokens it uses (decision record 0199): where it uses one,
`token(...)` or `t(...)`, the component refers to the bundle of the tokens of its namespace, `defaultTokens`,
`confirmed`, with the `via` `style`. Nothing else of a style sheet is read, and it does not make the component read. The
cross-check counts a pair Salesforce reports from an Aura component to an Aura component or a Lightning web component
that the analysis reaches from it through references between such components in a new list, `throughBundle`: it is no
longer the warning `REFERENCE_MISSED`. A comparison stored before has an empty `throughBundle` until `analyse` compares
again.
