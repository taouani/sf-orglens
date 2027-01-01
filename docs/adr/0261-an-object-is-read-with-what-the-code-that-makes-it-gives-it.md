# 0261. An object is read with what the code that makes it gives it

- Status: Accepted
- Date: 2027-01-01
- Decisions: none (a correction of the fourth of the five steps that the maintainer chose on 2026-12-30 for fewer
  warnings, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md): a member reads the texts of an object
  that it makes from what it gives that object, and no longer from what every object of the class is given; what one
  record gives two variables of an object stays together; a text that objects made at many places hold is kept once.
  [0220](0220-the-resolver-follows-every-text-that-records-hold-in-a-field.md): pairs of more texts than are put together each with
  each are tied by the variable that names the fewest records

## Context

Record 0259 reads a variable of a class with what the code of the snapshot gives it. It was merged before it was measured
on the snapshots of a large org, and the measurement, on a copy of them, found more warnings than before it, not fewer.
Nearly all of them came from one kind of class, which the public codebases hold only in small: a class that puts queries
together, takes the object and a condition of its query from one record of custom metadata, through an object of another
class, runs the query itself, and is used at hundreds of places, each of which hands on the name of the record that it
was given.

```apex
public class Hue {
  public String chosen;
  public String rim;
  public static Hue get(String name) {
    Tint_Rule__mdt rule = [SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE DeveloperName = :name];
    Hue made = new Hue();
    made.chosen = rule.Of__c;
    made.rim = rule.Aim__c;
    return made;
  }
}
public class Sorter {
  String chosen;
  String rim;
  public Sorter one(String name) {
    Hue hue = Hue.get(name);
    chosen = hue.chosen;
    rim = hue.rim;
    return this;
  }
  public void run() {
    Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null');
  }
}
```

Three things went wrong there. The object of each record was read beside the field of each other record, since the
record that holds both was no longer known where the second class read them. A member that made an object read what
every object of the class is given, and not what it gave its own. And every text was kept once for each place that uses
the class, so that lists passed their limits, the rest was cut, and at the size of that org the analysis ran out of
memory. A made-up project of that form, with some two hundred places and a hundred records, takes more than 7 GB with
record 0259 and does not end.

## Decision

**A member reads an object that it makes with what it gives that object, what one record gives an object stays together,
and a text of a class is kept once however many places give it.**

1. **In the member that makes it.** A member follows the texts that the variables of an object hold which it makes with
   `new`, which a call gives back to it, or which a class keeps in a variable for it: what the member gives them, and what
   the methods that it calls on the object give them, in the order of the code. A text that a method of the object reads
   is the one that the object holds then. Only where the member hands the object to code that is not followed is it read,
   as before, with what every object of its class can hold.
2. **A list of such an object.** A list of an object that a member makes and hands to nothing holds what its class gives
   every object, the items it starts with and those its constructor adds, and what the calls of the member add. Where no
   call of the member gives it an item, it is empty, whatever another member gives an object of its own.
3. **The record of an object.** What one run of a member gives the variables of an object that it makes, under the
   condition that a variable of its own holds a record of custom metadata, goes together as that record holds it. The tie
   is the place where the variable is declared, which is the same each time the code is read, so what two uses give two
   objects of the class is told apart by the record alone. And the name of a record that a query of a method asks for
   (`WHERE DeveloperName = :name`) ties what the method gives the variables of its object, as every other parameter of it
   does since record 0259. So `Sorter.run` above reads each object with the field of its own record, whether the method
   that makes the object finds the record by a query, by `getInstance` or in a loop through `getAll().values()`, or a
   constructor finds it by a query or by `getInstance`. Of an object that the member makes before a loop, the record
   of a round ties only what one line of statements gives it: the statements that a round runs all or none of. A line
   is of a way of an `if`, of a `when` of a `switch`, of the body of a loop,
   of what a loop does after each round, of a clause of a `try` or of an arm of a condition (point 12), and goes
   through what stands in it in any case, also a block of its own, the block of a `try` and that of `System.runAs`.
   What follows a statement that can leave the line before its end is another line: a statement that holds a `return`,
   a `break` or a `continue` of a loop around it, not of a loop inside it, or a `throw` that no `catch` inside it
   takes, where a `catch` of a `try` around it does. Without one, a `throw` ends the member. The block after `finally`
   runs however its `try` ends, so it stands in the line that the statement starts in, and so does what follows a
   `try` that nothing leaves. What a call gives the object is of the line of the call where its method gives the
   variable whichever way it takes, and of no line where the method can leave the variable as it is. What two lines
   give such an object is of two records, as where a loop reads one setting in one round and another in the next.
4. **One text of many places.** A text that a variable of a class holds for the objects that the code makes at several
   places is kept once: with the places, the members that give it and the calls that do, each as a list of at most 256.
   Beyond them the text says no place. Two texts of one place still go together, and a text of one place with none of
   another. A list of a class takes at most 4,096 items, which is more than is followed of it, and is one that can hold
   something else beyond them. What is kept for an object that asks for a list says nothing of that object, so it is kept
   once for all. And where a later member gives a text that the class holds already, the text is handed on again, with
   all its givers, to the code that was handed it before.
5. **Pairs of many texts.** Where two values are more pairs of texts than are put together each with each (record 0220),
   the pairs that a variable ties are found by the one variable, among those on which each text of both is made under a
   condition, that names the fewest records. A condition that names the places of the objects, or the calls, names as
   many for each text as there are, and was asked first for every pair before. Of two that name as many, the one that
   ties fewer pairs is asked: where a loop through the records finds the one of a name, each text names a record of
   its own, and all of them the one place that makes the object, which ties every pair.
6. **A field beside an object that nothing holds it together with** (record 0259) is left out where the snapshot knows
   it on another object that the same use reads it of, also where that other object and the field are held together. A
   text that a call gives a method is such a field beside what a variable of a class holds of the object that the call
   is made on. A field that Salesforce gives custom objects, as `Name` or `OwnerId`, is one that a custom object can
   have which the org did not describe, and so is a field that Salesforce gives the share object of a custom object, as
   `ParentId`, for an object `Name__Share`: such a field is sorted to that object, and not left without one.
7. **A search** that a class puts together of what its variables hold is sorted as a query is: each object after
   `RETURNING` with the fields in its brackets.
8. **An empty field of a record.** Where a record of custom metadata leaves a field without a value, a text that the code
   makes of it is `null` there, and the other fields of the record are read as they are: the object that the record
   names is still read where its condition is empty.
9. **A loop that counts.** A name that a loop makes with its counter, `'Tile_' + i + '__c'` for `i` from 1 to 3, is read
   for each number, where the code writes both ends and the step is 1, for at most 16 rounds. Where an end is not
   written, the number is a part that is not known. The number is one in a round: where a round writes the counter
   twice, both names are of that round, and four rounds make four texts and not sixteen. Before, a text that started in
   one of two ways by an `if` on something that is no parameter passed the 16 forms that are followed so, and its first
   names were left out with a reference `possible` alone. Each number makes a form of its own: a text that starts in
   one of several ways and gets a part in each round has a form for each way and each number, and where these are more
   than the 16 that are followed, the value is cut as any other. Some of its forms are read, and a reference `possible`
   to the object says that a field is not known, or the warning `PATH_NOT_FOLLOWED` where the text is put together in
   the call that runs it. No name is lost in silence.
10. **Calls that give two texts.** That calls give both texts of a pair holds the pair together only where one call gives
    each. Where several calls give a text, as for what an object holds that another class keeps for every caller, each of
    them can give another text of the other one, and the pair is sorted by the fields that the snapshot knows (point 6).
    Before, two lists of calls that differed were taken for a tie, and a condition that one use adds was read on the
    object of every use. Where no object of the pairs is known to have the field, one warning says that nothing says
    which object it is a field of, in place of a reference for each object.
11. **A text that stands for others** (record 0255), which a value of more than 16 forms becomes where the forms differ
    by parts that the code can leave out, keeps one list of conditions for all its pieces. Each piece now keeps as well
    which of them it was not made under before the texts became one (`Piece.apart`), so the object and a field of such a
    text are asked what holds them together as those of a text that is followed are. Before, every piece of it went with
    every other: a class that puts its query together of an object and of conditions that its callers add, with an
    optional `WHERE` and an optional `LIMIT`, was read with the conditions of one use on the object of another as soon
    as it had more than 16 forms. The mark goes with the piece where its conditions are told anew, and a piece that is
    written again without it goes with the rest of its text, as before. A condition that is added to such a text is one
    that each of its pieces is made under from then on.
12. **One arm of a condition.** What a call in one arm of `?:`, or behind `&&`, `||` or `??`, gives an object is one of
    two ways, as the branches of an `if` are: the object holds what the arm gives it, or what it held before. That is
    so in the condition of an `if` or of a loop as well. Where the condition before `?`, or the left side of `&&` or
    `||`, is one on a parameter (record 0170), the way is made under it, so what the arm gives two variables of the
    object stays together. Before, what the arm gave was taken as given in any case. And what stands after `&&` is
    read under the condition that the left side holds, what stands after `||` under the one that it does not, as an
    arm of `?:` is read under its condition: a query there that runs for the records of one kind is read for those.
    That holds for a condition on a parameter or on a record. What the left side says of a local variable does not
    narrow the variable on the right side, as an `if` or `?:` narrows it ("What stays").

**What stays.** Each of these is a limit that is known:

- Only the variables of an object that hold a text are followed in the member that makes it, and a list only as point 2
  says. An object that a member is handed by a caller is read with what every object of its class holds.
- A class that runs its query itself is read by that method, with what every object of the class holds, and not once for
  each use: the first 16 forms of the text are read, and one warning says that there are more. Reading such a method
  again for each use would say which use runs which query. It is not built.
- An object that a class keeps in a static map under a key is not tied to that key, and the record that the run which
  made it gave it does not hold its texts together once the map hands the object on. The fields are sorted by the
  objects that have them (point 6): a field that two of the objects have is read of both, and a method that no use
  calls for such an object is still read with it.
- A field beside an object that nothing of the code ties it to is sorted by what the snapshot knows (point 6), also
  where the code makes the object that holds both at one place: a field that this object lacks is left to the object of
  another place that has it, and is not reported. A rule that read such a pair as its place gives it was built and
  taken out again. Asked for every pair of every text of a query, it took more memory on a large project than the
  analysis has, it decided hardly a pair there, and one form showed it wrong.
- A text that several members give, each to an object that it makes, is read of the object that another member makes
  as well: only a text of one giver is left out there. Leaving it out for several givers was built and taken out again.
  It took away references of code that never runs, and on a large project also a few right ones, where the list of
  those that give a text did not hold the member that reads it.
- The ways of an `if` or a `switch` in a round of a loop are a line each. Where each of them gives an object that is
  made before the loop both of its names, the name of one way is read beside the name of another, as before this
  record. And an object that a round makes and that leaves the loop through another variable is not followed.
- The record of a round ties only what a line gives an object that the member makes. What a round gives two local
  variables that are declared before the loop (record 0171), or two variables of the object whose own code holds the
  loop, a constructor or another method of it, is read of every record: the object of one record stands beside the
  field of another, which is then a field that is not known, and no warning says so. It was so before this record. A
  made-up class of the last measurement showed it, and a test holds it.
- The condition of a `do` loop is read in the line around the loop, though a round of the loop around it can leave
  in the body before it: what a call in that condition gives the object is then held together with what the round
  gave before the loop. What a `for` does after each round is a line of its own.
- The left side of `&&` or `||` that compares a local variable with a text does not narrow the variable for the
  right side: a query there of a text that the variable holds is read for each text it can hold, also the one that
  the left side rules out. An `if` or `?:` with the same condition reads the one alone.
- Of the variables that can tie the texts of two forms, the one that names the fewest records is asked (point 5), and
  the one that ties fewer pairs only where two name as many. Where two records hold one text, as two that name the
  same object, the texts name more records than places, so the one place that makes every object is asked: above
  the limit of pairs some objects then lose their field, with a `possible` reference and a warning (point 9). It was
  so before the draw was decided by the pairs.
- What the ways of an `if` or the arms of a condition give two variables of an object goes apart after them where the
  condition is none on a parameter: the object of one way is read beside the field of the other, as the texts of two
  local variables are (record 0170).
- A text that starts in one of several ways and gets a part in each round of a loop that counts passes the 16 forms
  where the ways times the rounds are more. Then a name of a way to start, which was read before the counter was
  followed, or a name of a round can be left out, and point 9 says how that shows. The measurement on the org found
  such names in a text that a method gives back and that goes through a list. Counting the numbers of a counter as
  one form was built and taken out again: it read those names where the loop stands in the member, not where a
  method gives the text back, cost time and memory on a large project, and added a reference `possible` behind a loop
  of 16 rounds and four conditions where every name was read.
- An item that a method of a class adds to a list of its own without being handed it, as a query builder adds a field
  only where a call asks for it, is held for every object of the class (record 0259), also for an object that a member
  makes and that never calls the method. Where the class gives the text back to that member, the field is read of the
  object of the member, and is a field that is not known where the object lacks it. Where the class runs the query
  itself, the field is sorted to an object that has it.
- What a member adds with `+=` to a text that a variable of its object holds is not followed: the text has a part that
  is not known from there on.
- The statements of one line are taken to run together, and those of a `try` to its end or not at all, as for a local
  variable: a call between two assignments that throws, so that a `catch` runs with the first alone, is not seen. A
  `throw` that no `catch` of the member takes is taken to end what the member does with its objects: a block after
  `finally` that reads one then, and an object that a class keeps and that other code reads after a caller took what
  was thrown, are read as if the line had run whole.
- More than 256 places, members or calls of one text are not told any more, and a text of an object made at one of them
  can then stand beside the text of an object made at another, as before record 0259. Of two places that give one text
  under two calls each, a call of one place is taken to go with the other place too.
- A variable of a class that holds a text from its declaration and that only some uses give another one is read with
  both. A value that the code sets to `null` is a text of no character where it is put beside others.
- A name that a helper makes by walking the parts of a path (`path.split('\\.')`, then `get` of each part) is not
  followed, though the caller knows the path. A condition that a method adds to a variable of a class which starts as an
  empty text (`rim += ' AND ...'`), and that another method puts behind a query written in one piece, is not read,
  and nothing says so. Both were so before record 0259.
- A relationship that a loop makes with its counter, `one.getSObject('Seam_' + i + '__r').get('Hem__c')`, names the
  relationships and not the field behind them. A loop whose end is a field of a record says nothing.

## Consequences

- `extraction-apex-made-objects.test.ts` holds the points, with the form above at 64 places and 42 records, which passes
  the limit of pairs and the limit of items, where a query finds the record and where a loop does. On the code of
  record 0260, 37 of its 59 tests fail and 16 pass, and the process ends there for lack of memory before the others are
  done, at the variable of a class that 4,100 places give a text. Two tests of `extraction-apex-texts.test.ts` hold
  points 5 and 11. For each rule of the lines of a round and of the arms of a condition, a test fails where the rule is
  taken out or turned round, but for one: that the block of `System.runAs` hands on what leaves it, which no form was
  found to read differently without, since the statement in the block that leaves ends the line already.
- A made-up project of the form above with some two hundred places and a hundred records is read in 11 seconds with
  less than 1 GB, each object with the field of its own record and no warning, and in 5 seconds where a loop finds the
  record.
- On the eight public codebases the analysis finds 178 references it did not find before, at 68 places, and 131 of
  before are gone (317,952 to 317,999). The warnings `PATH_NOT_FOLLOWED` are 1,895 (1,893 before) and
  `RELATIONSHIP_GUESSED` 326 (330). Each place was read beside its code. Most of what is gone are fields that a query
  builder was read with on the object of another use, and objects that were `possible` and are named now. In PMM the
  warnings rise from 37 to 44: a member that makes its query builder now reads the object, and a child relationship of
  the query that is not known is a warning of its own. Of the new references, 41 are wrong, by limits that stay: 33 at
  two methods of a rule of a filter of NPSP, which only a rule made from a record runs and which are read with the
  objects and the fields that another class gives the rules that it makes (a text that several members give); a field
  that a query builder adds only where a call asks for it, at two places where a member makes the builder and does not
  ask; and `Name` and `RecordTypeId` of three objects at a place where record 0259 already crossed the objects and the
  fields of a field mapping ([reference-sample.md](../research/gate/reference-sample.md), section "Record 0261"). Point
  12 moves one place: a method of NPSP that asks `parent instanceof Opportunity && parent.get('CampaignId') != null`
  of each record it is handed reads three fields, each on its object, where its calls read them before, six of
  fifteen times on the object of another line. The
  number of a round in point 9 and points 10 and 11 move no reference and no warning of these codebases as a repository
  is analysed: the measurement on the org found their forms, and tests hold them, which fail without them. Without the
  model of the standard objects, as the draws of the samples see the codebases, five wrong references of record 0259 go
  by points 10 and 11, conditions of one use of a query builder on the object of another. With the model, four of them
  stay: it knows their fields on those objects, and a field that its object has is not sorted out.
- An analysis made before this change has to be made again (`orglens analyse <source>`). On the machine that the author
  measured on, NPSP takes 66 seconds and 1.8 GB (54 seconds and 2.0 GB before) and PMM 41 seconds and 1.3 GB (32
  seconds and 1.0 GB). The others take as long as before.
- The change was measured on a copy of the snapshots of the org each time its analysis changed, and before it was
  merged. One measurement found the rules that "What stays" names as built and taken out again: with them the largest
  of the snapshots could not be analysed in the memory that Node.js gives a process. Nothing of that org is in the
  repository.
