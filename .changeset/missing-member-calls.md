---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A call of a method that a class of the snapshot does not declare with that name and number of arguments, made by the
class's own code, on a value of the class or with nothing in front, and a `new` of a class that declares constructors
and none with that number of arguments, as in code that no longer compiles, is now kept as an `unresolved` reference,
`probable`, that names the class, the method and the number of arguments. Before, it gave nothing. A method that
Salesforce gives every value or every exception, and a class that extends or implements what the snapshot does not
hold, give nothing as before (decision record 0152).
