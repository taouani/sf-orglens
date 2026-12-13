---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Two components of the org's own whose names differ only in case, such as two Apex test suites, are still asked for in
one retrieve, where Salesforce hands out one of them. Apart, both would come back, and the analysis would refuse one of
them with `KEY_COLLISION` (decision record 0145).
