---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

When the Dependency API fails the query for every row of a type, and no row of the type is known, the cross-check of a
snapshot of an org now asks for the rows of the type per group of the components the org listed, as it does for a part
near the limit. Before, the reading counted the query as failed and held no row of the type, as a large org showed for
its Visualforce pages (decision record 0192).
