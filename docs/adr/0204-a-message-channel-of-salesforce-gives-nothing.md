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
`@salesforce/messageChannel/lightning__tabClosed`. They are no metadata of the org: no snapshot holds them, and no
listing names them. The third snapshot of the org of work package 5 (`docs/plans/correctness-gate.md`) held imports of
one such channel, and each gave the warning `NAME_NOT_READ`, which counts for an answer about what refers to a component
as a name that was not read.

## Decision

**An import of `@salesforce/messageChannel/lightning__Name`, where `Name` is a letter followed by letters and digits,
gives nothing: no reference and no warning, as an import of a module of Salesforce such as `lightning/navigation`.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only the namespace `lightning`, in small letters, and only a name without an underscore after it.** The channels of
   Salesforce that its documentation names are of that namespace and built so `[my reading]`. `Lightning__tabClosed`,
   `lightning__` and `lightning__tab_Closed` stay `NAME_NOT_READ`, and `lightning__Name__c` is read as before, as the
   channel `lightning__Name` of a package.
2. **No list of the channels of Salesforce.** Salesforce adds channels, and a list would turn each new one into a
   warning. A channel of a package of that namespace would be imported with `__c`, which the reader keeps reading.

## Consequences

- The next snapshot of the org of work package 5 no longer has the warnings of these imports.
- An answer about a component no longer counts such an import as something not read. A channel of Salesforce has no
  component in a snapshot, so no answer can hold it.
- `extraction-lightning.test.ts` holds an import of `lightning__tabClosed`, which gives nothing, and three forms close
  to it that stay `NAME_NOT_READ`.
