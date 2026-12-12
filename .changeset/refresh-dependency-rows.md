---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A refresh of a snapshot of an org keeps the rows of the Dependency API of each component it took over whose rows the
snapshot it refreshes read whole, and holds them against the answers of the org (decision record 0179). Every type is
asked for as a whole snapshot asks for it, and where the rows of such a type are near the limit, only those of the
components it does not keep and of one it keeps are asked for per group of components. A reading now keeps which of its types and components it read whole, in a new column of the
store (`snapshot_dependency_reading.scope`, schema version 22). The rows a refresh keeps are held against the answers
of the org like any other answer: a row of such a component that another answer gives and they lack makes the reading
`partial`, and the next refresh asks for the component. The new note `CROSS_CHECK_KEPT` says how many rows a refresh
kept, of how many components of which types, or why it kept none. Where the rows of a type are near the limit, the
reader asks for them per pair of types only with the types of target that rows of that type have shown (issue 79).
