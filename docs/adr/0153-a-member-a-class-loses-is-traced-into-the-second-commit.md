# 0153. A member a class loses is traced into the second commit

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (the second part of the second point of work package 1 of the plan of the correctness gate, with the
  choices the author made in it, which the maintainer can strike)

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
where a reference names a member of the class of the same kind and name, or where the second commit changes the result
and the member is a method or a constructor. It is `unknown` where whether it still names the member cannot be told.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **Still.** A reference of the result or of what it holds, in the snapshot of the second commit, calls the member
   still where it is one of two kinds. The first is a reference to the class with `attrs.method` of the name of the
   method (record [0143](0143-a-call-of-a-method-a-class-does-not-declare-refers-to-the-class.md)). The second is a call
   that the class does not declare (record 0152) with as many arguments as the member has parameters, of the name of
   the method, or without a method for a constructor. Its `attrs.class` must be the class, a class inside it, or a class
   of the snapshot that extends it at any depth. Then the verdict is the one of the delete, as the rules give it: a
   class that calls a method that is gone does not compile, and Salesforce does not save a change that leaves one.
2. **By name.** A reference that points at a member of the class of the same kind and name is a member that takes the
   place of the removed one. The kind counts a variable and a property as one. Such a member is a method of the name
   with other parameters, a constructor with other parameters, or a property in the place of a variable. The verdict
   is `reached`, with the reason "The second commit names a member of the same name in the place of what the change
   takes away." This is so also where the second commit leaves the result as it was: its code then compiles against
   the new member.
3. **No more.** A result that the second commit changes, which is neither of the above, no longer calls a removed
   method or constructor. Its verdict is `reached`, with the reason that record 0123 gives a field: "The second commit
   changes it so that it no longer names what the change takes away." Code that reads a variable or a property that a
   class does not declare leaves no reference (record 0152, Consequences). So for a removed variable or property, the
   text is read: a result that the second commit changes is `reached` where no file of the result and of what it holds
   in the second snapshot holds the name as a word, in any case, as Apex reads a name. A comment counts: it can only
   make the verdict `unknown`.
4. **Cannot tell.** Two cases give `unknown`, with the reason "Whether the second commit still names what the change
   takes away cannot be told."
   - The first is a call as in point 1 on a class that extends or implements, at any depth, a class or an interface
     the snapshot does not hold, other than `Exception`. Such a class can have the method from what it extends.
   - The second is a result that the second commit changes, for a removed variable or property, where a file of it
     still holds the name as a word, as a local of the name does. A read that remains cannot be told from none.
5. **The resolver keeps the call that point 4 needs.** Point 2 of record 0152 gave nothing for a call on a class that
   extends or implements what the snapshot does not hold. Now such a call is kept as the other calls of that record
   are, with `attrs.outside: true`. A method that every value or every exception has, and one of an enum, still give
   nothing: Salesforce gives them. This changes point 2 of record 0152. Without it, the verdict could not tell such a
   call from none, and would take the result to call the member no more.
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
   the class still calls the old one. It gives `graceDays()` of `InvoiceEvents` a parameter, and its caller an
   argument. It turns the constant `STATUS_PAID` of `InvoiceConstants` into a property of the same name. A changed
   component of the key lists under `removed` the parts that the commit takes away. A verdict of such a part reads the
   second commit, and `alone` holds the verdict of the change asked about alone, where it differs. The key has no
   `unknown`, so the commit holds no case of point 4. The tests of `changes-judged.test.ts` hold every point on code
   written for the purpose.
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
- A call on a class that extends what the snapshot does not hold is now kept with `attrs.outside`. Code that compiles
  gives none. The counts of `unresolved` of the coverage of a codebase can grow where its code calls a method that a
  class has only from a class of a package or of Salesforce.
- Not done: a whole class that the second commit removes is still judged by the rules for every changed caller (record
  0123, "What is not done"), since a call of a class the snapshot does not hold leaves nothing. A component renamed in
  the second commit is still removed under its old name. A trigger, which has no member a call can name, is traced only
  for its variables and properties, which nothing outside it reads.
- Not verified: the verdict `refused` of a class that still calls a method that is gone, on the test org (point 10).
