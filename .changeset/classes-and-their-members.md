---
'sf-orglens': patch
'@sf-orglens/engine': patch
---

An impact answer takes a class beside its members. Where an answer about what refers to a component finds a method, a
constructor, a property, a variable or an inner class, it finds the class it is of too, and for a member of an inner
class the class around it, at the same depth and with the reference of the member. The answer goes on from the member
only: what refers to the class itself does not run the member, until a reference of the class's own finds it, which
gives it that way and that depth. An initialiser brings the constructors of its class, and the answer goes on from them,
or from the class where it declares none, and an answer about an initialiser holds what calls them. With `--outgoing`, a
class that is found is followed from what all its members refer to. A member is named after its class, alone or after
`ApexClass:`: `InvoicePricing.round` is every method of that name, and the answer is about all of them, which the new
field `overloads` lists; `InvoicePricing.round(Integer)` is one. A name that fits several components and no object still
ends with `COMPONENT_AMBIGUOUS`, and its hint now names each component by its type and its name, or by its key where
that would fit more than one. Decision record 0098 has the details.
