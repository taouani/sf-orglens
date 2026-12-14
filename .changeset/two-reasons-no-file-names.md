---
'@sf-orglens/engine': minor
'sf-orglens': minor
---

The cross-check of a snapshot of an org counts two more kinds of pair apart, as no issue (decision record 0193). A pair
from a flow to an object is counted in `polymorphic` where the flow refers to an object, or to a field of one, of which
the description of the org gives a lookup field of more than one object, such as `WhatId` of `Task`, the object among
them, and no file of the flow names the object. A pair from a knowledge article type to a Lightning page whose file says
that it is its record page is counted in `recordPage`. Both fields are new in the JSON of the cross-check, and a
comparison an earlier version stored reads with them empty.
