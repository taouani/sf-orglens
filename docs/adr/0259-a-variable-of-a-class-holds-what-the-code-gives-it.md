# 0259. A variable of a class holds what the code gives it

- Status: Accepted
- Date: 2026-12-31
- Decisions: none (the fourth of the five steps that the maintainer chose on 2026-12-30 for fewer warnings, "all five, in
  this order", with the choices the author made in building it, which the maintainer can strike)
- Changes: [0112](0112-a-name-from-the-describe-a-class-keeps-is-not-followed.md): the map of every object that a class
  keeps is followed, so the warning with `details.keptIn` is gone;
  [0223](0223-the-conditions-of-a-query-choose-the-records-of-custom-metadata.md): a field that the file of a record names
  and leaves without a value is empty, and equal to no text;
  [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md), in rule 1: a picklist of a record gives its value, and a
  lookup what it names; [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 2: the
  lists that one call of a constructor fills are told from those of another, and in point 9: a list that a constructor is
  handed is followed; [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md), in points 1 and 7: so is one that a
  call hands to a constructor that only reads it;
  [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md): the mode that only some texts of a query name; and
  [0257](0257-a-record-of-any-object-is-of-the-object-that-the-code-gives.md), in what it leaves open: the records, tokens and
  describes that a class keeps, and the query of a batch job that its constructor puts together, are followed

## Context

Classes keep in their variables what several methods need: the name of an object, the text of a query that one method
begins and another ends, the record that a constructor is given, the records of custom metadata that say which fields to
copy, the map of every object of the org. A method that used such a variable said that the text, the field or the object
is not known. After record 0257 this was the largest group of the paths of Apex that were not followed, in the public
codebases and in a copy of the snapshots of the maintainer. Records
[0230](0230-a-value-of-the-code-chooses-the-records-of-custom-metadata.md) and 0235 followed only lists of texts, and records
that a query in the same method gives.

## Decision

**What a variable of a class holds is followed as what a local variable holds is: the member that gives it a value goes on
with that value, and any other member reads every value that the code of the snapshot leaves in it.**

1. **A text that a class keeps.** A variable or a property of the type `String` holds the text that its declaration, a
   static block, a constructor or a method gives it, also with `+=`, and what code of another file gives it after a dot.
   The member that gives it a text goes on with that text, also through the methods of its object that it calls and that
   change it. Any other member reads each text that a member leaves in it where it ends, or where it calls a method that
   reads the variable. A method that is handed the text does not change it. Code of another class can: where the class
   hands `this` on, or a static variable keeps an object of it, and that code gives the object a text, or where code
   that a call runs further on gives a static variable one, the member goes on with the text of before or any that is
   given. What hangs on a parameter is what the calls give. Of a method whose every call is known, its callers go on
   with the text, so what it leaves half made is not read. What a test gives is left out, since only a test runs with
   it.
2. **What belongs together stays together.** The texts, records and lists that one call of a constructor, or one way of
   it, gives several variables go together: `new Query('Invoice__c', 'Status__c')` and `new Query('Account', 'Name')` do
   not give `Account.Status__c`, also where a constructor hands them to another one with `this(...)` or `super(...)`. An
   object that a member makes, and hands to nothing, holds what that member gives it alone, beside what a method of its
   class adds to a list of it by itself ("What stays"), and one that a method makes, fills and gives back holds what it
   was given there. It counts no less where the class stands in a file of its own, and where a variable of another class
   keeps the object, as `Query query = new Query();` does, if one `new` makes all that the variable holds. A method that
   the code runs on such an object reads what that object holds, and a method that it runs on several what each of them
   holds, each for itself. A list that the constructor fills goes with the text that it is given, and so do the items of
   a list that a call hands it, which it puts into one of its own (`fields.addAll(names)`). An object that is given what
   another one of its class holds, as a method `copy()` gives it, holds that as well, and what went together there does
   so here, together with what the object is given afterwards. Any other object of the class can hold what any object of
   it does. Where the values of two variables come from different code, and the snapshot knows a field on some of the
   objects only, it is a field of those, and the other names of the text stay; of a name that it knows on none, or where
   there are more pairs than are followed, one warning says that nothing says which object it is of.
3. **When it is not known.** The variable has a value that is not known as well where code that the snapshot does not hold can
   give it one: a `global` or `webservice` variable, a public property of a text, one with an annotation but `@TestVisible`, a
   variable of a class that JSON or a request fills (point 3 of record 0235), and one that a call gives a value that is not
   known. A variable that no code gives a value is not known either.
4. **The objects that a class keeps.** A variable that holds a record, a token or a describe of any object, or a list or
   a map of these, is of the objects that the code gives it, as record 0257 has it for local variables. So is the event
   that a class for the conditions of transaction security policies keeps for those that extend it, and the scope of a
   batch job whose constructor puts the query together. Code can put something into such a list or map by its index, by
   another variable that it gives the list to, by a method that it hands the list to, or into a list that a map holds:
   all of these count. A list that the class hands to code that is not followed, or that a method gives back to code
   that adds to it, can hold others, and says so. A relationship that a method for any object asks its record for by a
   text (`getSObject('CreatedBy')`, `getSObjects('Contacts')`) is checked by the lookup field behind it: where the
   method also asked which object the record is of, record 0257 took the name for a field that no object has, and left
   it out without a warning.
5. **What a class keeps by the names of objects.** A map that is filled with `Schema.getGlobalDescribe()`, and one that code
   of its file fills with tokens, describes or maps of fields, each under the name of its object, gives the object of the name
   it is asked for, also where a method gives the map back. The name can come from a call.
6. **Records of custom metadata.** Which record a method is given, and which a variable, a list or a map holds, is known
   where the code names it, or chooses it by a condition. The condition of a query can compare a field with a text, a
   text known in part (`'Tint_' + name`), a pattern (`LIKE`) or a list of texts (`IN`, `NOT IN`), of the member, a call
   or a variable of the class. A record that a call takes by its name, with `getInstance(name)` or `getAll().get(name)`,
   is the one of that name, also where the map stands in a variable or a method of the class gives it, and so is one
   that it takes from a map that the code fills only with `put(rule.Kind__c, rule)`, by its field. The fields of one
   record go together wherever they are read: from a variable, also one that can hold several records, from one place of
   a list (`rules[i]`) and from a map or `getInstance` by one key. Once the variable is given another record, or the
   place, the key or the list can have changed, a field goes with each field that was read before: also where a method
   that is called, or another name of the list, changes it. A lookup of a record leads to the record, the object or the
   field it names (`rule.Target__r.DeveloperName`), and a picklist gives its value. A field that the file of a record
   names and leaves without a value (`xsi:nil`) is empty: it meets no condition that asks for a text, and `rule.Kind__c
== null` and `String.isBlank(rule.Kind__c)` are true. A field that the file leaves out can still meet any condition,
   as record 0223 has it.
7. **Maps of texts.** A map of texts to texts, or of texts to records of custom metadata, is followed as the list of its
   entries, in a member, through methods and in a variable of a class. `get` gives the value of the key, and a loop through
   the keys the value of the same entry. Where the key is not known, `get` can give any value. Those that name a field which
   the object of the record lacks are left out where another names one that it has. The same holds for a map of lists. A key
   under which a method puts nothing at a call is no key of the map that the call hands it. The value of a key that a call
   names is told also where the object lacks the field, and a map that is filled from another one that is not known
   (`putAll`) can hold any value.
8. **Parts of texts.** `substring`, `substringBefore`, `replace`, `left`, `split` and the other methods of a text that give a
   part of it, or a text with other characters, are run on a text that is known, or once a call or a variable of a class says
   what it is. `split`
   and `replaceAll` take a pattern that Apex and JavaScript read alike. A text that is known only in part gives one that is not
   known.
9. **Types by their names.** `Type.forName(name)`, `Invoice__c.class`, and the records that `newInstance()` and
   `JSON.deserialize` make of them, are of the object that the name says.
10. **What a comparison says.** A text of which nothing is known is, in `if (name == 'Invoice__c')`, that text, and a part of a
    query that the code adds only `if (filter != '')` is not empty there. `(isRed ? reds : others).add(name)` puts the name into
    each list under its condition. A query or a search that only the choice of the ways leaves without a part, with `AND`
    right behind `SELECT` or `WHERE`, or `( ORDER BY`, is none that runs, and names nothing by those words. What the code asks
    of a text before it takes it apart is kept for the calls that say what the text is: whether it holds, starts or ends with
    another one, `path.indexOf('.') > 0`, and `path.split(':').size() > 1`, also of the variable that holds the parts. And a
    condition on a variable that only the constructors of its class set stays with that variable, so
    `field = object == 'Invoice__c' ? 'Status__c' : 'Name'` gives each object its own field.
11. **How a query runs.** A builder adds `WITH SECURITY_ENFORCED` or `WITH USER_MODE` only where it is asked to, and whether
    a call asked for it is not followed. So where a method gives the word back, with only some of the texts that one
    statement runs on an object, how the statement runs is not known, and its references say nothing of it. A word that
    the member writes itself, on one of its ways, is still told of that way, beside the way without it (record 0130).

**What stays.** Each of these is a limit that is known:

- A name that only the running code knows is not followed: what a page or JSON gives, and the object of an id.
- The order in which the members of a class run is not known, so a member reads every value that another leaves in a variable.
  A text that a member gives a variable right before it throws an exception, and replaces otherwise, is lost to the member
  that catches it elsewhere. A query that a test runs with another object than the one its record is of, and that returns
  before it reads the record in the running code, names a field that the object lacks.
- Two objects that one `new` makes, as in a loop, are not told apart where nothing else tells them, nor are those that a
  variable can hold in turn, so a query that a builder class puts together can be given the objects of another use of it, or a
  field on such an object. A method of a class that the code runs on an object of no known place, and a `public` one that no
  code of the snapshot calls, reads what every object of the class holds. Where a constructor is `global`, or a method can
  give the class another object after its constructor read the fields of the first one, each field goes with each object, and
  one that lacks it is told as `unresolved`. Record
  [0261](0261-an-object-is-read-with-what-the-code-that-makes-it-gives-it.md) reads an object in the member that makes it,
  and keeps together what one record gives it.
- What one method gives an object, and what another one gives it, go together each with each. So where two methods, or a
  method and a constructor, each give a class its object and its fields, a field of the one is also read on the object
  of the other, if that object has a field of its name. A list of a class holds what each method of the class adds to
  it, as record 0235 has it, also for an object on which the code never calls that method: a query builder that adds a
  field only where a call asks for it is read with that field at each use of it, as `UTIL_Query` of NPSP with
  `CurrencyIsoCode`. A text that such a method can give is not known instead.
- Between two reads of an item of a list or a map that a class keeps (`rules[0]`), a call of any method of the snapshot counts
  as one that can change the list, so the two fields go each with each. A list to which several methods add has no known
  places either: `names[0]` is any of its names.
- Where an object is copied, given another field and copied again, and another object of its class is used the same way, the
  object of the one can stand with the field of the other. Of each variable of a class, 256 ways are followed by which an
  object that was given something itself hands on what it took from another one.
- A record whose fields code sets by a name that is not known (`rule.put(name, value)`) is no longer found by a field where the
  variable is declared as one of its type; on a variable that is an `SObject` it still is.
- What code of another class gives a variable, while the member goes on with a text it gave it before, is known only as far
  as the methods that the call runs were read already, where the member gives the text back to the code that asks for it
  (`String name = make()`): a method further on can be missed there, and the text of before is told alone. So is a change
  by another name of the object in the same member (`Sorter me = this; me.object = name`), and one that the `get` of a
  property of another class makes.
- A list that a class keeps as it is handed it (`fields = names`) is one that the caller can still change, so its names are
  not known, and only a `possible` reference to the object says that fields are read. The same is said of a list that a
  constructor hands on with `this(...)` or `super(...)`, and of a name or a list that a method takes from its own parameters
  for a constructor or a method of another object that puts it into a list.
- What code puts into a list through a field of a parameter (`query.fields.add(name)`), what a class in another file puts into
  a list of the class it extends without a method, and what a method that every class overrides gives (`abstract`) is not
  known, and a warning or a `possible` reference says so. So it is where an object hands a set of names that it holds to
  another object.
- A field that a map gives under a key that only the running code knows is read on an object of which the snapshot knows no
  field at all, and is `unresolved` there. A path with dots that a loop takes apart step by step gives each of its names on
  the first object.
- A condition with `startsWith` or `endsWith` on a key of a map that a call hands to the method chooses no way: code that puts
  the name on one record or another by it gives both. Nor does one on a variable of the class in a method that its
  constructor calls.
- A field set of the object of a record is not followed, nor what a method that returns records leaves out of them.
- A record that is taken from a map is any of its records where the map is one that a parameter or a constructor gives, where
  the key is a text with its letters changed (`name.toLowerCase()` at the call) or the name of a value of an enum, and where
  the map holds lists of records.
- A class such as the query builder of NPSP, whose texts have more optional parts than are followed, names fewer fields
  than before at the calls that run them, with a `possible` reference and a warning in their place. So does the finder
  of PMM, whose builder takes other builders as subqueries: a query that it runs is told with the first of the objects
  that its callers give it, and the warning says that not all are.

## Consequences

- `extraction-apex-class-texts.test.ts`, `extraction-apex-class-records.test.ts`, `extraction-apex-rule-records.test.ts`,
  `extraction-apex-text-methods.test.ts`, `extraction-apex-kept.test.ts`, `extraction-apex-objects.test.ts`,
  `extraction-apex-keyed-maps.test.ts` and `extraction-apex-conditions.test.ts` hold the points.
- On the eight public codebases the analysis finds about 8,800 references it did not find before, at about 2,000 places,
  most of them in NPSP (163,000 to 170,588), EDA, Volunteers for Salesforce and PMM. The warnings `PATH_NOT_FOLLOWED`
  fall from 3,397 to 1,895. Of the references of before, 163 are gone: 96 are `possible` ones whose names are now known,
  30 are fields that Nebula Logger was read with on every object of its settings (`unresolved`), where each call names
  the record, and most of the others are fields that NPSP's query builder was read with, a part of them on the wrong
  object. Each that went was looked at.
- 160 of the new references name a field or an object that the snapshot does not define (`unresolved`), 57 of them at one place
  of NPSP, where a key that only the running code knows chooses the fields. There are 38 new warnings `RELATIONSHIP_GUESSED` in
  NPSP, where a lookup is put on each object that its rollups are made for.
- In PMM the warnings `PATH_NOT_FOLLOWED` rise from 30 to 37. Its query builder is a variable of the class, which was one
  warning at each use, "the object of the query is not known". Now the object is known and a child relationship of the query is
  not, which is another warning at the same places, and at some a second one where the query runs.
- The 25 places with the most new references, and about 90 others drawn at random, were read beside the code. The names are
  those that the code gives there, but for these kinds of place, which "What stays" describes: a builder or another object
  that is handed on, with the object of one use and the field of another (NPSP's allocations, the usage metrics of Volunteers
  for Salesforce), a name that `endsWith` would have left alone (EDA's trigger filter), and 14 fields on each of four settings
  objects that `startsWith` tells apart (NPSP's install script). Whether each object has the field in an org was not
  checked. The wrong names that the reading of these places and of a copy of the snapshots of the maintainer found beyond these
  are corrected: fields of the rows of an aggregate query, a field on an object that lacks it, where a text has more pairs of
  the two than are followed, and what one object of a class holds read of another.
- `details.keptIn` of `PATH_NOT_FOLLOWED` is written no more. An analysis made before this change has to be made again
  (`orglens analyse <source>`), and takes longer, most where a class puts queries together that many others use. On the
  machine that the author measured on, NPSP, the largest of the public codebases, takes 69 seconds instead of 27, PMM 37
  instead of 4, Nebula Logger 11 instead of 6 and EDA 11 instead of 8. The others take up to a second more.
