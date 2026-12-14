---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The engine ships a model of the standard objects and fields of Salesforce, taken from a fresh scratch org (API version
68.0). Where nothing of a snapshot describes a standard object, a field the model holds is checked: in Apex a reference
to `Account.Name` keeps the tier of its syntax in a repository, where it was `probable`. A relationship the model holds
with one object leads there, and a child relationship it names refers to its lookup field, also for a report type. A
name the model lacks is as before. A snapshot of an org takes the word of the org first (decision record 0187).

An analysis of a repository now takes the names of about 880 standard objects for objects, so it finds references to
objects such as `EmailMessage` and to their fields where it found nothing before: in Apex such an object is `probable`,
as one only the list of an org knows, and its fields are checked. What the code reads behind a relationship that can
lead to several objects, such as `Owner` of a case, is `probable`, and a relationship whose objects the model names
without the one the short lists take, such as `Parent` of an attachment, is not followed.

A name the model holds as a field of an object, and not as a relationship, is read as that field, whatever the short
lists say, as `LastModifiedBy` of a `FlowDefinitionView`, a text (decision record 0188).
