---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An action of a flow of the type `outboundMessage`, `quickAction`, `component`, `lwcComponent` or
`generatePromptResponse` refers to what it runs, `confirmed`, with the `via` `action` (decision record 0164): an
outbound message and a quick action named with their object, an Aura component or a Lightning web component named
`c:name`, and a prompt template by its name. A component of another namespace than `c`, or a name of another form, is
the warning `NAME_NOT_READ`. The parameters of such an action are not read. The fixture project holds two flows for
the case, `Invoice_Desk_Actions` and `Invoice_Ledger_Notice`, and an Aura component, `invoiceNudge`.
