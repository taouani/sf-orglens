---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

What nobody can change is no warning any more (decision record 0252). Two things are counted on lines of their own in the
report of a snapshot, and in the new `outOfReach` of the JSON: the components of managed packages of which
Salesforce hides the code or a file, and the files of types that the Salesforce library does not know, outside the logic tier. Their issues have the
severity `info` in `issues` where they had `warning`.

An answer of `impact` or `access` counts the components whose code is hidden apart from the warnings, in the new list
`notCovered.hiddenCode`. It still says that it is not complete, since a reference of such code may be missing. The exit
codes do not change.

A snapshot that is there already is shown this way without a new analysis.
