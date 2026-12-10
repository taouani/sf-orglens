---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A class or a trigger with a statement that starts with `Trigger.`, such as `Trigger.new[0].addError('x');`, is read like
any other. The grammar of the parser reads `Trigger` there as a keyword, and the whole file was `APEX_MALFORMED`
(decision record 0155).
