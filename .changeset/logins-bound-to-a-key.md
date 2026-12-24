---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

OrgLens can use a login of the Salesforce CLI that is bound to a private key, as newer releases of the Salesforce CLI
write them. A login whose key is gone is refused with the reason `SESSION_EXPIRED` and a hint to log in again (decision
record 0241).
