---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An action of a flow of the type `outboundMessage`, `quickAction`, `component`, `lwcComponent` or
`generatePromptResponse` refers to what it runs, `confirmed`, with the `via` `action` (decision record 0164): an
outbound message and a quick action named with their object, an Aura component or a Lightning web component named
`c:name`, and a prompt template by its name. A component of another namespace than `c`, or a name of another form, is
the warning `NAME_NOT_READ`. The parameters of such an action are not read. So an answer about what refers to a quick
action, an outbound message or a component now holds the flow that runs it, the delete of a quick action or an
outbound message that a flow runs is `refused`, and such a pair of the Dependency API is no longer the error
`REFERENCE_MISSED`. The fixture project holds two flows for
the case, `Invoice_Desk_Actions` and `Invoice_Ledger_Notice`, and an Aura component, `invoiceNudge`.
