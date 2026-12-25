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

/** A field that the code sets, at the place where it names the field. */
interface SetField {
  readonly value: Expr;
  readonly record: RecordOrigin;
}

/**
 * How the member came by the record it sets a field of. `made`: with `new` and without an id. `stored`: it has an id or
 * comes from a query. `trigger`: it is of `Trigger.new` or the like. `given`: a parameter holds it. `open`: nothing in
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
  /** The places of `Some_Class.class`. Such a class is handed to something that makes an instance of it. */
  readonly named: ReadonlySet<At>;
  readonly flows: readonly { readonly name: string; readonly at: Pos }[];
  /** The places where `createInterview` starts a flow whose name the call does not write out. */
  readonly flowsNotNamed: readonly Pos[];
  readonly submits: readonly SubmitInCode[];
  readonly handsOn: readonly HandedOn[];
  /** The places of `Type.forName`, which makes an instance of a class that only a text names. */
  readonly byName: readonly Pos[];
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
function originOf(expr: Expr | undefined): Origin {
  switch (expr?.kind) {
    case 'new':
      return expr.args.some((one) => one.kind === 'assign' && isNamed(one.left, 'id')) ? 'stored' : 'made';
    case 'soql':
      return 'stored';
    case 'index':
      return originOf(expr.target);
    case 'cast':
      return originOf(expr.expr);
    case 'name':
      return `@${foldName(expr.name.text)}`;
    case 'dot':
      // `Trigger.new`, and `Trigger.newMap` with what is taken from it.
      return isNamed(expr.target, 'trigger') ? 'trigger' : 'open';
    case 'call':
      return originOf(expr.target) === 'trigger' ? 'trigger' : 'open';
    default:
      return 'open';
  }
}

/** The calls that hand an instance to Salesforce, with the place of the instance among their arguments. */
const HANDS_ON: Readonly<Record<string, readonly [on: string, how: HandedOn['how'], argument: number]>> = {
  enqueuejob: ['system', 'queue', 0],
  executebatch: ['database', 'batch', 0],
  schedulebatch: ['system', 'batch', 0],
  schedule: ['system', 'schedule', 2],
};

/** Goes through one member once and keeps what it finds. */
class MemberReader {
  readonly sets = new Map<At, SetField>();
  readonly caught = new Set<At>();
  readonly named = new Set<At>();
  readonly flows: { name: string; at: Pos }[] = [];
  readonly flowsNotNamed: Pos[] = [];
  readonly handsOn: HandedOn[] = [];
  readonly byName: Pos[] = [];
  readonly #types = new Map<string, TypeRef>();
  readonly #origins = new Map<string, Set<Origin>>();
  /** The fields that are set on a variable, to be judged once the whole member was read. */
  readonly #onVariable: { readonly at: At; readonly value: Expr; readonly of: string }[] = [];
  readonly #requests: Pos[] = [];
  readonly #submitted: Expr[] = [];
  readonly #processes: Expr[] = [];
  #skips = false;
  #inCatch = false;

  /** The variables of the class around the member, with their types. */
  constructor(outer: ReadonlyMap<string, TypeRef>) {
    for (const [name, type] of outer) this.#types.set(name, type);
  }

  read(member: { readonly params: readonly { type: TypeRef; name: { text: string } }[]; readonly bodies: Stmt[] }): {
    submits: SubmitInCode[];
  } {
    for (const { type, name } of member.params) {
      this.#declare(name.text, type, undefined);
      this.#comesFrom(name.text, 'given');
    }
    for (const body of member.bodies) this.stmt(body);
    for (const { at, value, of } of this.#onVariable) {
      const [origin, ...others] = this.#originsOf(of);
      this.sets.set(at, { value, record: origin === undefined || others.length > 0 ? 'open' : origin });
    }
    return { submits: this.#submits() };
  }

  /** Every way the variable came by its value, through the variables it was given. */
  #originsOf(name: string, seen = new Set<string>()): Set<RecordOrigin> {
    const found = new Set<RecordOrigin>();
    if (seen.has(name)) return found;
    seen.add(name);
    for (const one of this.#origins.get(name) ?? (['open'] as const)) {
      if (!one.startsWith('@')) found.add(one as RecordOrigin);
      else for (const other of this.#originsOf(one.slice(1), seen)) found.add(other);
    }
    return found;
  }

  #declare(name: string, type: TypeRef, init: Expr | undefined): void {
    this.#types.set(foldName(name), type);
    if (init !== undefined) this.#comesFrom(name, originOf(init));
  }

  #comesFrom(name: string, origin: Origin): void {
    const folded = foldName(name);
    this.#origins.set(folded, (this.#origins.get(folded) ?? new Set()).add(origin));
  }

  #set(record: Expr, at: At, value: Expr): void {
    if (record.kind === 'name') this.#onVariable.push({ at, value, of: foldName(record.name.text) });
    else this.sets.set(at, { value, record: originOf(record) === 'trigger' ? 'trigger' : 'open' });
  }

  #seen(at: Pos): void {
    if (this.#inCatch) this.caught.add(atOf(at));
  }

  stmt(stmt: Stmt | undefined): void {
    if (stmt === undefined) return;
    switch (stmt.kind) {
      case 'block':
        for (const one of stmt.stmts) this.stmt(one);
        return;
      case 'local':
        for (const { name, init } of stmt.vars) {
          this.#declare(name.text, stmt.type, init);
          this.expr(init);
        }
        return;
      case 'expr':
      case 'return':
      case 'throw':
        this.expr(stmt.expr);
        return;
      case 'if':
        this.expr(stmt.cond);
        this.stmt(stmt.then);
        this.stmt(stmt.else);
        return;
      case 'for':
        for (const one of stmt.init) this.stmt(one);
        this.expr(stmt.cond);
        for (const one of stmt.update) this.expr(one);
        this.stmt(stmt.body);
        return;
      case 'foreach':
        this.#declare(stmt.name.text, stmt.type, stmt.iterable);
        this.expr(stmt.iterable);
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
      case 'switch':
        this.expr(stmt.on);
        for (const { binding, values, block } of stmt.whens) {
          if (binding !== undefined) this.#declare(binding.name.text, binding.type, undefined);
          for (const one of values) this.expr(one);
          this.stmt(block);
        }
        return;
      case 'dml':
        this.#seen(stmt.at);
        for (const one of stmt.targets) this.expr(one);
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
        this.named.add(atOf(expr.type.at));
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
    // `+=` and the like make a value of the old one, which nobody follows.
    if (op === '=') {
      if (left.kind === 'dot') this.#set(left.target, atOf(left.name.at), right);
      if (left.kind === 'name') this.#comesFrom(left.name.text, originOf(right));
    }
    this.expr(left);
    this.expr(right);
  }

  #new({ type, args }: Extract<Expr, { kind: 'new' }>): void {
    this.#seen(type.at);
    const record = originOf({ kind: 'new', type, args }) as RecordOrigin;
    for (const one of args) {
      // `new Waiver__c(Waiver_Stage__c = 'Lodged')` sets the field of the record it makes.
      if (one.kind === 'assign' && one.left.kind === 'name') {
        this.sets.set(atOf(one.left.name.at), { value: one.right, record });
        this.#seen(one.left.name.at);
        this.expr(one.right);
      } else this.expr(one);
    }
    const [flow, interview, ...name] = simple(type).split('.');
    if (flow === 'flow' && interview === 'interview' && name.length > 0)
      this.flows.push({ name: name.join('__'), at: type.at });
    if (simple(type) === 'approval.processsubmitrequest') this.#requests.push(type.at);
  }

  #call(expr: Extract<Expr, { kind: 'call' }>): void {
    const { target, name, args } = expr;
    this.#seen(name.at);
    this.expr(target);
    for (const one of args) this.expr(one);
    const [first, second] = args;
    if (first === undefined) return;
    const called = foldName(name.text);
    const [on, how, argument] = HANDS_ON[called] ?? [];
    if (how !== undefined && argument !== undefined && isNamed(target, on ?? '')) {
      const instance = args[argument];
      const type =
        instance?.kind === 'new'
          ? instance.type
          : instance?.kind === 'name'
            ? this.#types.get(foldName(instance.name.text))
            : undefined;
      this.handsOn.push({ how, type: type?.name ?? null, at: name.at });
    }
    if (called === 'forname' && isNamed(target, 'type')) this.byName.push(name.at);
    if (called === 'put' && second !== undefined && args.length === 2 && target !== undefined) {
      // A text is referred to at its first character, behind the quote, and a constant at its own name.
      const at =
        first.kind === 'string'
          ? { line: first.at.line, column: first.at.column + 1 }
          : first.kind === 'name' || first.kind === 'dot'
            ? first.name.at
            : null;
      if (at !== null) this.#set(target, atOf(at), second);
    } else if (called === 'setobjectid') this.#submitted.push(first);
    else if (called === 'setprocessdefinitionnameorid') this.#processes.push(first);
    else if (called === 'setskipentrycriteria')
      this.#skips = first.kind === 'literal' && foldName(first.text) === 'true';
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
      const ofTrigger = held.kind === 'dot' && isNamed(held.target, 'trigger');
      const type = held.kind === 'name' ? this.#types.get(foldName(held.name.text)) : undefined;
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
      const found = new MemberReader(outer);
      const { submits } = found.read({ params, bodies });
      const { sets, caught, named, flows, flowsNotNamed, handsOn, byName } = found;
      const { annotations, modifiers } = declared;
      const called = syntax.kind === 'method' && !syntax.member.ctor ? foldName(syntax.member.name.text) : '';
      members.set(key, {
        of: kind === 'trigger' ? key : of,
        kind,
        name: called,
        annotations,
        modifiers,
        sets,
        caught,
        named,
        flows,
        flowsNotNamed,
        submits,
        handsOn,
        byName,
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
