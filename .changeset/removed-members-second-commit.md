---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Between two commits, `orglens impact --base --head` now reads the second commit for a method, a constructor, a variable
or a property that it takes away from a class it keeps. A class or a trigger that the second commit changes so that no
call of the method shows in it any more, or a result that names a member of the class of the same kind and name in its
place, such as the method with a parameter more or a property in the place of a constant, is `reached`. Before, every
such result was judged on the delete, and a pull request that renamed a method together with its callers was `refused`.
A result that still calls the member keeps the verdict of the delete, and so does a component of another type, such as
an Aura component, which shows no such call. A class or a trigger that the second commit changes so that its file no
longer holds the name of a removed variable or property is `reached` too. Where it cannot be told, the verdict is
`unknown`: a call of a class that can have the method from what the project does not hold, a class it extends or, for an
abstract class, an interface it implements, and a changed result whose file still holds the name of a removed variable
or property. Such a call is now kept as an `unresolved` reference too, with `attrs.outside`, and so is a `new` or a
`super(...)` with arguments of a class that declares no constructor (decision record 0153).
