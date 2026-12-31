/**
 * The variables of a class that keep what Salesforce says of objects, each under the name of its object (decision
 * record 0258): `Map<String, Schema.DescribeSObjectResult> describes`, which the code fills with
 * `describes.put(name, Schema.getGlobalDescribe().get(name).getDescribe())`. What such a map gives for a name is the
 * token, the describe or the map of the fields of the object of that name.
 *
 * The type of a map does not say what its keys are: a class can keep the same describes by the prefix of their ids or by
 * their labels. So the code that fills the map is asked: each key has to be the name that the value was taken by, or the
 * name that the value gives itself.
 */
import { foldName } from '../core/keys.ts';
import type { Expr, Stmt, TypeRef } from './apex-syntax.ts';
import { eachExpr, eachExprWithLocals, eachStmt } from './apex-walk.ts';

/** What a map gives for the name of an object: its token, its describe, or the map of its fields by their names. */
export type GivenByName = 'token' | 'describe' | 'fields';

/** The code of a member, with the names of its parameters. */
export interface Code {
  readonly bodies: readonly (Stmt | Expr | undefined)[];
  readonly params: ReadonlySet<string>;
}

/** What a map of this type gives for a text, where that can be something of an object. */
export function givenByName({ name, args, array }: TypeRef): GivenByName | undefined {
  const [key, value] = args;
  if (array > 0 || foldName(name) !== 'map' || key === undefined || value === undefined) return undefined;
  if (lastWord(key.name) !== 'string' || value.array > 0) return undefined;
  const of = lastWord(value.name);
  if (of === 'sobjecttype') return 'token';
  if (of === 'describesobjectresult') return 'describe';
  const [fieldName, field] = value.args;
  const isOfFields =
    of === 'map' &&
    fieldName !== undefined &&
    field?.array === 0 &&
    lastWord(fieldName.name) === 'string' &&
    ['sobjectfield', 'describefieldresult'].includes(lastWord(field.name));
  return isOfFields ? 'fields' : undefined;
}

const lastWord = (name: string): string => foldName(name.slice(name.lastIndexOf('.') + 1).trim());

/**
 * The names, among `names`, of the variables of the classes of a file whose code gives them everything under the name of
 * its object, and gives them something. `all` is the code of the file, and `starts` what the variables are declared with.
 */
export function keptByName(
  names: ReadonlyMap<string, GivenByName>,
  starts: ReadonlyMap<string, Expr>,
  all: readonly Code[],
): ReadonlySet<string> {
  const filled = new Set<string>();
  const others = new Set<string>();
  const take = (name: string, pairs: readonly (readonly [Expr, Expr])[], made: Made): void => {
    for (const [key, value] of pairs) {
      // An empty map of fields says nothing yet: what is put into it does.
      if (names.get(name) === 'fields' && isEmptyMap(value)) continue;
      if (isOfName(key, value, made)) filled.add(name);
      else others.add(name);
    }
  };
  for (const [name, start] of starts) if (!isNew(start, take, name)) others.add(name);
  for (const { bodies, params } of all) {
    const made = madeIn(bodies);
    for (const body of bodies) {
      eachExprWithLocals(body, params, (expr, locals) => {
        const variable = (one: Expr | undefined): string | undefined => {
          const name = nameOf(one);
          return name !== undefined && names.has(name) && !(one?.kind === 'name' && locals.has(name))
            ? name
            : undefined;
        };
        if (expr.kind === 'assign') {
          const name = variable(expr.left);
          if (name !== undefined && !isNew(expr.right, take, name)) others.add(name);
        }
        if (expr.kind !== 'call' || expr.target === undefined) return;
        const method = foldName(expr.name.text);
        const [key, value] = expr.args;
        const name = variable(expr.target);
        if (name !== undefined && method === 'putall') others.add(name);
        if (method !== 'put' || key === undefined || value === undefined) return;
        if (name !== undefined) {
          take(name, [[key, value]], made);
          return;
        }
        // `fields.get(object).put(name, field)`, also through a variable of the member: a field under its own name.
        for (const outer of mapsOf(expr.target, variable, made)) {
          if (!isOfName(key, value, made)) others.add(outer);
          else filled.add(outer);
        }
      });
    }
  }
  return new Set([...filled].filter((name) => !others.has(name)));
}

/** What the variables of a member are given, by folded name: their values, and the list a loop takes them from. */
type Made = ReadonlyMap<string, readonly Expr[]>;

function madeIn(bodies: readonly (Stmt | Expr | undefined)[]): Made {
  const made = new Map<string, Expr[]>();
  const add = (name: string, value: Expr): void => {
    made.set(name, [...(made.get(name) ?? []), value]);
  };
  for (const body of bodies) {
    eachStmt(body, (stmt) => {
      if (stmt.kind === 'foreach') add(foldName(stmt.name.text), stmt.iterable);
      if (stmt.kind !== 'local') return;
      for (const { name, init } of stmt.vars) if (init !== undefined) add(foldName(name.text), init);
    });
    eachExpr(body, (expr) => {
      if (expr.kind === 'assign' && expr.left.kind === 'name') add(foldName(expr.left.name.text), expr.right);
    });
  }
  return made;
}

/** The variables of the class whose map of the fields of one object an expression is. */
function mapsOf(target: Expr, variable: (one: Expr) => string | undefined, made: Made): string[] {
  const all: string[] = [];
  const seen = new Set<string>();
  const visit = (one: Expr): void => {
    if (one.kind === 'call' && one.target !== undefined && foldName(one.name.text) === 'get') {
      const name = variable(one.target);
      if (name !== undefined) all.push(name);
      return;
    }
    if (one.kind !== 'name' || seen.has(foldName(one.name.text))) return;
    seen.add(foldName(one.name.text));
    for (const value of made.get(foldName(one.name.text)) ?? []) visit(value);
  };
  visit(target);
  return all;
}

/** The name of a variable of a class as code writes it: `names`, `this.names` and `Describer.names`. */
function nameOf(expr: Expr | undefined): string | undefined {
  if (expr?.kind === 'name') return foldName(expr.name.text);
  const isPlain = expr?.kind === 'dot' && (expr.target.kind === 'this' || expr.target.kind === 'name');
  return isPlain ? foldName(expr.name.text) : undefined;
}

const isEmptyMap = (expr: Expr): boolean =>
  (expr.kind === 'new' && expr.args.length === 0) || (expr.kind === 'collection' && expr.pairs.length === 0);

/** Whether a variable is given a new map, or `null`. The pairs that the code writes out in it are handed to `take`. */
function isNew(expr: Expr, take: (name: string, pairs: [Expr, Expr][], made: Made) => void, name: string): boolean {
  if (expr.kind === 'literal') return foldName(expr.text) === 'null';
  if (expr.kind !== 'collection') return isEmptyMap(expr);
  take(
    name,
    expr.pairs.map(({ key, value }) => [key, value]),
    new Map(),
  );
  return expr.elements.length === 0;
}

/** The methods that give the name of what they are asked of, and those that change only the case of its letters. */
const NAMES: ReadonlySet<string> = new Set([
  'getname',
  'getlocalname',
  'tostring',
  'tolowercase',
  'touppercase',
  'trim',
]);

/**
 * Whether a key is the name of the object or of the field that a value is of, as far as the code says it: the name that the
 * value was taken by, as in `put(name, gd.get(name))`, or that of the value, as in `put(token.getDescribe().getName(), token)`.
 */
function isOfName(key: Expr, value: Expr, made: Made): boolean {
  const roots = new Set<string>();
  const root = (one: Expr): boolean => {
    if (one.kind === 'cast') return root(one.expr);
    if (one.kind === 'string') return roots.add(`'${foldName(one.raw)}`).size > 0;
    if (one.kind === 'call' && one.target !== undefined) {
      const method = foldName(one.name.text);
      if (method === 'valueof') return one.args[0] !== undefined && root(one.args[0]);
      if (method === 'getdescribe' || method === 'getsobjecttype' || NAMES.has(method)) return root(one.target);
      return false;
    }
    if (one.kind !== 'name') return false;
    const name = foldName(one.name.text);
    if (roots.has(name)) return true;
    roots.add(name);
    // `String name = token.getDescribe().getName()`: the token is what the name is of.
    for (const from of made.get(name) ?? []) if (from.kind === 'call') root(from);
    return true;
  };
  if (!root(key)) return false;
  let found = false;
  const seen = new Set<string>();
  const visit = (one: Expr): void => {
    eachExpr(one, (part) => {
      if (part.kind === 'string') found ||= roots.has(`'${foldName(part.raw)}`);
      if (part.kind === 'dot' && foldName(part.name.text) === 'sobjecttype' && part.target.kind === 'name')
        found ||= roots.has(`'${foldName(part.target.name.text)}`);
      if (part.kind !== 'name') return;
      const name = foldName(part.name.text);
      found ||= roots.has(name);
      if (seen.has(name)) return;
      seen.add(name);
      for (const from of made.get(name) ?? []) visit(from);
    });
  };
  visit(value);
  return found;
}
