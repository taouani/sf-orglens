# 0143. A call of a method a class does not declare refers to the class

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)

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
3. **A call of its own class gives nothing**: the reference would be from a member to the class it is of.
4. **No issue is written.** The Dependency API reports the pair where the calling class was saved while the call
   compiled, and the cross-check compares it. That the code does not compile is not said: the compiler of Salesforce
   says so when the class is saved.
5. **An enum keeps its methods of Salesforce**, `values()` and `valueOf(name)`, as before.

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
  it by the name of the class that extends it now refers to that class, where before it gave nothing.
