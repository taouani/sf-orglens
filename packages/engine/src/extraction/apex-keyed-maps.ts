/**
 * The field by whose value a map of records of custom metadata holds each record (decision record 0259): the name of the
 * record in what `getAll()` gives, and `Kind__c` in a map that the code fills with `rules.put(rule.Kind__c, rule)` alone.
 * `rules.get(kind)` gives a record that holds the key in that field then, as a query with that condition does.
 */
import { foldName, type ComponentKey } from '../core/keys.ts';
import { doesWith } from './apex-shared-lists.ts';
import type { Expr, Stmt } from './apex-syntax.ts';
import { eachStmt, isExpr } from './apex-walk.ts';

/** The folded name of the field, `NOTHING_IN_IT` of a map that holds no record, and `undefined` where nothing says it. */
type KeyField = string | undefined;
const NOTHING_IN_IT = '';

/** The field of two maps of which the code can have either, or of a map that both fill. */
function ofBoth(a: KeyField, b: KeyField): KeyField {
  if (a === undefined || b === undefined) return undefined;
  if (a === NOTHING_IN_IT || a === b) return b;
  return b === NOTHING_IN_IT ? a : undefined;
}

/** The methods of a map that put nothing into it. */
const PUTS_NOTHING: ReadonlySet<string> = new Set([
  ...['clear', 'clone', 'containskey', 'deepclone', 'equals', 'get', 'hashcode', 'isempty', 'keyset', 'remove'],
  ...['size', 'values'],
]);

/** A variable of a class, as far as it is asked about here. */
export interface MapVariable {
  readonly key: ComponentKey;
  readonly name: string;
  readonly init: Expr | undefined;
  /** Whether code that the snapshot does not hold can give it another map. */
  readonly isOpen: boolean;
}

/** The code of the snapshot, as the resolver knows it. */
export interface CodeOfMaps {
  /** What a member runs, and the names of its parameters. */
  bodiesOf(member: ComponentKey): { readonly bodies: readonly (Stmt | Expr | undefined)[]; readonly params: string[] };
  /** The variable of a class that a member is. */
  variableAt(member: ComponentKey): MapVariable | undefined;
  /** The variable of a class that an expression in the code of a member names, but for a name in `locals`. */
  variableOf(expr: Expr, member: ComponentKey, locals: ReadonlySet<string>): MapVariable | undefined;
  /** Whether an expression of the name of a variable can be the variable. */
  canBe(expr: Expr, variable: MapVariable, member: ComponentKey, locals: ReadonlySet<string>): boolean;
  /** The members whose code holds a name, but for tests, which fill what only they read. */
  usersOf(name: string, of: ComponentKey): readonly ComponentKey[];
  /** The methods of a name and a number of parameters. */
  methodsOf(name: string, count: number): readonly ComponentKey[];
  /** The folded name that the code calls a member by. */
  nameOf(member: ComponentKey): string;
}

const NO_NAMES: ReadonlySet<string> = new Set();

/** What an expression can be the value of: `mocks` and `all()` of `mocks ?? all()`. */
function waysOf(expr: Expr): readonly Expr[] {
  if (expr.kind === 'cast') return waysOf(expr.expr);
  if (expr.kind === 'ternary') return [...waysOf(expr.then), ...waysOf(expr.else)];
  if (expr.kind === 'binary' && expr.op.trim() === '??') return [...waysOf(expr.left), ...waysOf(expr.right)];
  return [expr];
}

/** `rule.Kind__c` of `rules.put(rule.Kind__c.toLowerCase(), rule)`: the field that the record is put under. */
function fieldOfPut(key: Expr | undefined, record: Expr | undefined): KeyField {
  if (key?.kind === 'call' && key.args.length === 0 && ['tolowercase', 'touppercase'].includes(foldName(key.name.text)))
    return fieldOfPut(key.target, record);
  if (key?.kind !== 'dot' || key.target.kind !== 'name' || record?.kind !== 'name') return undefined;
  return foldName(key.target.name.text) === foldName(record.name.text) ? foldName(key.name.text) : undefined;
}

export class KeyedMaps {
  private readonly code: CodeOfMaps;
  /** What was found, by the variable, the method, or the member and its local variable. */
  private readonly known = new Map<string, KeyField>();
  /**
   * What is being worked out, the last asked last, and the first of it that was asked about again (Tarjan's algorithm).
   * Variables and methods that give each other their maps in a circle hold the same map: they have the same field.
   */
  private readonly open: string[] = [];
  private reached = Infinity;

  constructor(code: CodeOfMaps) {
    this.code = code;
  }

  /** The field of the map that an expression in the code of a member gives. `locals` are the names that hide others. */
  fieldOf(expr: Expr | undefined, member: ComponentKey, locals: ReadonlySet<string>): string | undefined {
    const field = this.of(expr, member, locals);
    return field === NOTHING_IN_IT ? undefined : field;
  }

  private of(expr: Expr | undefined, member: ComponentKey, locals: ReadonlySet<string>): KeyField {
    switch (expr?.kind) {
      case 'literal':
        return foldName(expr.text) === 'null' ? NOTHING_IN_IT : undefined;
      case 'cast':
        return this.of(expr.expr, member, locals);
      case 'ternary':
        return ofBoth(this.of(expr.then, member, locals), this.of(expr.else, member, locals));
      case 'binary':
        return expr.op.trim() === '??'
          ? ofBoth(this.of(expr.left, member, locals), this.of(expr.right, member, locals))
          : undefined;
      case 'new':
        return expr.args.length === 0 ? NOTHING_IN_IT : this.of(expr.args[0], member, locals);
      case 'collection':
        return expr.elements.length === 0 && expr.pairs.length === 0 ? NOTHING_IN_IT : undefined;
      case 'name':
      case 'dot': {
        if (expr.kind === 'name' && locals.has(foldName(expr.name.text)))
          return this.ofLocal(foldName(expr.name.text), member);
        const variable = this.code.variableOf(expr, member, locals);
        return variable === undefined ? undefined : this.ofVariable(variable);
      }
      case 'call':
        return this.ofCall(expr, member, locals);
      default:
        return undefined;
    }
  }

  private ofCall(
    { target, name, args }: Extract<Expr, { kind: 'call' }>,
    member: ComponentKey,
    locals: ReadonlySet<string>,
  ): KeyField {
    const method = foldName(name.text);
    if (target?.kind === 'name' && method === 'getall' && /__mdt$/i.test(target.name.text)) return 'developername';
    if (target !== undefined && ['clone', 'deepclone'].includes(method)) return this.of(target, member, locals);
    const run = this.code.methodsOf(method, args.length);
    if (run.length === 0) return undefined;
    return run.reduce<KeyField>((all, one) => ofBoth(all, this.ofMethod(one)), NOTHING_IN_IT);
  }

  /** What is asked while it is worked out, as of a variable that is given itself, adds nothing. */
  private once(id: string, work: () => KeyField): KeyField {
    if (this.known.has(id)) return this.known.get(id);
    const place = this.open.indexOf(id);
    if (place >= 0) {
      this.reached = Math.min(this.reached, place);
      return NOTHING_IN_IT;
    }
    const before = this.reached;
    const own = this.open.push(id) - 1;
    this.reached = Infinity;
    const field = work();
    if (this.reached >= own) for (const one of this.open.splice(own)) this.known.set(one, field);
    this.reached = Math.min(before, this.reached >= own ? Infinity : this.reached);
    return field;
  }

  private ofMethod(method: ComponentKey): KeyField {
    return this.once(method, () => {
      const { bodies } = this.code.bodiesOf(method);
      const locals = this.localsOf(method);
      let [field, gives] = [NOTHING_IN_IT as KeyField, false];
      for (const body of bodies) {
        if (body === undefined || isExpr(body)) continue;
        eachStmt(body, (stmt) => {
          if (stmt.kind !== 'return' || stmt.expr === undefined) return;
          gives = true;
          field = ofBoth(field, this.of(stmt.expr, method, locals));
        });
      }
      return gives ? field : undefined;
    });
  }

  private ofVariable(variable: MapVariable): KeyField {
    const { key, name, init, isOpen } = variable;
    return this.once(key, () => {
      if (isOpen) return undefined;
      let field = init === undefined ? NOTHING_IN_IT : this.of(init, key, NO_NAMES);
      const givenBack = new Set<ComponentKey>();
      const add = (user: ComponentKey, isIt: (expr: Expr, locals: ReadonlySet<string>) => boolean): void => {
        const done = this.filledIn(user, isIt);
        field = ofBoth(field, done.field);
        // The getter of a property gives back the property.
        if (done.isGivenBack && user !== key) givenBack.add(user);
      };
      for (const user of this.code.usersOf(name, key))
        add(user, (expr, locals) => this.code.canBe(expr, variable, user, locals));
      for (const back of givenBack) {
        const called = this.code.nameOf(back);
        for (const user of field === undefined ? [] : this.code.usersOf(called, key)) {
          add(user, (expr, locals) => {
            if (expr.kind !== 'call' && expr.kind !== 'dot' && expr.kind !== 'name') return false;
            return foldName(expr.name.text) === called && (expr.kind !== 'name' || !locals.has(called));
          });
        }
      }
      return field;
    });
  }

  private ofLocal(name: string, member: ComponentKey): KeyField {
    return this.once(`${member} ${name}`, () => {
      const { bodies, params } = this.code.bodiesOf(member);
      if (params.includes(name)) return undefined;
      const locals = this.localsOf(member);
      let { field } = this.filledIn(member, (expr) => expr.kind === 'name' && foldName(expr.name.text) === name);
      for (const body of bodies) {
        if (body === undefined || isExpr(body)) continue;
        eachStmt(body, (stmt) => {
          if (stmt.kind === 'foreach' && foldName(stmt.name.text) === name) field = undefined;
          if (stmt.kind !== 'local') return;
          for (const one of stmt.vars)
            if (foldName(one.name.text) === name && one.init !== undefined)
              field = ofBoth(field, this.of(one.init, member, locals));
        });
      }
      return field;
    });
  }

  /** The names that a member declares. */
  private localsOf(member: ComponentKey): ReadonlySet<string> {
    const { bodies, params } = this.code.bodiesOf(member);
    const names = new Set(params);
    for (const body of bodies) {
      if (body === undefined || isExpr(body)) continue;
      eachStmt(body, (stmt) => {
        if (stmt.kind === 'local') for (const { name } of stmt.vars) names.add(foldName(name.text));
        if (stmt.kind === 'foreach') names.add(foldName(stmt.name.text));
      });
    }
    return names;
  }

  /** The field by which a member puts records into the map that `isIt` tells, and whether it gives the map back. */
  private filledIn(
    member: ComponentKey,
    isIt: (expr: Expr, locals: ReadonlySet<string>) => boolean,
  ): { readonly field: KeyField; readonly isGivenBack: boolean } {
    const { bodies, params } = this.code.bodiesOf(member);
    const locals = this.localsOf(member);
    const fields = new Map<Expr, () => KeyField>();
    /** Another variable of a class that is given the map: what is put into that one is in this one too. */
    const goesTo = (variable: MapVariable | undefined, given: Expr): readonly Expr[] => {
      if (variable === undefined) return [];
      const ways = waysOf(given);
      for (const way of ways) fields.set(way, () => this.ofVariable(variable));
      return ways;
    };
    const leaves = (expr: Expr): readonly Expr[] => {
      const own = expr === bodies[0] ? goesTo(this.code.variableAt(member), expr) : [];
      if (expr.kind === 'assign') {
        const { left, right } = expr;
        if (left.kind === 'index') return own;
        fields.set(left, () => this.of(right, member, locals));
        return [left, ...goesTo(this.code.variableOf(left, member, locals), right)];
      }
      if (expr.kind !== 'call' || expr.target === undefined) return own;
      const { target, name, args } = expr;
      const method = foldName(name.text);
      if (method === 'put' && args.length === 2) fields.set(target, () => fieldOfPut(args[0], args[1]));
      else if (method === 'putall') fields.set(target, () => this.of(args[0], member, locals));
      else if (!PUTS_NOTHING.has(method)) return own;
      return [target, ...own];
    };
    const { isChanged, isGivenBack, found } = doesWith(bodies, new Set(params), isIt, () => false, leaves);
    const field = [...found].reduce<KeyField>(
      (all, expr) => ofBoth(all, (fields.get(expr) ?? ((): KeyField => NOTHING_IN_IT))()),
      NOTHING_IN_IT,
    );
    return { field: isChanged ? undefined : field, isGivenBack };
  }
}
