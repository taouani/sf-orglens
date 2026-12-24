---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

`orglens show` has a view of its own for flows and for workflow rules. A flow is shown with its status and what starts
it, its elements in the order they run, with where each one leads and the main facts of what it does, and its variables,
formulas, constants, choices and text templates. An element that nothing leads to says so. An element or a resource shown
alone gives everything its file says of it. The file of the workflow rules of an object is shown with its rules, their
conditions and what they start, and with what each field update, email alert, outbound message and task does. With
`--json` conditions, assignments and values have the names and the structure of the Metadata API, and what a file can
hold more than once is always a list (decision record 0243).
