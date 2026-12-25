/**
 * What the code of a class or a trigger says beside what the analysis stores of it: what each field is set to, which
 * records it submits for approval, which flows it starts, what runs only when something failed, and what a class is to
 * Salesforce.
 *
 * The code is parsed with the reader of the engine, and everything found is kept by its place in the file. A stored
 * reference has a place too, and that is how the two come together: nothing here resolves a name. A condition is not
 * read, and neither is what a variable or a parameter holds.
 */
import { buildKey, foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type {
  ApexReader,
  Expr,
  Member,
  Pos,
  Stmt,
  TypeRef,
} from '../../../../packages/engine/src/extraction/apex-syntax.ts';
import { readApexUnit } from '../../../../packages/engine/src/extraction/apex.ts';

/** A place in one file: `12:9`. */
export type At = string;
export const atOf = ({ line, column }: Pos): At => `${String(line)}:${String(column)}`;

/**
 * Where something stands in the code of a member: which record it is about, and what comes before it. That is the place
 * in the text and no order of work, since no condition is read and no loop is followed.
 */
export interface Spot {
  /**
   * The variables that hold the record or the records, by one name for all variables of the member that hold the same
   * ones. A variable of the class starts with `this.`. Empty where the member does not say it.
   */
  readonly on: readonly string[];
  /** Counts what the member sets and saves, in the order of the text. What is in brackets comes before the call. */
  readonly order: number;
  /** The ways of the `if` and `switch` around it, as `3:then`. Two ways of one number rule each other out. */
  readonly branch: readonly string[];
}

/** A field that the code sets, at the place where it names the field. */
interface SetField extends Spot {
  readonly value: Expr;
  readonly record: RecordOrigin;
}

/** A statement that saves records, or a call of `Database` that does, with every way the member came by them. */
export interface SavedInCode extends Spot {
  readonly records: readonly RecordOrigin[];
}

/**
 * How the member came by the record it sets a field of. `made`: with `new` and without an id. `stored`: it has an id, is
 * given one, or comes from a query. A collection is what it is made from and what is put into it. `trigger`: it is of `Trigger.new` or the like. `given`: a parameter holds it. `open`: nothing in
 * the member says it, or it says several things.
 */
export type RecordOrigin = 'made' | 'stored' | 'trigger' | 'given' | 'open';

/** An instance of a class that the code hands to Salesforce to run later. */
export interface HandedOn {
  readonly how: 'queue' | 'batch' | 'schedule';
  /** The class as the code writes it, or `null` where the member does not say of which class the instance is. */
  readonly type: string | null;
  readonly at: Pos;
}

/**
 * What a record that a call gives back goes by where no variable holds it. It sorts behind the name of any variable, so
 * that one that does hold it gives the name.
 */
const givenBackAt = (at: At): Origin => `@~${at}`;
/** Whether some names of `Spot.on` say which records are meant. What a call gives back can be any. */
export const saysWhich = (names: readonly string[]): boolean => names.some((one) => !one.startsWith('~'));

/** A record that the code submits for approval, as far as the member says it. */
interface SubmitInCode {
  readonly at: Pos;
  /** The type of the variable whose id is submitted, as written, where the member declares one. */
  readonly type: string | null;
  /** Whether it is a record of `Trigger.new` or the like. */
  readonly ofTrigger: boolean;
  /** The approval process it names. */
  readonly process: string | null;
  readonly skipsCriteria: boolean;
}

export interface MemberCode {
  /** The class or the trigger around it. */
  readonly of: ComponentKey;
  /** `method`, `ctor`, `var`, `property`, `init` or `trigger`. */
  readonly kind: string;
  /** The folded name of a method, and nothing for anything else. */
  readonly name: string;
  /** Folded, as `future` and `httppost`. */
  readonly annotations: readonly string[];
  readonly modifiers: readonly string[];
  readonly sets: ReadonlyMap<At, SetField>;
  /** The places in a `catch` block. */
  readonly caught: ReadonlySet<At>;
  /** What it saves by itself, by the place of the statement or of the name of the method of `Database`. */
  readonly saves: ReadonlyMap<At, SavedInCode>;
  /** The records it hands to a call, by the place of the name that is called: the names of `Spot.on`. */
  readonly handed: ReadonlyMap<At, readonly string[]>;
  /** What the records that a call gives back are known by here, by the same place. */
  readonly got: ReadonlyMap<At, readonly string[]>;
  /** The records it gives back itself. */
  readonly gives: readonly string[];
  /** The classes of `Some_Class.class`, as written. Such a class is handed to something that makes an instance of it. */
  readonly named: readonly string[];
  /** What it saves with `save()` of a standard controller, which stores the record of the page. */
  readonly savesOfPage: readonly (Spot & { readonly action: string; readonly at: Pos })[];
  readonly flows: readonly { readonly name: string; readonly at: Pos }[];
  /** The places where `createInterview` starts a flow whose name the call does not write out. */
  readonly flowsNotNamed: readonly Pos[];
  readonly submits: readonly SubmitInCode[];
  readonly handsOn: readonly HandedOn[];
  /** The places of `Type.forName`, which makes an instance of a class that only a text names. */
  readonly byName: readonly Pos[];
  /** The places where it answers or takes back a request for approval with a `ProcessWorkitemRequest`. */
  readonly answers: readonly Pos[];
}

/** A class, with the names after `implements`, folded and without `System.`, and its annotations. */
export interface ClassCode {
  readonly kind: 'class' | 'interface' | 'enum';
  readonly implements: readonly string[];
  readonly extends: readonly string[];
  readonly annotations: readonly string[];
  readonly modifiers: readonly string[];
}

/** A variable of a class with the value it is declared with. */
export interface VariableCode {
  readonly init: Expr;
  readonly isFinal: boolean;
}

export interface FileCode {
  readonly members: ReadonlyMap<ComponentKey, MemberCode>;
  readonly classes: ReadonlyMap<ComponentKey, ClassCode>;
  readonly variables: ReadonlyMap<ComponentKey, VariableCode>;
  /** The line with the name of each class, method, constructor and trigger, where it is declared. */
  readonly lines: ReadonlyMap<ComponentKey, number>;
  /** The object and the events of a trigger, as its first line writes them. */
  readonly trigger: { readonly object: string; readonly events: readonly string[] } | null;
  /** Whether the parser read the file as a whole. */
  readonly whole: boolean;
}

const isNamed = (expr: Expr | undefined, name: string): boolean =>
  expr?.kind === 'name' && foldName(expr.name.text) === name;
const simple = (type: TypeRef): string => foldName(type.name.replace(/\s+/g, '')).replace(/^system\./, '');

/** How a value came about, or `@name` for what the variable of that name holds. */
type Origin = RecordOrigin | `@${string}`;
const isCollection = ({ name, args, array }: TypeRef): boolean =>
  array > 0 || (args.length > 0 && /^(list|set|map)$/.test(foldName(name)));
/** The methods of a collection that give something it holds. */
const GIVES_WHAT_IT_HOLDS: ReadonlySet<string> = new Set(['get', 'values', 'remove', 'next', 'iterator']);
/** Those that put something into it, with the place of that among the arguments. */
const PUTS_INTO: Readonly<Record<string, (args: readonly Expr[]) => Expr | undefined>> = {
  add: (args) => args.at(-1),
  addall: ([all]) => all,
  put: ([, value]) => value,
  putall: ([all]) => all,
};
const isTrue = (expr: Expr | undefined): boolean => expr?.kind === 'literal' && foldName(expr.text) === 'true';
const isNull = (expr: Expr): boolean => expr.kind === 'literal' && foldName(expr.text) === 'null';
/** The name a record goes by that the code makes at a place and may keep in no variable. */
const madeAt = (type: TypeRef): string => `new ${atOf(type.at)}`;

/** The calls that hand an instance to Salesforce, with the place of the instance among their arguments. */
const HANDS_ON: Readonly<Record<string, readonly [on: string, how: HandedOn['how'], argument: number]>> = {
  enqueuejob: ['system', 'queue', 0],
  executebatch: ['database', 'batch', 0],
  schedulebatch: ['system', 'batch', 0],
  schedule: ['system', 'schedule', 2],
};

/** What is known of a variable of the member. */
interface Local {
  readonly init: Expr | undefined;
  /** Whether it can get another value than the one it is declared with. */
  isAssigned: boolean;
}

/** Goes through one member once and keeps what it finds. */
class MemberReader {
  readonly sets = new Map<At, SetField>();
  readonly saves = new Map<At, SavedInCode>();
  readonly handed = new Map<At, readonly string[]>();
  readonly got = new Map<At, readonly string[]>();
  gives: readonly string[] = [];
  readonly caught = new Set<At>();
  readonly named: string[] = [];
  readonly savesOfPage: (Spot & { action: string; at: Pos })[] = [];
  readonly flows: { name: string; at: Pos }[] = [];
  readonly flowsNotNamed: Pos[] = [];
  readonly handsOn: HandedOn[] = [];
  readonly byName: Pos[] = [];
  readonly answers: Pos[] = [];
  readonly #self: string;
  readonly #types = new Map<string, TypeRef>();
  readonly #locals = new Map<string, Local>();
  /** The class an instance in a variable is made of, where the member makes it. */
  readonly #madeOf = new Map<string, TypeRef>();
  readonly #origins = new Map<string, Set<Origin>>();
  /** The records that are given an id after they were made, by the names of `#origins`. */
  readonly #withId = new Set<string>();
  /** What is about a record, to be judged once the whole member was read. */
  readonly #setLater: { at: At; value: Expr; of: readonly Origin[]; order: number; branch: readonly string[] }[] = [];
  readonly #savedLater: { at: At; of: readonly Origin[]; order: number; branch: readonly string[] }[] = [];
  readonly #handedLater: { at: At; of: readonly Origin[] }[] = [];
  readonly #returned: Origin[] = [];
  readonly #requests: Pos[] = [];
  readonly #submitted: Expr[] = [];
  readonly #processes: Expr[] = [];
  #branch: readonly string[] = [];
  #count = 0;
  #skips = false;
  #inCatch = false;

  /** The variables of the class around the member, with their types, and the name of that class. */
  constructor(outer: ReadonlyMap<string, TypeRef>, self: string) {
    for (const [name, type] of outer) this.#types.set(name, type);
    this.#self = self;
  }

  read(member: { readonly params: readonly { type: TypeRef; name: { text: string } }[]; readonly bodies: Stmt[] }): {
    submits: SubmitInCode[];
  } {
    for (const { type, name } of member.params) {
      this.#declare(name.text, type, undefined);
      this.#comesFrom(name.text, ['given']);
      this.#assigned(name.text);
    }
    for (const body of member.bodies) this.stmt(body);
    const names = this.#namesOfRecords();
    const onOf = (of: readonly Origin[]): string[] => [
      ...new Set(of.flatMap((one) => (one.startsWith('@') ? [names(one.slice(1))] : []))),
    ];
    for (const { at, value, of, order, branch } of this.#setLater) {
      const [origin, ...others] = this.#resolved(of);
      const record = origin === undefined || others.length > 0 ? 'open' : origin;
      this.sets.set(at, { value: this.#written(value), record, on: onOf(of), order, branch });
    }
    for (const { at, of, order, branch } of this.#savedLater)
      this.saves.set(at, { records: [...this.#resolved(of)].sort(), on: onOf(of), order, branch });
    for (const { at, of } of this.#handedLater) {
      this.handed.set(at, onOf(of));
      this.got.set(at, onOf([givenBackAt(at)]));
    }
    this.gives = onOf(this.#returned);
    return { submits: this.#submits() };
  }

  /** The name a variable goes by here: one of the class starts with `this.`. */
  #nameOf(name: string): string {
    const folded = foldName(name);
    return this.#locals.has(folded) ? folded : `this.${folded}`;
  }

  /** How a value came about: all the ways, each once. None for a collection that is made empty. */
  #originsOf(expr: Expr | undefined): Origin[] {
    switch (expr?.kind) {
      case 'new':
        return isCollection(expr.type) ? expr.args.flatMap((one) => this.#originsOf(one)) : [`@${madeAt(expr.type)}`];
      case 'collection':
        return [...expr.elements, ...expr.pairs.map(({ value }) => value)].flatMap((one) => this.#originsOf(one));
      case 'soql':
      case 'sosl':
        return ['stored'];
      case 'index':
        return this.#originsOf(expr.target);
      case 'cast':
        return this.#originsOf(expr.expr);
      case 'ternary':
        return [expr.then, expr.else].flatMap((one) => (isNull(one) ? [] : this.#originsOf(one)));
      case 'name':
        return [`@${this.#nameOf(expr.name.text)}`];
      case 'dot':
        // `Trigger.new`, and `Trigger.newMap` with what is taken from it.
        if (isNamed(expr.target, 'trigger')) return ['trigger'];
        return expr.target.kind === 'this' ? [`@this.${foldName(expr.name.text)}`] : ['open'];
      case 'call': {
        const { target, name, args } = expr;
        const called = foldName(name.text);
        if (isNamed(target, 'database')) return /^(query|getquerylocator)/.test(called) ? ['stored'] : ['open'];
        if (called === 'newsobject') return [args.length > 0 ? 'stored' : 'made'];
        const held = target === undefined ? [] : this.#originsOf(target);
        if (held.includes('trigger') || GIVES_WHAT_IT_HOLDS.has(called))
          return held.length > 0 ? held : [givenBackAt(atOf(name.at))];
        // A copy of a record is a new one unless it keeps the id. A copy of a list holds the same records.
        const isCopy = called === 'clone' || called === 'deepclone';
        if (!isCopy || target === undefined) return [givenBackAt(atOf(name.at))];
        const type = target.kind === 'name' ? this.#types.get(foldName(target.name.text)) : undefined;
        return isTrue(args[0]) || (called === 'clone' && type !== undefined && isCollection(type)) ? held : ['made'];
      }
      default:
        return ['open'];
    }
  }

  /** The same, through the variables: each way the records that some origins name came about. */
  #resolved(origins: readonly Origin[], seen = new Set<string>()): Set<RecordOrigin> {
    const found = new Set<RecordOrigin>();
    for (const one of origins) {
      if (!one.startsWith('@')) {
        found.add(one as RecordOrigin);
        continue;
      }
      const name = one.slice(1);
      if (seen.has(name)) continue;
      seen.add(name);
      const known = this.#origins.get(name);
      if (known === undefined || known.size === 0) found.add('open');
      else
        for (const other of this.#resolved([...known], seen))
          found.add(other === 'made' && this.#withId.has(name) ? 'stored' : other);
    }
    return found;
  }

  /** One name for all variables that hold the same records, as far as the member gives them to each other. */
  #namesOfRecords(): (name: string) => string {
    const same = new Map<string, string>();
    const first = (name: string): string => {
      let at = name;
      for (let next = same.get(at); next !== undefined; next = same.get(at)) at = next;
      return at;
    };
    for (const [name, origins] of this.#origins) {
      for (const one of origins) {
        if (!one.startsWith('@')) continue;
        const both = [first(name), first(one.slice(1))].sort();
        // A variable of the class gives the name, since other members know it too.
        const [kept = '', other = ''] = both[1]?.startsWith('this.') === true ? both.reverse() : both;
        if (kept !== other) same.set(other, kept);
      }
    }
    return first;
  }

  /** A value, with a variable that is declared with one and never gets another replaced by that one. */
  #written(value: Expr, depth = 0): Expr {
    if (value.kind === 'ternary')
      return { ...value, then: this.#written(value.then, depth), else: this.#written(value.else, depth) };
    if (value.kind !== 'name' || depth > 3) return value;
    const local = this.#locals.get(foldName(value.name.text));
    return local?.init === undefined || local.isAssigned ? value : this.#written(local.init, depth + 1);
  }

  #declare(name: string, type: TypeRef, init: Expr | undefined): void {
    const folded = foldName(name);
    this.#types.set(folded, type);
    // Two variables of one name in two blocks are one here, and then neither has a value that is sure.
    this.#locals.set(folded, { init, isAssigned: this.#locals.has(folded) });
    if (init !== undefined) this.#given(folded, init);
  }

  /** A variable that gets a value, where it is declared or later. */
  #given(name: string, value: Expr): void {
    if (value.kind === 'new') this.#madeOf.set(foldName(name), value.type);
    this.#comesFrom(name, this.#originsOf(value));
  }

  #assigned(name: string): void {
    const local = this.#locals.get(foldName(name));
    if (local !== undefined) local.isAssigned = true;
  }

  #comesFrom(name: string, origins: readonly Origin[]): void {
    this.#into(this.#nameOf(name), origins);
  }

  #into(named: string, origins: readonly Origin[]): void {
    const known = this.#origins.get(named) ?? new Set();
    this.#origins.set(named, known);
    for (const one of origins) if (one !== `@${named}`) known.add(one);
  }

  /** What the member sets or saves next. */
  #next(): { order: number; branch: readonly string[] } {
    this.#count += 1;
    return { order: this.#count, branch: this.#branch };
  }

  #set(record: Expr, at: At, value: Expr, name: string): void {
    const of = this.#originsOf(record);
    this.#setLater.push({ at, value, of, ...this.#next() });
    // A record that gets an id is one that is stored.
    if (foldName(name) !== 'id' || isNull(value)) return;
    for (const one of of) {
      if (!one.startsWith('@')) continue;
      this.#withId.add(one.slice(1));
      for (const other of this.#origins.get(one.slice(1)) ?? [])
        if (other.startsWith('@new ')) this.#withId.add(other.slice(1));
    }
  }

  #saved(at: Pos, targets: readonly Expr[]): void {
    this.#savedLater.push({ at: atOf(at), of: targets.flatMap((one) => this.#originsOf(one)), ...this.#next() });
  }

  #hands(at: Pos, args: readonly Expr[]): void {
    this.#handedLater.push({ at: atOf(at), of: args.flatMap((one) => this.#originsOf(one)) });
  }

  #seen(at: Pos): void {
    if (this.#inCatch) this.caught.add(atOf(at));
  }

  /** Reads one of the ways of an `if` or a `switch`. */
  #way(name: string, stmt: Stmt | undefined): void {
    const before = this.#branch;
    this.#branch = [...before, name];
    this.stmt(stmt);
    this.#branch = before;
  }

  stmt(stmt: Stmt | undefined): void {
    if (stmt === undefined) return;
    switch (stmt.kind) {
      case 'block':
        for (const one of stmt.stmts) this.stmt(one);
        return;
      case 'local':
        for (const { name, init } of stmt.vars) {
          this.expr(init);
          this.#declare(name.text, stmt.type, init);
        }
        return;
      case 'return':
        this.expr(stmt.expr);
        this.#returned.push(...this.#originsOf(stmt.expr));
        return;
      case 'expr':
      case 'throw':
        this.expr(stmt.expr);
        return;
      case 'if': {
        this.expr(stmt.cond);
        const { order } = this.#next();
        this.#way(`${String(order)}:then`, stmt.then);
        this.#way(`${String(order)}:else`, stmt.else);
        return;
      }
      case 'for':
        for (const one of stmt.init) this.stmt(one);
        this.expr(stmt.cond);
        for (const one of stmt.update) this.expr(one);
        this.stmt(stmt.body);
        return;
      case 'foreach':
        this.expr(stmt.iterable);
        this.#declare(stmt.name.text, stmt.type, undefined);
        this.#comesFrom(stmt.name.text, this.#originsOf(stmt.iterable));
        this.#assigned(stmt.name.text);
        this.stmt(stmt.body);
        return;
      case 'while':
        this.expr(stmt.cond);
        this.stmt(stmt.body);
        return;
      case 'try': {
        this.stmt(stmt.block);
        const before = this.#inCatch;
        this.#inCatch = true;
        for (const { block } of stmt.catches) this.stmt(block);
        this.#inCatch = before;
        this.stmt(stmt.finally);
        return;
      }
      case 'switch': {
        this.expr(stmt.on);
        const { order } = this.#next();
        for (const [index, { binding, values, block }] of stmt.whens.entries()) {
          if (binding !== undefined) {
            this.#declare(binding.name.text, binding.type, undefined);
            this.#comesFrom(binding.name.text, this.#originsOf(stmt.on));
          }
          for (const one of values) this.expr(one);
          this.#way(`${String(order)}:${String(index)}`, block);
        }
        return;
      }
      case 'dml':
        this.#seen(stmt.at);
        for (const one of stmt.targets) this.expr(one);
        this.#saved(stmt.at, stmt.targets);
        return;
      case 'runas':
        for (const one of stmt.args) this.expr(one);
        this.stmt(stmt.block);
        return;
      default:
        return;
    }
  }

  expr(expr: Expr | undefined): void {
    if (expr === undefined) return;
    switch (expr.kind) {
      case 'name':
        this.#seen(expr.name.at);
        return;
      case 'dot':
        this.#seen(expr.name.at);
        this.expr(expr.target);
        return;
      case 'assign':
        this.#assign(expr);
        return;
      case 'call':
        this.#call(expr);
        return;
      case 'new':
        this.#new(expr);
        return;
      case 'collection':
        for (const one of expr.elements) this.expr(one);
        for (const { key, value } of expr.pairs) {
          this.expr(key);
          this.expr(value);
        }
        return;
      case 'cast':
      case 'instanceof':
        this.expr(expr.expr);
        return;
      case 'binary':
        this.expr(expr.left);
        this.expr(expr.right);
        return;
      case 'unary':
        if (expr.operand.kind === 'name' && /[+-]{2}/.test(expr.op)) this.#assigned(expr.operand.name.text);
        this.expr(expr.operand);
        return;
      case 'ternary':
        this.expr(expr.cond);
        this.expr(expr.then);
        this.expr(expr.else);
        return;
      case 'index':
        this.expr(expr.target);
        this.expr(expr.index);
        return;
      case 'class':
        this.named.push(expr.type.name);
        return;
      case 'unknown':
        for (const one of expr.parts) this.expr(one);
        return;
      default:
        // A text, a query and `this` set no field and start nothing.
        return;
    }
  }

  #assign({ op, left, right }: Extract<Expr, { kind: 'assign' }>): void {
    this.expr(left);
    this.expr(right);
    if (left.kind === 'name') this.#assigned(left.name.text);
    // `+=` and the like make a value of the old one, which nobody follows.
    if (op !== '=') return;
    if (left.kind === 'dot' && left.target.kind !== 'this')
      this.#set(left.target, atOf(left.name.at), right, left.name.text);
    if (left.kind === 'name') this.#given(left.name.text, right);
    if (left.kind === 'dot' && left.target.kind === 'this')
      this.#into(`this.${foldName(left.name.text)}`, this.#originsOf(right));
  }

  #new({ type, args }: Extract<Expr, { kind: 'new' }>): void {
    this.#seen(type.at);
    const record: Expr = { kind: 'new', type, args };
    const isStored = args.some((one) => one.kind === 'assign' && isNamed(one.left, 'id'));
    this.#into(madeAt(type), [isStored ? 'stored' : 'made']);
    for (const one of args) {
      // `new Waiver__c(Waiver_Stage__c = 'Lodged')` sets the field of the record it makes.
      if (one.kind === 'assign' && one.left.kind === 'name') {
        this.#seen(one.left.name.at);
        this.expr(one.right);
        this.#setLater.push({
          at: atOf(one.left.name.at),
          value: one.right,
          of: this.#originsOf(record),
          ...this.#next(),
        });
      } else this.expr(one);
    }
    this.#hands(type.at, args);
    const [flow, interview, ...name] = simple(type).split('.');
    if (flow === 'flow' && interview === 'interview' && name.length > 0)
      this.flows.push({ name: name.join('__'), at: type.at });
    if (simple(type) === 'approval.processsubmitrequest') this.#requests.push(type.at);
    if (simple(type) === 'approval.processworkitemrequest') this.answers.push(type.at);
  }

  /** The class of an instance that the code hands on, as far as the member says it. */
  #classOf(instance: Expr | undefined): string | null {
    if (instance?.kind === 'new') return instance.type.name;
    if (instance?.kind === 'this') return this.#self;
    if (instance?.kind !== 'name') return null;
    const name = foldName(instance.name.text);
    return (this.#madeOf.get(name) ?? this.#types.get(name))?.name ?? null;
  }

  #typeOf(expr: Expr | undefined): TypeRef | undefined {
    if (expr?.kind === 'name') return this.#types.get(foldName(expr.name.text));
    return expr?.kind === 'dot' && expr.target.kind === 'this' ? this.#types.get(foldName(expr.name.text)) : undefined;
  }

  #call(expr: Extract<Expr, { kind: 'call' }>): void {
    const { target, name, args } = expr;
    this.#seen(name.at);
    this.expr(target);
    for (const one of args) this.expr(one);
    const called = foldName(name.text);
    this.#hands(name.at, args);
    const type = this.#typeOf(target);
    if (type !== undefined && /^apexpages\.standard(set)?controller$/.test(simple(type))) {
      if (/^(save|quicksave|delete)$/.test(called))
        this.savesOfPage.push({ action: called, at: name.at, on: [], ...this.#next() });
    }
    const [first, second] = args;
    if (first === undefined) return;
    const put = PUTS_INTO[called]?.(args);
    if (put !== undefined && target !== undefined && (called !== 'put' || (type !== undefined && isCollection(type)))) {
      const held = this.#originsOf(put);
      // What is no record, as a text or a number, says nothing of the records.
      for (const one of this.#originsOf(target)) if (one.startsWith('@')) this.#into(one.slice(1), held);
    }
    if (isNamed(target, 'database') || isNamed(target, 'eventbus')) this.#saved(name.at, [first]);
    const [on, how, argument] = HANDS_ON[called] ?? [];
    if (how !== undefined && argument !== undefined && isNamed(target, on ?? ''))
      this.handsOn.push({ how, type: this.#classOf(args[argument]), at: name.at });
    if (called === 'forname' && isNamed(target, 'type')) this.byName.push(name.at);
    if (called === 'put' && second !== undefined && args.length === 2 && target !== undefined) {
      // A text is referred to at its first character, behind the quote, and a constant at its own name.
      const at =
        first.kind === 'string'
          ? { line: first.at.line, column: first.at.column + 1 }
          : first.kind === 'name' || first.kind === 'dot'
            ? first.name.at
            : null;
      const field = first.kind === 'string' ? first.raw : first.kind === 'dot' ? first.name.text : '';
      if (at !== null) this.#set(target, atOf(at), second, field);
    } else if (called === 'setobjectid') this.#submitted.push(first);
    else if (called === 'setprocessdefinitionnameorid') this.#processes.push(first);
    else if (called === 'setskipentrycriteria') this.#skips = isTrue(first);
    else if (called === 'createinterview' && isNamed(target?.kind === 'dot' ? target.target : undefined, 'flow')) {
      // The name stands alone, or behind the namespace of a package.
      const words = args.flatMap((one) => (one.kind === 'string' ? [one.raw] : []));
      if (words.length > 0) this.flows.push({ name: words.join('__'), at: name.at });
      // A name that a variable holds is one of any flow, and nothing here says which.
      else this.flowsNotNamed.push(name.at);
    }
  }

  /**
   * The records that are submitted. A member that makes several requests does not say which of them gets which record,
   * so there is one submit for each kind of record.
   */
  #submits(): SubmitInCode[] {
    const [at] = this.#requests;
    if (at === undefined) return [];
    const [only, more] = this.#processes;
    const process = only?.kind === 'string' && more === undefined ? only.raw : null;
    const common = { at, process, skipsCriteria: this.#skips };
    const found = new Map<string, SubmitInCode>();
    for (const one of this.#submitted) {
      const record = one.kind === 'dot' && foldName(one.name.text) === 'id' ? one.target : one;
      const held = record.kind === 'index' ? record.target : record;
      const origins = this.#resolved(this.#originsOf(held));
      const ofTrigger = origins.size === 1 && origins.has('trigger');
      const type = this.#typeOf(held);
      // The type of the elements says what a record of a list is.
      const named = type?.args.at(-1) ?? type;
      const written = named?.name ?? null;
      found.set(`${String(ofTrigger)} ${written ?? ''}`, { ...common, type: written, ofTrigger });
    }
    return found.size === 0 ? [{ ...common, type: null, ofTrigger: false }] : [...found.values()];
  }
}

/** The variables and properties that the members of a class can use by their name alone, with their types. */
function variablesOf(members: readonly Member[]): Map<string, TypeRef> {
  return new Map(
    members.flatMap((one): [string, TypeRef][] =>
      one.kind === 'field'
        ? one.vars.map(({ name }) => [foldName(name.text), one.type])
        : one.kind === 'property'
          ? [[foldName(one.name.text), one.type]]
          : [],
    ),
  );
}

/** Reads the code of a class or a trigger. The keys are those the analysis gives its members. */
export function readCode(reader: ApexReader, text: string, type: 'ApexClass' | 'ApexTrigger', name: string): FileCode {
  const unit = reader.parseUnit(text, type === 'ApexClass' ? 'class' : 'trigger');
  const members = new Map<ComponentKey, MemberCode>();
  const classes = new Map<ComponentKey, ClassCode>();
  const variables = new Map<ComponentKey, VariableCode>();
  const lines = new Map<ComponentKey, number>();
  /** The variables of each class in the file, by its place in it. */
  const known = new Map<string, Map<string, TypeRef>>();
  for (const { subs, syntax } of readApexUnit(unit, name).parts) {
    const key = buildKey({ type, fullName: name, subs });
    const path = subs.map((one) => foldName(one.name)).join('/');
    const outer =
      known.get(
        subs
          .slice(0, -1)
          .map((one) => foldName(one.name))
          .join('/'),
      ) ?? new Map<string, TypeRef>();
    const of = buildKey({ type, fullName: name, subs: subs.slice(0, -1) });
    const add = (
      kind: string,
      bodies: Stmt[],
      params: Parameters<MemberReader['read']>[0]['params'] = [],
      declared: Pick<MemberCode, 'annotations' | 'modifiers'> = { annotations: [], modifiers: [] },
    ): void => {
      const found = new MemberReader(outer, subs.at(-2)?.name ?? name);
      const { submits } = found.read({ params, bodies });
      const {
        sets,
        saves,
        handed,
        got,
        gives,
        savesOfPage,
        caught,
        named,
        flows,
        flowsNotNamed,
        handsOn,
        byName,
        answers,
      } = found;
      const { annotations, modifiers } = declared;
      const called = syntax.kind === 'method' && !syntax.member.ctor ? foldName(syntax.member.name.text) : '';
      members.set(key, {
        of: kind === 'trigger' ? key : of,
        kind,
        name: called,
        annotations,
        modifiers,
        sets,
        saves,
        handed,
        got,
        gives,
        savesOfPage,
        caught,
        named,
        flows,
        flowsNotNamed,
        submits,
        handsOn,
        byName,
        answers,
      });
    };
    switch (syntax.kind) {
      case 'type':
        lines.set(key, syntax.decl.name.at.line);
        known.set(path, variablesOf(syntax.decl.members));
        classes.set(key, {
          kind: syntax.decl.kind,
          implements: syntax.decl.implements.map(simple),
          extends: syntax.decl.extends.map(simple),
          annotations: syntax.decl.annotations,
          modifiers: syntax.decl.modifiers,
        });
        break;
      case 'trigger':
        lines.set(key, syntax.trigger.name.at.line);
        known.set(path, variablesOf(syntax.trigger.members));
        add('trigger', [...syntax.trigger.body]);
        break;
      case 'method':
        lines.set(key, syntax.member.name.at.line);
        add(
          syntax.member.ctor ? 'ctor' : 'method',
          syntax.member.body === undefined ? [] : [syntax.member.body],
          syntax.member.params,
          syntax.member,
        );
        break;
      case 'property':
        add('property', [...syntax.member.accessors]);
        break;
      case 'init':
        add('init', [...syntax.bodies]);
        break;
      case 'var': {
        const { init } = syntax.declarator;
        if (init === undefined) break;
        variables.set(key, { init, isFinal: syntax.member.final });
        add('var', [{ kind: 'expr', expr: init }]);
      }
    }
  }
  const trigger = unit.trigger === undefined ? null : { object: unit.trigger.object.text, events: unit.trigger.events };
  return { members, classes, variables, lines, trigger, whole: unit.problems.length === 0 };
}
