# 0200. A variable a class does not declare refers to the class

- Status: Accepted
- Date: 2026-12-14
- Decisions: none (a correction of work package 5 of the correctness gate, with the choices the author made in it,
  which the maintainer can strike)
- Changes: [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md), in points 1 and 4: a
  variable or a property that code names by the name of a class that does not declare it refers to the class, as a
  call does, and neither refers to the class where its name can be a variable of a class the snapshot does not show;
  [0152](0152-a-call-of-a-member-a-class-does-not-declare-is-kept-unresolved.md), in its Consequences, and
  [0153](0153-a-member-a-class-loses-is-traced-into-the-second-commit.md), in point 3: such a variable leaves a
  reference to the class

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
does, where nothing follows the name of the variable.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Only by the name of the class**, `Hatch.hinges`, also of an inner class, `Hatch.Latch.creaks`, and of a class that
   extends it, `Wicket.hinges`, which names `Wicket`. A name of a value of the class, `h.hinges`, gives nothing: the
   declaration of the value refers to the class already, and the type the resolver gives a value can be narrower than
   the one Apex checks, as after a cast.
2. **Only where no name and no call follows.** Apex reads `a.b.c` as a variable `a`, then as a class `a` with a variable
   `b`, and then as a namespace `a` with a class `b`. So where the class declares no variable `b` and a name or a call
   follows, the code can be of a namespace, as `kiln.Tinder.flare` of an org that holds a class `kiln` and a package of
   the namespace `kiln`, which compiles: `Hatch.hinges.size()` and `Hatch.Shut.flare = 1` give nothing. Where nothing
   follows, `Hatch.hinges = 1`, `Hatch.hinges += 2` or `Hatch.hinges[0]`, a namespace is no reading.
3. **Not where the name of the class can be a variable.** Apex reads a variable before a class, and the class of the
   code, a class around it or a class one of them extends can have a variable from a class the snapshot does not hold or
   whose code is not read. Where one of them extends such a class, but `Exception`, which gives a class no variable, a
   name of a class written alone, `hatch.hinges`, gives nothing. The same holds for a call of a method the class does
   not declare (record 0143): `hatch.swing()` gives nothing there either. A name with the prefix of a namespace, or of
   an inner class, is no variable.
4. **What the code does** decides `reads` and `writes`, as for any variable: an assignment writes the class, a compound
   assignment such as `+=` and `++` reads and writes it, and any other use reads it. The reference stands at the name
   of the variable, with the `via` that the code gives a variable there, and names no variable: the variable is no
   component of the snapshot.
5. **Not the class's own code, and only where the code can name the class so**, as record 0143 says in its points 3
   and 4: code of a class or of a class inside it gives nothing for the class, code of the org's own names a class of a
   package only with the prefix of its namespace, `kiln.Tinder` or `kiln__Tinder`, and code of a package names no
   class of the org's own. Code of a class that names an inner class of it refers to the inner class, as a call does. An
   org saves a class with the classes inside it, so such code is not code an org keeps after a change: it is code of a
   repository that does not compile, and the reference says what it names.
6. **No issue is written**, as for a call (record 0143, point 5). The Dependency API reports the pair where the code was
   saved while it compiled, and the cross-check compares it.

## Consequences

- Each such pair is found, from the member that names the variable to the class. That is what the tests show with
  classes written for them. It is not verified on the org of work package 5 yet: its next snapshot will show it.
- The Apex of the public codebases gives no reference of this kind, and point 3 takes none of their calls away: their
  code compiles, and no count of them moves. The fixture project, key v5 and the history of the project do not move
  either.
- A name after an enum that is none of its values reads the enum, and with a class of the name `Label`, which hides the
  namespace (record 0136), `Label.Name` reads that class where it declares no variable `Name`: both are code that no
  longer compiles, as above.
- The verdicts of `--change delete` of the class follow the line of the rules for a variable of a class whose code is
  not read, as record 0136 has them.
- Between two commits, a variable or a property that the second commit takes away from a class it keeps is judged by
  the text of a result as before (record 0153, point 3): the new reference to the class is not read there, so a changed
  result that still names the variable by the class is `unknown`, not judged by the rules.
- Not done: a variable named on a value of the class, and one that the class's own code names, which record
  [0152](0152-a-call-of-a-member-a-class-does-not-declare-is-kept-unresolved.md) keeps for a method as an `unresolved`
  reference; a name after a variable the class does not declare (point 2); and a name of a class written alone that
  can be a variable of a class the snapshot does not show, where the class declares the member, which is read as the
  member of the class, as before.
