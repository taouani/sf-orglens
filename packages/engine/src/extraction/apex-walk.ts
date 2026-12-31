/**
 * Ways through the syntax of a member (`apex-syntax.ts`): every statement or every expression in it, in the order of the
 * code, also with the variables that hide others where an expression stands.
 */
import { foldName } from '../core/keys.ts';
import type { Expr, Name, Query, Stmt } from './apex-syntax.ts';

/** What a query binds, also in its subqueries. */
export function bindsOf(query: Query): Expr[] {
  return [...query.binds, ...query.children.flatMap(bindsOf), ...query.nested.flatMap(bindsOf)];
}

/** Calls `visit` for every expression of a statement or of an expression, also for those that a query binds. */
export function eachExprAndBind(node: Stmt | Expr | undefined, visit: (expr: Expr) => void): void {
  eachExpr(node, (expr) => {
    visit(expr);
    const binds = expr.kind === 'soql' ? bindsOf(expr.query) : expr.kind === 'sosl' ? expr.search.binds : [];
    for (const bind of binds) eachExprAndBind(bind, visit);
  });
}

/** Calls `visit` for a statement and every one inside it. */
export function eachStmt(node: Stmt | Expr | undefined, visit: (stmt: Stmt) => void): void {
  if (node === undefined || isExpr(node)) return;
  const each = (inner: readonly (Stmt | undefined)[]): void => {
    for (const one of inner) eachStmt(one, visit);
  };
  visit(node);
  switch (node.kind) {
    case 'block':
      each(node.stmts);
      break;
    case 'if':
      each([node.then, node.else]);
      break;
    case 'for':
      each([...node.init, node.body]);
      break;
    case 'foreach':
    case 'while':
      each([node.body]);
      break;
    case 'try':
      each([node.block, ...node.catches.map((clause) => clause.block), node.finally]);
      break;
    case 'switch':
      each(node.whens.map((when) => when.block));
      break;
    case 'runas':
      each([node.block]);
      break;
    default:
  }
}

/** Calls `visit` for every expression of a statement, also the ones inside other expressions. */
export function eachExpr(node: Stmt | Expr | undefined, visit: (expr: Expr) => void): void {
  if (node === undefined) return;
  const expr = (one: Expr | undefined): void => {
    if (one === undefined) return;
    visit(one);
    switch (one.kind) {
      case 'dot':
        expr(one.target);
        break;
      case 'call':
        expr(one.target);
        one.args.forEach(expr);
        break;
      case 'new':
        one.args.forEach(expr);
        break;
      case 'collection':
        one.elements.forEach(expr);
        one.sizes?.forEach(expr);
        for (const pair of one.pairs) {
          expr(pair.key);
          expr(pair.value);
        }
        break;
      case 'cast':
      case 'instanceof':
        expr(one.expr);
        break;
      case 'assign':
      case 'binary':
        expr(one.left);
        expr(one.right);
        break;
      case 'unary':
        expr(one.operand);
        break;
      case 'ternary':
        expr(one.cond);
        expr(one.then);
        expr(one.else);
        break;
      case 'index':
        expr(one.target);
        expr(one.index);
        break;
      case 'unknown':
        one.parts.forEach(expr);
        break;
      default:
    }
  };
  if (isExpr(node)) {
    expr(node);
    return;
  }
  const stmt = node;
  const each = (one: Stmt | undefined): void => {
    eachExpr(one, visit);
  };
  switch (stmt.kind) {
    case 'block':
      stmt.stmts.forEach(each);
      break;
    case 'local':
      for (const one of stmt.vars) expr(one.init);
      break;
    case 'expr':
    case 'throw':
    case 'return':
      expr(stmt.expr);
      break;
    case 'if':
      expr(stmt.cond);
      each(stmt.then);
      each(stmt.else);
      break;
    case 'for':
      stmt.init.forEach(each);
      expr(stmt.cond);
      stmt.update.forEach(expr);
      each(stmt.body);
      break;
    case 'foreach':
      expr(stmt.iterable);
      each(stmt.body);
      break;
    case 'while':
      expr(stmt.cond);
      each(stmt.body);
      break;
    case 'try':
      each(stmt.block);
      for (const clause of stmt.catches) each(clause.block);
      each(stmt.finally);
      break;
    case 'switch':
      expr(stmt.on);
      for (const when of stmt.whens) each(when.block);
      break;
    case 'dml':
      stmt.targets.forEach(expr);
      break;
    case 'runas':
      stmt.args.forEach(expr);
      each(stmt.block);
      break;
    case 'break':
    case 'continue':
    case 'other':
      break;
  }
}

/**
 * Calls `visit` for every expression of the code of a member, as `eachExpr` does, with the names that hide a variable of
 * a class where it stands: the parameters it starts with, a local from its declaration to the end of its block, and
 * the variable of a `for`, of a loop over a list, of a `catch` and of a `when` in what it holds.
 */
export function eachExprWithLocals(
  node: Stmt | Expr | undefined,
  locals: ReadonlySet<string>,
  visit: (expr: Expr, locals: ReadonlySet<string>) => void,
): void {
  if (node === undefined) return;
  const exprs = (list: readonly (Expr | undefined)[], scope: ReadonlySet<string> = locals): void => {
    for (const one of list) {
      eachExpr(one, (expr) => {
        visit(expr, scope);
      });
    }
  };
  const inner = (one: Stmt | undefined, scope: ReadonlySet<string> = locals): void => {
    eachExprWithLocals(one, scope, visit);
  };
  const and = (scope: ReadonlySet<string>, names: readonly Name[]): ReadonlySet<string> =>
    names.length === 0 ? scope : new Set([...scope, ...names.map((name) => foldName(name.text))]);
  if (isExpr(node)) {
    exprs([node]);
    return;
  }
  switch (node.kind) {
    case 'block': {
      let scope = locals;
      for (const stmt of node.stmts) {
        if (stmt.kind === 'local')
          scope = and(
            scope,
            stmt.vars.map((one) => one.name),
          );
        inner(stmt, scope);
      }
      break;
    }
    case 'local':
      exprs(
        node.vars.map((one) => one.init),
        and(
          locals,
          node.vars.map((one) => one.name),
        ),
      );
      break;
    case 'expr':
    case 'throw':
    case 'return':
      exprs([node.expr]);
      break;
    case 'if':
      exprs([node.cond]);
      inner(node.then);
      inner(node.else);
      break;
    case 'for': {
      const scope = and(
        locals,
        node.init.flatMap((one) => (one.kind === 'local' ? one.vars.map((declarator) => declarator.name) : [])),
      );
      for (const one of node.init) inner(one, scope);
      exprs([node.cond, ...node.update], scope);
      inner(node.body, scope);
      break;
    }
    case 'foreach':
      exprs([node.iterable]);
      inner(node.body, and(locals, [node.name]));
      break;
    case 'while':
      exprs([node.cond]);
      inner(node.body);
      break;
    case 'try':
      inner(node.block);
      for (const clause of node.catches) inner(clause.block, and(locals, [clause.name]));
      inner(node.finally);
      break;
    case 'switch':
      exprs([node.on]);
      for (const when of node.whens)
        inner(when.block, and(locals, when.binding === undefined ? [] : [when.binding.name]));
      break;
    case 'dml':
      exprs(node.targets);
      break;
    case 'runas':
      exprs(node.args);
      inner(node.block);
      break;
    case 'break':
    case 'continue':
    case 'other':
      break;
  }
}

const STATEMENTS: ReadonlySet<string> = new Set([
  'block',
  'local',
  'expr',
  'if',
  'for',
  'foreach',
  'while',
  'return',
  'throw',
  'try',
  'switch',
  'dml',
  'runas',
  'break',
  'continue',
  'other',
]);
export const isExpr = (node: Stmt | Expr): node is Expr => !STATEMENTS.has(node.kind);

/** A part of the syntax of a member in which each node that `by` names is the one it gives, and every other as it is. */
export function replaced<T>(node: T, by: ReadonlyMap<unknown, unknown>): T {
  if (typeof node !== 'object' || node === null) return node;
  if (by.has(node)) return by.get(node) as T;
  if (Array.isArray(node)) {
    const items = node.map((one: unknown) => replaced(one, by));
    return items.every((one, index) => one === node[index]) ? node : (items as T);
  }
  const parts = Object.entries(node).map(([name, part]: [string, unknown]) => ({
    ...{ name, part, made: replaced(part, by) },
  }));
  if (parts.every(({ part, made }) => made === part)) return node;
  return Object.fromEntries(parts.map(({ name, made }) => [name, made])) as T;
}

/**
 * Whether a constructor gives a variable of its object a value once, on each way through it, and before its code can
 * have read the variable: `undefined` where it gives it none, and `false` where it can give it a second one, or gives it
 * one after it called a method of the object or handed the object on. `is` says whether an expression is the variable.
 */
export function isGivenFirst(
  body: Stmt | undefined,
  params: ReadonlySet<string>,
  is: (expr: Expr, locals: ReadonlySet<string>) => boolean,
): boolean | undefined {
  // An object, so that what the functions below set is seen after them.
  const seen = { wrong: false };
  const locals = new Set(params);
  /** Whether a part of the code gives the variable a value, and whether it can read it. */
  const does = (node: Stmt | Expr | undefined): { readonly gives: boolean; readonly reads: boolean } => {
    let [gives, reads] = [false, false];
    const left = new Set<Expr>();
    eachExprWithLocals(node, locals, (expr, scope) => {
      if (expr.kind === 'assign' && is(expr.left, scope)) {
        gives = true;
        if (expr.op.trim() === '=') left.add(expr.left);
      }
      if (is(expr, scope) && !left.has(expr)) reads = true;
      // A method of the object, or one that the object is handed to, can read what it holds.
      const args = expr.kind === 'call' || expr.kind === 'new' ? expr.args : [];
      const isOwn =
        expr.kind === 'call' &&
        (expr.target === undefined
          ? foldName(expr.name.text) !== 'super'
          : expr.target.kind === 'this' || expr.target.kind === 'super');
      if (isOwn || args.some((arg) => arg.kind === 'this')) reads = true;
      const binds = expr.kind === 'soql' ? bindsOf(expr.query) : expr.kind === 'sosl' ? expr.search.binds : [];
      for (const bind of binds) eachExpr(bind, (one) => (reads ||= is(one, scope)));
    });
    return { gives, reads };
  };
  /** What the variable is given and read where a statement ends, from what it was where it starts. */
  const after = (stmt: Stmt | undefined, before: { gives: boolean; reads: boolean }): typeof before => {
    if (stmt === undefined || seen.wrong) return before;
    if (stmt.kind === 'block') return stmt.stmts.reduce((at, one) => after(one, at), before);
    if (stmt.kind === 'if') {
      const cond = does(stmt.cond);
      const at = { gives: before.gives || cond.gives, reads: before.reads || cond.reads };
      if (cond.gives) seen.wrong = true;
      const [then, other] = [after(stmt.then, at), after(stmt.else, at)];
      return { gives: then.gives || other.gives, reads: then.reads || other.reads };
    }
    if (stmt.kind === 'local') for (const { name } of stmt.vars) locals.add(foldName(name.text));
    const now = does(stmt);
    if (now.gives && (stmt.kind !== 'expr' || before.gives || before.reads || now.reads)) seen.wrong = true;
    return { gives: before.gives || now.gives, reads: before.reads || now.reads };
  };
  const { gives } = after(body, { gives: false, reads: false });
  return seen.wrong ? false : gives ? true : undefined;
}
