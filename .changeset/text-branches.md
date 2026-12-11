---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

The resolver of Apex no longer pairs a value of a text with one that the code makes in another way of a condition on
the same parameter (decision record 0170). A text that a method makes or gives back in a branch of `==` or `!=` with a
known text, `equals`, `equalsIgnoreCase` or a `when` of a `switch` on one of its `String` parameters, which it never
assigns, remembers that condition. Two values whose conditions rule each other out are not put together, and a call
reads such a text only where the text it hands the parameter lets the condition hold. So a helper that picks a field by
the name of the object it is handed gives each caller only the field of that object, where it gave every field for every
object before, as references that were not resolved, `FIELD_NOT_DESCRIBED` or wrong `probable` references.
