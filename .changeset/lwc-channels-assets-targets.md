---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A Lightning web component now refers to the message channel it imports (`@salesforce/messageChannel/Name__c`, the
channel `Name`), to the asset file it imports (`@salesforce/contentAssetUrl/name`), both with the `via` `import`, and to
each object that a target of its file of metadata names, with the new `via` `target`. Before, the two imports gave
nothing and the objects of the targets were not read, so the cross-check of an org reported such pairs as missed
(decision record 0191).
