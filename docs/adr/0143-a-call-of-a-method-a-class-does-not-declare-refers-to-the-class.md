# 0143. A call of a method a class does not declare refers to the class

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0152](0152-a-call-of-a-member-a-class-does-not-declare-is-kept-unresolved.md), in points 1 and 3, as a
  choice of its author: a call on a value of the class, and the class's own call, are kept as an `unresolved` reference
  that names the class, the method and the number of arguments
- Changed by: [0200](0200-a-variable-a-class-does-not-declare-refers-to-the-class.md), in points 1 and 4, as a choice of its author: a variable or a property that code names by the name of a class of the snapshot that declares none of that name, nor a class it extends, refers to the class, as a call does, and neither refers to it where the name of the class, written alone, can be a variable that the code has from a class the snapshot does not hold or whose code is not read

## Context

Record [0089](0089-the-resolver-of-apex-reads-calls.md) reads a call of a method of the snapshot: the class or the
declared type of what it is made on, the name and the number and the types of the arguments choose the method, and a
call into a class whose code is not read refers to the class and names the method (point 5). A call by the name of a
class of the snapshot, as `Helper.render(x)`, that names a method the class does not declare with that name and that
number of arguments gave nothing.

On 2026-12-09 the check of a snapshot of a large org of the maintainer's own choosing found pairs from one class of the
org's own to another that the Dependency API reports and the analysis lacked, from such calls. The code that calls
does not compile with the class as the org holds it now: the method was removed or its parameters changed after the
calling class was last saved, and Salesforce keeps the pair it recorded then. Code of that kind cannot run, but it
names the class, and a change of the class is what an answer about it is asked for.

## Decision

**A call by the name of a class of the snapshot of a method the class does not declare with that name and number of
arguments refers to the class, at `confirmed`, and names the method in `attrs.method`, as a call into a class whose
code is not read does.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only a call by the name of the class** (`Helper.render(x)`, also of an inner class). A call on a value of the
   class, as `helper.render(x)`, can run a method of Salesforce that every class or every exception has, such as
   `getMessage` or `equals`, which the resolver does not know: it gives nothing, as before.
2. **The methods of the class and of the classes of the snapshot it extends count**, as for any call (`methodsOf`). A
   method of the name with another number of parameters is not chosen: the call refers to the class.
3. **A call of its own class, or of a class around it, gives nothing**: the reference would be from a member to a class
   it is part of. A member of an inner class that calls the class around it by its name refers to nothing, and one
   that calls an inner class beside its own refers to that class.
4. **Only where the code can name the class so.** The resolver knows a class of a package by its name with the prefix
   and by the name its code declares (`alpha__Thimble` and `Thimble`), for every class and trigger, so a name without
   the prefix can stand for a class of a package where Apex means another class or a class of Salesforce. Code of the
   org's own names a class of a package only with the prefix of its namespace, `alpha.Thimble` or `alpha__Thimble`,
   and code of a package names no class of the org's own. So the call refers to the class only where the code is of
   the namespace of the class, or the name the code writes starts with that prefix. The namespace of a class or a
   trigger is the prefix of its name in the snapshot.
5. **No issue is written.** The Dependency API reports the pair where the calling class was saved while the call
   compiled, and the cross-check compares it. That the code does not compile is not said: the compiler of Salesforce
   says so when the class is saved.
6. **An enum keeps its methods of Salesforce**, `values()` and `valueOf(name)`, as before.

## Consequences

- Each such pair is found, from the member that makes the call to the class. That is what the tests show with
  classes written for them. It is not verified on the large org yet: a snapshot of it with this change will show it.
- The Apex of the eight public codebases of `fixtures/corpora.toml` gives no reference of this kind: their code
  compiles. No test of the fixture project moves.
- Where a class of the snapshot has the name of a namespace of Salesforce, such as `Label`, code that writes
  `Label.get(...)` calls the class, which hides the namespace, as record
  [0136](0136-apex-names-labels-pages-and-what-it-cannot-read.md) reads `Label.Name` there. Before, the call gave
  nothing.
- A static method that a class has from a class whose code is not read is not found (record 0089, point 8): a call of
  it by the name of the class that extends it now refers to that class, where before it gave nothing. It does not
  refer to the class whose code is not read.
- Not done: the resolver still knows a class of a package by the name its code declares for code of any namespace,
  and a call of a method the class declares, a type and a `new` take it so, as before. Only the reference of this
  record is held to what the code can name.
