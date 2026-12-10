---
'@sf-orglens/engine': patch
'sf-orglens': patch
---

A call of a method that a class of the snapshot does not declare with that name and number of arguments, made by the
class's own code, on a value of the class or with nothing in front, and a `new`, `this(...)` or `super(...)` that no
constructor the class declares fits by the number of arguments, as in code that no longer compiles, is now kept as an
`unresolved` reference, `probable`, that names the class, the method and the number of arguments. Before, it gave
nothing. A method that Salesforce gives every value or every exception, a class that extends or implements what the
snapshot does not hold, and a class of another namespace than the code give nothing as before. A type written with
`System.` in front, such as `System.Url`, is no longer taken for a class of the project of the same name (decision
record 0152).
