---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A Visualforce page and a Visualforce component refer to the Visualforce components they hold as `<c:Name>`, and to the
static resources and the pages that their expressions name as `$Resource.Name` and `$Page.Name`. Before, only the first
element of the file was read (decision record 0205).
