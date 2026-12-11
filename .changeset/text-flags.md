---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The resolver of Apex no longer reads a helper both ways where a flag of its call chooses what it gives back (decision
record 0173). A `Boolean` parameter that a method never assigns is a condition, as a `String` parameter compared with a
literal text is (decision record 0170): an `if` or `? :` on it alone, `!` of it, and `==` or `!=` with `true`, `false`
or a constant of one. A call that gives the parameter `true`, `false`, `null` or such a constant reads a text the
method makes only where the flag lets its way run, also in a use of a method that has a `String` parameter. So a helper
that gives back a list of fields or a whole query, as its flag chooses, no longer gives a caller that puts the list into
a query of its own the whole query in the place of the list, which named no field and gave a `possible` reference to the
object. A call into a method of a group of methods that call each other now rules out no way of it, of a flag or of a
text, since a way can run through another method of the group: such a call reads a field it lost before. Whether this
removes the warnings that a large org showed is not verified.
