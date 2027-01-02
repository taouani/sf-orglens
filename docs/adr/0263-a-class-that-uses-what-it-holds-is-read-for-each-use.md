# 0263. A class that uses what its variables hold is read for each use

- Status: Accepted
- Date: 2027-01-02
- Decisions: none (the first of the six steps that the maintainer chose on 2027-01-01 for a third round of fewer
  warnings, "all six, in this order", with the choices the author made in building it, which the maintainer can strike)
- Changes: [0261](0261-an-object-is-read-with-what-the-code-that-makes-it-gives-it.md), in two limits that it names: a
  class that runs its query itself is read at each use, and an object of a static map is the one of its key;
  [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md), in point 2: what a method that no code calls gives
  its object is of no object that the code makes at a known place;
  [0091](0091-the-resolver-of-apex-reads-texts-from-the-calls.md) and
  [0234](0234-a-call-says-of-a-query-what-the-method-does-not-say.md): a call reads again also what the method does with
  the variables of its object, and says what the method does not know of them;
  [0219](0219-the-resolver-reads-a-list-of-texts-at-each-call.md): of several methods of one name, only those whose
  parameter can hold a list are asked what they do with one; and
  [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md): a part of a query that holds a list without a
  name is left out, and a comma beside it

## Context

Many orgs, and many of the public codebases, hold a class that puts a query together and runs it itself:

```apex
public class Spool {
  String chosen;
  List<String> fields = new List<String>();
  String rim;
  public Spool(String name) { chosen = name; }
  public Spool add(String name) { fields.add(name); return this; }
  public Spool andAlso(String one) { rim = rim == null ? one : rim + ' AND ' + one; return this; }
  public List<SObject> run() {
    return Database.query('SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen + ' WHERE ' + rim);
  }
  public Integer tally() {
    return Database.countQuery('SELECT COUNT() FROM ' + chosen + ' WHERE ' + rim);
  }
}
new Spool('Swatch__c').add('Red__c').andAlso('Blue__c = 1').run();
```

Record 0261 reads an object with what the code gives it in the member that makes it. But the query of such a class is in
the class, and `run` was read once, with what every object of the class holds: the objects, the fields and the
conditions of all uses, put together in any way, of which the first 16 forms were followed. Where the snapshot knew that
an object has none of the name, the field was left to another object. Where two objects have a field of one name, or the
forms were more than 16, the class was given references that no use makes, with warnings beside them. On a copy of the
snapshots of a large org, with such a class used at many places, this was the largest group of wrong references that the
analysis made. A method such as `tally` above, that no use calls, was read so as well, and said the same once more.

## Decision

**What a method does with the variables of its object is read at each call on an object that the code makes at a known
place, with what that object holds there, and the caller reports it.**

1. **At each use.** A method that puts a text together of the variables of its object, or writes or reads the records
   that they hold, is read again at each call, as one that does so with its parameters is since record 0091. The object
   is known where the member makes it, where a method gives it back, where a variable of a class keeps it, and where a
   chain of calls goes through it. A constructor that runs the query is read at each `new`. So `run` above names
   `Swatch__c`, `Red__c` and `Blue__c` at that place of the code, in the member that uses the class, and the class
   itself names nothing. The object holds what it holds at the call: a count that runs before a field is added reads no
   field. An impact answer holds the member that uses the class, and no longer only the class, which every use calls.
2. **What the class says.** What the class gives each of its objects itself, with a declaration, an initialiser or a
   constructor without parameters, is said once, by the method that reads it, and not at each call. So is a text in
   which nothing stands that a use gives. Where a use makes its object at a place that the code does not show, as an
   object that a method is handed, the class says what those objects can hold: the method that is handed it does not
   know which one it is. What an object holds which its maker keeps to itself is not among that.
3. **A method that no code calls** says nothing of what the uses give their objects, as it says nothing of a parameter
   since record 0156. Where a page of Visualforce can run it, by the word in an expression, or code outside the
   snapshot, it says what an object can hold, and so it does where a constructor runs it that no code calls and that a
   page makes its controller or an extension with. And what such a method would give its object, as the field that `add`
   puts into a list, is of no object that the code makes at a known place, and is left out there instead of being a name
   that is not known.
4. **An object that hands on what it holds.** Where an object makes another one and gives it a list or a text of its
   own, `new Spool(chosen).addAll(names)`, the other one holds what the first holds at that use. A call says which
   object that is, also where a method makes the second one and gives it back, and where that method is called by
   another one.
5. **An object that is kept for all uses.** An object that a class keeps in a static map under a key, and that `get`
   gives back, holds what the member that put it there gave it, for the key that the call names. That holds where the
   code of the snapshot does nothing with the map but ask for a key and put objects that a member makes at one place
   under one. Where one member puts it there under a parameter of its own, `Spool.of('Swatch__c')` is another object
   than `Spool.of('Tile__c')`, and holds what the uses of its key give it. So is one that code asks the map for itself,
   where a method only fills it, but what the calls of that method give their objects is then of each key. Where that
   member puts it under a second key or into a second map, where the code does not say the key, and where a class keeps
   its only object in a static variable, a use also reads what the others give the object. A field that they give it
   under another key, or under one that is not known, and that the object of this use lacks, is then of the object that
   has it, and no warning.
6. **The way a local variable takes.** A local variable that is given an object in one of two ways,
   `if (found == null) { found = make(name); }`, holds after them an object of either, with what each was given.
7. **A name that a use never gives.** Where a variable holds nothing in the object of a use, and the code gives one to
   others, the name is `null` there, and the use names nothing by it, without a warning.
8. **A part without a name.** Where the list of a use is empty, the part of the query that the class adds only with
   names in it is left out, as `', ' + String.join(related, ', ')` with its comma, and the rest of the query is read.
   Before, such a part made the whole text unreadable, and it was lost without a word. A query that reads no field of
   related records, `(SELECT  FROM Lines__r)`, is one that Salesforce refuses: it is not read where the code makes
   another text.
9. **What goes together.** What ties two variables of an object, as the record of custom metadata that both are of, goes
   to the call with them. Of an object that holds one of several objects and one of several fields, which nothing ties,
   a field that its object lacks is that of the object that has it. Where one record of custom metadata names both, only
   a description of the object by its org says so: no file of a repository names `RecordTypeId` on `Opportunity`, and the
   field stays with the object. And each of the places that give a text is kept, up to 4,096 of them, where 256 were
   kept before: beyond them, objects are told apart no more.
10. **What is not known** is said where it stands: a part that the use gives and does not know, at the use, and one that
    the method does not know whatever a use gives, in the method, once.
11. **An object that a method makes for each call.** `Spool.of('Swatch__c')`, a method of another object that makes one
    of what that object holds, and a method that only asks such a one, give another object at each of their calls: what
    one use gives its object is not of that of another. That holds for up to three such methods in a row, each of which
    makes the object at one place and keeps it nowhere else. What such a method does with the object itself, as
    `own.run()` before it gives it back, or a constructor that runs the query, is read at each call of the method too.
    Where the method is one of an object that the member is handed, nothing says which one it makes: the use refers to
    each object with a reference `possible`, and no pair of an object and a field is made up.
12. **A field that the object of a use lacks.** Where the use names one object and writes the field, the field is one
    that the object lacks, as before. A field that the class gives a variable of its object, as its default or in a way
    of a condition, is left to the object that has it: nobody wrote it for the other. One that the method chooses where
    it puts the query together is named as one that the object lacks.
    And a part that stands in the query only for some uses, as `' LIMIT ' + stop` under an `if (stop != null)`, is left
    out whole for the others, with the word it begins with.
13. **Methods that call each other.** What the methods of a group that calls itself do with the variables of their
    object is said by the class, as before. A method that only asks another one for a text is not of such a group by
    that.
14. **A name that is known in part, or is one of several.** What a use gives with a part that is not known, as
    `'Mild_' + some`, chooses among the ways of a condition, and among the records of custom metadata, those that a text
    that begins so can be. A name that the code chooses with `wide ? WARM : EDGE`, or gives a local variable or a
    variable of its class, each time a text that it writes, is each of them and no other, but for `null` where it is a
    variable of the class. A method that gives back nothing but `null` gives no name. And `+ null +` puts the word
    `null` into a query, as Apex does, which can then be read.
15. **What the constructor of one object chooses together.** Where a member that is reported calls a method on its own
    object, the method is read with what every object of the class holds, and two variables go together only as one
    object holds them: the records of custom metadata that a batch job asks for with the name that also chooses its
    query give fields of the object of that query, also in a method that is handed a record. Where nothing ties the two,
    a field is that of the object that has it, and a name that none of them has is said to be of an object that is not
    known, and is not one that each of them lacks.
16. **A name that an object keeps and is asked by.** Where a variable of the class holds the name of a record of custom
    metadata, `DeveloperName = :chosen`, or the name that a method chooses a way by, the class does for that name what
    it does for the objects that hold it: it says so itself where it gives the name to each of its objects, and each
    use says it where the constructor or a method of the class is given the name there. So two batch classes whose
    variable names their record each name the object and the fields of their own record, and not those of every record.
17. **An object made by the name of its type, and an id kept as a text.** `Type.forName('Spool').newInstance()` and
    `Spool.class.getName()` hand the type to nothing that reads JSON into an object of it, so what the objects of the
    class hold stays known. And a parameter that is a text and of which the method makes an id, with `(Id) text`,
    `Id.valueOf(text)` or `Id key = text`, and then asks that for its object, is of the object of the id that a call
    gives, as an `Id` is since record 0257. `key != null ? nameOf(key) : key` gives the name, or `null`.

**What stays.** Each of these is a limit that is known:

- A method that is handed an object of such a class and runs its query does not know which one it is: the class says
  what each object can hold that the code hands on so, with its own fields, and not which call hands it.
- What a method gives an object that it is handed is given to each object that is handed to it, a name that its callers
  choose as one that is not known.
- A list that code puts a name into by the list itself, `one.fields.add(name)` outside the methods of the class that
  declares it, is not followed, and neither is one that becomes that of the object as it is, `fields = given`, or that a
  getter fills when it is first asked for. Each use of the class then refers to its object, with a reference `possible`
  in place of the fields, and without a warning.
- A method that makes its object at one of two places, or that keeps it in a static variable or a list, does not make
  one for each call: its uses are given what each of them gives.
- A method that gives back the object of another key than the one it is asked for, as a default, is read as if it gave
  the one of that key: what the other one is given is missing there. And an `Id` that the code writes with 15 characters
  in one place and with 18 in another is two keys.
- A check of the access to an object, `isAccessible()` before a query or `isCreateable()` before DML on the records that
  the object holds, that a method of the class makes does not say at the use how the statement runs.
- A test that uses a class that is no test gives no reference for what the class does with its object, and no warning.
- A list of names that a method makes of the records of its object, and that the caller reads in place, is not tied to
  the object of the query: a field is that of each object that has it.
- A use whose condition asks a field of a record against a variable of the object, as `if (one.Of__c == chosen)`, is
  read with each of the records.
- A list of other objects of the class, as the subqueries of a query builder, is not followed: a subquery that one use
  gives is read at every use of a class that holds such a list.
- A method that a class overrides is not told from the one it overrides where the object is one that the member makes.
- Two ways of a local `Boolean` of which nothing is known, which the member hands to two calls, are not tied: each call
  reads both of its ways.
- A text that more than 16 forms make at one call is cut there, and the caller says so.
- What `JSON.deserialize` makes of a text is not followed: a list of fields that is kept so in a record gives no name.
  The query then names its object, with a reference `possible`.
- Where more than 4,096 places give one text, an object is read with what another one is given beside it.

## Consequences

- `extraction-apex-each-use.test.ts` and the four files beside it that end with `-made`, `-maker`, `-kept` and
  `-named` hold the points. Tests of records 0259 and 0261 that expected the names in the class now expect them in the
  members that use it, each object with its own: none of them lost a name that the code gives.
- A reference that the class made for all uses is gone, and one for each use is there. `calls` still leads from each use
  to the class, so an answer that held the uses behind the class holds them nearer.
- In the eight public codebases the record takes 466 references away and gives 671, and 28 fewer paths are not followed.
  Most of those that go were pairs of no use, which one class of NPSP named for all of its uses. 64 of those that come are
  wrong, by the two limits above of a local `Boolean` and of a list of other objects of the class. The notes of the two
  samples have each group (`docs/research/gate/reference-sample.md` and `docs/research/gate/model-moves.md`).
