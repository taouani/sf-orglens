---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

A name of an object that Apex hands to a describe helper is no longer missed without a word. Where a class keeps the map
of every object, `Schema.getGlobalDescribe()`, in a variable and takes an object out of it with `get`, the analysis
writes the warning `PATH_NOT_FOLLOWED` where the name stands, also at each call that hands the name to the helper, with
`details.endsAt` `object` and `details.keptIn`, the key of the variable. An answer about what refers to an object that
such a warning bears on is not complete, and says why. A field that the helper takes out of a map of fields it keeps is
not read yet. Decision record 0112 has the details.
