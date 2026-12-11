---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The resolver of Apex no longer pairs a value of a text with one that the code makes in another way of a condition on the
same parameter (decision record 0170). A text that a method makes or gives back in a branch of `==` or `!=` with a
literal text or a constant of one, `equals`, `equalsIgnoreCase` or a `when` of a `switch` on one of its `String`
parameters, which it never assigns, remembers that condition. Two values whose conditions rule each other out are not
put together, and a call that hands the parameter a literal text, `null` or such a constant reads such a text only where
that argument lets the condition hold. A variable rules nothing out, since it can be `null` or a text a loop builds. So
a helper that picks a field by the name of the object it is handed gives each caller that names the object in a literal
only the field of that object, where it gave every field for every object before, as references that were not resolved,
`FIELD_NOT_DESCRIBED` or wrong `probable` references.
