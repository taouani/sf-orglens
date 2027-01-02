# 0264. A property, a flag and a field by its name are read as what they hold

- Status: Accepted
- Date: 2027-01-02
- Decisions: none (the first of two parts of the fourth of the six steps that the maintainer chose on 2027-01-01 for a
  third round of fewer warnings, with the choices the author made in building it, which the maintainer can strike)
- Changes: [0235](0235-a-variable-of-a-class-holds-what-the-code-of-its-file-puts-in-it.md), in point 1: a property that
  only keeps a value is followed; [0259](0259-a-variable-of-a-class-holds-what-the-code-gives-it.md), in point 3: a
  public property of a text is one that code outside the snapshot can fill only where a page names it; and
  [0173](0173-a-flag-that-a-call-hands-a-method-chooses-its-ways.md): a call can hand a method the answer of a condition

## Context

Four things that a snapshot holds the answer to were read as not known, each with a warning or with names that the code
never puts together:

- **A property.** `List<String> rims { get; set; }` holds what the code gives it as a variable does, and the code of many
  classes writes each of its variables so.
- **A flag.** `Boolean wide = name == 'Swatch__c';` and then `wide ? 'Red__c' : 'Brim__c'`: the condition itself chose
  the way of a call, the variable that holds its answer did not, so each call was read with both ways.
- **A field of a record of custom metadata by its name.** `rule.Aim__c` gives the texts that the records hold (decision
  record [0092](0092-the-resolver-of-apex-reads-what-custom-metadata-holds.md)), and `rule.get('Aim__c')` gave nothing.
- **The object of the records of a list.** `swatches.getSObjectType()` was not known, also where the list is declared as
  `List<Swatch__c>` or where a call hands it such records. Code asks for it to put the name of another object together,
  as the one that holds the shares of the records.

## Decision

**What the code keeps, or asks for, in one of these ways is read as what it holds.**

1. **A property that only keeps a value** is a variable of its class, with the rules of records 0235, 0259 and 0261: one
   whose accessors have no code, `{ get; set; }` or `{ get; private set; }`, and one whose getter gives back what the
   property itself holds, also where it fills it first, as `{ get { if (rims == null) rims = ...; return rims; } set; }`
   does. One with code in its setter, or whose getter makes another text of what it holds, is not followed. A Visualforce
   page can give a public property a value. So where an expression of a page or a component names it, and its class is
   the controller or an extension of one, the value can be one that is not known, as that of a `global` one can.
2. **A flag that keeps the answer of a condition** chooses the ways as the condition does. A local `Boolean` that is
   declared with a condition and never assigned again says what the condition says, also through `!`, `&&` and `||`. A
   call that hands a method a condition, or such a variable, hands it `true` under what holds where the condition does,
   and `false` under what holds where it does not. And a variable of a class of the type `Boolean` is followed as a text
   of the class is (record 0259), with the texts `true` and `false`: what a constructor works out of the name it is
   given, or a use hands it, chooses the ways of the methods of that object.
3. **A field of a record of a custom metadata type that `get` names** gives what `record.Name` gives, where each name
   that the text can be is known: each under the conditions of its name, and under that of its record, so that two fields
   read on one variable go together only as one record holds them. Where a name is not known, or the names and records
   give more than 1,024 texts, the value is not known.
4. **The object of a list.** `getSObjectType()` of a list is the token of the object it is declared with, or of that
   which a call hands. A condition on the name of an object that the code writes, as `name.endsWith('__c')` or
   `name == 'Swatch__c'` with the name of a `List<Swatch__c>`, leaves the one way that holds for it, and one on the name
   of the object that a call hands chooses the way of each call.

**What stays.** Each of these is a limit that is known:

- A getter that gives back something that is not known and never what the property holds, with a setter without code, is
  read with what the code gives the property.
- A flag that code outside the methods of its object sets, `one.wide = true`, or that a method sets that gives back its
  own object, chooses no way: both are read.
- A flag that a method gives back, `static Boolean isWide(String name) { return name == 'Swatch__c'; }`, chooses no way.
- A condition that asks a text of the class whether it is `null` or how it ends chooses no way of an object.
- A field that `get` names of a record that a parameter of the type `SObject` holds is not known.

## Consequences

- `extraction-apex-answers.test.ts` holds the points. One test of record 0235 held that a property is not followed. It
  holds now that one is, and that a `global` one is not.
