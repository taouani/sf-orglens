---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens impact --change` no longer leaves two cases without a verdict. A record type that lists the values of a deleted
field still works, since Salesforce takes the list out of it. A Lightning component whose markup holds one that breaks
breaks as well, also where the type of a field changes (decision record 0236).
