# 0266. A query is read around what is not known of it, and a name the code rules out is not read

- Status: Accepted
- Date: 2027-01-02
- Decisions: none (the third of the six steps that the maintainer chose on 2027-01-01 for a third round of fewer
  warnings, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md): a query that could not be read, and
  whose unknown part was named, leaves a warning too where names of it are lost; and
  [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md): a constant that is `true` or `false` chooses a way

## Context

Two kinds of faults were found in the analysis of a large repository and its org, and built again with made-up names.

**What was lost.** The text of a query often holds a part that is not known, such as the value of a condition. OrgLens
puts a word of the same form in its place and reads the query around it. For an operator, `'... WHERE Blue__c ' + op + '
1'`, it had no such word. The whole query could not be read then, so its fields were lost. A warning named the part
that is not known, and nothing said that the names beside it were lost too. The same happened to a query that Salesforce
reads and the reader did not, as one with no space between a value and `AND`.

**What was read wrong.** A warning said of a field that the org does not have it (`FIELD_NOT_DESCRIBED`), and the code
never reads that field of that object:

- it takes the name out of the set before it puts the set into the query,
- it asks the object for the field first, and does without it,
- it hands a record of custom metadata on to one of two methods, by a checkbox of the record, and each of the two was
  read with every record,
- it writes the name on a way that a constant `false` rules out, or
- the field is one of the record that `Parent` of a history leads to, and was looked for at the history.

## Decision

1. **A query is read around an operator that is not known**, and around an operator and its value. Behind the field of a
   condition, also one in a function, an unknown part is an operator where a value, a list in brackets or another unknown
   part follows, and a whole comparison where nothing of it follows. A subquery of which nothing is known, a path that
   ends with a dot before an unknown part, and a word right behind a value, as in `= 1AND`, are read too.
2. **Where a query still cannot be read, a warning says so** wherever names of it are lost, also beside a warning that
   names the part that is not known.
3. **What the code takes out of a set is not in it**: `names.remove(name)` and `names.removeAll(others)` of a set or a
   list of texts that the member follows, and `remove(key)` of such a map, also in a method that is handed it. Where the
   code does not say which name it takes, or takes it in a loop around the set, what the set holds is not known. A map
   keeps its entries then.
4. **A field that the code asks for first is no warning.** Where a member asks the object whether it has a field, by
   `fields.getMap().containsKey(name)`, by `keySet().contains(name)`, or by holding `get(name)` against `null`, and the
   org does not describe that field, the reference stays `unresolved` and no `FIELD_NOT_DESCRIBED` is written for that
   field of that object in that member. The code says itself that it runs without the field. Where a call gives the name,
   the call asks.
5. **A constant chooses a way.** A `static final Boolean` that is given `true` or `false`, and the words themselves, leave
   the texts of the other way out. What the code of that way names in place, as `swatch.Red__c`, stays a reference: it is
   compiled all the same. A variable of a class that holds the name of an object, which every constructor works out of a
   record, leaves the other way out where every object of the class holds a name that meets the condition.
6. **A record that a method hands on is one that its way asks for.** In a way of `if (rule.Is_Active__c)` a record that is
   handed to another method is one whose file says so, also where the method was handed it by its own caller. And where a
   method is handed a field of a record together with a second field of it, a condition on one of them chooses the records
   of the other, also where the condition does not hold: `name == 'Swatch__c'` that is `false` leaves the records out that
   hold `Swatch__c`. A record that holds nothing there stays.
7. **`Parent` of a history, a share and a feed** leads to the record they are kept of: `Swatch__c` of `Swatch__History`,
   `Swatch__Share` and `Swatch__Feed`, and `Account` of `AccountFeed`.
8. **A name that no custom object has**, as `ContactId`, is of the other object that the texts of the same value name it
   on, and the texts of the subqueries of a value are held against one another as the queries are.

## Consequences

- `extraction-apex-unknown-parts.test.ts` and `extraction-apex-rule-records.test.ts` hold the points.
- In the Nonprofit Success Pack 106 references are new and 13 are gone, and no other public codebase changes. The new
  ones are the fields of queries that were lost before, most of them in the rollups of the package. The 13 that are gone
  were names of one object read on another.
- **What stays.** Each of these is a limit that is known:
  - A field of a subquery can still be named on the object of another query, where a builder writes subqueries for one
    job and plain queries for another: 11 of the new references of the rollups are such pairs. They are `probable`.
  - `names.retainAll(fields.getMap().keySet())` leaves names that are not known, and so does `names.remove(index)` of a
    list.
  - Columns that stand as JSON in a field of a record, and reach a query through `JSON.deserialize`, are not read. The
    query has a `possible` reference to its object, as for any part that is not known.
  - A list of records by a key, `Map<String, List<Tint_Rule__mdt>>`, gives every record for each key.
