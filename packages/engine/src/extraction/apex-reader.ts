/**
 * The reader of Apex: `web-tree-sitter-sfapex`, the tree-sitter grammar for Apex as WebAssembly, lowered into the
 * model of `apex-syntax.ts` (decision record 0083).
 *
 * The tree of the parser has one kind of node, with a type name and named fields. A comment is a node of the tree
 * and is skipped everywhere. After a syntax error the parser keeps what it could read and adds nodes of the type
 * `ERROR` or marks a node as missing. The names of node types and fields are text that the compiler does not
 * check: a misspelt one finds nothing. The tests hold the reader against a second parser for that reason.
 *
 * The grammar is loaded once, by `loadApexReader`, and only when it is needed: it is the one step of the reading
 * of Apex that is not synchronous. A tree lives in the memory of the WebAssembly module, which no garbage
 * collector frees, so each is deleted as soon as it is lowered.
 *
 * This file starts from the reader of the Apex trial of Phase 0 (`trial/apex/src/adapters/tree-sitter.ts`).
 */
import type { Node, Parser } from 'web-tree-sitter';
import { EngineError } from '../core/errors.ts';
import { redactText } from '../core/redact.ts';
import { cut } from './analysed.ts';
import type {
  ApexReader,
  BoundCondition,
  Condition,
  Declared,
  Declarator,
  DmlOp,
  Expr,
  FieldPath,
  Member,
  Name,
  Param,
  Pos,
  Problem,
  Query,
  Search,
  Span,
  Stmt,
  TriggerDecl,
  TypeDecl,
  TypeOf,
  TypeRef,
  Unit,
  When,
} from './apex-syntax.ts';

const START: Pos = { line: 1, column: 1 };
const UNKNOWN: Expr = { kind: 'unknown', parts: [] };
const COMMENTS = new Set(['line_comment', 'block_comment']);

/**
 * The number of lines the reader put in front of the text it handed to the parser: one while a text of a query
 * is read, and none otherwise. The reading is synchronous, so no other reading sees it.
 */
let linesBefore = 0;
const posOf = (node: Node): Pos => ({
  line: node.startPosition.row + 1 - linesBefore,
  column: node.startPosition.column + 1,
});
/** From the start of a node to just after its end. */
const spanOf = (node: Node): Span => ({
  start: posOf(node),
  end: { line: node.endPosition.row + 1 - linesBefore, column: node.endPosition.column + 1 },
});
/**
 * The text as it was written, where the parser was handed a repaired one (`repaired`), and `undefined` otherwise. A
 * repair keeps every character in its place, so the text of a node is read from here. The reading is synchronous, so
 * no other reading sees it.
 */
let written: string | undefined;
/**
 * Each mode of `WITH` that a repair took out of a search, as written, with its index in the text (`repaired`). The
 * reading is synchronous, so no other reading sees it.
 */
let takenModes: readonly TakenMode[] = [];
/** The text of a node as it was written. */
const textOf = (node: Node): string => written?.slice(node.startIndex, node.endIndex) ?? node.text;
const textOrEmpty = (node: Node | undefined): string => (node === undefined ? '' : textOf(node));
const nameOf = (node: Node | null | undefined, fallback?: Node): Name =>
  node === null || node === undefined
    ? { text: '', at: fallback === undefined ? START : posOf(fallback) }
    : { text: textOf(node), at: posOf(node) };

/** The named children of a node, without comments. */
const kids = (node: Node | null | undefined): Node[] =>
  node === null || node === undefined ? [] : node.namedChildren.filter((kid) => !COMMENTS.has(kid.type));
const all = (node: Node | null | undefined, type: string): Node[] => kids(node).filter((kid) => kid.type === type);
const one = (node: Node | null | undefined, type: string): Node | undefined => all(node, type)[0];
const field = (node: Node | null | undefined, name: string): Node | undefined =>
  node?.childForFieldName(name) ?? undefined;
/**
 * The operator of an expression, without white space. The grammars of Apex read `>=` and `>>` as tokens of one
 * character each, so that `List<List<Id>>` can close, and so `a > = 0`, as a class of a public codebase writes it,
 * is `a >= 0`.
 */
const operator = (node: Node): string | undefined => {
  const word = field(node, 'operator');
  return word === undefined ? undefined : textOf(word).replace(/\s+/g, '');
};
/** The named children that stand in a field. A comma between them carries the name of the field too. */
const fields = (node: Node, name: string): Node[] =>
  node.childrenForFieldName(name).filter((kid) => kid.isNamed && !COMMENTS.has(kid.type));

// ---------------------------------------------------------------- types

/** The words of a type name: `T1.Inner.Deep` is three. */
function typeWords(node: Node, into: Node[]): void {
  if (node.type === 'type_identifier' || node.type === 'identifier') into.push(node);
  else if (node.type === 'scoped_type_identifier') for (const kid of kids(node)) typeWords(kid, into);
  else if (node.type === 'generic_type') {
    for (const kid of kids(node)) if (kid.type !== 'type_arguments') typeWords(kid, into);
  }
}

function typeRef(node: Node | undefined): TypeRef {
  if (node === undefined) return { name: '', args: [], array: 0, at: START };
  if (node.type === 'array_type') {
    const element = typeRef(field(node, 'element'));
    const dimensions = field(node, 'dimensions');
    const array = dimensions === undefined ? 1 : dimensions.children.filter((kid) => kid.type === '[').length;
    return { ...element, array: element.array + array };
  }
  const words: Node[] = [];
  typeWords(node, words);
  if (words.length === 0) return { name: textOf(node), args: [], array: 0, at: posOf(node) };
  // The arguments of a generic type stand after its last word.
  const generic = node.type === 'generic_type' ? node : kids(node).findLast((kid) => kid.type === 'generic_type');
  const args = kids(one(generic, 'type_arguments')).map(typeRef);
  return { name: words.map(textOf).join('.'), args, array: 0, at: posOf(node) };
}

/** The type that an expression such as `Schema.Account` names in front of `.class`. */
function typeOfExpression(node: Node): TypeRef | undefined {
  const words: string[] = [];
  const walk = (at: Node): boolean => {
    if (at.type === 'identifier') {
      words.push(textOf(at));
      return true;
    }
    if (at.type !== 'field_access') return false;
    const object = field(at, 'object');
    const name = field(at, 'field');
    if (object === undefined || name === undefined || !walk(object)) return false;
    words.push(textOf(name));
    return true;
  };
  return walk(node) ? { name: words.join('.'), args: [], array: 0, at: posOf(node) } : undefined;
}

// ---------------------------------------------------------------- expressions

const expressions = (nodes: readonly Node[]): Expr[] => nodes.map(expression);

function expression(node: Node | undefined): Expr {
  if (node === undefined) return UNKNOWN;
  switch (node.type) {
    case 'identifier':
      return { kind: 'name', name: nameOf(node) };
    case 'string_literal': {
      const text = textOf(node);
      if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
        return { kind: 'string', at: posOf(node), raw: text.slice(1, -1) };
      }
      return { kind: 'literal', at: posOf(node), text };
    }
    case 'multi_line_string_literal':
    case 'int':
    case 'decimal_floating_point_literal':
    case 'boolean':
    case 'null_literal':
      return { kind: 'literal', at: posOf(node), text: textOf(node) };
    case 'this':
      return { kind: 'this' };
    case 'super':
      return { kind: 'super' };
    case 'parenthesized_expression':
      return expression(kids(node)[0]);
    case 'field_access': {
      const object = field(node, 'object');
      const name = field(node, 'field');
      if (name !== undefined && textOf(name).toLowerCase() === 'class' && object !== undefined) {
        const type = typeOfExpression(object);
        if (type !== undefined) return { kind: 'class', type };
      }
      return {
        kind: 'dot',
        target: expression(object),
        name: nameOf(name, node),
        safe: one(node, 'safe_navigation_operator') !== undefined,
      };
    }
    case 'class_literal':
      return { kind: 'class', type: typeRef(kids(node)[0]) };
    case 'method_invocation': {
      const object = field(node, 'object');
      return {
        kind: 'call',
        target: object === undefined ? undefined : expression(object),
        name: nameOf(field(node, 'name'), node),
        args: expressions(kids(field(node, 'arguments'))),
      };
    }
    case 'explicit_constructor_invocation':
      // `this(...)` and `super(...)` call a constructor. The keyword is the name.
      return {
        kind: 'call',
        target: undefined,
        name: nameOf(field(node, 'constructor'), node),
        args: expressions(kids(field(node, 'arguments'))),
      };
    case 'object_creation_expression':
      return { kind: 'new', type: typeRef(field(node, 'type')), args: expressions(kids(field(node, 'arguments'))) };
    case 'array_creation_expression': {
      const type = typeRef(field(node, 'type'));
      const sized = [...all(node, 'dimensions_expr'), ...all(node, 'dimensions')];
      const sizes = sized.flatMap((dimension) => expressions(kids(dimension)));
      const elements = expressions(kids(field(node, 'value')));
      return {
        kind: 'collection',
        type: sized.length > 0 ? { ...type, array: 1 } : type,
        elements,
        ...(sizes.length > 0 ? { sizes } : {}),
        pairs: [],
      };
    }
    case 'map_creation_expression': {
      const pairs = all(field(node, 'value'), 'map_key_initializer').map((pair) => {
        const [key, value] = kids(pair);
        return { key: expression(key), value: expression(value) };
      });
      return { kind: 'collection', type: typeRef(field(node, 'type')), elements: [], pairs };
    }
    case 'cast_expression':
      return { kind: 'cast', type: typeRef(field(node, 'type')), expr: expression(field(node, 'value')) };
    case 'assignment_expression':
      return {
        kind: 'assign',
        op: operator(node) ?? '=',
        left: expression(field(node, 'left')),
        right: expression(field(node, 'right')),
      };
    case 'binary_expression':
      return {
        kind: 'binary',
        op: operator(node)?.toLowerCase() ?? '',
        left: expression(field(node, 'left')),
        right: expression(field(node, 'right')),
      };
    case 'unary_expression':
    case 'update_expression':
      return { kind: 'unary', op: operator(node) ?? '', operand: expression(field(node, 'operand')) };
    case 'ternary_expression':
      return {
        kind: 'ternary',
        cond: expression(field(node, 'condition')),
        then: expression(field(node, 'consequence')),
        else: expression(field(node, 'alternative')),
      };
    case 'array_access':
      return { kind: 'index', target: expression(field(node, 'array')), index: expression(field(node, 'index')) };
    case 'instanceof_expression':
      return { kind: 'instanceof', expr: expression(field(node, 'left')), type: typeRef(field(node, 'right')) };
    case 'query_expression': {
      const soql = one(node, 'soql_query_body');
      if (soql !== undefined) return { kind: 'soql', query: query(soql) };
      const sosl = one(node, 'sosl_query_body');
      if (sosl !== undefined) return { kind: 'sosl', search: search(sosl) };
      return UNKNOWN;
    }
    default:
      return { kind: 'unknown', parts: expressions(kids(node)) };
  }
}

// ---------------------------------------------------------------- queries

/** The names of a `field_identifier`, of a `storage_identifier` or of a `dotted_identifier`. */
function path(node: Node | undefined): FieldPath {
  if (node === undefined) return [];
  if (node.type === 'identifier') return [nameOf(node)];
  return kids(node).flatMap(path);
}

interface QueryParts {
  fields: FieldPath[];
  aliases: Name[];
  children: Query[];
  nested: Query[];
  typeOfs: TypeOf[];
  binds: Expr[];
  everyField: Name[];
}

const emptyParts = (): QueryParts => ({
  fields: [],
  aliases: [],
  children: [],
  nested: [],
  typeOfs: [],
  binds: [],
  everyField: [],
});

/** Collects what a clause of a query names. A sub-query, a `TYPEOF` and a bound expression are not walked into. */
function collect(node: Node, into: QueryParts, inSelect: boolean): void {
  for (const kid of kids(node)) {
    switch (kid.type) {
      case 'from_clause':
        break;
      case 'subquery':
        (inSelect ? into.children : into.nested).push(query(one(kid, 'soql_query_body')));
        break;
      case 'type_of_clause':
        into.typeOfs.push({
          relationship: path(one(kid, 'identifier') ?? one(kid, 'dotted_identifier')),
          whens: all(kid, 'when_expression').map((when) => ({
            object: nameOf(one(when, 'identifier'), when),
            fields: kids(one(when, 'field_list')).map(path),
          })),
          otherwise: kids(one(one(kid, 'else_expression'), 'field_list')).map(path),
        });
        break;
      case 'bound_apex_expression':
        into.binds.push(expression(kids(kid)[0]));
        break;
      case 'fields_expression':
        into.everyField.push({ text: textOrEmpty(one(kid, 'fields_type')).toUpperCase(), at: posOf(kid) });
        break;
      case 'field_identifier':
        into.fields.push(path(kid));
        break;
      case 'alias_expression': {
        // An entry of the select list with its alias: the alias is no field, and the entry is read as any.
        const alias = kids(kid).at(-1);
        if (inSelect && alias?.type === 'identifier') into.aliases.push(nameOf(alias));
        collect(kid, into, inSelect);
        break;
      }
      case 'identifier':
        // An alias, the name of a function, of a scope or of a list view. Not a field.
        break;
      default:
        collect(kid, into, inSelect || kid.type === 'select_clause');
    }
  }
}

/** The functions that make a query give rows of `AggregateResult`. */
const AGGREGATES: ReadonlySet<string> = new Set(['avg', 'count', 'count_distinct', 'max', 'min', 'sum']);

/** Whether an entry of the select list is an aggregate function, also inside another function. */
const aggregates = (node: Node | undefined): boolean =>
  node?.type === 'function_expression' &&
  (AGGREGATES.has(textOrEmpty(kids(node)[0]).toLowerCase()) || kids(node).some(aggregates));

function givesOf(body: Node): Query['gives'] {
  const entries = kids(one(body, 'select_clause')).map((kid) => (kid.type === 'alias_expression' ? kids(kid)[0] : kid));
  if (entries.some((entry) => entry?.type === 'count_expression')) return 'count';
  return entries.some(aggregates) || one(body, 'group_by_clause') !== undefined ? 'aggregates' : 'records';
}

/** The modes of `WITH` that say how a query runs (decision record 0130), folded. */
const WITH_MODES: ReadonlySet<string> = new Set(['user_mode', 'system_mode', 'security_enforced']);

/** The mode of the `WITH` of a query, as written, where it says how the query runs. */
function modeOf(body: Node): Name | undefined {
  // The word is a token of its own, which is not a named node.
  const word = one(one(body, 'with_clause'), 'with_type')?.child(0) ?? undefined;
  return word !== undefined && WITH_MODES.has(textOf(word).toLowerCase()) ? nameOf(word) : undefined;
}

/** A text of a query without its quotes, or `undefined` where it holds a `\`, which is not read. */
const literalText = (node: Node): string | undefined => {
  const text = textOf(node).slice(1, -1);
  return text.includes('\\') ? undefined : text;
};

/**
 * One condition of a `WHERE`, where it compares a field named alone with texts, with `TRUE` or `FALSE` or with what an
 * expression of the code gives.
 */
function conditionOf(node: Node): Condition | BoundCondition | undefined {
  const [left, word, right, ...more] = kids(node);
  const name = left?.type === 'field_identifier' ? kids(left) : [];
  const [only] = name;
  if (name.length !== 1 || only?.type !== 'identifier' || word === undefined || right === undefined) return undefined;
  // The grammar gives a comparison three parts. One of any other form is not read.
  if (more.length > 0) return undefined;
  const operator = textOf(word).replace(/\s+/g, '').toLowerCase();
  const field = nameOf(only);
  if (word.type === 'value_comparison_operator' && (operator === '=' || operator === '!=' || operator === '<>')) {
    const holds = operator === '=';
    if (right.type === 'boolean') {
      return { field, holds, values: [textOf(right).toLowerCase()], ofBoolean: true };
    }
    if (right.type === 'bound_apex_expression') return { field, holds, bind: expression(kids(right)[0]) };
    const text = right.type === 'string_literal' ? literalText(right) : undefined;
    return text === undefined ? undefined : { field, holds, values: [text], ofBoolean: false };
  }
  if (word.type === 'value_comparison_operator' && operator === 'like') {
    if (right.type === 'bound_apex_expression')
      return { field, holds: true, bind: expression(kids(right)[0]), by: 'like' };
    const text = right.type === 'string_literal' ? literalText(right) : undefined;
    return text === undefined ? undefined : { field, holds: true, values: [text], ofBoolean: false, like: true };
  }
  if (word.type === 'set_comparison_operator' && (operator === 'in' || operator === 'notin')) {
    if (right.type === 'bound_apex_expression')
      return { field, holds: operator === 'in', bind: expression(kids(right)[0]), by: 'in' };
    const items = right.type === 'comparable_list' ? kids(right) : [];
    const values = items.flatMap((item) => {
      const text = item.type === 'string_literal' ? literalText(item) : undefined;
      return text === undefined ? [] : [text];
    });
    if (items.length === 0 || values.length !== items.length) return undefined;
    return { field, holds: operator === 'in', values, ofBoolean: false };
  }
  return undefined;
}

/**
 * The conditions of a `WHERE` that every record of the query meets (decision record 0223): its only condition, or
 * those it joins with `AND`. Brackets around one condition change nothing. A condition in brackets with others, after
 * `NOT` or joined with `OR` is not read. Those that compare a field with what the code gives are apart (decision
 * record 0230).
 */
function conditionsOf(body: Node): Pick<Query, 'conditions' | 'bound'> {
  const conditions: Condition[] = [];
  const bound: BoundCondition[] = [];
  // The grammar gives the clause one part. A clause of any other form gives no condition.
  const [clause, ...more] = kids(one(body, 'where_clause'));
  if (clause === undefined || more.length > 0) return { conditions, bound };
  const joined =
    clause.type === 'and_expression' ? kids(clause) : clause.type === 'comparison_expression' ? [clause] : [];
  for (const part of joined) {
    const condition = part.type === 'comparison_expression' ? conditionOf(part) : undefined;
    if (condition === undefined) continue;
    if ('bind' in condition) bound.push(condition);
    else conditions.push(condition);
  }
  return { conditions, bound };
}

function query(body: Node | undefined): Query {
  const parts = emptyParts();
  if (body === undefined) {
    return { from: [], alias: undefined, ...parts, gives: 'records', mode: undefined, conditions: [], bound: [] };
  }
  const from = kids(field(body, 'from_clause') ?? one(body, 'from_clause'))[0];
  const aliased = from?.type === 'storage_alias';
  const alias = aliased ? one(from, 'identifier') : undefined;
  collect(body, parts, false);
  return {
    from: path(aliased ? one(from, 'storage_identifier') : from),
    alias: alias === undefined ? undefined : textOf(alias).toLowerCase(),
    ...parts,
    gives: givesOf(body),
    mode: modeOf(body),
    ...conditionsOf(body),
  };
}

function search(body: Node): Search {
  // The grammar does not read the mode of a search, so the repair took it out of the text, and it stands inside the
  // brackets of the search (decision record 0139).
  const around = body.parent ?? body;
  const mode = takenModes.find((one) => around.startIndex <= one.index && one.index < around.endIndex)?.word;
  const binds: Expr[] = [];
  const returning: { object: Name; fields: FieldPath[] }[] = [];
  const walk = (node: Node): void => {
    for (const kid of kids(node)) {
      if (kid.type === 'bound_apex_expression') {
        binds.push(expression(kids(kid)[0]));
      } else if (kid.type === 'sobject_return') {
        const object = one(kid, 'identifier');
        const parts = emptyParts();
        collect(kid, parts, false);
        binds.push(...parts.binds);
        if (object !== undefined) returning.push({ object: nameOf(object), fields: parts.fields });
      } else {
        walk(kid);
      }
    }
  };
  walk(body);
  return { returning, binds, mode };
}

// ---------------------------------------------------------------- statements

function declarators(node: Node): Declarator[] {
  return fields(node, 'declarator').map((declarator) => {
    const init = field(declarator, 'value');
    return {
      name: nameOf(field(declarator, 'name'), declarator),
      init: init === undefined ? undefined : expression(init),
    };
  });
}

const local = (node: Node): Stmt => ({ kind: 'local', type: typeRef(field(node, 'type')), vars: declarators(node) });

function block(node: Node | undefined): Stmt {
  return { kind: 'block', stmts: kids(node).map(statement) };
}

const optional = (node: Node | undefined): Stmt | undefined => (node === undefined ? undefined : statement(node));

const DML_OPS: readonly DmlOp[] = ['insert', 'update', 'upsert', 'delete', 'undelete', 'merge'];

function dml(node: Node): Stmt {
  const keyword = kids(one(node, 'dml_type'))[0];
  const op = DML_OPS.find((candidate) => candidate === keyword?.type);
  if (op === undefined) return { kind: 'other' };
  const key: Node[] = [];
  const upsertKey = field(node, 'upsert_key');
  if (upsertKey !== undefined) {
    const words = (at: Node): void => {
      if (at.namedChildCount === 0) key.push(at);
      else for (const kid of kids(at)) words(kid);
    };
    words(upsertKey);
  }
  const targets = [field(node, 'target'), field(node, 'merge_with')].filter((target) => target !== undefined);
  // `update as user records`: the word after `as`.
  const mode = kids(one(node, 'dml_security_mode'))[0];
  return {
    kind: 'dml',
    op,
    at: posOf(keyword ?? node),
    targets: expressions(targets),
    key: key.map((word) => nameOf(word)),
    as: mode === undefined ? undefined : nameOf(mode),
  };
}

function statement(node: Node): Stmt {
  switch (node.type) {
    case 'block':
    case 'constructor_body':
      return block(node);
    case 'local_variable_declaration':
      return local(node);
    case 'expression_statement': {
      const inner = kids(node)[0];
      if (inner?.type === 'dml_expression') return dml(inner);
      if (inner?.type === 'switch_expression') return statement(inner);
      return { kind: 'expr', expr: expression(inner) };
    }
    case 'explicit_constructor_invocation':
      return { kind: 'expr', expr: expression(node) };
    case 'dml_expression':
      return dml(node);
    case 'if_statement':
      return {
        kind: 'if',
        cond: expression(field(node, 'condition')),
        then: optional(field(node, 'consequence')) ?? { kind: 'other' },
        else: optional(field(node, 'alternative')),
      };
    case 'switch_expression': {
      const whens = all(field(node, 'body'), 'switch_rule').map((rule): When => {
        const label = one(rule, 'switch_label');
        const typed = one(label, 'when_sobject_type');
        const [type, name] = kids(typed);
        const binding = type === undefined ? undefined : { type: typeRef(type), name: nameOf(name, type) };
        // The values stand in the label beside a binding. `when else` has neither.
        const values = expressions(kids(label).filter((kid) => kid.type !== 'when_sobject_type'));
        return { binding, values, block: block(one(rule, 'block')) };
      });
      return { kind: 'switch', on: expression(field(node, 'condition')), whens };
    }
    case 'for_statement': {
      const cond = field(node, 'condition');
      return {
        kind: 'for',
        init: fields(node, 'init').map((init): Stmt =>
          init.type === 'local_variable_declaration' ? local(init) : { kind: 'expr', expr: expression(init) },
        ),
        cond: cond === undefined ? undefined : expression(cond),
        update: expressions(fields(node, 'update')),
        body: optional(field(node, 'body')),
      };
    }
    case 'enhanced_for_statement':
      return {
        kind: 'foreach',
        type: typeRef(field(node, 'type')),
        name: nameOf(field(node, 'name'), node),
        iterable: expression(field(node, 'value')),
        body: optional(field(node, 'body')),
      };
    case 'while_statement':
    case 'do_statement':
      return {
        kind: 'while',
        cond: expression(field(node, 'condition')),
        body: optional(field(node, 'body')),
        ...(node.type === 'do_statement' ? { bodyFirst: true as const } : {}),
      };
    case 'try_statement': {
      const last = one(one(node, 'finally_clause'), 'block');
      return {
        kind: 'try',
        block: block(field(node, 'body')),
        catches: all(node, 'catch_clause').map((clause) => {
          const parameter = one(clause, 'formal_parameter');
          return {
            type: typeRef(field(parameter, 'type')),
            name: nameOf(field(parameter, 'name'), clause),
            block: block(field(clause, 'body')),
          };
        }),
        finally: last === undefined ? undefined : block(last),
      };
    }
    case 'return_statement': {
      const value = kids(node)[0];
      return { kind: 'return', expr: value === undefined ? undefined : expression(value) };
    }
    case 'throw_statement':
      return { kind: 'throw', expr: expression(kids(node)[0]) };
    case 'break_statement':
      return { kind: 'break' };
    case 'continue_statement':
      return { kind: 'continue' };
    case 'run_as_statement':
      return { kind: 'runas', args: expressions(kids(field(node, 'user'))), block: block(one(node, 'block')) };
    default:
      return { kind: 'other' };
  }
}

// ---------------------------------------------------------------- declarations

/**
 * The modifiers of a declaration, folded, with one space between the words of one. An annotation is not one. The
 * grammar names the node of a modifier after its words, joined by `_`: `without_sharing`, `testMethod`.
 */
function modifiers(node: Node): string[] {
  return all(one(node, 'modifiers'), 'modifier').flatMap((modifier) =>
    kids(modifier).map((kid) => kid.type.toLowerCase().replaceAll('_', ' ')),
  );
}

/** The annotations, the modifiers and the span of a declaration. */
function declared(node: Node): Declared {
  return {
    annotations: all(one(node, 'modifiers'), 'annotation').map((annotation) =>
      textOrEmpty(field(annotation, 'name')).replace(/\s+/g, '').toLowerCase(),
    ),
    modifiers: modifiers(node),
    span: spanOf(node),
  };
}

function parameters(node: Node | undefined): Param[] {
  return all(node, 'formal_parameter').map((parameter) => ({
    type: typeRef(field(parameter, 'type')),
    name: nameOf(field(parameter, 'name'), parameter),
  }));
}

function method(node: Node, ctor: boolean): Member {
  const returns = field(node, 'type');
  const body = field(node, 'body');
  const marks = declared(node);
  return {
    ...marks,
    kind: 'method',
    name: nameOf(field(node, 'name'), node),
    ctor,
    static: !ctor && marks.modifiers.includes('static'),
    params: parameters(field(node, 'parameters')),
    returns: ctor || returns === undefined || returns.type === 'void_type' ? undefined : typeRef(returns),
    body: body === undefined ? (ctor ? block(undefined) : undefined) : block(body),
  };
}

function member(node: Node): Member | undefined {
  switch (node.type) {
    case 'method_declaration':
      return method(node, false);
    case 'constructor_declaration':
      return method(node, true);
    case 'field_declaration': {
      const marks = declared(node);
      const isStatic = marks.modifiers.includes('static');
      const accessorList = one(node, 'accessor_list');
      if (accessorList !== undefined) {
        const accessors = all(accessorList, 'accessor_declaration').flatMap((accessor) => {
          const body = field(accessor, 'body');
          return body === undefined ? [] : [block(body)];
        });
        return {
          ...marks,
          kind: 'property',
          type: typeRef(field(node, 'type')),
          static: isStatic,
          name: nameOf(field(field(node, 'declarator'), 'name'), node),
          accessors,
        };
      }
      return {
        ...marks,
        kind: 'field',
        type: typeRef(field(node, 'type')),
        static: isStatic,
        final: marks.modifiers.includes('final'),
        vars: declarators(node),
      };
    }
    case 'static_initializer':
      return { kind: 'initializer', static: true, body: block(one(node, 'block')), span: spanOf(node) };
    case 'block':
      return { kind: 'initializer', static: false, body: block(node), span: spanOf(node) };
    default: {
      const decl = typeDeclaration(node);
      return decl === undefined ? undefined : { kind: 'type', decl };
    }
  }
}

function members(body: Node | undefined): Member[] {
  return kids(body).flatMap((kid) => {
    const found = member(kid);
    return found === undefined ? [] : [found];
  });
}

/** The types of `implements I1, I2` and of the `extends` of an interface. */
const typeList = (node: Node | undefined): TypeRef[] => kids(one(node, 'type_list')).map(typeRef);

function typeDeclaration(node: Node): TypeDecl | undefined {
  if (node.type === 'class_declaration') {
    const base = kids(field(node, 'superclass'))[0];
    return {
      ...declared(node),
      kind: 'class',
      name: nameOf(field(node, 'name'), node),
      extends: base === undefined ? [] : [typeRef(base)],
      implements: typeList(field(node, 'interfaces')),
      members: members(field(node, 'body')),
      values: [],
    };
  }
  if (node.type === 'interface_declaration') {
    return {
      ...declared(node),
      kind: 'interface',
      name: nameOf(field(node, 'name'), node),
      extends: typeList(one(node, 'extends_interfaces')),
      implements: [],
      members: members(field(node, 'body')).filter((found) => found.kind === 'method'),
      values: [],
    };
  }
  if (node.type === 'enum_declaration') {
    const values = all(field(node, 'body'), 'enum_constant').map((constant) =>
      nameOf(field(constant, 'name'), constant),
    );
    return {
      ...declared(node),
      kind: 'enum',
      name: nameOf(field(node, 'name'), node),
      extends: [],
      implements: [],
      members: [],
      values,
    };
  }
  return undefined;
}

const MEMBERS = new Set([
  'method_declaration',
  'field_declaration',
  'class_declaration',
  'interface_declaration',
  'enum_declaration',
]);

function trigger(node: Node): TriggerDecl {
  const body: Stmt[] = [];
  const found: Member[] = [];
  for (const kid of kids(one(field(node, 'body'), 'block'))) {
    if (MEMBERS.has(kid.type)) {
      const made = member(kid);
      if (made !== undefined) found.push(made);
    } else {
      body.push(statement(kid));
    }
  }
  // The grammar names the node of an event after its words, joined by `_`: `before_insert`.
  const events = fields(node, 'events').flatMap((event) =>
    kids(event).map((kid) => kid.type.toLowerCase().replaceAll('_', ' ')),
  );
  return {
    name: nameOf(field(node, 'name'), node),
    object: nameOf(field(node, 'object'), node),
    events,
    body,
    members: found,
  };
}

/**
 * The places where the parser gave up or made something up, in the order of the text. A message says what
 * went wrong and does not quote the source.
 */
function problemsOf(root: Node): Problem[] {
  const found: Problem[] = [];
  const walk = (node: Node): void => {
    if (!node.hasError) return;
    if (node.isError) {
      found.push({ at: posOf(node), message: 'The parser cannot read the text here.' });
      return;
    }
    if (node.isMissing) {
      found.push({ at: posOf(node), message: `The parser expected "${node.type}" here.` });
      return;
    }
    for (const kid of node.children) walk(kid);
  };
  walk(root);
  return found;
}

const inOrder = (problems: Problem[]): Problem[] =>
  problems.sort((a, b) => a.at.line - b.at.line || a.at.column - b.at.column);

// ---------------------------------------------------------------- repairs

/**
 * The most times a text is repaired and parsed again. A repair can bring to light a place that the error of another
 * hid.
 */
const REPAIR_ROUNDS = 4;

/** From the index of the first character of a part of a text to the index after its last one. */
interface Indices {
  readonly start: number;
  readonly end: number;
}

/** The places where the parser gave up or made something up, in the text. */
function errorSpans(root: Node): Indices[] {
  const found: Indices[] = [];
  const walk = (node: Node): void => {
    if (!node.hasError) return;
    if (node.isError || node.isMissing) {
      found.push({ start: node.startIndex, end: node.endIndex });
      return;
    }
    for (const kid of node.children) walk(kid);
  };
  walk(root);
  return found;
}

/** The modes that say how a search runs, after `WITH`, which the grammar reads in a query only. */
const SEARCH_MODE = /^(?:user_mode|system_mode)\b/i;

/** A mode of `WITH` that a repair took out of a search: the word as written, and its index in the text. */
interface TakenMode {
  readonly index: number;
  readonly word: Name;
}

/** A text after a repair, and the modes it took out of searches. */
interface Repair {
  readonly text: string;
  readonly modes: readonly TakenMode[];
}

/** The place of the character at `index` of a text that was handed to the parser. */
function placeAt(text: string, index: number): Pos {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1;
  return { line: text.slice(0, index).split('\n').length - linesBefore, column: index - lineStart + 1 };
}

/** The operators that assign, longest first. `=` is one where `=` or `>` does not follow it. */
const ASSIGNING = ['>>>=', '>>=', '<<=', '+=', '-=', '*=', '/=', '|=', '&=', '^='];

/**
 * The index of the first character at or after `from` that is not white space or in a comment, or the length of the
 * text.
 */
function skipBlank(text: string, from: number): number {
  let at = from;
  while (at < text.length) {
    if (/\s/.test(text[at] ?? '')) {
      at += 1;
    } else if (text.startsWith('//', at)) {
      const end = text.indexOf('\n', at);
      at = end === -1 ? text.length : end;
    } else if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2);
      at = end === -1 ? text.length : end + 2;
    } else {
      return at;
    }
  }
  return at;
}

/**
 * What can stand before a target of an assignment in brackets: the start of the text, the end of a statement or of
 * a block, the start of a block, `)` of a condition, `else`, `do`, and what can stand before an expression inside
 * another (`=`, `(`, `,`, `?`, `:`). A bracket after anything else, such as a name, a word like `if` or another
 * operator, is not one.
 */
const BEFORE_TARGET: ReadonlySet<string> = new Set(['', ';', '{', '}', ')', '=', '(', ',', '?', ':', 'else']);

/** A word or a name, from where it is looked for. */
const WORD = /[\w$]+/y;

/**
 * The places of `(` and `)` around the target of an assignment, as in `(x) = 5;` or `(this.count) += 1;`, which the
 * grammar does not read, where `BEFORE_TARGET` holds what stands before it. Comments and strings are stepped over.
 */
function bracketsAroundTargets(text: string): { open: number; close: number; end: number }[] {
  const found: { open: number; close: number; end: number }[] = [];
  const opened: number[] = [];
  // The last character, or the last word, that is not white space or in a comment.
  let before = '';
  let at = 0;
  while (at < text.length) {
    const next = skipBlank(text, at);
    if (next > at) {
      at = next;
      continue;
    }
    const char = text[at] ?? '';
    if (char === "'") {
      at += 1;
      while (at < text.length && text[at] !== "'") at += text[at] === '\\' ? 2 : 1;
      at += 1;
      before = "'";
      continue;
    }
    WORD.lastIndex = at;
    const word = WORD.exec(text)?.[0];
    if (word !== undefined) {
      before = word.toLowerCase();
      at += word.length;
      continue;
    }
    if (char === '(') opened.push(BEFORE_TARGET.has(before) ? at : -1);
    if (char === ')') {
      const open = opened.pop();
      const after = skipBlank(text, at + 1);
      const sign = ASSIGNING.find((candidate) => text.startsWith(candidate, after));
      const assigns = sign !== undefined || (text[after] === '=' && !/[=>]/.test(text[after + 1] ?? ''));
      if (open !== undefined && open >= 0 && assigns) found.push({ open, close: at, end: after + (sign?.length ?? 1) });
    }
    before = char;
    at += 1;
  }
  return found;
}

/**
 * The text with each place repaired that the grammar of `web-tree-sitter-sfapex` does not read although Apex does
 * (decision record 0139), or `undefined` where no place of an error is one. A repair keeps every character in its
 * place and every line end: so the places of the tree are those of the text as it was written.
 *
 * - `boolean` in front of a dot, as in `boolean.valueOf(s)`, is a keyword of the grammar for a type, and only `Boolean`
 *   is read as a name there: its first letter is made a capital.
 * - `WITH USER_MODE` and `WITH SYSTEM_MODE` in a search: the grammar reads them in a query only. The clause is made
 *   white space, and the mode is kept apart (`TakenMode`), for the search to take.
 * - A target of an assignment in brackets, as in `(x) = 5;`: the brackets are made white space.
 * - `Trigger` in front of a dot at the start of a statement, as in `Trigger.new[0].addError('x');`, is a keyword of the
 *   grammar for a trigger there, and is read as a name only inside an expression (decision record 0155). Its first
 *   letter is made `_`, which makes it a name of the same length; the text of the name is read as written.
 */
function repaired(root: Node, text: string): Repair | undefined {
  const spans = errorSpans(root);
  const near = (start: number, end: number): boolean => spans.some((span) => span.start <= end && start <= span.end);
  // The indices of the tree count UTF-16 code units, as those of a string do.
  const chars = text.split('');
  let changed = false;
  const blank = (start: number, end: number): void => {
    for (let at = start; at < end; at += 1) {
      if (chars[at] !== '\n' && chars[at] !== '\r') chars[at] = ' ';
    }
    changed = true;
  };
  for (const type of root.descendantsOfType('boolean_type')) {
    if (text.slice(type.startIndex, type.endIndex) !== 'boolean') continue;
    if (text[skipBlank(text, type.endIndex)] !== '.' || !near(type.startIndex, type.endIndex)) continue;
    chars[type.startIndex] = 'B';
    changed = true;
  }
  for (const keyword of root.descendantsOfType('trigger')) {
    if (keyword.parent?.isError !== true || text[skipBlank(text, keyword.endIndex)] !== '.') continue;
    chars[keyword.startIndex] = '_';
    changed = true;
  }
  const modes: TakenMode[] = [];
  const walk = (node: Node): void => {
    if (!node.hasError) return;
    // In a search only: the error stands in its body, or after it where it follows `LIMIT`.
    const inSearch = node.parent?.type === 'sosl_query_body' || node.previousSibling?.type === 'sosl_query_body';
    if (node.isError && inSearch && /^with\b/i.test(text.slice(node.startIndex, node.endIndex))) {
      const index = skipBlank(text, node.startIndex + 4);
      const mode = index < node.endIndex ? SEARCH_MODE.exec(text.slice(index, node.endIndex)) : null;
      if (mode !== null) {
        modes.push({ index, word: { text: mode[0], at: placeAt(text, index) } });
        blank(node.startIndex, index + mode[0].length);
      }
    }
    for (const kid of node.children) walk(kid);
  };
  walk(root);
  for (const site of bracketsAroundTargets(text)) {
    if (!near(site.open, site.end)) continue;
    blank(site.open, site.open + 1);
    blank(site.close, site.close + 1);
  }
  return changed ? { text: chars.join(''), modes } : undefined;
}

/**
 * Parses a text and hands the root of the tree to `read`. Where the tree holds an error, the text is repaired where
 * the grammar falls short of Apex (`repaired`) and parsed again, and the tree of the repaired text is read where it
 * holds no more errors than the one before. So where an error is left, a problem is at what the repairs did not make
 * Apex, and not at a form that Apex reads. A tree lives in the memory of the WebAssembly module, which no garbage
 * collector frees, so each is deleted as soon as it is lowered or replaced.
 */
function withTree<T>(parser: Parser, source: string, read: (root: Node | undefined) => T): T {
  let text = source;
  let tree = parser.parse(text);
  const modes: TakenMode[] = [];
  try {
    for (let round = 0; round < REPAIR_ROUNDS && tree?.rootNode.hasError === true; round += 1) {
      const better = repaired(tree.rootNode, text);
      if (better === undefined) break;
      const again = parser.parse(better.text);
      if (again === null || errorSpans(again.rootNode).length > errorSpans(tree.rootNode).length) {
        again?.delete();
        break;
      }
      tree.delete();
      tree = again;
      text = better.text;
      modes.push(...better.modes);
    }
    written = text === source ? undefined : source;
    takenModes = modes;
    return read(tree?.rootNode);
  } finally {
    written = undefined;
    takenModes = [];
    tree?.delete();
  }
}

function unit(root: Node | undefined, kind: 'class' | 'trigger'): Unit {
  if (root === undefined) {
    return { types: [], trigger: undefined, problems: [{ at: START, message: 'The parser gave no tree.' }] };
  }
  const problems = problemsOf(root);
  // The grammar reads anonymous Apex and several declarations in one file. A file of a class declares one class,
  // interface or enum, and a file of a trigger one trigger, and nothing beside it: Salesforce would not deploy it,
  // and what stands beside it would not be read. A node in error is a problem already.
  const declared = kids(root).filter((kid) => !kid.isError);
  if (kind === 'trigger') {
    const declaration = one(root, 'trigger_declaration');
    if (declaration === undefined) problems.push({ at: START, message: 'The file declares no trigger.' });
    const beside = declared.find((kid) => kid !== declaration);
    if (declaration !== undefined && beside !== undefined) {
      problems.push({ at: posOf(beside), message: 'The file holds something beside the trigger it declares.' });
    }
    return {
      types: [],
      trigger: declaration === undefined ? undefined : trigger(declaration),
      problems: inOrder(problems),
    };
  }
  const types = declared.flatMap((kid) => {
    const decl = typeDeclaration(kid);
    return decl === undefined ? [] : [decl];
  });
  // An empty file gives a tree without a type and without an error node.
  if (types.length === 0 && problems.length === 0) problems.push({ at: START, message: 'The file declares no type.' });
  const beside = declared.find((kid, index) => index > 0 || typeDeclaration(kid) === undefined);
  if (types.length > 0 && beside !== undefined) {
    problems.push({ at: posOf(beside), message: 'The file holds something beside the type it declares.' });
  }
  return { types, trigger: undefined, problems: inOrder(problems) };
}

/**
 * The body of the one query or search of a text that was wrapped as `class Q{Object q=[ ... ];}`, of the type that is
 * asked for, or `undefined` when the text is not one of that type.
 */
function wrapped(root: Node | undefined, type: 'soql_query_body' | 'sosl_query_body'): Node | undefined {
  // A text that closes the wrapper can open a class of its own after it.
  const [wrapper, ...more] = kids(root);
  if (root === undefined || root.hasError || wrapper?.type !== 'class_declaration' || more.length > 0) return undefined;
  const declared = kids(field(wrapper, 'body'));
  const value = declared.length === 1 ? field(field(declared[0], 'declarator'), 'value') : undefined;
  const bodies = value?.type === 'query_expression' ? kids(value) : [];
  return bodies.length === 1 && bodies[0]?.type === type ? bodies[0] : undefined;
}

/**
 * Reads a text of a query or a search that Apex builds at run time. The grammar for SOQL alone does not read a bind
 * variable (`:name`), which is an expression of Apex. So the text is read inside a class, on a line of its own, and
 * the columns stay as they are.
 */
function readText<T>(apex: Parser, text: string, read: (root: Node | undefined) => T | undefined): T | undefined {
  linesBefore = 1;
  try {
    return withTree(apex, `class Q{Object q=[\n${text}\n];}`, read);
  } catch {
    return undefined;
  } finally {
    linesBefore = 0;
  }
}

/** The reader on a parser with the grammar of Apex. */
function readerOn(apex: Parser): ApexReader {
  return {
    name: 'web-tree-sitter-sfapex',
    parseUnit(source, kind): Unit {
      // A byte order mark is not Apex. A file may start with one. What throws here is a fault of the reader, not
      // of the text, and is left to the caller.
      return withTree(apex, source.startsWith('\uFEFF') ? source.slice(1) : source, (root) => unit(root, kind));
    },
    parseQuery(text): Query | undefined {
      return readText(apex, text, (root) => {
        const body = wrapped(root, 'soql_query_body');
        return body === undefined ? undefined : query(body);
      });
    },
    parseSearch(text): Search | undefined {
      return readText(apex, text, (root) => {
        const body = wrapped(root, 'sosl_query_body');
        return body === undefined ? undefined : search(body);
      });
    },
  };
}

let loading: Promise<ApexReader> | undefined;

/**
 * The reader of Apex, with the grammar loaded. The grammar is WebAssembly and is loaded once in a process, at the
 * first call: the package of the parser is imported then, and not when the engine is, so that a command that
 * reads no Apex does not pay for it. A load that fails is tried again at the next call.
 */
export function loadApexReader(): Promise<ApexReader> {
  loading ??= (async (): Promise<ApexReader> => {
    try {
      const { getApexParser } = await import('web-tree-sitter-sfapex');
      return readerOn(await getApexParser());
    } catch (error) {
      loading = undefined;
      // The message of another program can hold a path or more, so it is cut and masked.
      const reason = redactText(cut(error instanceof Error ? error.message : String(error), 200));
      throw new EngineError('INTERNAL', `The parser of Apex could not be loaded: ${reason}`, {
        hint: 'The installation of OrgLens may be incomplete. Installing it again can help.',
        cause: error,
      });
    }
  })();
  return loading;
}
