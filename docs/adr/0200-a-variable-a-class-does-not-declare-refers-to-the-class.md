# 0200. A variable a class does not declare refers to the class

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md), its decision: a variable or
  a property that code names by the name of a class that does not declare it refers to the class, as a method does

## Context

Work package 5 of the correctness gate (`docs/plans/correctness-gate.md`) holds the analysis against the org of the
maintainer, a large org that no test can hold. Its latest snapshot left an error `REFERENCE_MISSED` from one Apex class
of the org's own to another. A script of the maintainer printed the lines of the first class that name the second: a
test class sets static variables by the name of the class, `Hatch.hinges = true;` (the names here are made up),
and the class declares none of them. The test does not compile with the class as the org holds it now: the variables
were removed after the test was last saved, and Salesforce keeps the pair it recorded then.

Record [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md) reads such a call of a method:
a call by the name of a class of the snapshot of a method the class does not declare refers to the class. Record
[0136](0136-apex-names-labels-pages-and-what-it-cannot-read.md) reads a variable that code names by a class whose code
is not read: the code reads or writes the class. A variable that a class of the snapshot does not declare gave nothing,
so an answer about the class did not hold the test, which is a dependency missed: the rule of work package 5 says such a
fault is corrected in the gate.

## Decision

**A variable or a property that code names by the name of a class of the snapshot that declares none of that name, nor
any class of the snapshot it extends, reads or writes the class, `confirmed`, as one of a class whose code is not read
does.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only by the name of the class**, `Hatch.hinges`, also of an inner class, `Hatch.Latch.creaks`, and of a class that
   extends it, `Wicket.hinges`, which names `Wicket`. A name of a value of the class, `h.hinges`, gives nothing, as a
   call on a value does in record 0143: the value can be of a class that extends the class, as the resolver does not
   follow it.
2. **What the code does** decides `reads` and `writes`, as for any variable: an assignment writes the class, `++` reads
   and writes it, and any other use reads it. The reference stands at the name of the variable, with the `via` that
   the code gives a variable there, and names no variable: the variable is no component of the snapshot.
3. **Not the class's own code, and only where the code can name the class so**, as record 0143 says in its points 3
   and 4: code of a class or of a class inside it gives nothing for the class, code of the org's own names a class of a
   package only with the prefix of its namespace, and code of a package names no class of the org's own. Code of a
   class that names an inner class of it refers to the inner class, as a call does.
4. **No issue is written**, as for a call (record 0143, point 5). The Dependency API reports the pair where the code was
   saved while it compiled, and the cross-check compares it.

## Consequences

- Each such pair is found, from the member that names the variable to the class. That is what the tests show with
  classes written for them. It is not verified on the org of work package 5 yet: its next snapshot will show it.
- The Apex of the public codebases gives no reference of this kind: their code compiles, and no count of them moves.
  The fixture project, key v5 and the history of the project do not move either.
- The verdicts of `--change delete` of the class follow the line of the rules for a variable of a class whose code is not
  read, as record 0136 has them.
- Not done: a variable named on a value of the class, which record
  [0152](0152-a-call-of-a-member-a-class-does-not-declare-is-kept-unresolved.md) keeps for a method as an `unresolved`
  reference.
