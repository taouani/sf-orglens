# 0258. A variable of a class holds what the code gives it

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
  lists that one call of a constructor fills are told from those of another; and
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

1. **A text that a class keeps.** A variable or a property of the type `String` holds the text that its declaration, a static
   block, a constructor or a method gives it, also with `+=`, and what code of another file gives it after a dot. The member
   that gives it a text goes on with that text, also through the methods that it calls and that change it. Any other member
   reads each text that a member leaves in it where it ends. What hangs on a parameter is what the calls give. Of a method
   whose every call is known, its callers go on with the text, so what it leaves half made is not read. What a test gives is
   left out, since only a test runs with it.
2. **What belongs together stays together.** The texts, records and lists that one call of a constructor, or one way of it,
   gives several variables go together: `new Query('Invoice__c', 'Status__c')` and `new Query('Account', 'Name')` do not give
   `Account.Status__c`. An object that a member makes, and hands to nothing, holds what that member gives it alone. Any other
   object of the class can hold what any object of it does. Where the values of two variables come from different code, and
   the snapshot knows a field on some of the objects only, it is a field of those; of a name that it knows on none, or
   where there are more pairs than are followed, one warning says that nothing says which object it is of.
3. **When it is not known.** The variable has a value that is not known as well where code that the snapshot does not hold can
   give it one: a `global` or `webservice` variable, a public property of a text, one with an annotation but `@TestVisible`, a
   variable of a class that JSON or a request fills (point 3 of record 0235), and one that a call gives a value that is not
   known. A variable that no code gives a value is not known either.
4. **The objects that a class keeps.** A variable that holds a record, a token or a describe of any object, or a list or a map
   of these, is of the objects that the code gives it, as record 0257 has it for local variables. So is the event that a class
   for the conditions of transaction security policies keeps for those that extend it, and the scope of a batch job whose
   constructor puts the query together. A list that the class hands to code that is not followed can hold others, and says so.
5. **What a class keeps by the names of objects.** A map that is filled with `Schema.getGlobalDescribe()`, and one that code
   of its file fills with tokens, describes or maps of fields, each under the name of its object, gives the object of the name
   it is asked for, also where a method gives the map back. The name can come from a call.
6. **Records of custom metadata.** Which record a method is given, and which a variable, a list or a map holds, is known where
   the code names it, or chooses it by a condition. The fields of one record go together wherever they are read. A lookup of a
   record leads to the record, the object or the field it names (`rule.Target__r.DeveloperName`), and a picklist gives its
   value. A field that the file of a record names and leaves without a value (`xsi:nil`) is empty: it meets no condition that
   asks for a text, and `rule.Kind__c == null` and `String.isBlank(rule.Kind__c)` are true. A field that the file leaves out can
   still meet any condition, as record 0223 has it.
7. **Maps of texts.** A map of texts to texts, or of texts to records of custom metadata, is followed as the list of its
   entries, in a member, through methods and in a variable of a class. `get` gives the value of the key, and a loop through
   the keys the value of the same entry. Where the key is not known, `get` can give any value. Those that name a field which
   the object of the record lacks are left out where another names one that it has. The same holds for a map of lists. A key
   under which a method puts nothing at a call is no key of the map that the call hands it.
8. **Parts of texts.** `substring`, `substringBefore`, `replace`, `left`, `split` and the other methods of a text that give a
   part of it, or a text with other characters, are run on a text that is known, or once a call or a variable of a class says
   what it is. `split`
   and `replaceAll` take a pattern that Apex and JavaScript read alike. A text that is known only in part gives one that is not
   known.
9. **Types by their names.** `Type.forName(name)`, `Invoice__c.class`, and the records that `newInstance()` and
   `JSON.deserialize` make of them, are of the object that the name says.
10. **What a comparison says.** A text of which nothing is known is, in `if (name == 'Invoice__c')`, that text, and a part of a
    query that the code adds only `if (filter != '')` is not empty there. `(isRed ? reds : others).add(name)` puts the name into
    each list under its condition.

**What stays.** A name that only the running code knows is not followed: what a page or JSON gives, and the object of an id. The
order in which the members of a class run is not known, so a member reads every value that another leaves in a variable. Two
objects of one class whose makers hand them on are not told apart, so a query that a builder class puts together can be given
the objects of another use of it, or a field on such an object. A condition with `startsWith`, `endsWith` or `contains` chooses no way: code that changes a
name one way or another by it gives both names. A field set of the object of a record is not followed, nor what a method that
returns records leaves out of them, nor `IN :list` in a query of custom metadata. A record that a method takes from a map by a key
that no call says is any of them. A class such as the query builder of NPSP, whose texts have more optional parts than are
followed, names fewer fields than before at the calls that run them, with a `possible` reference and a warning in their place.

## Consequences

- `extraction-apex-class-texts.test.ts`, `extraction-apex-class-records.test.ts`, `extraction-apex-rule-records.test.ts` and
  `extraction-apex-text-methods.test.ts` hold the points.
- On the eight public codebases the analysis finds more than 8,100 references it did not find before, at about 1,900 places,
  most of them in NPSP (163,000 to 169,782), EDA, Volunteers for Salesforce and PMM. The warnings `PATH_NOT_FOLLOWED` fall
  from 3,397 to 1,966. Of the references of before, 129 are gone: most are `possible` ones whose names are now known, and
  about 40 are fields that NPSP's query builder was read with, a part of them on the wrong object.
- The 25 places with the most new references, and 60 others drawn at random, were read beside the code. The names are those
  that the code gives there, but for three kinds of place, which "What stays" describes: a builder or another object that is
  handed on, with the object of one use and the field of another (NPSP's allocations, the usage metrics of Volunteers for
  Salesforce), and a name that `endsWith` would have left alone (EDA's trigger filter). Whether each object has the field in
  an org was not checked. Two kinds of wrong names that the reading found are left out
  now: fields of the rows of an aggregate query, and a field on an object that lacks it, where a text has more pairs of the
  two than are followed.
- `details.keptIn` of `PATH_NOT_FOLLOWED` is written no more. An analysis made before this change has to be made again
  (`orglens analyse <source>`), and takes longer: NPSP, the largest of the public codebases, takes about 50 seconds instead of
  25 on the machine that the author measured on.
