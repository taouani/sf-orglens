---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A Visualforce page and a Visualforce component refer to the labels of `$Label` in their expressions and to the pages
that `apex:include` and `apex:composition` name, and an expression in an expression is read as a part of it. The
cross-check counts a pair from a page or a component to what a component it holds or a page it includes names in
`throughComponent`, as one from an email template, also through more than one step (decision record 0208).
