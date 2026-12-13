---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The engine ships a model of the standard objects and fields of Salesforce, taken from a fresh scratch org (API version
68.0). Where nothing of a snapshot describes a standard object, a field the model holds is checked: in Apex a reference
to `Account.Name` keeps the tier of its syntax in a repository, where it was `probable`. A relationship the model holds
with one object leads there, and a child relationship it names refers to its lookup field, also for a report type. A
name the model lacks is as before. A snapshot of an org takes the word of the org first (decision record 0187).
