# 0204. A message channel of Salesforce gives nothing

- Status: Accepted
- Date: 2026-12-15
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0191](0191-a-lightning-web-component-names-channels-assets-and-objects.md), point 1: an import of a message
  channel of Salesforce, `lightning__Name`, is no warning and gives nothing

## Context

Record [0191](0191-a-lightning-web-component-names-channels-assets-and-objects.md) reads an import of
`@salesforce/messageChannel/Name__c` as a reference to the message channel `Name`, and an import whose name does not end
with `__c` as the warning `NAME_NOT_READ`. Salesforce has message channels of its own, such as those that say that a tab
of a console was opened or closed, and documents their import without the suffix, as
`@salesforce/messageChannel/lightning__tabClosed`. They are no metadata of the org: no snapshot of the runs held one,
and no listing named one, which is `[my reading]` for every org. The third snapshot of the org of work package 5
(`docs/plans/correctness-gate.md`) held imports of one such channel, and each gave the warning `NAME_NOT_READ`, which
counts for an answer about what refers to a component as a name that was not read.

## Decision

**An import of `@salesforce/messageChannel/lightning__Name`, where `Name` is a letter followed by letters, digits and
single underscores, none at its end, gives nothing: no reference and no warning, as an import of a module of Salesforce
such as `lightning/navigation`.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only the namespace `lightning`, in small letters, and only a name of that form.** The channels of Salesforce that
   its documentation names are of that namespace, some with one underscore inside their name, such as those of a
   storefront of B2B Commerce `[my reading]`. `Lightning__tabClosed`, `lightning__`, `lightning__tab__Closed` and a name
   that ends with an underscore stay `NAME_NOT_READ`. `lightning__Name__c` is read as before, as any name with `__c`:
   `lightning` is a namespace Salesforce keeps for itself, so no package is known to have such a channel
   `[my reading]`, and the reference stays where nothing defines it.
2. **No list of the channels of Salesforce.** Salesforce adds channels, and a list would turn each new one into a
   warning.

## Consequences

- The next snapshot of the org of work package 5 no longer has the warnings of these imports.
- An answer about a component no longer counts such an import as something not read. A channel of Salesforce has no
  component in a snapshot, so no answer can hold it.
- `extraction-lightning.test.ts` holds imports of `lightning__tabClosed`, `lightning__tab2` and `lightning__tab_Closed`,
  which give nothing, one of `lightning__Chime__c`, which is read as before, and three forms close to them that stay
  `NAME_NOT_READ`.
