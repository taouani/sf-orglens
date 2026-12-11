---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

An answer about the delete of a Visualforce component gives an email template that holds it the verdict `refused`,
where it gave `unknown`, and an answer about the delete of an outbound message gives a flow that sends it as an action
the verdict `breaks`, where it gave `refused`: in a check-only validation of the test org, Salesforce refused the one
delete and took the other (run 55 of "Live org", decision records 0163 and 0164).
