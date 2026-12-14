# 0152. A call of a member a class does not declare is kept unresolved

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (the first part of the second point of work package 1 of the plan of the correctness gate, with the
  choices the author made in it, which the maintainer can strike)
- Changed by: [0153](0153-a-member-a-class-loses-is-traced-into-the-second-commit.md), in point 2, as a choice of its
  author: a call on a class that extends or implements what the snapshot does not hold is kept, with `attrs.outside`
  where that can give the class the method, and a `new` or a `super(...)` with more arguments than a class that declares
  no constructor takes is kept too
- Changed by: [0200](0200-a-variable-a-class-does-not-declare-refers-to-the-class.md), in its Consequences, as a choice of its author: a variable or a property that code names by the name of a class of the snapshot that declares none of that name, nor a class it extends, reads or writes the class, where the code can name the class so and is not of it

## Context

Record [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md) made a call by the name of a
class of the snapshot of a method the class does not declare with that name and number of arguments a reference to the
class, with `attrs.method`, where code outside the class makes it. Such code no longer compiles: the class changed after
it was saved. A call on a value of the class, and the class's own call, still gave nothing (its points 1 and 3), and so
did a call with nothing in front and a `new` that no constructor of the class fits.
Between two commits, a removed component is judged on its delete (record
[0123](0123-the-verdicts-of-the-changes-between-two-commits.md)). A result that the second commit changes is taken to
name the removed component still, unless it is a field or an object, since a call of a method the snapshot does not hold
leaves no reference that would show whether it still names it. On the history of nebula-logger this gave 40 verdicts
`refused` where the second commit no longer names the removed member
([public-history.md](../research/phase-4/public-history.md)).

The second point of work package 1 of the [plan of the correctness gate](../plans/correctness-gate.md) traces a removed
member into the second commit. Its first part is the one of this record: "The resolver also keeps such a call made on a
value of a class of the snapshot, which record 0143 leaves out, as an `unresolved` reference that names the class, the
method and the number of its arguments." The verdict that reads it is the second part, with a record of its own.

## Decision

**A call of a method that a class of the snapshot does not declare with that name and number of arguments, of which
record 0143 makes no reference to the class, is an `unresolved` reference `calls`, `probable`, of the type of the class,
at the name of the method, with `attrs.class` (the key of the class), `attrs.method` (the method as written) and
`attrs.arguments` (their number). So is a `new` of a class that declares constructors and none with that number of
arguments, and a `this(...)` or `super(...)` that no constructor of the class it calls fits, without `attrs.method`.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Which calls.** A call by the name of the class from its own code or from a class inside it, which record 0143
   leaves out; a call on a value of a class or an interface of the snapshot, of the class the code declares the value
   as, also `this.name()` and `super.name()`; and a call with nothing in front that neither the class of the code nor a
   class around it declares, of which `attrs.class` is the class of the code, or the trigger in the code of a trigger.
   A call by the name of a class that the code cannot name so (record 0143, point 4) gives nothing, as before.
   `attrs.class` is the class where Apex starts to look for the method, not one that declared it: a method removed from
   a class can leave a call that names a class extending it, or a class inside it.
2. **Nothing of Salesforce can run for it.** A method that every value has (`clone`, `equals`, `hashCode`,
   `toString`), one that every exception has, called on an exception (`getMessage` and the other methods of
   `Exception` and `DmlException`), a method of an enum, and a call on a class that extends or implements, at any
   depth, a class or an interface the snapshot does not hold, but `Exception`, give nothing: the class can have the
   method from Salesforce, as a class that implements `Schedulable` or extends a class whose code is not read.
3. **`probable`, without a key.** The resolver does not know every method Salesforce gives a value: the two calls of
   `clone()` of NPSP were such calls before `clone` joined the list of point 2. A reference with the class as its target
   would put the class in an answer about it through a call that may not be of it, and the class's own code would refer
   to the class it is part of (record 0143, point 3).
4. **A constructor.** A class does not have the constructors of the class it extends, so only the constructors it
   declares count, with those every exception has (record 0089). A `new` of a class that declares none calls the
   class, as before, whatever the number of arguments. `this(...)` and `super(...)` are held as a `new` is, at the word
   `this` or `super`, with the class whose constructor they call.
5. **Only the number of arguments.** A call that a method of that name and number of arguments fits is not this
   reference, even where the types of the arguments do not fit its parameters: the resolver chooses it as record 0089
   says.
6. **Of the namespace of the code.** A call on a value of a class of another namespace than the code, or a `new` of it,
   gives nothing. The resolver finds a class of a package by the name its code declares, and the first class of a name
   wins, so it can take a class of a package for one of the org's own and the other way round, which this record does
   not change: such a reference would name a class the code does not call.
7. **A type written with `System.`** is of Salesforce, and never a class of the snapshot. The resolver took the name
   after `System.` and found a class of the snapshot of that name where there was one, so that a call on a value of
   `System.Matcher` chose the methods of a class `Matcher` of the org, and would now be kept as a call that the class
   does not declare. This changes point 2 of record
   [0087](0087-the-resolver-of-apex-and-the-tier-of-a-name-nothing-checks.md) for such a type: it is kept by its name,
   as any type of Salesforce. So a variable declared as `System.HttpRequest` is the request of Salesforce where the
   snapshot holds a class `HttpRequest` too, and its address is read, which point 12 of record
   [0097](0097-callouts-and-named-credentials.md) left as a limit.
8. **In a comparison** such a reference is held by the key of the class, the method in small letters or `new`, and the
   number of arguments, as `ApexClass:pebble wobble/0` (`readReferences` of `store/contents.ts`), and not by the key a
   class of the name of the method would have.
9. **No issue is written**, as record 0143, point 5, says.

## Consequences

- No test of the fixture project moves: its code compiles, and calls no method of Salesforce that every value has on a
  class of the project. The test of the limit of record 0097 now finds the named credential of the address.
- The Apex of the eight public codebases of `fixtures/corpora.toml` gives no such reference. Before `clone` joined the
  list of point 2, NPSP gave two, both calls of `clone()` of Salesforce.
- An answer about what a component refers to lists such a call in `unresolved`, with the type of the class and the
  method as its name, and the coverage counts it among the `unresolved` references of `parser:apex`. No shape of the
  JSON changes.
- What gives nothing leaves no trace. Where Salesforce can run a method for the call (point 2), or the class is of
  another namespace (point 6), the analysis does not tell a call from none. The verdict between two commits must not
  take the lack of such a reference as a sign that a result no longer names a removed member of such a class.
- Not done: a variable or a property that a class does not declare, read or set by its name, gives nothing, as before.
  The verdict between two commits does not read these references yet: the second part of the point does.
- Not verified on a large org: code that compiles gives none, and code an org keeps that no longer compiles gives one
  for each such call. A snapshot of the large org of the maintainer's own choosing with this version will show how many.
