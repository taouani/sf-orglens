/**
 * How the code of a member names the lists and the maps of records that the variables of classes hold (decision record
 * 0258): what an expression takes something from, and the variables of the member that are a second name of one.
 */
import { foldName } from '../core/keys.ts';
import type { Expr, Stmt, TypeRef } from './apex-syntax.ts';
import { eachExpr, eachStmt, isExpr } from './apex-walk.ts';

/** The methods that give a list, a set or a map what it is handed. */
export const GIVES_A_LIST: ReadonlySet<string> = new Set(['add', 'addall', 'put', 'putall', 'set']);

/** Whether an expression takes something from a list or a map, or gives the values of a map. */
const takesFrom = (expr: Expr): expr is Extract<Expr, { kind: 'call' }> =>
  expr.kind === 'call' && expr.target !== undefined && ['get', 'values'].includes(foldName(expr.name.text));

/** What an expression is, or takes something from: `lists` of `lists.get(key)`, and `mine()` of `mine()[0]`. */
function firstOf(expr: Expr | undefined): Extract<Expr, { kind: 'name' | 'dot' | 'call' }> | undefined {
  if (expr?.kind === 'cast') return firstOf(expr.expr);
  if (expr?.kind === 'index') return firstOf(expr.target);
  if (expr?.kind === 'call') return takesFrom(expr) ? firstOf(expr.target) : expr;
  return expr?.kind === 'name' || expr?.kind === 'dot' ? expr : undefined;
}

/** The variable that holds the list or the map that an expression is or takes something from, also after a dot. */
export function heldOfExpr(expr: Expr | undefined): Extract<Expr, { kind: 'name' | 'dot' }> | undefined {
  const first = firstOf(expr);
  return first?.kind === 'call' ? undefined : first;
}

/** The name of that variable. */
export const heldNameOf = (expr: Expr | undefined): string | undefined => {
  const of = heldOfExpr(expr);
  return of === undefined ? undefined : foldName(of.name.text);
};

/** How many times an expression takes something from the list or the map it starts with. */
export function stepsTo(expr: Expr | undefined): number {
  if (expr?.kind === 'cast') return stepsTo(expr.expr);
  if (expr?.kind === 'index') return stepsTo(expr.target) + 1;
  if (expr?.kind !== 'call' || !takesFrom(expr)) return 0;
  return stepsTo(expr.target) + (foldName(expr.name.text) === 'values' ? 0 : 1);
}

/** What a variable of a member is declared with: a list or a map that something else holds, or a part of it. */
export interface SecondName {
  readonly of: Expr;
  /** How many times the variable takes something from what `of` starts with. */
  readonly steps: number;
}

/** The variables of a member that can be a second name of a list or a map, by folded name. */
export interface SecondNames {
  /** What each can be. */
  readonly all: ReadonlyMap<string, readonly SecondName[]>;
  /** Those that are never assigned again, and so are what they are declared with. */
  readonly alone: ReadonlySet<string>;
}

const isListOrMap = (type: TypeRef): boolean => type.array > 0 || /^(?:list|map|set)$/i.test(type.name);

export function secondNames(bodies: readonly (Stmt | Expr | undefined)[]): SecondNames {
  const all = new Map<string, SecondName[]>();
  const declared = new Map<string, number>();
  const assigned = new Set<string>();
  const add = (name: string, of: Expr | undefined, more: number): void => {
    if (of === undefined || firstOf(of) === undefined) return;
    all.set(name, [...(all.get(name) ?? []), { of, steps: stepsTo(of) + more }]);
  };
  for (const body of bodies) {
    if (body === undefined || isExpr(body)) continue;
    eachStmt(body, (stmt) => {
      if (stmt.kind !== 'local' && stmt.kind !== 'foreach') return;
      const isHeld = isListOrMap(stmt.type);
      for (const { name, init } of stmt.kind === 'local' ? stmt.vars : [{ name: stmt.name, init: stmt.iterable }]) {
        declared.set(foldName(name.text), (declared.get(foldName(name.text)) ?? 0) + 1);
        if (isHeld) add(foldName(name.text), init, stmt.kind === 'foreach' ? 1 : 0);
      }
    });
    eachExpr(body, (expr) => {
      if (expr.kind !== 'assign' || expr.left.kind !== 'name') return;
      const name = foldName(expr.left.name.text);
      assigned.add(name);
      if (all.has(name)) add(name, expr.right, 0);
    });
  }
  const alone = [...all].filter(([name, of]) => of.length === 1 && declared.get(name) === 1 && !assigned.has(name));
  return { all, alone: new Set(alone.map(([name]) => name)) };
}

/** What code gives more: a list or a map that a variable holds, or that a method gives back, as an expression names it. */
export interface GivenMore {
  /** The name of the variable or of the method. */
  readonly name: string;
  readonly as: 'name' | 'dot' | 'call';
  /** How many times the code takes something from it before it gives it more. */
  readonly steps: number;
  /** Whether the code does so by a second name that can be something else too, or that is not of a variable alone. */
  readonly isUnsure: boolean;
}

/**
 * What an expression names that code gives more: what it starts with, and where that is a second name of the member
 * (`secondNames`), what that name can be.
 */
export function givenMore(expr: Expr | undefined, names: SecondNames, steps = 0): readonly GivenMore[] {
  const found: GivenMore[] = [];
  const seen = new Set<string>();
  const visit = (one: Expr | undefined, more: number, isUnsure: boolean): void => {
    const first = firstOf(one);
    if (first === undefined) return;
    const name = foldName(first.name.text);
    const all = stepsTo(one) + more;
    found.push({ name, as: first.kind, steps: all, isUnsure });
    if (first.kind !== 'name' || seen.has(name)) return;
    seen.add(name);
    const isLeft = isUnsure || !names.alone.has(name);
    for (const { of, steps: before } of names.all.get(name) ?? []) visit(of, before - stepsTo(of) + all, isLeft);
  };
  visit(expr, steps, false);
  return found;
}

/** What an expression of a member gives more, itself: `records.add(record)` and `records[0] = record`. */
export function givesMore(expr: Expr): Expr | undefined {
  if (expr.kind === 'assign') return expr.left.kind === 'index' ? expr.left.target : undefined;
  return expr.kind === 'call' && GIVES_A_LIST.has(foldName(expr.name.text)) ? expr.target : undefined;
}
