# 0242. Null leaves a list its other items and a text its other parts

- Status: Accepted
- Date: 2026-12-24
- Decisions: none (a fault that random programs and a review found while record 0239 was built, older than it, which the
  correctness gate (`docs/plans/correctness-gate.md`) corrects because the analysis missed references without a word of
  it, and the choices the author made in correcting it, which the maintainer can strike)
- Changes: [0180](0180-the-resolver-follows-the-items-of-a-joined-list.md), in points 3 and 4: an item that is `null` is
  no item of the list; [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md), in rule 5: a call that gives
  `null` for one part of a text of the method gives the rest of the text all the same; and
  [0170](0170-a-value-of-a-text-remembers-the-branch-it-is-made-in.md), in rules 1 and 4, and
  [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md), in rule 1: a comparison of a parameter with `null`
  is a condition on it, and so are `String.isEmpty` and `String.isBlank` of it

## Context

A list of texts is kept as a text for each way it can be, with its items in it (record 0180). An expression that is
`null` has no text at all, and what is made of no text is no text: a list with such an item was no list any more. A loop
over `new List<String>{ 'Status__c', null }` read no field, and nothing said that one is missing. `String.join` of such
a list gave a part that is not known, so that a query named its object and no field.

The same holds for the text a method builds of its parameters. A method that puts a field and a condition into a query
is often called with `null` for the condition, which the code tests for with `if (condition != null)`. The analysis
followed both ways of such a test, and no text could be made of the one that uses the condition. Where a method puts a
value into the query without a test, as in `'… LIMIT ' + most`, the call named no field, and no warning said so.

## Decision

1. **The list keeps its other items.** An item that has no text is left out, wherever a list takes one: where the code
   writes the items out, at `add`, in a list that `addAll` puts in, in the round of a loop, in a list that a map or a
   variable of a class holds, in a list that a call gives, and where a call gives `null` for a parameter that is an item
   (`asItem` and `usedAt` of `extraction/apex-texts.ts`). A variable that the code declares without a value is such an
   item too, until something is assigned to it.

2. **`String.join` leaves it out as well**, also of a list that the code writes at the call. What Apex puts there is not
   known here. The names beside it are what the code asks for, whatever it is.

3. **A text keeps its other parts.** Where a call gives `null` for a parameter that stands in a text beside something
   else, the word `null` takes the place of the parameter, as Apex puts it there (`none` of a piece). So
   `'SELECT ' + field + ' FROM Invoice__c LIMIT ' + most` reads the field, whatever `most` is. An argument of
   `String.format` that is `null` is such a part too. A query is read with the word as it is read with a part that is
   not known, with a filler that fits what stands around it, so that `WHERE ` in front of the word is read as well.

4. **Nothing is said of the word.** It is known, so it gives no `possible` reference and no warning, and it names
   nothing. Nor does a name that holds it, as `prefix + '__c'`: a field, an object, a relationship, a field set or a
   class of such a name is none, and a query whose object it is names nothing. The same holds of a name right behind
   which it stands, at the end of a select list, of `ORDER BY` or of the object of a query: Apex makes another name of
   the two, as `Status__cnull`. An address of a request names the credential that stands in front of the word. A part of
   the same name or the same text that is not known is said as before, and so is a text that the analysis cannot read as
   a query.

5. **A comparison with `null` chooses between the ways of a method.** `x == null` and `x != null` of a parameter `x` of
   the type `String` or `Boolean` that the method never assigns, and `when null` of a `switch` on it, are conditions as
   those of record 0170. So are `String.isEmpty(x)` and `String.isNotEmpty(x)`, which say that `x` is `null` or an empty
   text, or neither. Where `String.isNotBlank(x)` holds, or `String.isBlank(x)` does not, `x` is neither as well. Where
   it is the other way round, nothing is said: a text of white space is blank too. A call that gives `null` takes the
   way for it, and a call that gives a text the code writes takes the other. A variable that can be `null` rules no way
   out, as before. A test in another form, such as `x?.length() > 0` or a method of the project, says nothing: both ways
   are followed, and point 3 holds in the one that uses the parameter.

6. **Beside a way that gives `null`, the others keep no such condition.** A variable, a conditional or a method that
   gives `null` in one way leaves no text for it (record 0090). In `String value; if (v != null) value = ':v';`, the
   text that is left would be made for calls that give a text only, and a query of `value` and of a name would be none
   for a call that gives `null`: the name was lost, without a word of it. So `value` can be `':v'` in every call, as it
   could before this record (`eitherUnder`). Where each way gives a text, each keeps its condition. The same holds where
   conditions of this kind make more of a value than is followed: a list to which a method adds a name for each of
   several parameters that are not `null` is one list again of all of them (`toldApart`), and of more than 16 uses of a
   text at one place the later ones keep no such condition (`keep` of the resolver), so that methods that hand each
   other the same values under many checks are read in a time that is bounded.

7. **A later value of a list of values is a value.** In `IN ('a', ` and what is not known after it, the part was read as
   a name, and Salesforce takes no name there: the whole query was not read. It is read as a value now, for `null` and
   for any other part that is not known, also after `INCLUDES` and `EXCLUDES`.

8. **What stays.** A text that is the parameter alone is no text where the call gives `null`. A list whose only item is
   `null` names nothing, and a query of it has a field that is not known, as a query of an empty list. Where the member
   itself adds `null` to a text, or a variable that holds none, that adds nothing (record 0090). Where a comparison with
   a text chooses the way that gives `null`, as in `v == 'x' ? null : ':v'`, the other way keeps its condition, by which
   a call gets only what the method makes for it (record 0170): what the member makes of the value and of others for a
   call that gives `'x'` is not read, and nothing is said of it, as before this record.

## Consequences

- `extraction-apex-held.test.ts`, `extraction-apex-texts.test.ts` and `extraction-credentials.test.ts` hold the points.
- Random programs of lists, checks and calls were compared with what a run of each reads. Of 20,887 programs, 16 lost a
  name before with nothing said in the whole class, and one does now, by the comparison with a text of point 8.
- 60 deliberate faults were put into the code, one at a time. The tests catch 58, and the other two change nothing that
  can be seen.
- In the eight public codebases three warnings go, and nothing else moves: two calls of a method of PMM give `null` for
  the text to search for, and one call of a method of NPSP gives it for the filter, and the method does nothing with it
  then. The analysis had followed the way that does.
- Methods that call each other in several layers, each layer with calls under checks of the same four or five parameters
  for `null`, take the analysis several times as long as before, since each call now has a text where it had none: 1.7
  and 15 seconds for six such layers. The public codebases take as long as before.
- Key v5 does not change: the fixture project holds no such list and no such call. No org was asked.
- A first version of this change, which was never merged, put a part that is not known in the place of `null`. A review
  showed that it lost names that had been found before: a list that a variable of a class keeps is one text of all its
  items, and one part of it that stood for `null` kept the analysis from saying anything of the others. Point 6 comes
  from a review of the version after it.
