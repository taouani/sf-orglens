---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens impact --change delete` no longer leaves two cases without a verdict. A record type that lists the values of a
deleted field still works, since Salesforce takes the list out of it. A component whose markup holds one that breaks
breaks as well (decision record 0236).
