---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

In a snapshot of an org, a formula, a flow and the other files that are not Apex walk a relationship where the
description of the org says it leads, where no file says it: `Account.PersonContact.Field__c` reads the field of the
contact, and `Parent.Field__c` of an email message the field of its case. Before, the first was not followed and the
second was looked for on the email message (decision record 0141).
