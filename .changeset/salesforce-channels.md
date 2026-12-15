---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An import of a message channel of Salesforce in a Lightning web component, such as
`@salesforce/messageChannel/lightning__tabClosed`, gives nothing. Before, it was the warning `NAME_NOT_READ`, as the
import has no `__c` after the name of the channel (decision record 0204).
