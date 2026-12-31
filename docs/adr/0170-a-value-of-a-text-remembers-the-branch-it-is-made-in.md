# 0170. A value of a text remembers the branch of a condition on a parameter it is made in

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (builds the first of the three ways of "the values of a text that go together" of work package 2 of
  the plan of the correctness gate, which the maintainer approved on 9 December 2026, with the choices the author made
  in building it, which the maintainer can strike)
- Changes: [0090](0090-the-resolver-of-apex-reads-names-in-texts.md), in rule 3: after a branch, a variable is any text
  it is after one of the ways, under the conditions of that way; and
  [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rules 1, 2 and 6: what a method gives back and
  what it does with a text it is handed are made under the conditions they stand under, a call reads them again only
  where the texts it gives let those conditions hold, and a use is kept once for each set of conditions
- Changed by: [0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md), in rules 2 to 4 and 6: a
  condition can also be that a variable holds one of some records of custom metadata, a call drops those on the
  variables of the method it calls and keeps those on the caller's, so that two texts it hands go together as one record
  holds them, and a variable declared before a loop drops those on the variables of the loop; and
  [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md), in rules 1 and 4: a condition can also be on a
  parameter of the type `Boolean`, `true`, `false`, `null` and a constant of one rule a way out at a call, and a call
  into a method of a group that calls each other rules out no way, also of a text; and
  [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md), in rule 5: a value of more than 16 texts
  keeps its conditions where it is of at most 16 forms and at most 1,024 texts of one form;
  [0230](0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md), in rule 4: a local variable that is
  declared with a value the code writes and never assigned again rules a way out at a call, an argument that can be
  `null` in one of the ways of a condition rules none out, and only an argument that is a parameter of the caller, not
  one whose text is that parameter, moves the conditions to it; and
  [0234](0234-a-call-says-of-a-query-what-the-method-does-not-say.md), in rule 4: a member that is reported reads a use
  of a method again only in the ways that its own calls take; and
  [0239](0239-the-keys-of-a-map-of-lists-are-texts-and-each-goes-with-its-list.md), in rule 5: the text also keeps that
  a parameter is one of the values that either way takes; and
  [0242](0242-null-leaves-a-list-its-other-items-and-a-text-its-other-parts.md), in rules 1 and 4: a comparison with
  `null` is a condition too, and so are `String.isEmpty` and `String.isBlank`, and a call that gives `null` takes the way
  for it; and [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md), in rules 1, 3 and 5: a
  condition can be on what a record of custom metadata holds, a text is left out wherever the code cannot make it, and
  the texts that are kept of a value that is cut keep their conditions

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) names a limit of the resolver of Apex
that a large org of the maintainer's own choosing showed: "Where the resolver of Apex builds a text from parts that each
have several values, it takes the values of each part on their own and combines them freely, also in ways the code
never does". The plan names three ways that the org showed. This record is the first of them: "a helper that picks a
field by the object it is handed is read with every field for every object". The helper is handed the name of an object
as a text, picks the field of the object in the branches of an `if` that compares the name with literals, and its
callers build a query of the object with that field. Record [0090](0090-the-resolver-of-apex-reads-names-in-texts.md)
follows a variable through a branch as any text it is after one of the ways, and record
[0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md) reads what a method gives back again at each call, with
the texts of the call. So each call was read with every field of every branch: a query of one object named the fields
that the helper picks for the others. Such a name is a `FIELD_NOT_DESCRIBED` where the org describes the object, a
reference that is not resolved in a repository, and a wrong `probable` reference where the other object happens to have
a field of that name.

The plan says: "The gate makes each value of a part remember where it comes from: the record of custom metadata, the
branch of a condition on a parameter, or the value of a parameter that is not a text, such as the object a helper is
handed. It combines only values of the same record, branch or value." The other two ways are records of custom
metadata (record 0092) and a flag of the call that chooses what a helper gives back. They come in pull requests of their
own.

## Decision

1. **A condition on a parameter.** A condition is what the code says of a parameter of the type `String` of the method
   that is read, which the method never assigns: that it is one of some texts, or none of them, with or without the case
   of the letters. The resolver reads it from the condition of an `if` and of `? :`:
   - `==` and `!=` of the parameter and a literal text, or a constant whose value is built of literal texts alone, in
     either order. Apex compares two texts with `==` without the case of the letters.
   - `equals` of the parameter and a literal, which counts the case, and `equalsIgnoreCase`, which does not, on either
     side.
   - `!` of such a condition, and `&&` and `||` of two. Where `&&` holds, both hold, and where `||` does not, neither
     does. Where `&&` does not hold, one of the two does not, which is a condition only where both are on the same
     parameter and say "one of" or both say "none of": the parameter is then one of the texts of either, in any case
     where one of them does not count it, or none of the texts both name.
   - Of a `switch` on the parameter whose `when` values are all literals, a `when` runs where the parameter is one of
     its values in any case of the letters, and `when else`, or no `when`, where it is none of them as they are
     written.
     Whether `switch` counts the case is not taken as known: each way gets the wider of the two conditions.

   Anything else says nothing: a parameter of another type, whose value a text does not give as Apex compares it (`1.0`
   and `1`, an id of 15 and of 18 characters, and a Boolean, which the third way reads), a parameter the method assigns,
   a comparison through a method such as `toLowerCase()` or `startsWith`, a comparison with a local variable, with a
   field, with what a method gives back or with `null`, and the condition of a loop. A variable can be `null`, or a text
   that is not followed, though it is known by one text.

2. **Where a text remembers it.** Each piece of a text keeps the conditions it is made under, and a text can be made
   where the conditions of all its pieces hold at once. A way of an `if`, of `? :` and of a `switch` is read under the
   conditions of its own way and of the branches around it. After the statement, a variable that a way changes is, as
   record 0090 says, any text it is after one of the ways, each under the conditions of its way, and the statements
   that follow run under the conditions that every way that goes on has: after `if (name == 'Invoice__c') return x;`,
   the rest of the method runs where the name is not `Invoice__c`. A `catch` can run from any statement of its block,
   also from one that throws under a condition, so it is read under the conditions around the `try` only, and what
   follows the `try` runs under those that every way that goes on has; `finally` is read under those around it. A text
   that a method gives back, and a text that it hands to one of the methods of rule 1 of record 0091, are made under
   the conditions of the statement. A text without
   a character, `''`, has no piece that could keep a condition, and is made under any.
3. **Combined only where they can hold at once.** `+`, `+=` and the other ways of record 0090 that put texts together
   make a text of two values only where their conditions can hold at once, whatever the parameters are. Where it is not
   sure, the resolver says they can: two conditions on one parameter rule each other out where no text can be one of
   the values of the one and of the other, or where one gives only texts the other rules out, in any case of the
   letters, and two values that differ only in case rule each other out only where every comparison they meet counts
   the case. So a method that picks the object and the field in two branches of the same condition pairs the object of
   one way only with the field of that way, also in the texts it reports itself.
4. **At a call.** A call reads a text that a method gives back, and a use of a text that rule 2 of record 0091 reads
   again, only where the texts the call gives the parameters let the conditions of the text hold. Of several texts that
   a call gives one parameter, a text of the method is made with those that its conditions let through. A text the call
   does not know lets every way be made. Only an argument whose texts are every text it can be rules a way out: a
   literal text, `null`, which is none of the values, a constant whose value is built of literal texts, and `+` and
   `? :` of them. A variable can be `null` after a branch that does not set it, which the texts that are followed do not
   show, or a text that a loop builds once more, and a method can give back `null`: a way that none of the texts of
   such an argument fits is made all the same, with a text that is not known for the parameter. A parameter of the
   caller handed on as it is moves the conditions to that parameter, so that each call of the caller chooses in turn,
   as a method that hands the name of the object on to the helper does. A parameter that `toLowerCase`, `toUpperCase`,
   `trim`, `removeEnd`, `removeStart` or `escapeSingleQuotes` changed is not handed on as it is, and the conditions go.
   A condition of the method that the call can say nothing of stays with the method and goes. A use that rule 6 of
   record 0091 keeps once is kept once for each set of conditions it is made under.
5. **The same text of two ways.** Where two ways make the same text, it is made under the conditions both have, so that
   it can be made where either can. Of a value of more than 16 texts, where a part that is not known stands for the
   others, no text keeps a condition: one of the others could be the same text under other conditions.
6. **What is not followed.** Two parameters that a call gives several texts each are taken each on its own: the texts
   of one are not paired with those of the other. Within a method, values made under conditions on anything but a
   parameter, a map that names the field of each object, a value that depends on how many times a loop ran, and a
   condition that is not of rule 1 combine as before, and a call that hands such a value rules no way out (rule 4).
   Where such code picks a field, a query can still name a field of another object.

## Consequences

- The class `InvoiceAccountFilter` of the fixture project holds the case: a helper `pathToAccount` picks the field that
  leads to the account by the name of the object, an `if` and an `else if` with `==`, and a method that runs the query
  hands the name of the object on to it, as it is handed it by three methods with the names of an invoice, a line and
  an account. Key v5 keys the field of each object at the call that names it, and nothing of the others. Before this
  record, the analysis read the path of the line on the invoice, the field of the invoice on the line, and both on the
  account: four references that are not resolved, and two warnings `RELATIONSHIP_GUESSED` and two `PATH_NOT_FOLLOWED`
  for the relationship `Invoice__r` on the invoice and on the account. Now it gives the keyed references and no issue.
  The test org has not compiled the class yet: the next run of "Live org" with the step `deploy` does.
- The tests of the resolver hold each form of rule 1, a branch that returns, a `switch` and its `when else`, a
  parameter the method assigns, a text the call does not know, and two values of one branch in the method itself. They
  hold too where the code can take a way that the texts that are followed do not show: a `catch` and what follows a
  `try`, a parameter `toLowerCase` changed, a variable that can be `null`, one that a loop builds, and a comparison with
  a variable. A review of the pull request found each of these, which an earlier draft of this record ruled out.
- The eight public codebases give the same references and the same warnings as before, which the author compared one
  by one. Their analysis takes about as long: the largest, npsp, 10.0 seconds before and 10.4 to 11.2 seconds in
  single runs after.
- Whether this removes the warnings of the large org is not verified: the helper there is read from the lines of its
  callers that a script printed, and the conditions it holds were not printed. The first snapshot of work package 5
  shows it.
