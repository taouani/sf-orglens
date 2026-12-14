---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A file of a Lightning web component, an Aura component or a Visualforce page that holds only `(hidden)`, as the test
org handed out the files of metadata of Lightning web components that are most likely of a managed package, is no
longer the error `XML_MALFORMED` or read as a file that names nothing. It is not read, and the new warning `CODE_HIDDEN`
of the component says so, with the files in `details.path`, `details.count` and `details.paths`. A component of which no
file of its JavaScript or its markup is read counts as not analysed, as a class without code does (decision record
0189).
