# 0156. A call on a value reaches fewer methods of the snapshot

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (issue 125, which work package 2 of the plan of the correctness gate corrects, with the choices the
  author made in it, which the maintainer can strike)

## Context

Rule 4 of record [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md) lets a method of the snapshot say
nothing of a parameter of the type `String` where every call of it reads the text again. One of its conditions is that
no code of the snapshot calls a method of its name and number of arguments on a value whose class is not known there,
such as a type of Salesforce, which could be a call of it.

Issue 125 showed what that costs. Almost every callout calls `new Http().send(request)`, which is such a call of `send`
with one argument. Since record [0097](0097-callouts-and-named-credentials.md), a method of the snapshot named `send`
that takes the address of a request kept its warning that the address is not known, also where it was `private static`,
while the same method under another name said nothing and its calls named the credential. The same held for any method
that has the name and the number of arguments of a method of a type of Salesforce, and for a query or any other text.

## Decision

1. **A call on a value runs no static method.** A call whose target is a value of no class known here, such as a local,
   a parameter or a variable of a class, or what a call or a `new` gives, can only run a method of an object.
   Such a call no longer keeps a static method of its name from saying nothing of a parameter. A call whose target is a
   name that is no value, such as `Hatch.named(...)` where the snapshot holds no class `Hatch`, still counts for every
   method of its name, static or not, as before.
2. **A value of a type of Salesforce or of a package can be of a class of the snapshot only where a class of the
   snapshot extends or implements a type of its name.** Each class and interface of the snapshot names the types it
   extends and implements. A call on a value of a type that none of them names, such as `Http`, `HttpRequest` or
   `Messaging.SingleEmailMessage`, runs no method of the snapshot and no longer counts. A call on a value of a type one
   of them names, such as `Comparable`, `Database.Batchable` or an interface of a package, counts as in point 1. The
   resolver reads a name it does not find as a class as such a type, also where it is the name of a class of the
   snapshot that it does not find where the name stands, as an inner class of a class that the class extends, or a
   class behind the prefix of the namespace of the project (`ns.Name`). A call on a value of a type of the name of a
   class of the snapshot, also of an inner one, counts too. A name is compared whole and by its last word, so
   `System.Comparable` and `Comparable` are one.
3. **A private method is reached only from its own class.** A call of no class known here, on a value or on a name,
   counts for a private method, also one without a modifier of access, only where it is made in code of the class that
   declares the method, of a class around it or of a class inside it: in code of the same outermost class. A private
   method that is `@TestVisible` counts as one that any code can call: Salesforce lets a test call it from another
   class, and the resolver does not ask whether the code is a test. A method of an interface counts as public. A
   protected method counts as one that any code can call, which is more than Apex lets.
4. **What stays.** A value whose type is not known at all is read as record 0091 reads it. The rest of rule 4 of record
   0091 stays as it is: the method must not be one that code outside the snapshot can call, code of the snapshot must
   call it, and it must not call itself.

## Consequences

- The method of issue 125, a `private static` method `send` that gives a request the address it is handed, says nothing
  of the address now, as the same method under another name does, and each call names the credential
  (`extraction-credentials.test.ts`). `extraction-apex-resolver.test.ts` holds each point: a static method, a private
  method called from another class and a method that has the name of a method of `HttpRequest` say nothing; a private
  method called on such a value from a class inside its own, and a static one called on a name of no class known here,
  keep their warnings. Another test holds point 2 by its names: a value of the inner class of a class that the class of
  the call extends, one of a class behind a prefix, one of `Comparable` where a class implements `System.Comparable` and
  one of `System.Queueable` where a class implements `Queueable` keep the warnings of the methods of their names, and
  one of `System.Callable`, which no class implements, does not. A third holds that a private method that is
  `@TestVisible` keeps its warning where a test calls a method of its name on a value of no class known here, and one
  that is not loses it.
- The comparison of point 2 asks whether a class of the snapshot extends or implements the type, not which class. The
  test of record 0091 holds what that costs: an instance method keeps its warning where a call on a value of an
  interface that another class of the snapshot implements has its name, though its own class does not implement it and
  the call can never run it. The warning is one too many, never one too few.
- The fixture project holds the case: the class `InvoiceGatewayClient` asks the status page of a gateway through a
  `private static` method `send` that gives a request the address it is handed. Key v5 holds the call of it, says that
  `new Http().send(request)` in it calls no method of the snapshot, and holds no warning of the address, which the
  resolver gave before. The address begins with `https:`, not with `callout:`, so that the class names no named
  credential: a commit of the history over the project deletes the named credential of the project, and key v5 says of
  each commit of version 4 what version 4 says. The class adds 3 components and 1 reference to the analysis of the
  project, and 1 component to what the org lists in the tests that read it.
- On the eight public codebases nothing changes: a script compared every reference and every issue of them, 286,618
  lines in all, before and after the change, and they are the same. Issue 125 expected their counts to move; none of
  the codebases holds a method that the change reads differently. Whether a large org holds one was not checked.
- The comparison of point 2 is by name. A class of the snapshot that extends a class the snapshot does not hold, such as
  a class of a package or one a repository lacks, can be a value of a type that class extends or implements in turn,
  which no file of the snapshot names. A public method of such a class is one that code outside the snapshot can call
  anyway (rule 4 of record 0091), and a private one cannot be reached through it. Only a protected method that
  overrides one of such a class can be reached by a call on such a value that this record no longer counts: the method
  then says nothing of a parameter where it should warn.
- A method that calls itself with the text, as in `retry(url, n - 1)`, still gives two warnings for one request, one at
  the call in itself and one where it uses the text, as rule 5 of record 0091 says. Issue 125 names it as related. This
  record does not change it.
