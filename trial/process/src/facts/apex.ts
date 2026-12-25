/**
 * What the stored analysis says of Apex, in the form of the other facts: triggers as listeners, writes of records as
 * effects, and who calls what.
 *
 * Only that is here. How a chain passes through the calls, and which value a field gets, comes with the packages after
 * this one. A condition in Apex is not read at all, so nothing here says when a trigger or a method does something.
 */
import { foldName, parentKey, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier, Reference } from '../../../../packages/engine/src/core/references.ts';
import type { Expr } from '../../../../packages/engine/src/extraction/apex-syntax.ts';
import { readMarkup } from '../../../../packages/engine/src/extraction/markup.ts';
import type { StoredComponent, StoredSnapshot } from '../snapshot.ts';
import {
  atOf,
  readCode,
  type ClassCode,
  type FileCode,
  type HandedOn,
  type MemberCode,
  type RecordOrigin,
  type VariableCode,
} from './apex-code.ts';
import { APEX_READER } from './apex-reader.ts';
import { open } from './conditions.ts';
import type { Files } from './files.ts';
import {
  keyOf,
  nameIn,
  weakest,
  type Effect,
  type FieldWrite,
  type Listener,
  type Place,
  type RecordEvent,
} from './model.ts';
import { readScreens, type ScreenFacts } from './pages.ts';
import { EMPTY, literal, notKnown as noLiteral, type Value } from './values.ts';

/** Something that calls a method, starts a class or creates an instance of one. */
export interface Call {
  readonly from: ComponentKey;
  /** The method, or the class where the source names no more. */
  readonly to: ComponentKey;
  /** How it does, in the words of the analysis: `call`, `new`, `action`, `import`, `attribute`. */
  readonly via: string;
  readonly tier: ConfidenceTier;
  readonly place: Place;
}

/** A field that Apex sets, with what the code says of the record and of the value. */
export interface ApexWrite extends FieldWrite {
  /** How the member came by the record. `open` also where the code was not read. */
  readonly record: RecordOrigin;
  /** Whether it stands in a `catch`, and so runs only when something failed. */
  readonly caught: boolean;
  readonly tier: ConfidenceTier;
}

/** A save of Apex. A platform event that is published is no record that somebody keeps: it only sets off what listens. */
export interface ApexEffect extends Effect {
  readonly published: boolean;
}

/** Records that Apex submits for approval with a `ProcessSubmitRequest`. */
export interface ApexSubmit {
  readonly place: Place;
  /** The object, where the member declares the record with a type. `null` where it does not, and for `ofTrigger`. */
  readonly object: ComponentKey | null;
  /** Whether the records are those of the trigger that the code runs for. */
  readonly ofTrigger: boolean;
  /** The approval process the code names, as it writes it. */
  readonly process: string | null;
  readonly skipsCriteria: boolean;
}

/** An instance that the code hands to Salesforce: the methods Salesforce runs of it follow, later. */
interface ApexHandOn {
  readonly how: HandedOn['how'];
  /** The class, or `null` where the member does not say it, which is counted. */
  readonly to: ComponentKey | null;
  readonly place: Place;
}

/** Something in Apex that runs: a method, a constructor, a trigger, or the start value of a variable. */
export interface ApexMember {
  readonly key: ComponentKey;
  readonly calls: readonly Call[];
  /** The fields it reads, in the code and in queries. */
  readonly reads: readonly ComponentKey[];
  /** The fields it sets, each where it does, with the value where the code writes one out. */
  readonly writes: readonly ApexWrite[];
  /** The records it writes. The fields of an effect are those the same member sets on that object. */
  readonly effects: readonly ApexEffect[];
  readonly submits: readonly ApexSubmit[];
  /** The flows it starts, by `Flow.Interview`. `flow` is `null` where the snapshot holds no flow of the name. */
  readonly flows: readonly { readonly flow: ComponentKey | null; readonly name: string; readonly place: Place }[];
  readonly handsOn: readonly ApexHandOn[];
}

/** What a class is to a caller outside, and to Salesforce. */
export type ClassRole =
  | 'rest'
  | 'webservice'
  | 'inbound-mail'
  | 'invocable'
  | 'aura-enabled'
  | 'remote-action'
  | 'schedulable'
  | 'batch'
  | 'queueable';

/** A method that something outside Apex can call, or that Salesforce runs. */
interface OpenMethod {
  readonly method: ComponentKey;
  readonly as: ClassRole;
  /** The verb of a method of a REST resource: `get`, `post`, `put`, `patch`, `delete`. */
  readonly verb?: string;
}

interface ApexClassFacts {
  readonly key: ComponentKey;
  readonly name: string;
  readonly test: boolean;
  readonly roles: readonly ClassRole[];
  readonly open: readonly OpenMethod[];
  /** What runs when an instance is made beside the constructor: the start values of its variables, its initialisers. */
  readonly initialisers: readonly ComponentKey[];
}

interface TriggerFacts extends Listener {
  readonly name: string;
  readonly active: boolean;
}

export interface ApexFacts {
  readonly triggers: readonly TriggerFacts[];
  /** Everything outside test classes that reads, writes or calls something, by key. */
  readonly members: ReadonlyMap<ComponentKey, ApexMember>;
  /** The class or interface that a class extends or implements: a call of a method can reach the one that overrides it. */
  readonly supertypes: ReadonlyMap<ComponentKey, readonly ComponentKey[]>;
  /** The calls from outside Apex: from Lightning components, pages and flows. */
  readonly callers: readonly Call[];
  /** Every class and inner class whose code was read, test classes too. */
  readonly classes: ReadonlyMap<ComponentKey, ApexClassFacts>;
  /** Where each class, inner class, method, constructor and trigger is declared: the line that holds its name. */
  readonly declared: ReadonlyMap<ComponentKey, Place>;
  /** Every Visualforce page and component, Lightning web component and Aura component, with the methods it runs. */
  readonly screens: ReadonlyMap<ComponentKey, ScreenFacts>;
}

/** What an operation does to records. A merge changes one record and deletes the others. */
const OPERATIONS: Readonly<Record<string, readonly RecordEvent[]>> = {
  insert: ['create'],
  publish: ['create'],
  update: ['update'],
  upsert: ['create', 'update'],
  delete: ['delete'],
  undelete: ['undelete'],
  merge: ['update', 'delete'],
};
const EVENTS: Readonly<Record<string, RecordEvent>> = {
  insert: 'create',
  update: 'update',
  delete: 'delete',
  undelete: 'undelete',
};

const isApex = (key: ComponentKey): boolean => key.startsWith('ApexClass:') || key.startsWith('ApexTrigger:');
/** The file with the code of a class, a trigger or a page, beside the one with its settings. */
const codeOf = (path: string): string => path.replace(/-meta\.xml$/, '');

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The interfaces that make Salesforce run a class, with the methods it runs of it. */
const RUN_BY_SALESFORCE: Readonly<Record<string, readonly [ClassRole, readonly string[]]>> = {
  schedulable: ['schedulable', ['execute']],
  queueable: ['queueable', ['execute']],
  'database.batchable': ['batch', ['start', 'execute', 'finish']],
  'messaging.inboundemailhandler': ['inbound-mail', ['handleinboundemail']],
};
const OPEN_BY_ANNOTATION: Readonly<Record<string, ClassRole>> = {
  invocablemethod: 'invocable',
  auraenabled: 'aura-enabled',
  remoteaction: 'remote-action',
};

/** The code of every class and trigger the snapshot holds the text of, each file parsed once. */
function readAllCode({ components }: StoredSnapshot, files: Files): FileCode {
  const members = new Map<ComponentKey, MemberCode>();
  const classes = new Map<ComponentKey, ClassCode>();
  const variables = new Map<ComponentKey, VariableCode>();
  const lines = new Map<ComponentKey, number>();
  for (const { key, name, path } of components.values()) {
    const [, type] = /^(ApexClass|ApexTrigger):[^#]*$/.exec(key) ?? [];
    if (path === null || (type !== 'ApexClass' && type !== 'ApexTrigger')) continue;
    try {
      const text = files.text(codeOf(path));
      // The code of a managed package is not handed out, and `countHidden` counts it.
      if (text.trim() === '(hidden)') continue;
      const code = readCode(APEX_READER, text, type, name);
      for (const [at, one] of code.members) members.set(at, one);
      for (const [at, one] of code.classes) classes.set(at, one);
      for (const [at, one] of code.variables) variables.set(at, one);
      for (const [at, one] of code.lines) lines.set(at, one);
      if (code.trigger !== null) triggersInCode.set(key, code.trigger);
      if (!code.whole) files.count('element-not-read', 'code that does not parse', key, codeOf(path));
    } catch {
      // A file that is not there is counted by `countHidden`, and a fault of the reader costs one file.
      continue;
    }
  }
  return { members, classes, variables, lines, trigger: null, whole: true };
}
/** What the first line of each trigger says, by the key of the trigger. Filled anew by each reading. */
const triggersInCode = new Map<ComponentKey, NonNullable<FileCode['trigger']>>();

const unescaped = (raw: string): string => raw.replace(/\\(.)/g, (_, one: string) => (one === 'n' ? '\n' : one));
const textsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one) => typeof one === 'string') : [];

export function readApex(snapshot: StoredSnapshot, files: Files): ApexFacts {
  const { components } = snapshot;
  /** Whether a member stands in a test class, which no process runs. */
  const isTest = (key: ComponentKey): boolean => {
    for (let one: ComponentKey | undefined = key; one !== undefined; one = parentKey(one)) {
      if (components.get(one)?.attrs['test'] === true) return true;
    }
    return false;
  };
  const placeOf = ({ from, location }: Reference): Place => ({
    component: from,
    path: location?.file ?? components.get(from)?.path ?? '',
    line: location?.line ?? 1,
  });

  triggersInCode.clear();
  const code = readAllCode(snapshot, files);
  const triggers = [...components.values()].flatMap((component) =>
    /^ApexTrigger:[^#]*$/.test(component.key)
      ? readTrigger(component, snapshot.references, files, triggersInCode.get(component.key) ?? null)
      : [],
  );
  /** What a name in the code refers to, by the member and the place of the name. */
  const named = new Map<string, ComponentKey>();
  for (const { from, to, kind, location } of snapshot.references) {
    if (to === null || location?.line === undefined || (kind !== 'reads' && kind !== 'references')) continue;
    if (/^(ApexClass|ApexTrigger|CustomLabel):/.test(to)) named.set(`${from} ${placeIn(location)}`, to);
  }
  const labelOf = (key: ComponentKey): string | null => {
    const label = components.get(key);
    return label === undefined
      ? null
      : (files.read(label, ({ element }) => element.children.find(({ local }) => local === 'value')?.text?.value) ??
          null);
  };
  /** What a value in the code is, as far as it is written out there or in a constant, an enum or a label. */
  const valuesOf = (expr: Expr, from: ComponentKey, depth = 0): Value[] => {
    switch (expr.kind) {
      case 'string':
        return [literal(unescaped(expr.raw))];
      case 'literal':
        return [foldName(expr.text) === 'null' ? EMPTY : literal(expr.text)];
      case 'ternary':
        return [...valuesOf(expr.then, from, depth), ...valuesOf(expr.else, from, depth)];
      case 'cast':
        return valuesOf(expr.expr, from, depth);
      case 'call': {
        // `Stage.LODGED.name()` and `String.valueOf(...)` give what they are made of.
        const called = foldName(expr.name.text);
        const [only, more] = expr.args;
        if (called === 'name' && only === undefined && expr.target !== undefined)
          return valuesOf(expr.target, from, depth);
        if (called === 'valueof' && only !== undefined && more === undefined) return valuesOf(only, from, depth);
        return [noLiteral(expr.name.text)];
      }
      case 'name':
      case 'dot': {
        const to = named.get(`${from} ${atOf(expr.name.at)}`);
        const constant = to === undefined ? undefined : code.variables.get(to);
        // A constant is followed to the value it is declared with, and no further than a few steps.
        if (to !== undefined && constant?.isFinal === true && depth < 4) return valuesOf(constant.init, to, depth + 1);
        const label = to?.startsWith('CustomLabel:') === true ? labelOf(to) : null;
        if (label !== null) return [literal(label)];
        const before = expr.kind === 'dot' && expr.target.kind !== 'this' ? expr.target : undefined;
        const holder =
          before?.kind === 'name' || before?.kind === 'dot' ? named.get(`${from} ${atOf(before.name.at)}`) : undefined;
        const isValue = [to, holder].some((one) => one !== undefined && code.classes.get(one)?.kind === 'enum');
        return [isValue ? literal(expr.name.text) : noLiteral(expr.name.text)];
      }
      default:
        return [noLiteral(expr.kind)];
    }
  };

  const callers: Call[] = [];
  const supertypes = new Map<ComponentKey, ComponentKey[]>();
  const held = new Map<
    ComponentKey,
    { calls: Call[]; reads: Set<ComponentKey>; writes: ApexWrite[]; records: Reference[] }
  >();
  for (const reference of snapshot.references) {
    const { from, to, toType, kind, attrs, confidence: tier } = reference;
    if (to === null) continue;
    const call = { from, to, via: textOf(attrs?.['via']), tier, place: placeOf(reference) };
    // The code of a class of a managed package is in no snapshot.
    if (isApex(to) && kind === 'calls' && reference.resolution === 'external' && !isTest(from)) {
      files.count('managed-package', 'Apex.calls', from, call.place.path, call.place.line);
    }
    if (!isApex(from)) {
      // A page names the classes behind it and not their methods, which the analysis stores as a reference.
      if (isApex(to) && (kind === 'calls' || (/^Apex(Page|Component):/.test(from) && kind === 'references')))
        callers.push(call);
      continue;
    }
    if (isTest(from)) continue;
    if (kind === 'extends' || kind === 'implements') supertypes.set(from, [...(supertypes.get(from) ?? []), to]);
    let member = held.get(from);
    if (member === undefined) held.set(from, (member = { calls: [], reads: new Set(), writes: [], records: [] }));
    if (kind === 'calls') member.calls.push(call);
    else if (toType === 'CustomField' && kind === 'reads') member.reads.add(to);
    else if (toType === 'CustomField' && kind === 'writes') {
      // A standard field has no component with a name, so its key has to do.
      const path = (components.get(to)?.name ?? nameIn(to)).split('.').slice(1).join('.');
      const at = reference.location === undefined ? '' : placeIn(reference.location);
      const set = code.members.get(from)?.sets.get(at);
      const values = set === undefined ? [] : valuesOf(set.value, from);
      const caught = code.members.get(from)?.caught.has(at) ?? false;
      member.writes.push({
        field: to,
        path,
        values,
        always: false,
        place: call.place,
        record: set?.record ?? 'open',
        caught,
        tier,
      });
      // A value that is no literal, and a write the code does not show at that place, such as one of a text.
      if (!values.some(({ is }) => is === 'literal' || is === 'empty'))
        files.count('apex-value-no-literal', 'Apex.writes', from, call.place.path, call.place.line);
    } else if (toType === 'CustomObject' && kind === 'writes') member.records.push(reference);
  }

  const effectOf = (
    from: ComponentKey,
    place: Place,
    op: string,
    object: ComponentKey | null,
    tier: ConfidenceTier,
  ): ApexEffect => ({
    from,
    place,
    by: 'apex',
    object,
    published: op === 'publish',
    events: OPERATIONS[op] ?? ['create', 'update'],
    save: 'own',
    fields: (held.get(from)?.writes ?? []).filter(({ field }) => ownerOf(field) === object),
    // Another method can have set more fields of the same record.
    complete: false,
    ofTrigger: false,
    when: open('Apex'),
    before: new Map(),
    later: false,
    reevaluates: false,
    tier: weakest(tier, 'probable'),
  });
  const notKnown = new Map<ComponentKey, ApexEffect[]>();
  for (const { code, severity, componentKey, details } of snapshot.issues) {
    const from = componentKey as ComponentKey | null;
    // Flows, objects and workflow rules are read from their files here, and counted where they are.
    if (
      from === null ||
      severity === 'info' ||
      !/^(Apex|LightningComponentBundle|AuraDefinitionBundle)/.test(from) ||
      isTest(from)
    )
      continue;
    const place = { component: from, path: textOf(details?.['path']), line: Number(details?.['line'] ?? 1) };
    files.count('element-not-read', `analysis:${code}`, from, place.path, place.line);
    const op = textOf(details?.['op']);
    // The analysis says that records are written, and not of which object.
    if (op in OPERATIONS && details?.['endsAt'] === 'object') {
      notKnown.set(from, [...(notKnown.get(from) ?? []), effectOf(from, place, op, null, 'probable')]);
    }
  }
  const classes = classesOf(snapshot, code, supertypes, isTest);
  const objectOf = (type: string | null): ComponentKey | null => {
    const key = type === null ? null : keyOf('CustomObject', type);
    const known = key !== null && (components.has(key) || snapshot.described.has(nameIn(key)) || /__\w+$/.test(key));
    return known ? key : null;
  };
  /** The class a member means by a name: one of the snapshot, or an inner class of the class around the member. */
  const classOf = (type: string | null, from: ComponentKey): ComponentKey | null => {
    if (type === null) return null;
    const [outer = '', inner] = type.split('.').map(foldName);
    const top = from.split('#')[0] ?? from;
    const candidates = [
      inner === undefined ? `${top}#inner:${outer}` : `ApexClass:${outer}#inner:${inner}`,
      `ApexClass:${outer}`,
    ] as ComponentKey[];
    return candidates.find((one) => classes.has(one)) ?? null;
  };
  const inCode = [...code.members].filter(([key, one]) => {
    const said =
      one.submits.length + one.flows.length + one.flowsNotNamed.length + one.handsOn.length + one.byName.length;
    return said > 0 && !isTest(key);
  });
  const members = new Map(
    [...new Set([...held.keys(), ...notKnown.keys(), ...inCode.map(([key]) => key)])].map(
      (key): [ComponentKey, ApexMember] => {
        const { calls = [], reads = [], writes = [], records = [] } = held.get(key) ?? {};
        const effects = records.map((one) =>
          effectOf(key, placeOf(one), textOf(one.attrs?.['op']), one.to, one.confidence),
        );
        const said = code.members.get(key);
        const path = codeOf(components.get(key.split('#')[0] as ComponentKey)?.path ?? '');
        const placeAt = (line: number): Place => ({ component: key, path, line });
        const ownObject = triggers.find(({ component }) => component === key)?.object ?? null;
        const submits = (said?.submits ?? []).map((one): ApexSubmit => {
          const object = one.ofTrigger ? ownObject : objectOf(one.type);
          if (object === null && !one.ofTrigger)
            files.count('element-not-read', 'Apex.submit of no known object', key, path, one.at.line);
          const { ofTrigger, process, skipsCriteria } = one;
          return { place: placeAt(one.at.line), object, ofTrigger, process, skipsCriteria };
        });
        const flows = (said?.flows ?? []).map(({ name, at }) => {
          const flow = keyOf('Flow', name);
          return { flow: flow !== null && components.has(flow) ? flow : null, name, place: placeAt(at.line) };
        });
        const handsOn = (said?.handsOn ?? []).map(({ how, type, at }): ApexHandOn => {
          const to = classOf(type, key);
          if (to === null) files.count('element-not-read', `Apex.${how} of no known class`, key, path, at.line);
          return { how, to, place: placeAt(at.line) };
        });
        // A class that only a text names is made by a dispatcher, and no stored call leads to it.
        for (const at of said?.byName ?? []) files.count('element-not-read', 'Apex.Type.forName', key, path, at.line);
        // A flow that the code starts by a name it holds in a variable can be any flow.
        for (const at of said?.flowsNotNamed ?? [])
          files.count('element-not-read', 'Apex.flow of no written name', key, path, at.line);
        return [
          key,
          {
            key,
            calls,
            reads: [...reads].sort(),
            writes,
            effects: [...effects, ...(notKnown.get(key) ?? [])],
            submits,
            flows,
            handsOn,
          },
        ];
      },
    ),
  );
  countHidden(snapshot, files);
  const screens = readScreens(snapshot, files, supertypes);
  const declared = new Map(
    [...code.lines].map(([key, line]): [ComponentKey, Place] => {
      const path = codeOf(components.get(key.split('#')[0] as ComponentKey)?.path ?? '');
      return [key, { component: key, path, line }];
    }),
  );
  return { triggers, members, supertypes, callers, classes, declared, screens };
}

const placeIn = ({ line, column }: { readonly line?: number; readonly column?: number }): string =>
  `${String(line)}:${String(column)}`;

/** What each class is to a caller outside and to Salesforce, with the methods that are open or run. */
function classesOf(
  { components }: StoredSnapshot,
  code: FileCode,
  supertypes: ReadonlyMap<ComponentKey, readonly ComponentKey[]>,
  isTest: (key: ComponentKey) => boolean,
): Map<ComponentKey, ApexClassFacts> {
  const membersIn = new Map<ComponentKey, [ComponentKey, MemberCode][]>();
  for (const entry of code.members) membersIn.set(entry[1].of, [...(membersIn.get(entry[1].of) ?? []), entry]);
  /** The class with the classes it extends, the nearest first. It ends where classes extend each other. */
  const lineOf = (key: ComponentKey): ComponentKey[] => {
    const line: ComponentKey[] = [];
    for (let level = [key]; level.length > 0;) {
      line.push(...level);
      level = level.flatMap((one) => supertypes.get(one) ?? []).filter((one) => !line.includes(one));
    }
    return line;
  };
  return new Map(
    [...code.classes].map(([key, said]): [ComponentKey, ApexClassFacts] => {
      const line = lineOf(key);
      const own = membersIn.get(key) ?? [];
      const open: OpenMethod[] = [];
      for (const [method, { annotations, modifiers, kind }] of own) {
        if (kind !== 'method') continue;
        for (const one of annotations) {
          const [, verb] = /^http(get|post|put|patch|delete)$/.exec(one) ?? [];
          if (verb !== undefined) open.push({ method, as: 'rest', verb });
          const as = OPEN_BY_ANNOTATION[one];
          if (as !== undefined) open.push({ method, as });
        }
        if (modifiers.includes('webservice')) open.push({ method, as: 'webservice' });
      }
      // An interface that a class above it implements counts, and a method it leaves to that class is found there.
      for (const name of new Set(line.flatMap((one) => code.classes.get(one)?.implements ?? []))) {
        const [as, methods] = RUN_BY_SALESFORCE[name] ?? [];
        if (as === undefined || methods === undefined || said.kind !== 'class') continue;
        for (const wanted of methods) {
          const holder = line.find((one) => (membersIn.get(one) ?? []).some(([, { name: has }]) => has === wanted));
          for (const [method, { name: has }] of holder === undefined ? [] : (membersIn.get(holder) ?? [])) {
            if (has === wanted) open.push({ method, as });
          }
        }
      }
      const roles = [
        ...new Set([
          ...(said.annotations.includes('restresource') ? (['rest'] as const) : []),
          ...open.map(({ as }) => as),
        ]),
      ];
      const initialisers = own.flatMap(([member, { kind }]) => (kind === 'var' || kind === 'init' ? [member] : []));
      return [
        key,
        { key, name: components.get(key)?.name ?? nameIn(key), test: isTest(key), roles, open, initialisers },
      ];
    }),
  );
}

/** The object of a field. */
const ownerOf = (field: ComponentKey): ComponentKey | null => keyOf('CustomObject', nameIn(field).split('.')[0] ?? '');

function readTrigger(
  component: StoredComponent,
  references: readonly Reference[],
  files: Files,
  written: FileCode['trigger'],
): TriggerFacts[] {
  const { key, name, path } = component;
  const on = references.find(({ from, kind }) => from === key && kind === 'triggers-on');
  if (path === null) return [];
  // Where the snapshot holds no file of the object, the trigger still says which object it is on.
  const object = on?.to ?? (written === null ? null : keyOf('CustomObject', written.object));
  const place = { component: key, path: on?.location?.file ?? codeOf(path), line: on?.location?.line ?? 1 };
  if (object === null) {
    files.count('element-not-read', 'trigger on no known object', key, place.path, place.line);
    return [];
  }
  const events = on?.to == null ? (written?.events ?? []) : textsOf(on.attrs?.['events']);
  const words = events.map((one) => one.split(' '));
  // Its code says for which records it does something, and nobody reads that.
  files.count('apex-condition-not-read', 'ApexTrigger', key, place.path, place.line);
  const status = path.endsWith('.xml')
    ? files.read(component, ({ element }) =>
        element.children.find(({ local }) => local === 'status')?.text?.value.trim(),
      )
    : null;
  return [
    {
      name,
      active: status !== 'Inactive',
      component: key,
      place,
      by: 'trigger',
      object,
      events: [...new Set(words.flatMap(([, event = '']) => EVENTS[event] ?? []))],
      runs: [...new Set(words.flatMap(([when]) => (when === 'before' || when === 'after' ? ([when] as const) : [])))],
      condition: open('the code of the trigger'),
      order: null,
      tier: on?.to == null ? 'probable' : on.confidence,
    },
  ];
}

/** Counts the code of managed packages, which a snapshot of an org holds without its text, and the scripts of pages. */
function countHidden({ components }: StoredSnapshot, files: Files): void {
  for (const { key, path } of components.values()) {
    if (path === null || !/^Apex(Class|Trigger|Page|Component):[^#]*$/.test(key)) continue;
    const code = codeOf(path);
    let text: string;
    try {
      text = files.text(code);
    } catch {
      files.count('element-not-read', 'code', key, code);
      continue;
    }
    if (text.trim() === '(hidden)') files.count('managed-package', 'code', key, code);
    if (!key.startsWith('ApexPage:')) continue;
    for (const { name, start } of readMarkup(text).elements) {
      if (!/^(script|apex:includescript)$/i.test(name)) continue;
      files.count('page-script-not-read', name.toLowerCase(), key, code, text.slice(0, start).split('\n').length);
    }
  }
}
