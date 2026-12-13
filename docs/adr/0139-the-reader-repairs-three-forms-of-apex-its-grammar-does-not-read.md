# 0139. The reader repairs three forms of Apex its grammar does not read

- Status: Accepted
- Date: 2026-12-09
- Decisions: none (a correction made after a snapshot of a large org, with the choices the author made in it, which
  the maintainer can strike)
- Changed by: [0155](0155-the-reader-repairs-a-statement-that-starts-with-trigger.md), in the last point of the
  consequences, as a choice of its author: a fourth form, a statement that starts with `Trigger.`, is repaired

## Context

Record [0083](0083-the-engine-parses-apex-with-tree-sitter.md) reads Apex with the grammar of
`web-tree-sitter-sfapex` 3.0.2, the latest version on npm. A class or a trigger whose file the grammar cannot read is
the error `APEX_MALFORMED` of its component, and nothing of what it refers to is read.

On 2026-12-08 a snapshot of a large org of the maintainer's own choosing had classes with that error that Salesforce
compiles. The places of the errors showed three forms of Apex that the grammar does not read, and that the second
parser of the tests, `@apexdevtools/apex-parser`, reads:

- `boolean` in front of a dot, as in `boolean.valueOf(s)`. The grammar reads `boolean` in small letters as the
  keyword of a type only, and `Boolean` or `BOOLEAN` as a name.
- `WITH USER_MODE` and `WITH SYSTEM_MODE` in a search, as in `[FIND :term RETURNING Account(Name) WITH USER_MODE]`.
  The grammar reads them in a query, and in a search only the other clauses of `WITH`.
- A target of an assignment in brackets, as in `(count) = 0;` or `(this.total) += amount;`.

None of the public codebases of the tests holds one of them: their 2,341 files of Apex have 11 that the grammar
cannot read, for other reasons, and the repair below reads none of them.

## Decision

**Where the tree of a text holds an error, the reader repairs each of the three forms at the places of errors, without
moving a character, and parses the text again.**

The statements below are choices of the author of this record. The maintainer can strike any of them.

1. **A repair keeps every character in its place and every line end** (`repaired` of `extraction/apex-reader.ts`):
   the first letter of `boolean` becomes a capital where a dot follows it, a search mode and the brackets around a
   target become white space. So every place of the tree is a place of the text as it was written, and the text of
   every node is read from the text as it was written (`textOf`): a name keeps the small letter it was written with.
2. **Only at the places of errors.** A `boolean` is repaired where its node lies in or next to a place where the
   parser gave up or made something up, and the brackets where their span from `(` to the end of the operator does. A
   search mode is repaired where `WITH` starts a node of an error in the body of a search, or right after the body
   where the mode follows `LIMIT`, and `USER_MODE` or `SYSTEM_MODE` follows it, also after a comment. A `WITH` in a
   query is never repaired: a query reads its mode where Apex has it, and one after `ORDER BY` is not Apex. A text
   without an error is parsed once, as before.
3. **Brackets around a target** are a `(` whose `)` is followed by an operator that assigns: `=` where neither `=`
   nor `>` follows it, or one of `+=`, `-=`, `*=`, `/=`, `|=`, `&=`, `^=`, `<<=`, `>>=` and `>>>=`. Only where a
   statement or an expression can start is a `(` one: at the start of the text, after `;`, `{`, `}`, `)` of a
   condition and `else`, and after `=`, `(`, `,`, `?` and `:`. A `(` after a word or a name opens the brackets of a
   call or of a keyword such as `if`, and one after another operator, as in `1 + (n) = 2`, holds no target. `do` is
   not on the list, as Apex takes a block after it. Strings and comments are stepped over.
4. **The repaired tree is read where it holds no more errors than the one before.** The text is repaired and parsed
   again up to four times, as one repair can bring to light a place another error hid. What still does not parse is
   `APEX_MALFORMED` at the first place of the repaired tree. The tree of the text as written is not read then: the
   parser often gives up at a form the repairs read, and the place would name Apex that Salesforce compiles. In
   `(n) = 1; { (n) = 1; }` at the end of a class, which lacks its last brace, the tree of the text as written fails at
   the first `(n)`, and the repaired tree where the brace is missing. Every place of the repaired tree is a place of the
   text as written (point 1).
5. **The text of a query or a search that Apex builds at run time is repaired the same way**, so `Search.query` of a
   text with `WITH USER_MODE` names what the search returns.
6. **A search keeps its mode.** The repair takes the mode out of the text, and the reader gives it to the search that
   holds its place, as written (`Search.mode`), in a text that Apex builds too. The resolver takes it as it takes the
   mode of a query (record [0130](0130-the-sharing-of-a-class-and-how-a-statement-runs.md)): what the search reads runs
   as its `WITH` says, before the mode a call of `Search` gives it and before a check. The second parser reads the mode
   of a search, and the tests hold both readers to the same model.
7. `WITH SECURITY_ENFORCED` in a search is not repaired. The second parser does not read it either, and it was not
   seen in an org.

## Consequences

- A class or a trigger that holds one of the three forms is read like any other. The tests hold each form against the
  second parser, which lowers the text as written into the same model.
- A search with `WITH USER_MODE` or `WITH SYSTEM_MODE` is marked as a query with it is. Record 0130 said that a mode in
  a search is not seen, and that a class with one does not parse: that point is changed.
- Not verified on the large org: a snapshot of it analysed with this change will show how many classes are still
  `APEX_MALFORMED`.
- Another form the grammar does not read stays `APEX_MALFORMED`. A form is repaired only where it was seen in an org
  and the second parser reads it.
