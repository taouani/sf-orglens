/**
 * The syntax of Apex as the analysis sees it, and what a reader of Apex has to offer (decision record 0083).
 *
 * A parser builds a tree of its own. A reader lowers that tree into this small model, so that what is built on
 * the model knows nothing of a parser. The model keeps what a reference needs: names with their places, types as
 * written, statements, expressions and queries. It keeps no comment and no white space.
 *
 * The model is the one of the Apex trial of Phase 0 (`trial/apex/src/syntax.ts`), with what its list "What the
 * resolver does not do" found missing: the interfaces a class implements, the interfaces an interface extends,
 * and the values of a `when`. The analysis of members added the annotations and modifiers of a declaration, the
 * place it spans and the events of a trigger (decision record 0084).
 *
 * Lines and columns start at 1. A column counts UTF-16 units, as the answer key and JavaScript do.
 */

export interface Pos {
  readonly line: number;
  readonly column: number;
  /**
   * Of a part of a text that the calls of a method give, where the text comes back from another method: what else of that
   * text is not known stands at the same place, and is not theirs to say (decision record 0263).
   */
  readonly ofCalls?: true;
  /**
   * Of what an object holds that the `new` at this place makes, where its constructor uses it: what the constructor says
   * by itself stands at the same place, and is its own to say (decision record 0263).
   */
  readonly ofNew?: true;
}

/** Where a declaration stands: from its first annotation or modifier to just after its last character. */
export interface Span {
  readonly start: Pos;
  readonly end: Pos;
}

/** What stands in front of a declaration, and where the declaration stands. */
export interface Declared {
  /** The names of its annotations, folded, without `@` and without their arguments: `istest`, `auraenabled`. */
  readonly annotations: readonly string[];
  /** Its modifiers, folded, with one space between the words of one: `public`, `testmethod`, `with sharing`. */
  readonly modifiers: readonly string[];
  readonly span: Span;
}

/** A word of the source with the place it starts at. */
export interface Name {
  readonly text: string;
  readonly at: Pos;
}

/** A type as written: `Map<Id, List<Invoice__c>>`, `Database.BatchableContext`, `Invoice__c[]`. */
export interface TypeRef {
  /** The dotted name without arguments, as written. */
  readonly name: string;
  readonly args: readonly TypeRef[];
  /** The number of `[]` after the name. */
  readonly array: number;
  readonly at: Pos;
}

/** A place where the parser gave up or made something up. */
export interface Problem {
  readonly at: Pos;
  /** What went wrong, without the text of the source. */
  readonly message: string;
}

/** One file: a class, an interface or an enum, or a trigger. */
export interface Unit {
  readonly types: readonly TypeDecl[];
  readonly trigger: TriggerDecl | undefined;
  /** In the order of the text. Empty: the file was read as a whole. */
  readonly problems: readonly Problem[];
}

export interface TriggerDecl {
  readonly name: Name;
  readonly object: Name;
  /** The events it runs on, folded, with one space between the words: `before insert`, `after undelete`. */
  readonly events: readonly string[];
  readonly body: readonly Stmt[];
  /** The classes, interfaces and enums that the body of the trigger declares, and its methods. */
  readonly members: readonly Member[];
}

export interface TypeDecl extends Declared {
  readonly kind: 'class' | 'interface' | 'enum';
  readonly name: Name;
  /** The class a class extends, or the interfaces an interface extends. Empty for an enum. */
  readonly extends: readonly TypeRef[];
  /** The interfaces a class implements. Empty for an interface and an enum. */
  readonly implements: readonly TypeRef[];
  readonly members: readonly Member[];
  /** The names of the values of an enum. */
  readonly values: readonly Name[];
}

export type Member =
  | { readonly kind: 'type'; readonly decl: TypeDecl }
  | (Declared & {
      readonly kind: 'method';
      readonly name: Name;
      /** A constructor. Its name is the name of the class. */
      readonly ctor: boolean;
      readonly static: boolean;
      readonly params: readonly Param[];
      readonly returns: TypeRef | undefined;
      readonly body: Stmt | undefined;
    })
  | (Declared & {
      readonly kind: 'field';
      readonly type: TypeRef;
      readonly static: boolean;
      readonly final: boolean;
      readonly vars: readonly Declarator[];
    })
  | (Declared & {
      readonly kind: 'property';
      readonly type: TypeRef;
      readonly static: boolean;
      readonly name: Name;
      readonly accessors: readonly Stmt[];
    })
  | { readonly kind: 'initializer'; readonly static: boolean; readonly body: Stmt; readonly span: Span };

export interface Param {
  readonly type: TypeRef;
  readonly name: Name;
}

export interface Declarator {
  readonly name: Name;
  readonly init: Expr | undefined;
}

export type DmlOp = 'insert' | 'update' | 'upsert' | 'delete' | 'undelete' | 'merge';

export type Stmt =
  | { readonly kind: 'block'; readonly stmts: readonly Stmt[] }
  | { readonly kind: 'local'; readonly type: TypeRef; readonly vars: readonly Declarator[] }
  | { readonly kind: 'expr'; readonly expr: Expr }
  | { readonly kind: 'if'; readonly cond: Expr; readonly then: Stmt; readonly else: Stmt | undefined }
  | {
      readonly kind: 'for';
      readonly init: readonly Stmt[];
      readonly cond: Expr | undefined;
      readonly update: readonly Expr[];
      readonly body: Stmt | undefined;
    }
  | {
      readonly kind: 'foreach';
      readonly type: TypeRef;
      readonly name: Name;
      readonly iterable: Expr;
      readonly body: Stmt | undefined;
    }
  /** `while`, and `do ... while`, which runs its body before the condition (`bodyFirst`). */
  | { readonly kind: 'while'; readonly cond: Expr; readonly body: Stmt | undefined; readonly bodyFirst?: true }
  | { readonly kind: 'return'; readonly expr: Expr | undefined }
  | { readonly kind: 'throw'; readonly expr: Expr }
  | {
      readonly kind: 'try';
      readonly block: Stmt;
      readonly catches: readonly { readonly type: TypeRef; readonly name: Name; readonly block: Stmt }[];
      readonly finally: Stmt | undefined;
    }
  | { readonly kind: 'switch'; readonly on: Expr; readonly whens: readonly When[] }
  | {
      readonly kind: 'dml';
      readonly op: DmlOp;
      /** The place of the keyword. */
      readonly at: Pos;
      /** The records. A merge has two expressions. */
      readonly targets: readonly Expr[];
      /** The field named after the records of an `upsert`, as written: the last word is the field. */
      readonly key: readonly Name[];
      /** The mode after `as`, `user` or `system`, as written (decision record 0130). */
      readonly as: Name | undefined;
    }
  | { readonly kind: 'runas'; readonly args: readonly Expr[]; readonly block: Stmt }
  | { readonly kind: 'break' | 'continue' }
  | { readonly kind: 'other' };

/** One `when` of a `switch`. `when else` has neither a binding nor values. */
export interface When {
  /** `when Invoice__c invoice`: the type and the variable it binds. */
  readonly binding: { readonly type: TypeRef; readonly name: Name } | undefined;
  /** `when 'Paid', 'Void'`, `when null`, `when DRAFT, SENT`: the values, as expressions. */
  readonly values: readonly Expr[];
  readonly block: Stmt;
}

export type Expr =
  | { readonly kind: 'name'; readonly name: Name }
  | {
      readonly kind: 'string';
      /** The place of the opening quote. */
      readonly at: Pos;
      /** The text between the quotes, as written, escapes included. */
      readonly raw: string;
    }
  | { readonly kind: 'literal'; readonly at: Pos; readonly text: string }
  | { readonly kind: 'dot'; readonly target: Expr; readonly name: Name; readonly safe: boolean }
  | { readonly kind: 'call'; readonly target: Expr | undefined; readonly name: Name; readonly args: readonly Expr[] }
  | { readonly kind: 'new'; readonly type: TypeRef; readonly args: readonly Expr[] }
  | {
      /** `new List<String>{ 'a' }`, `new Map<String, Object>{ 'a' => 1 }`, `new String[]{ 'a' }`, `new Integer[3]`. */
      readonly kind: 'collection';
      readonly type: TypeRef;
      readonly elements: readonly Expr[];
      /** The sizes of an array that is made without elements: `3` of `new Integer[3]` (decision record 0259). */
      readonly sizes?: readonly Expr[];
      readonly pairs: readonly { readonly key: Expr; readonly value: Expr }[];
    }
  | { readonly kind: 'cast'; readonly type: TypeRef; readonly expr: Expr }
  | { readonly kind: 'assign'; readonly op: string; readonly left: Expr; readonly right: Expr }
  | { readonly kind: 'binary'; readonly op: string; readonly left: Expr; readonly right: Expr }
  | { readonly kind: 'unary'; readonly op: string; readonly operand: Expr }
  | { readonly kind: 'ternary'; readonly cond: Expr; readonly then: Expr; readonly else: Expr }
  | { readonly kind: 'index'; readonly target: Expr; readonly index: Expr }
  | { readonly kind: 'instanceof'; readonly expr: Expr; readonly type: TypeRef }
  | { readonly kind: 'soql'; readonly query: Query }
  | { readonly kind: 'sosl'; readonly search: Search }
  | { readonly kind: 'this' }
  | { readonly kind: 'super' }
  | { readonly kind: 'class'; readonly type: TypeRef }
  /** What the reader could not name. The expressions inside it are still looked at. */
  | { readonly kind: 'unknown'; readonly parts: readonly Expr[] };

/** A path of names in a query: `Account__r.Tier__c` is two names. */
export type FieldPath = readonly Name[];

export interface Query {
  /** The object after `FROM`, or the relationship of a sub-query in the `SELECT` list. Dotted names are split. */
  readonly from: FieldPath;
  /** The alias of the object, in lower case. */
  readonly alias: string | undefined;
  /** Every field the query names, in any clause, also inside a function. An alias of a field is not a field. */
  readonly fields: readonly FieldPath[];
  /**
   * The aliases of the `SELECT` list, as in `toLabel(Status__c) StatusLabel` or `COUNT(Id) total`, which `get` of a row
   * reads (decision record 0140).
   */
  readonly aliases: readonly Name[];
  /** The sub-queries of the `SELECT` list. Their `from` is a child relationship. */
  readonly children: readonly Query[];
  /** The sub-queries of the `WHERE` clause. Their `from` is an object. */
  readonly nested: readonly Query[];
  readonly typeOfs: readonly TypeOf[];
  /** The Apex expressions after a colon. */
  readonly binds: readonly Expr[];
  /**
   * Each `FIELDS(ALL)`, `FIELDS(CUSTOM)` and `FIELDS(STANDARD)` of the select list, which reads fields it does not
   * name: its parameter in upper case, at the place of `FIELDS`.
   */
  readonly everyField: readonly Name[];
  /**
   * What the query gives: records of its object, rows of `AggregateResult` where its select list has an aggregate
   * function or it groups its rows, or a number for `COUNT()`.
   */
  readonly gives: 'records' | 'aggregates' | 'count';
  /**
   * The mode of `WITH`, as written: `USER_MODE`, `SYSTEM_MODE` or `SECURITY_ENFORCED` (decision record 0130). Any
   * other `WITH`, such as one of data categories, is none.
   */
  readonly mode: Name | undefined;
  /**
   * The conditions of the `WHERE` that every record the query gives meets (decision record 0223): the only condition
   * of the clause, or each one it joins with `AND`, that compares a field the query names alone with a text or with
   * `TRUE` or `FALSE` by `=`, `!=` or `<>`, or with a list of texts by `IN` or `NOT IN`. Any other condition says
   * nothing here, and neither does a clause that joins its conditions with `OR` or starts with `NOT`.
   */
  readonly conditions: readonly Condition[];
  /**
   * Those of the same conditions that compare the field by `=`, `!=`, `<>`, `IN`, `NOT IN` or `LIKE` with what an
   * expression of the code gives, as `Kind__c = :kind` (decision record 0230).
   */
  readonly bound: readonly BoundCondition[];
}

/** A condition of a `WHERE` on one field of the object of the query, with what it compares the field with. */
export interface Condition {
  readonly field: Name;
  /** Whether the field is to hold one of the values (`=`, `IN`) or none of them (`!=`, `<>`, `NOT IN`). */
  readonly holds: boolean;
  /**
   * The values: each text as the query writes it between its quotes, which holds no `\`, or `true` or `false` in small
   * letters for the word.
   */
  readonly values: readonly string[];
  /** Whether the value is `TRUE` or `FALSE`, and no text. */
  readonly ofBoolean: boolean;
  /** The value is the pattern of a `LIKE`, in which `%` and `_` stand for other characters (decision record 0259). */
  readonly like?: true;
}

/** A condition of a `WHERE` that compares a field with what an expression of Apex after a colon gives. */
export interface BoundCondition {
  readonly field: Name;
  /** Whether the field is to hold the value (`=`, `IN`, `LIKE`) or not (`!=`, `<>`, `NOT IN`). */
  readonly holds: boolean;
  readonly bind: Expr;
  /** The expression gives a list of values (`IN`, `NOT IN`), or the pattern of a `LIKE` (decision record 0259). */
  readonly by?: 'in' | 'like';
}

export interface TypeOf {
  readonly relationship: FieldPath;
  readonly whens: readonly { readonly object: Name; readonly fields: readonly FieldPath[] }[];
  /** The fields after `ELSE`. Which object they belong to is not known. */
  readonly otherwise: readonly FieldPath[];
}

export interface Search {
  readonly returning: readonly { readonly object: Name; readonly fields: readonly FieldPath[] }[];
  readonly binds: readonly Expr[];
  /**
   * The mode of `WITH`, as written: `USER_MODE` or `SYSTEM_MODE` (decision records 0130 and 0139). Any other `WITH`,
   * such as one of a division or of data categories, is none.
   */
  readonly mode: Name | undefined;
}

/**
 * What a reader of Apex offers. No function throws because of the text it is given: an exception is a fault of the
 * reader. None keeps anything of the text.
 */
export interface ApexReader {
  /** The parser the reader is built on. */
  readonly name: string;
  /**
   * A file that cannot be read at all gives a unit without types and with a problem. A file that holds something
   * beside the one type or trigger it declares gives a problem too.
   */
  parseUnit(source: string, kind: 'class' | 'trigger'): Unit;
  /**
   * Reads the text of a query that Apex builds at run time. The text has one line. Returns `undefined` when the
   * parser cannot make one query of it.
   */
  parseQuery(text: string): Query | undefined;
  /** Reads the text of a search that Apex builds at run time, as `parseQuery` reads one of a query. */
  parseSearch(text: string): Search | undefined;
}
