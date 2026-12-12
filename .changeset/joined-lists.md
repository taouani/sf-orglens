---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The resolver of Apex reads the items of a list of texts that `String.join` puts into a query, also where the code does
not write the list out at the call (decision record 0180): a constant list or set of `String` or `Object` that no code
of the snapshot changes or hands on, and a list or set that a member declares with a value and fills in with `add` and
`addAll`, as long as it does nothing else with it that could change its items unseen. A query built of such a list now
reads the fields its items name, where it gave a `possible` reference to its object before. The names of an item stand
at the item where the member writes it as a literal, and where the joined text enters the query otherwise. A list that
the code hands to a method, keeps elsewhere, sorts, clears or changes by index is not followed, as before. Whether this
removes warnings that a large org showed is not verified.
