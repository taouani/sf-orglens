# 0173. A flag that a call hands a method chooses the ways of the method

- Status: Accepted
- Date: 2026-12-11
- Decisions: none (builds the third of the three ways of "the values of a text that go together" of work package 2 of
  the plan of the correctness gate, which the maintainer approved on 9 December 2026, with the choices the author made
  in building it, which the maintainer can strike)
- Changes: [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rules 1 and 4: a condition can also
  be on a parameter of the type `Boolean`, `true`, `false`, `null` and a constant of one rule a way out at a call, and a
  call into a method of a group that calls each other rules out no way, also of a text; and
  [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 2: a call reads a use of a method again also
  with the flag it hands a parameter of the type `Boolean`, which chooses the ways of the use and stands in no text
- Changed by: [0242](0242-null-leaves-a-list-its-other-items-and-a-text-its-other-parts.md), in rule 1: a
  comparison of the flag with `null` is a condition too

## Context

Finding 11 of the [plan of the correctness gate](../plans/correctness-gate.md) names three ways in which the resolver of
Apex combines the values of the parts of a text freely, also in ways the code never does. Records
[0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md) and
[0171](0171-the-fields-of-one-record-of-custom-metadata-go-together.md) built the first two. This record builds the
third: "a helper that gives back a list of fields or a whole query, as a flag of its call chooses, is read both ways".
In

```apex
public static String columnsOf(Boolean wholeQuery) {
    String columns = 'Id, Status__c';
    if (wholeQuery) {
        return 'SELECT ' + columns + ' FROM Invoice__c';
    }
    return columns;
}
```

a call `columnsOf(false)` gives the list of fields, and a call `columnsOf(true)` the whole query. Record 0170 reads a
condition on a parameter of the type `String` only, so the resolver read each call as both texts. A caller that puts
the list into a query of its own, `'SELECT ' + columnsOf(false) + ', Amount__c FROM Invoice__c'`, was also read with the
whole query in the place of the list: a list of fields that holds a whole query, of which the resolver can name no
field. A caller that adds a condition to the whole query, `columnsOf(true) + ' WHERE Status__c != null'`, was also read
with the list alone, which is no query. The second script on a large org of the maintainer's own choosing showed the
word `SELECT` read as a field of an object, which the plan counts under this way `[my reading]`.

## Decision

1. **A condition on a flag.** A parameter of the type `Boolean` of the method that is read, which the method never
   assigns, is a parameter of rule 1 of record 0170, whose values are `true` and `false`. The resolver reads a condition
   on it:
   - the parameter alone, as the condition of an `if` or of `? :`: where it holds, the parameter is `true`, and where it
     does not, it is not `true`. `!` of it, `&&` and `||` are read as record 0170 says.
   - `==` and `!=` of the parameter and `true` or `false`, or a constant whose value is one of them, in either order.

   Anything else of a `Boolean` says nothing: a comparison with `null`, with a variable, with another parameter or with
   what a method gives back, `equals`, also with the text `'true'`, and a flag the method assigns, also with `&=` or
   `|=`. A condition that does not hold says that the parameter is not `true`, and not that it is `false`: it can be
   `null`, for which `flag == true` does not hold and `flag != false` does. As far as the author knows, an `if` on a
   flag that is `null` throws `[unverified]`; the resolver does not follow that, and makes the way where the flag does
   not hold all the same. A literal `true` or `false` that the code adds to a text gives its characters in small
   letters, as Apex writes them, whatever case the code writes it in: the characters Apex reads, as rule 2 of record
   0090 says.

2. **At a call.** Rule 4 of record 0170 applies to a flag as to a text: a call reads a text that a method gives back,
   and a use that rule 2 of record 0091 reads again, only where the flag the call gives lets the conditions of the text
   hold. Only an argument that is every value it can be rules a way out: the literal `true` or `false`, in any case of
   the letters, `null`, a constant whose value is one of them, and `? :` of such. A variable, a parameter of the caller
   and what a method gives back rule nothing out, and a parameter of the caller handed on as it is moves the conditions
   to that parameter, as for a text. A call reads a use of a method again (rule 2 of record 0091) where the method has a
   parameter of the type `String`, as before, and now gives it the flag of the call too, so that the flag chooses the
   ways of the use. The flag stands in no text of the use: where the method puts it into a text, a part that is not
   known stands there at the call, as before, so that the method reports what it does not know of it, once, and the
   call adds nothing beside it (rule 3 of record 0091).
3. **A group of methods that call each other.** Such a method is worked out without what the others do (record 0091),
   so a way of it can run through another method of the group that the conditions do not show: in
   `if (again) return b(); return 'Name';`, where `b` calls the method again with `false`, the way of `again` gives
   `'Name'` too. A call from outside the group rules out no way of a method of the group, of a flag or of a text: each
   way is made, with a part that is not known for an argument its conditions do not let through. Record 0170 ruled
   out a way of such a method at a call of a text, and lost a reference so.
4. **What is not followed.** A method with no parameter of the type `String` is read once, as before, with both ways of
   its flag: a method that is handed a flag, hands it on to a helper and runs the query itself reads both texts of the
   helper, since its calls read nothing of it again. A flag that the method assigns, a flag of another type such as
   `Integer`, and a flag that a field of the class or a variable keeps combine as before.

## Consequences

- The class `InvoiceColumns` of the fixture project holds the case: the helper `columnsOf` gives back the list of the
  fields of an invoice, or the whole query of them, as its flag `wholeQuery` chooses. `openInvoices` calls it with
  `true` and adds a condition to the query, and `invoicesWithAmounts` calls it with `false` and puts the list into a
  query of its own. Key v5 keys the fields and the object each query reads, and nothing else. Before this record, the
  analysis read the query of `invoicesWithAmounts` also with the whole query in the place of the list, and gave a
  `possible` reference to the invoice at the call, which the key does not hold. The query of `openInvoices` with the
  list alone is no query and gave nothing. The fixture project holds the form the plan describes, and gives no
  `SELECT` as a field: the form of the code of the large org is not known. Now the analysis gives the keyed references and no
  other, and no issue. The test org has not compiled the class yet: the next run of "Live org" with the step
  `deploy` does.
- Two tests of the resolver hold rules 1 to 4: the flag alone with `true`, `TRUE`, `null` and a constant, `!`,
  `== false`, `== true` and `!= false` with `null`, a flag handed on through a method that gives back the text, a call
  of a method with a parameter of the type `String` whose flag chooses the ways of a use, a flag in the text of such a
  use, and `equals`, a comparison with another parameter, `&=`, a flag the method assigns and one the call does not
  know, which say nothing. A test of record 0091 called a method whose `? :` on its flag leaves out the text it is
  handed with `true`; it now calls it with `false`, which keeps what it holds. The test of a group of methods that call
  each other calls the method of the group with `true` again, and holds the same group with a condition on a text,
  which record 0170 read without the field.
- What the public codebases give and how long their analysis takes is in the pull request.
- Whether this removes the warnings of the large org is not verified: the first snapshot of work package 5 shows it.
