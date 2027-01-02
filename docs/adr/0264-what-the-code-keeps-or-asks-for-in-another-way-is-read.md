# 0264. What the code keeps, or asks for, in another way is read

- Status: Accepted
- Date: 2027-01-02
- Decisions: none (the first of two parts of the fourth of the six steps that the maintainer chose on 2027-01-01 for a
  third round of fewer warnings, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 1: a property that
  only keeps a value is followed; [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md), in point 3: a
  public property of a text is one that code outside the snapshot can fill only where a page names it; and
  [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md): a call can hand a method the answer of a condition

## Context

Seven things that a snapshot holds the answer to were read as not known, each with a warning or with names that the code
never puts together:

- **A property.** `List<String> rims { get; set; }` holds what the code gives it as a variable does, and the code of
  many classes writes each of its variables so.
- **A flag.** `Boolean wide = name == 'Swatch__c';` and then `wide ? 'Red__c' : 'Brim__c'`: the condition itself chose
  the way of a call, the variable that holds its answer did not, so each call was read with both ways.
- **A field of a record of custom metadata by its name.** `rule.Aim__c` gives the texts that the records hold (decision
  record [0092](0092-the-resolver-of-apex-reads-names-held-by-metadata.md)), and `rule.get('Aim__c')` gave nothing.
- **The object of the records of a list.** `swatches.getSObjectType()` was not known, also where the list is declared as
  `List<Swatch__c>` or where a call hands it such records. Code asks for it to put the name of another object together,
  as the one that holds the shares of the records.
- **The records of a list.** A local list that takes records from a list of the class held records of any object, and so
  did a list of the class that is given such a local one.
- **Columns that settings hold.** Code asks for the settings of an object, keeps them in a map by their column, and a
  helper puts the keys of the map into the text of a query. Each step was read alone, and together they were not known:
  the field that holds the column is named by a parameter, the records are asked for with a list of one text, a key is
  written twice into one text, and a map without an entry left some parts of what is written for each key.
- **The records of a batch job in a list.** What `start` of a batch job gives back says the object of the records that
  `execute` is handed, also where a variable of the class holds the text of the query. Where the code adds them to a
  local list and updates the list, nothing said it any more.

## Decision

**What the code keeps, or asks for, in one of these ways is read as what it holds.**

1. **A property that only keeps a value** is a variable of its class, with the rules of records 0235, 0259 and 0261: one
   whose accessors have no code, `{ get; set; }` or `{ get; private set; }`, and one whose getter gives back what the
   property itself holds, also where it fills it first, as `{ get { if (rims == null) rims = ...; return rims; } set; }`
   does. Where its getter puts something beside the name that the property holds, as `return 'Hue__c, ' + rim;` does, or
   writes the name in another way, as `rim.trim()` does, each use names what it gives the property, and the class names
   what the getter writes, with a field that is not known. One with code in its setter, or whose getter makes another
   name of what the property holds, as `rim + '__c'` and `rim.left(8)` do, is not followed. A Visualforce page can give
   a public property a value. So where an expression of a page or a component names it, and its class is the controller
   or an extension of one, the value can be one that is not known, as that of a `global` one can.
2. **A flag that keeps the answer of a condition** chooses the ways as the condition does. A local `Boolean` that is
   declared with a condition and never assigned again says what the condition says, also through `!`, `&&` and `||`. A
   call that hands a method a condition, or such a variable, hands it `true` under what holds where the condition does,
   and `false` under what holds where it does not. And a variable of a class of the type `Boolean` is followed as a text
   of the class is (record 0259), with the texts `true` and `false`: what a constructor works out of the name it is
   given, or a use hands it, chooses the ways of the methods of that object. A condition on a text that an object keeps
   as it is made with chooses its ways in the same way where it asks what the text contains, or how it starts or ends,
   and where a local variable of the method holds the text.
3. **A field of a record of a custom metadata type that `get` names** gives what `record.Name` gives, where each name
   that the text can be is known: each under the conditions of its name, and under that of its record, so that two
   fields read on one variable go together only as one record holds them. Where the calls of a method give it the name,
   the value holds that of each custom field of the type that is a text in the code, for the calls that give its name,
   and is not known for a call that gives another. Where a name is not known otherwise, or the names and records give
   more than 1,024 texts, the value is not known.
4. **The object of a list.** `getSObjectType()` of a list is the token of the object it is declared with, or of that
   which a call hands. A condition on the name of an object that the code writes, as `name.endsWith('__c')` or
   `name == 'Swatch__c'` with the name of a `List<Swatch__c>`, leaves the one way that holds for it, and one on the name
   of the object that a call hands chooses the way of each call. A name that is put together of it, as
   `name + 'Share'`, and that a member hands a helper with the records of it, is that of each call too.
5. **The records of a list** are followed from a list of a class into a local one, as `more.add(swatch)` in a loop
   through it puts them there, and back. What one constructor or one member gives the variables of an object goes
   together also in what the class itself reads, where Salesforce runs it and no use is read: a flag or a text with the
   name of the object it was worked out of, and with records that only some of the uses give. And what one `new` gives a
   variable of each object that it makes, in a method that keeps the objects or gives them back, is in the list of each
   object that adds it there, beside what the uses of that object add.
6. **A query that asks for records with a list of one text**, `IN :new List<String>{ name }`, asks for those of the
   text, also where a method hands its parameter to another one in such a list, and one with `NOT IN` of such a list
   asks for those of any other text.
7. **What a helper makes of a list, or of the keys of a map, that it is handed** is made of the one list that the call
   gives: each place where it writes an item into one text holds the same item, and for a list that holds nothing all of
   them are empty together. The texts that the code makes of one such list
   after another are of one form, however many items each holds and whatever the code writes around each, so that the
   settings of many objects are followed for each call.
8. **A path is no name of a field.** `fields.getMap().get('Tile__r.Brim__c')` gives `null`, so it names nothing and is
   no warning. Where code gives `name + 'Spare'` for an alias only for some names, and the text that is read holds the
   alias of a path, which no query can hold, the query is read with the alias as one name.
9. **What the code adds to a list only for a record that the snapshot does not hold** is not in the list (decision
   record [0255](0255-a-name-stays-with-the-query-that-the-code-puts-it-in.md)), also where the code writes characters
   beside what the record gives, as `rims.add('toLabel(' + rim + ')' + rule.Coat__c + 'Spare')` does (`plus`). The last
   of them were read as the name of a field.
10. **A query whose select list holds nothing**, since only a record that the snapshot does not hold would add a name to
    it, is read with a field that is not known in its place, so that its object and the fields of its conditions are
    named. It is read so only where no other text of the same query can be read.
11. **The ways of a list of columns are one text.** What the settings hold for each of several names makes a way of the
    list for each of them, and a query that holds three such lists would have as many texts as there are choices of one
    way of each. So where `String.join` puts a comma between the items of a list that can be more than one way, and a
    way holds more than one column, the ways become one text that names each column of them. A column that only some of
    the ways hold stands there under the conditions of those ways, and goes with its comma where a call rules them out.
    Ways that hold anything but columns, and ways of one column each, stay texts of their own. Where a call leaves
    nothing of a list, the separator that the code puts behind it is left out too, as `String.join` writes one between
    two items only, and the fields that a search returns are read where one is left. The records that a loop puts into a
    map or a list make one way for each condition, also where a column is in the records of another name as well.
12. **A key goes with the record under it.** In a loop through the keys of a map that holds records of custom metadata,
    what the code makes of the key, and of a field of the record that the map gives for the key, goes together only as
    one entry of the map holds the two, also in a helper that is handed the map. The texts that differ only in what such
    a record holds are of one form, as those that differ in a key are.
    A condition on the record, as `if (rule.Gloss__c == 'a')` or `if (tones.get(rim).Is_Lit__c)`, holds for the key as
    well: what the code adds under it is made of the keys whose records meet it, and where none does, of none. It was
    made of every key, and a query of three lists of columns then had more forms than a value is followed with, so that
    names of it were lost without a warning.
13. **The records of a batch job** keep their object in a local list or a map that the code adds them to, also where a
    variable of the class holds the text of the query that `start` gives back.

**What stays.** Each of these is a limit that is known:

- A getter that gives back something that is not known and never what the property holds, with a setter without code, is
  read with what the code gives the property.
- A flag that code outside the methods of its object sets, `one.wide = true`, or that a method sets that gives back its
  own object, chooses no way: both are read.
- A flag that a method gives back, `static Boolean isWide(String name) { return name == 'Swatch__c'; }`, chooses no way.
- A condition that asks a text of the class whether it is `null` or how long it is chooses no way of an object, nor does
  one on the name that `String.valueOf(swatches.getSObjectType())` gives of a list of the class: each object is read
  with the names of both ways.
- A helper that is handed the names of two fields which belong together, and asks a record for each, is read with each
  pair that two calls could make.
- A class is not known to be one that JSON fills where a variable or a parameter carries its name to `Type.forName`, as
  `String name = Hue.class.getName();` does. Where both stand in one expression, it is.
- A field that `get` names of a record that a parameter of the type `SObject` holds is not known.
- A field that a parameter names and that the code writes only as a token, `Tint_Rule__mdt.Aim__c`, is not known.
- In one method that fills a map under a key which `get` of a record names, `tones.put((String) rule.get(asked), rule)`,
  and goes through its keys, a key goes with each of the records. A helper that is handed the map reads the two
  together.
- Of a map of texts that the code puts together of two fields of each record, a key goes with each of the texts, and a
  part of what is made of them is not known.

## Consequences

- `extraction-apex-answers.test.ts` and `extraction-apex-kept-columns.test.ts` hold the points. One test of record 0235
  held that a property is not followed. It holds now that one is, and that a `global` one is not.
