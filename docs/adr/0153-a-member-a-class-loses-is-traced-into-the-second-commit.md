# 0153. A member a class loses is traced into the second commit

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (the second part of the second point of work package 1 of the plan of the correctness gate, with the
  choices the author made in it, which the maintainer can strike)
- Changed by: [0200](0200-a-variable-a-class-does-not-declare-refers-to-the-class.md), in point 3, as a choice of its author: a variable or a property that code names by the name of a class that declares none of that name leaves a reference to the class, which the verdict does not read: the text decides as before; and [0228](0228-page-layouts-are-read.md), in point 9: the key has one `unknown`, that of the profile that assigns the page layout a commit deletes

## Context

Between two commits, a removed component is judged on its delete (record
[0123](0123-the-verdicts-of-the-changes-between-two-commits.md)). A result that the second commit changes is taken to
name it still, unless it is a field or an object (point 2 of that record). On the history of nebula-logger this gave
40 verdicts `refused` where the second commit no longer names the removed member
([public-history.md](../research/phase-4/public-history.md)). There were three kinds: a member whose users the same
commit changes (32), a method whose parameters the commit changes (5), and a member variable that the commit turns into
a property of the same name (3).

The second point of work package 1 of the [plan of the correctness gate](../plans/correctness-gate.md) traces a removed
member into the second commit. Its first part, record
[0152](0152-a-call-of-a-member-a-class-does-not-declare-is-kept-unresolved.md), keeps a call that a class does not
declare as an `unresolved` reference that names the class, the method and the number of arguments. This record is the
second part: "The verdict between two commits reads both: a result of a removed member that names it no longer is
`reached`, one that still does keeps its verdict, and one whose call cannot be told apart is `unknown`. A method
re-declared with other parameters or a variable turned into a property is then found by its name in the second commit.
The history of the fixture gains a commit that removes a method and changes its callers, with its verdicts in key v5.
Accepted with pass mark (5) of Q7."

## Decision

**Between two commits, a result of the answer about a method, a constructor, a variable or a property that the second
commit takes away from a class or a trigger it keeps is judged by what the second commit does to the result and to what
it holds. It is judged by the rules where a reference of the second commit still calls the member. It is `reached`
where a reference names a member of the class of the same kind and name, or where the second commit changes a result
of Apex that no reference shows calling a method or a constructor. It is `unknown` where whether it still names the
member cannot be told.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Still.** A reference of the result or of what it holds, in the snapshot of the second commit, calls the member
   still where it is one of two kinds. The first is a reference to the class with `attrs.method` of the name of the
   method (record [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md)). The second is a call
   that the class does not declare (record 0152) with as many arguments as the member has parameters, of the name of
   the method, or without a method for a constructor. Its `attrs.class` must be the class, a class inside it, or a class
   of the snapshot that extends or implements it at any depth, as an abstract class that implements an interface
   without declaring its methods. Then the verdict is the one of the delete, as the rules give it: a class that calls a
   method that is gone does not compile, and Salesforce does not save a change that leaves one.
2. **By name.** A reference that points at a member of the class of the same kind and name is a member that takes the
   place of the removed one. The kind counts a variable and a property as one. Such a member is a method of the name
   with other parameters, a constructor with other parameters, or a property in the place of a variable. The verdict
   is `reached`, with the reason "The second commit names a member of the same name in the place of what the change
   takes away." This is so also where the second commit leaves the result as it was: its code then compiles against
   the new member.
3. **No more.** A result of Apex, a class or a trigger, that the second commit changes, which is neither of the above,
   shows no call of a removed method or constructor in the second commit: no reference of point 1 stands there. Its
   verdict is `reached`, with the reason that record 0123 gives a field: "The second commit changes it so that it no
   longer names what the change takes away." This rests on the resolver: a call of a method or a constructor that a
   class of the snapshot does not declare leaves a reference (record 0152, and point 5 below for a class that declares
   no constructor), unless the code calls it in a way the resolver does not read, such as on a value of no known class
   or by a text. A result of another type, such as an Aura component whose JavaScript names the method in a text, or a
   flow whose action names its class, leaves nothing of the kind where the method is gone, so a change of it shows
   nothing: it is judged by the rules, as one the second commit leaves as it was (point 6). Code that reads a variable
   or a property that a class does not declare leaves no reference either (record 0152, Consequences). So for a removed
   variable or property, the text is read: a result of Apex that the second commit changes is `reached` where no file of
   the result and of what it holds in the second snapshot holds the name as a word, in any case, as Apex reads a name. A
   comment counts: it can only make the verdict `unknown`.
4. **Cannot tell.** Two cases give `unknown`, with the reason "Whether the second commit still names what the change
   takes away cannot be told."
   - The first is a call as in point 1 on a class that can have the method from what the snapshot does not hold: a
     class that the class, or one it extends, extends, other than `Exception`, and for an abstract class or an
     interface also an interface that it, or what it extends or implements, implements or extends. A class that is not
     abstract declares, or has from a class it extends, every method of each interface it implements, so an interface
     gives it none.
   - The second is a result that the second commit changes, for a removed variable or property, where a file of it
     still holds the name as a word, as a local of the name does. A read that remains cannot be told from none.
5. **The resolver keeps the calls that points 3 and 4 need.** Point 2 of record 0152 gave nothing for a call on a class
   that extends or implements what the snapshot does not hold. Now such a call is kept as the other calls of that record
   are, and with `attrs.outside: true` where what the snapshot does not hold can give the class the method, as point 4
   says. A method that every value or every exception has, and one of an enum, still give nothing: Salesforce gives
   them. A `new` and a `super(...)` of a class that declares no constructor called the class, whatever its arguments. A
   class has no constructor from another, so one with more arguments than such a class takes, none, or two for an
   exception or a class that may be one through a class the snapshot does not hold, which has the constructors of every
   exception, is now kept as well, as record 0152 keeps a `new` that no declared constructor fits, and still calls the
   class. This changes point 2 of record 0152. Without it, the verdict could not tell such a call from none, and would
   take the result to call the member no more.
6. **A result the second commit leaves as it was**, which neither point 1 nor point 2 nor point 4 covers, is judged by
   the rules, as before. Its code names the member as in the first commit.
7. **Which results.** The second commit is read for the result and for every member, element or initialiser below it,
   as record 0123 reads it for a field. So a class is judged by what its members do. A result that the second commit
   removes as well stays `reached`, as before.
8. **Only the number of arguments.** A method of the same name in the second commit counts as the one a result calls
   where the resolver chose it, as record 0089 has it. The resolver chooses by the number and the types of the
   arguments, and takes a method whose number of parameters fits where the types do not tell. A method of the name
   with as many parameters as the call has arguments, and other types, is then taken as the one it calls.
9. **The key.** Key v5 is key v4 with one more commit of the history, `change-members`. The commit renames
   `markPaid(Id)` of `InvoiceService` to `settle(Id)`, and changes two of its callers to the new name, while the test of
   the class still calls the old one. It gives `graceDays()` of `InvoiceEvents` a parameter, and its caller an argument.
   It turns the constant `STATUS_PAID` of `InvoiceConstants` into a property of the same name. A changed component of
   the key lists under `removed` the parts that the commit takes away. A verdict of such a part reads the second commit,
   and `alone` holds the verdict of the change asked about alone, where it differs. The key has no `unknown`, so the
   commit holds no case of point 4. `fixture-key.test.ts` holds that the key shows a reason for each verdict with
   `alone`: the commit puts a member of the same kind and name in the place of the part, or changes the result and the
   part is a method or a constructor. The tests of `changes-judged.test.ts` hold every point on code written for the
   purpose.
10. **No validation.** The step "validate" of "Live org" sends the deletes and the change of type of the history, and
    no changed class: the data rules let the tool of the validations send nothing else. So the test org does not
    validate `change-members`. The verdict `refused` of the test class rests on how Salesforce compiles a class that
    depends on a class it saves, as the README of the fixtures says.

## Consequences

- `orglens impact --base --head` gives `reached` where a commit renames or re-declares a member together with what
  calls it, and `unknown` where the class can have the method from outside the snapshot. A gate of `--fail-on refused`
  no longer stops such a commit. A gate on `unknown` stops it where point 4 holds.
- The three kinds of public-history.md are covered: a changed user by point 3, a method with other parameters and a
  variable turned into a property by point 2. Pass mark (5) of Q7 is met: on the last 20 commits of nebula-logger,
  `pnpm run corpora:history` gives 5,539 verdicts `reached` and none `refused` or `unknown`, where the code before gave
  40 `refused` ([removed-members.md](../research/gate/removed-members.md)). Without the text that point 3 reads, 147
  were `unknown`.
- Key v5 holds 9 commits and 125 verdicts. Of the 6 of `change-members`, 5 read the second commit (`reached`, `alone`
  `refused`), and the test class is `refused` either way.
- A call on a class that extends or implements what the snapshot does not hold is now kept, with `attrs.outside` where
  that can give the class the method, and so is a `new` or a `super(...)` with arguments of a class that declares no
  constructor. Code that compiles gives none of the second, and of the first only where a class has the method from a
  class of a package or of Salesforce, or an abstract class from an interface of one: the counts of `unresolved` of the
  coverage of a codebase can grow there.
- Not done: a whole class that the second commit removes is still judged by the rules for every changed caller (record
  0123, "What is not done"), since a call of a class the snapshot does not hold leaves nothing. So is an inner class or
  an initialiser that a kept class loses: only methods, constructors, variables and properties are read for. A component
  renamed in the second commit is still removed under its old name. A trigger, which has no member a call can name, is
  traced only for its variables and properties, which nothing outside it reads. An override that a class loses, where a
  caller left as it was now runs the method of the class it extends, is `refused`, though Salesforce saves it: point 2
  reads only the class that loses the member. Whether a member of the same name can be called from the result, as one
  made `private`, is not read: point 2 takes it as the member the result calls. A result of another type than Apex that
  the second commit changes away from the member keeps the verdict of the rules (point 3).
- Not verified: the verdict `refused` of a class that still calls a method that is gone, on the test org (point 10).
