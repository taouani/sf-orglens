---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

The cross-check compares the rows of the Dependency API from Apex classes, triggers, Lightning web components, Aura
components and Visualforce pages, at the level of the class or the component: a reference of a member counts as one
of its class. A pair Salesforce reports and the analysis lacks is `REFERENCE_MISSED`. From these five types, which an
answer still counts as not analysed, it is a warning, not an error: the analysis stays complete, and an impact answer
counts the warning where it holds the component the pair is to, or for `--outgoing` the one it is from. A pair from a
page to a field or an object, or from an Aura component to a field, which an expression names and this version does
not read, is listed apart in the new field `notRead` and is no issue. The kinds the API does not report get the new
reasons `override`, `inherited` and `field-attribute`, and `name-in-text` holds Apex as well. The table of types of a
snapshot counts the components and pages that were read. A comparison an earlier version stored is shown as one this
version cannot read: `orglens analyse` compares again. Decision record 0100 has the details.
