---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The analysis of Apex follows a name that a loop shortens round after round, as
`while (name.endsWith('_old')) name = name.removeEnd('_old');` does. Before, only the first round counted, and a field
that a later one names was missed without a word of it (decision record 0237).
