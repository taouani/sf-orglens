# 0102. An Apex action of a flow calls its invocable method, and its parameters are invocable variables

- Status: Accepted
- Date: 2026-12-01
- Decisions: none (builds work package 8 of the Phase 3 plan, with the choices the author made in it, which the
  maintainer can strike)
- Changed by: [0202](0202-a-class-an-apex-action-names-by-its-id-is-found-by-the-id.md), in its decision, as a choice of its author: an action can name its class by the first 15 characters of the id the org lists it with, and `NotFound`

## Context

Work package 8 of the [Phase 3 plan](../plans/phase-3.md) says: "An action of a flow calls the invocable method of
its class, and its parameters are the invocable variables of the class of the request: a flow that sets a parameter
writes that variable, and one that reads an output reads it. A flow then gives the Apex behind it to an answer, and
an answer about the Apex names the flows." and "The output of an Apex action has a known object where the invocable
variable has one. The path from it is followed, which Phase 2 could not." The part of that work package that answers
Q6 was built first, in record [0082](0082-what-phase-2-left-open-about-flows-comes-first.md).

Since Phase 2 an Apex action refers to its class (record [0061](0061-the-elements-of-a-flow.md)), and the names of its
parameters are not read. What an action gives back is of no known object: a name after a result of it is not
followed, with the warning `PATH_NOT_FOLLOWED`. Since work package 3 of Phase 3 a member of a class is a component
(record [0084](0084-the-members-of-a-class-are-components.md)), with the annotations of its declaration.

Salesforce runs the one method of the class of an Apex action that is `@InvocableMethod`. It takes a list and gives
a list back. Where the elements of the list it takes are of a class, the variables of that class that are
`@InvocableVariable` are the input parameters of the action. Where the elements of the list it gives back are of a
class, the invocable variables of that class are the output parameters. A flow names a parameter by the name of the
variable: in `inputParameters` and `outputParameters` of the action, and, where the action stores its results
itself (`storeOutputAutomatically`), as `Action.variable` in any value or formula. The answer key of the fixture
project has three entries of this work package since version 3: the two invocable methods of the two Apex actions
of its flows, and the one variable a flow sets.

## Decision

**An Apex action of a flow calls the invocable method of its class beside the class, a parameter of it writes or
reads the invocable variable of the class of the requests or of the results, and a name after a result is followed
from the object of the record the result holds.**

That is what the plan says. The statements below are choices of the author of this record. The maintainer can strike
any of them.

1. **The call stands where the class is named**, `actionName`, as a second reference beside the one to the class,
   with the same kind, `calls`, the same way, `action`, and the tier `confirmed`. It is made only for an action of
   the type `apex`, and only where the snapshot holds the class and the class declares exactly one invocable method.
   A class with none, or with two, which does not compile, keeps the reference to the class alone. A plug-in of the
   older kind (`apexPluginCalls`) runs no invocable method and calls none. An action of a class of a managed package,
   which the snapshot does not hold, refers to the class as before.
2. **A parameter is the invocable variable of its name**, in any case, with the way `parameter`, a new way, at the
   name in `inputParameters` (`writes`) or `outputParameters` (`reads`), `confirmed`. The class of the requests is the
   type of the elements of the list the invocable method takes, `T` of `List<T>`, and that of the results the type of
   the elements of the list it gives back, found as the code of the class names a type
   (`ApexTypes` of `extraction/apex.ts`): an inner class of it, or another class of the snapshot. A property marked
   `@InvocableVariable` counts as a variable too. Salesforce does not allow one, as far as the author remembers its
   documentation [unverified], so such a class does not compile, and nothing is lost by it. A parameter of a method that takes a list of something that is no class
   of the snapshot, such as `List<Id>` or a list of records, is no component and gives no reference, nor does a name
   that is no invocable variable of the class.
3. **A result after the name of the action is read**, where the action stores its results itself, at the name of the
   result, with the way of the value, such as `path` or `formula`. The names after it are a path from an object where
   the type of the variable is an object, such as `Invoice__c`, by the model of objects, and where it is `SObject`, from
   the object the action maps the generic type of the result to: the value of `dataTypeMappings` whose `typeName` is
   `U__` and the name of the result. A generic type of a request is `T__` and its name, which record 0082 reads. The
   prefix `U__` for a result follows the form of `T__` and was seen in no file of the fixture project or of the public
   codebases [unverified]. A record element whose record is a result (`inputReference` `Action.variable`, with
   relationships after it at most) reads the result, refers to the object at the end with what it does to its
   records, and the fields of the element are fields of that object, as for any other record of a flow. A flow that
   assigns a value to a result itself reads it, as it does any name of it: whether Flow Builder allows that was not
   checked.
4. **What stays as before.** Where the class, the method, the result or its object is not known, a name after the
   result is not followed, with the same warning, which now names the result where it is known and the action
   otherwise. A result whose type is a list, a map, an array, a text or another class of the snapshot leads to no
   object: the names after it are not followed. A result whose type is a class of the snapshot holds fields of that
   class, which a flow can name, and they are not read. The result of an action of another type, and of a subflow, is
   of no known object, as before. A variable that the class of the requests or of the results inherits from a class
   above it is not found: whether Salesforce takes it as a parameter was not checked.
5. **The analysis of Apex knows the actions.** The reader of flows reads the names of the parameters and results from
   the file alone, as record 0061 asks, and hands them over with the name of the class. The analysis, which reads
   every class before it resolves the names of a flow, resolves them against the invocable methods and variables of
   the classes of the snapshot (`extraction/invocable.ts`). A snapshot analysed without the reader of Apex reads its
   flows as before: the class, and no method and no variable.

## Consequences

- The three entries of the key of this work package are found, and nothing else changes in the references of the
  flows of the fixture project: a test holds every reference of its flows, with the analysis of Apex, against the key.
  The analysis of the fixture project holds 883 references, 3 more.
- An answer about the invocable method `InvoicePaidAction.markPaid` or about what it calls holds the element of the
  flow `Invoice_Review_Screen` that runs it, and the flow beside it (record
  [0066](0066-an-answer-takes-a-flow-with-its-elements.md)): the golden answers about `InvoiceService`, `Invoice__c` and
  `Invoice__c.Paid_Date__c` hold the element, and two of them the flow. The test that holds each answer of the
  fixture against the key takes the entries of Phase 3 of the files of flows, and holds 20 more results.
- On the flows of Nebula Logger, which hold ten Apex actions of three classes, each action calls the invocable
  method of its class, and 42 parameters write a variable of the class of the requests. One action takes a list of
  platform events, of which no parameter is a variable. That was seen, not checked by hand: the check by hand of the
  public codebases with Apex is work package 9.
- The Dependency API reports a flow and the class of its action. It names no method and no variable, and the
  cross-check of record [0100](0100-the-cross-check-compares-apex-components-and-pages.md) compares a member as its
  class, which the flow refers to already: on the fixture project it compares as before. Where the requests or the
  results of an action are of a class of their own, and not an inner class of the class of the action, the flow now
  also refers to that class. Whether the API reports that pair was not seen. Where it does not, the cross-check lists
  the pair among the references the analysis has without a row, which is no error.
- Record 0061 says that what an action gives back is not read: for an Apex action, this record changes that.
- Not verified: an org, and an action with results that a flow stores itself, which neither the fixture project nor
  the public codebases hold. The written tests hold the forms of this record.
