---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

Between two commits, `orglens impact --base --head` now reads the second commit for a method, a constructor, a variable
or a property that it takes away from a class it keeps. A result that the second commit changes so that it calls the
method no more, or that names a member of the class of the same kind and name in its place, such as the method with a
parameter more or a property in the place of a constant, is `reached`. Before, every such result was judged on the
delete, and a pull request that renamed a method together with its callers was `refused`. A result that still calls the
member keeps the verdict of the delete. A result that the second commit changes so that its file no longer holds the
name of a removed variable or property is `reached` too. Where it cannot be told, the verdict is `unknown`: a call of a
class that can have the method from what it extends or implements outside the project, and a changed result whose file
still holds the name of a removed variable or property. A call that a class does not declare, of a class that extends or
implements what the snapshot does not hold, is now kept as an `unresolved` reference too, with `attrs.outside` (decision
record 0153).
