# 0098. An impact answer takes a class beside its members, and goes on from the member only

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds part A of work package 7 of the Phase 3 plan, with the choices the author made in it, which
  the maintainer can strike)

## Context

Each member of an Apex class is a component below its class since record
[0084](0084-the-members-of-a-class-are-components.md): a method, a constructor, a property, a variable, an initialiser
and an inner class, whose members are below it. A reference of code starts at the member where it stands. The walk of
an impact answer follows a component that is found from itself only (record [0044](0044-an-impact-answer.md)), and a
flow is the one exception, since a flow runs its elements (record
[0066](0066-an-answer-takes-a-flow-with-its-elements.md)). Record 0044 said that whether a found component should be
followed from what contains it would be looked at again when the methods of Apex became components.

So an answer about a field held the methods that read it, and not their classes. On the fixture project, the answer
about `Invoice__c.Amount__c` held `ApexClass:invoiceservice#method:createdraft(account,decimal)` and not
`ApexClass:invoiceservice`. And a method was found only by its key: `orglens impact InvoiceService.markPaid` found
nothing.

Work package 7 of the [Phase 3 plan](../plans/phase-3.md) asks for two things here. First: a member that is found
brings its class, a result of the same depth with the reference of that member, unless the class was found nearer.
The walk goes on from the member only: a method runs alone, unlike the elements of a flow. The initialisers of a class
are walked from its constructors, and a constructor from what calls it (`new`). For `--outgoing`, a class that is found
is walked from all its members. A trigger is walked from its body. Second: `InvoiceService.recalculate` finds the
method, and the answer starts from all its overloads. `InvoiceService` finds the class. A name with a signature finds
one overload. A name that fits a method and a field is the error `COMPONENT_AMBIGUOUS`, with a hint. So is a name that
fits a class and a Lightning web component: the hint names both with their types (`ApexClass:InvoiceList`).

## Decision

**A member runs alone. Where the walk finds a member, it finds its class beside it, and goes on from the member only.
A method is named after its class, and a name without parameters means all its overloads.**

That is what the plan asks. The statements below are choices of the author of this record. The maintainer can strike
any of them.

What refers to a component:

1. **A member that is found brings every class around it**: its class, and for a member of an inner class the inner
   class and the class around that. A class that a trigger declares brings the trigger. Each is a result of the same
   depth, with the confidence and the reference of the member, and the walk does not go on from it: what uses the class
   as a type, extends it or calls another method of it does not run the member. An inner class is a member of its class
   too, so an inner class that a reference of its own finds brings the class around it.
2. **A class is shown with the reference of one of its members**: the one that makes the chain most certain, and among
   those the member whose key comes first, as record 0066 has it for a flow. Its `from` is that member, which is a
   result of its own.
3. **A class that is reached already keeps its way.** One that an earlier level found keeps it, and one that a
   reference of its own finds at the same level keeps that reference and is walked from as any result, also where the
   way through a member would be more certain. That differs from a flow, which takes the more certain way of its
   element: a flow runs its element, so the way of the element is a way to the flow, while what refers to a class goes
   on from the class's own reference only, and the confidence of that chain must be the class's own.
4. **An initialiser that is found brings the constructors of its class**: each is a result of the same depth, with the
   reference of the initialiser, and the walk goes on from them, to what calls them. A static initialiser and an
   instance initialiser are walked in the same way. Where the class declares no constructor, a `new` of it calls the
   class (record [0089](0089-the-resolver-of-apex-reads-calls.md)): the class takes the reference of the initialiser,
   in the place of the member that would bring it, and the walk goes on from the class, to everything that refers to
   it.
5. **A trigger is walked from its body**, which is the trigger itself: nothing changes for it, but that a member of a
   class it declares brings it.

What a component refers to (`--outgoing`):

6. **A class that is found brings all its members**, at any depth below it. The walk goes on from what they refer to,
   with the depth and the confidence of the class. They are no results, and are listed in `through`, as the elements
   of a flow are. The nearer end of a reference found that way is a member of a result, and the chain goes on at the
   class. A member that is found is walked from alone, and does not bring its class: the member refers to what it
   names, and its class plays no part.

Naming:

7. **A member is named after its class**, alone or after `ApexClass:`, in any case: `InvoiceService.recalculate`, and
   `InvoiceBatch.Result.add` for a method of an inner class. A trigger is named in the same way for the members of a
   class it declares, after `ApexTrigger:` or alone. The last part names a method, a property, a variable or an inner
   class of that name, and a constructor where it is the name of the class: `InvoiceService.InvoiceService`. A name
   with parameters, such as `InvoiceService.recalculate(Id)`, names a method or a constructor with those types. They are
   compared as the key writes them, folded, without white space, without `System.` and with `T[]` as `list<t>`, and as
   the name of the member writes them, so that an inner type can be written without its class, as the source and the
   answer write it.
8. **A method or a constructor named without parameters is all of its name**: the answer is about the first by its key
   and about the others, and the walk starts from all of them, so that a call from one to another is no result. The
   JSON names the others in the new field `overloads`, which is empty for any other name, and the text says it in the
   line below the first one. Several components named together are counted in `parts` and `startTypes` as one start.
9. **A name that fits several components and no object is the error `COMPONENT_AMBIGUOUS`**, as before, now also where
   the components are members. Apex holds two of a name where a method and a variable or an inner class and a variable
   share it, which it allows: `private Result result` in `InvoiceBatch` of the fixture project. The hint names each
   component by its type and its name as the source spells it, `ApexClass:InvoiceList` and
   `LightningComponentBundle:invoiceList`, where that names it alone, and by its key where that would fit more than one,
   as both components of `InvoiceBatch.Result` do. That changes the hint for every name, which said "Name the one you
   mean by its key, such as …". The message still lists the keys.
10. **The text says what a reader would otherwise have to work out**: below the count of the results, "A class is listed
    with the reference of one of its members, which is listed after it. What refers to the class itself is not
    followed: a member runs alone.", for a constructor found through an initialiser a line of its own, and for
    `--outgoing` "A class refers to what its members refer to: REFERRED TO BY can name a member of a listed class, which
    is not listed itself." The help of `impact` says it in one sentence.

## Consequences

- This changes three rules of record 0044, for Apex: a class is found beside a member that is found, which it contains
  (point 1); with `--outgoing` a class that is found is followed from what it contains (point 6); and the reference of
  a class found through a member, or of a constructor found through an initialiser, starts at that member, not at the
  result. Record 0044 says so in its header. What refers to a component is still never followed from what contains it:
  a class that a member brings is a result and not a start of the walk.
- This changes the contract of the command `impact`: an answer holds more results, the JSON has the field `overloads`,
  and the hint of `COMPONENT_AMBIGUOUS` is another. The schema of the output, `docs/cli.md` and a changeset say so.
  Nothing of the contract is fixed before the first version without a pre-release part (record
  [0053](0053-a-pre-release-is-published-on-npm.md)).
- On the fixture project, no result of an answer was removed, and one moved: in the answer about
  `Invoice_Line__c.Quantity__c` the trigger `InvoiceLineTrigger` is at depth 1, beside the method of the class it
  declares that reads the field, where it was at depth 2 by its own call of that method. Every other result is as it
  was, and the answers gained the classes of their members: the answer about `Invoice__c.Amount__c` has 89 results in
  place of 71, about `Invoice_Line__c.Quantity__c` 47 in place of 34, about `Account.Tier__c` 37 in place of 27, about
  `Invoice__c` 168 in place of 140, about `Account.Credit_Limit__c` 25 in place of 20, about `Account.Risk_Score__c` 13
  in place of 9 and about `Invoice__c.Legacy_Code__c` 9 in place of 7. The test that works out every answer from the
  answer key follows the same rules, and gives 1,780 results for its 347 questions, 1,358 before. It also showed that
  the key-derived walk went on from a class it had found beside a member, which the engine does not do, and was
  corrected.
- Tests on graphs written for each rule hold the rest: a class, an inner class and a trigger found beside a member; a
  class not walked from, and the variable of another class that names it not found; a class found by its own
  reference, at the same level and before, which keeps its way; the constructors of an initialiser, and the class of an
  initialiser where it declares none; a class walked from all its members for `--outgoing`; several starts; and every
  form of a name, with the two errors and their hints.
- The fixture project has no initialiser, so point 4 rests on those tests alone.
- Not done: a static initialiser also runs before the first use of a static member of its class, and the walk does not
  follow that: it goes on from the constructors, as the plan says. A class that a member brought at an earlier level is
  not walked from when an initialiser of it is found later, at a level where the class would take the place of its
  constructors. Both would need the walk to follow a class from more than its constructors, and neither is in the
  fixture project or measured on the public codebases.
- A class is found through any one of its members, so a class with many members is in many answers. That is the file a
  change touches: a deploy of the class carries every member.
- Not verified: no answer about a real org was asked. The answers are held against the answer key of the fixture
  project.
