# 0155. The reader repairs a statement that starts with Trigger

- Status: Accepted
- Date: 2026-12-10
- Decisions: none (issue 112, which work package 2 of the plan of the correctness gate corrects, with the choices the
  author made in it, which the maintainer can strike)

## Context

The grammar of `web-tree-sitter-sfapex` 3.0.2 (record [0083](0083-the-engine-parses-apex-with-tree-sitter.md)) reads
`trigger` as a keyword, in any case of its letters, where a statement starts. A statement that starts with `Trigger.`,
such as `Trigger.new[0].addError('x');`, `Trigger.new.size();` or `trigger.old[0].Name = null;`, is then an error of
the tree, in a trigger and in a class, and the reader makes the whole file `APEX_MALFORMED`: nothing of what it refers
to is read. Inside an expression, as in `Account a = Trigger.new[0];` or `for (Account a : Trigger.new)`, the grammar
reads `Trigger` as a name. Salesforce compiles both. The review of pull request 111 found it, and issue 112 holds it.

Record [0139](0139-the-reader-repairs-three-forms-of-apex-its-grammar-does-not-read.md) repairs three other forms of
Apex the grammar does not read, at the places of errors and without moving a character, and repairs a form only where it
was seen in an org and the second parser of the tests, `@apexdevtools/apex-parser`, reads it. This form was not seen in
an org: none of the public codebases of the tests holds one, and no snapshot of an org was checked for it. The plan of
the correctness gate asks for the issue to be corrected, with a case of the fixture project.

## Decision

**Where a keyword `trigger` is a part of an error of the tree and a dot follows it, the reader makes its first letter
`_` and parses the text again** (`repaired` of `extraction/apex-reader.ts`).

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **The repair is the fourth form of record 0139, with its rules.** It keeps every character in its place, so the
   places of the tree are those of the text, and the name is read as written (`textOf`): `Trigger`, `trigger` or
   `TRIGGER`. `_rigger` is a name of the same length that the grammar reads, and no name of Apex, so the resolver never
   sees it. A text without an error is parsed once, as before, and the repaired tree is read where it holds no more
   errors than the one before (point 4 of record 0139).
2. **Only a keyword the grammar put inside an error, with a dot after it**, white space and comments stepped over. The
   keyword that declares a trigger is followed by its name, never by a dot, and is never repaired.
3. **In a class too.** A class can name `Trigger.new` in a statement, as a handler of a trigger does, and the grammar
   reads it there as in a trigger. Salesforce compiles such a class.
4. **The fixture project has a new trigger, `InvoiceLineLimit`**, whose statement starts with `Trigger.new[0]`, and
   answer key v5 keys its two references. No file that version 4 keys changed. The second parser reads the trigger and
   the statements of the issue to the same model as the reader of the engine, which the tests hold.
5. **The last point of the consequences of record 0139 is changed**: a form is repaired where it was seen in an org, or
   where an issue the plan of the gate corrects names it, and in both cases only where the second parser reads it.

## Consequences

- A class or a trigger with a statement that starts with `Trigger.` is read like any other. Its references, such as
  the fields it reads on `Trigger.new`, are found, and the component is no longer `APEX_MALFORMED`.
- Other words at the start of a statement were checked by hand with the grammar, in a class, after the repair, and no
  test holds the check: the names of the system classes of Apex, such as `Database`, `Schema`, `System`, `Test`, `Type`,
  `Search` and `JSON`, the types of values, such as `String`, `List`, `Map`, `Set`, `Id` and `Object`, and the words of
  a query and of a modifier, 109 in all. Each is read where it can be a name. The words the grammar refuses there are
  keywords of Apex, such as `insert`, `static`, `void`, `switch` and `new`. Whether Salesforce refuses each of them
  there too was not checked.
- Not verified on the test org: the new trigger is deployed with the next run of "Live org" with the step
  `deploy and read`, which shows whether Salesforce takes it and what the Dependency API reports of it.
- Not verified on a large org: whether its snapshots hold such a statement. One that does showed the class or the
  trigger as `APEX_MALFORMED` before this change.
