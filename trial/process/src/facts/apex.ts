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
  type Spot,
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
  /**
   * Of a call that names a method another class overrides: the classes whose instances run this override. Left out where
   * the call runs the method whatever the instance is.
   */
  readonly runsFor?: readonly ComponentKey[];
  /** The records it is handed, by the names of `Spot.on`. Left out where the code was not read. */
  readonly hands?: readonly string[];
  /** What the records it gets back are known by there. */
  readonly gets?: readonly string[];
}

/** A field that Apex sets, with what the code says of the record and of the value. */
export interface ApexWrite extends FieldWrite {
  /** How the member came by the record. `open` also where the code was not read. */
  readonly record: RecordOrigin;
  /** Whether it stands in a `catch`, and so runs only when something failed. */
  readonly caught: boolean;
  readonly tier: ConfidenceTier;
  /** Where it stands in the code of its member. `null` where the code does not show it. */
  readonly spot: Spot | null;
}

/** A save of Apex. A platform event that is published is no record that somebody keeps: it only sets off what listens. */
export interface ApexEffect extends Effect {
  /** Empty until a walk gives each save its fields (`apex-graph.ts`). */
  readonly fields: readonly ApexWrite[];
  readonly published: boolean;
  /** Where it stands in the code of its member. `null` where the code does not show it. */
  readonly spot: Spot | null;
  /** Every way the member came by the records it saves. Empty where the code does not say it. */
  readonly records: readonly RecordOrigin[];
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
  /** The classes it names as a type, `Some_Class.class`, which something can make an instance of. */
  readonly named: readonly ComponentKey[];
  /** Whether it makes an instance of a class by a name that it puts together. */
  readonly byName: boolean;
  /** The variables and properties of classes that it reads or sets. */
  readonly uses: readonly ComponentKey[];
  /** What it saves through the standard controller of the page it runs for: `save`, `quicksave` or `delete`. */
  /** The records it gives back to its caller, by the names of `Spot.on`. */
  readonly gives: readonly string[];
  readonly savesOfPage: readonly { readonly action: string; readonly place: Place; readonly spot: Spot }[];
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
  /** Whether no instance of it can be made. */
  readonly abstract: boolean;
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

/** The references that lead from or to Apex or a page, in an order of their own: nothing here rests on the stored one. */
function inOrder(references: readonly Reference[]): Reference[] {
  const name = ({ from, to, kind, attrs, location }: Reference): string =>
    [
      from,
      String(location?.line ?? 0).padStart(9, '0'),
      String(location?.column ?? 0).padStart(9, '0'),
      kind,
      // A class stands before the interfaces it implements, and the method that a call names before its overrides.
      to ?? '',
      JSON.stringify(attrs ?? null),
    ].join(' ');
  return references
    .filter(({ from, to }) => /^(Apex|Lightning|Aura)/.test(from) || (to !== null && /^(Apex|Lightning|Aura)/.test(to)))
    .map((one) => ({ one, name: name(one) }))
    .sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0))
    .map(({ one }) => one);
}

export function readApex(stored: StoredSnapshot, files: Files): ApexFacts {
  const snapshot = { ...stored, references: inOrder(stored.references) };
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
        if (isValue) return [literal(expr.name.text)];
        // With what it is taken from, `site.OwnerId`, so that a field of a record is told from a variable. A variable
        // of a class is one whether the class stands before it or not.
        const of = expr.kind === 'dot' ? expr.target : undefined;
        if (of === undefined || of.kind === 'this' || to?.includes('#') === true) return [noLiteral(expr.name.text)];
        return [noLiteral(`${'name' in of ? of.name.text : of.kind}.${expr.name.text}`)];
      }
      default:
        return [noLiteral(expr.kind)];
    }
  };

  const callers: Call[] = [];
  const supertypes = new Map<ComponentKey, ComponentKey[]>();
  const held = new Map<
    ComponentKey,
    {
      calls: { call: Call; at: string }[];
      reads: Set<ComponentKey>;
      uses: Set<ComponentKey>;
      named: Set<ComponentKey>;
      writes: ApexWrite[];
      records: Reference[];
    }
  >();
  for (const reference of snapshot.references) {
    const { from, to, toType, kind, attrs, confidence: tier } = reference;
    if (to === null) {
      // A call of a method that no class of the snapshot has: one of the class above gives it, which can be of a package.
      if (isApex(from) && kind === 'calls' && !isTest(from)) {
        const { path, line } = placeOf(reference);
        const isAbove = attrs?.['outside'] === true;
        files.count(
          isAbove ? 'managed-package' : 'element-not-read',
          'Apex.calls of no known method',
          from,
          path,
          line,
        );
      }
      continue;
    }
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
    if (member === undefined) {
      member = { calls: [], reads: new Set(), uses: new Set(), named: new Set(), writes: [], records: [] };
      held.set(from, member);
    }
    const spotted = reference.location === undefined ? '' : placeIn(reference.location);
    if (kind === 'calls') member.calls.push({ call, at: spotted });
    else if (/^Apex\w+:.*[#/](var|property):/.test(to)) member.uses.add(to);
    else if (kind === 'uses-type' && attrs?.['via'] === 'text' && attrs['step'] === 'written' && isApex(to))
      member.named.add(to);
    else if (toType === 'CustomField' && kind === 'reads') member.reads.add(to);
    else if (toType === 'CustomField' && kind === 'writes') {
      // A standard field has no component with a name, so its key has to do.
      const path = (components.get(to)?.name ?? nameIn(to)).split('.').slice(1).join('.');
      const at = spotted;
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
        spot: spotOf(set),
      });
      // A value that is no literal, also beside one that is, and a write the code does not show at that place.
      if (values.length === 0 || values.some(({ is }) => is !== 'literal' && is !== 'empty'))
        files.count('apex-value-no-literal', 'Apex.writes', from, call.place.path, call.place.line);
    } else if (toType === 'CustomObject' && kind === 'writes') member.records.push(reference);
  }

  const effectOf = (
    from: ComponentKey,
    place: Place,
    op: string,
    object: ComponentKey | null,
    tier: ConfidenceTier,
    at: string,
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
    spot: spotOf(code.members.get(from)?.saves.get(at)),
    records: code.members.get(from)?.saves.get(at)?.records ?? [],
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
      const at = placeIn({ line: Number(details['line']), column: Number(details['column']) });
      notKnown.set(from, [...(notKnown.get(from) ?? []), effectOf(from, place, op, null, 'probable', at)]);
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
  const runsFor = overridesIn(code, supertypes);
  const inCode = [...code.members].filter(([key, one]) => {
    const { submits, flows, flowsNotNamed, handsOn, byName, answers, named, savesOfPage } = one;
    const said = [submits, flows, flowsNotNamed, handsOn, byName, answers, named, savesOfPage];
    return said.some(({ length }) => length > 0) && !isTest(key);
  });
  const members = new Map(
    [...new Set([...held.keys(), ...notKnown.keys(), ...inCode.map(([key]) => key)])].map(
      (key): [ComponentKey, ApexMember] => {
        const { calls = [], reads = [], uses = [], named = [], writes = [], records = [] } = held.get(key) ?? {};
        const effects = records.map((one) =>
          effectOf(
            key,
            placeOf(one),
            textOf(one.attrs?.['op']),
            one.to,
            one.confidence,
            one.location === undefined ? '' : placeIn(one.location),
          ),
        );
        const said = code.members.get(key);
        const callsHere = calls.map(({ call, at }): Call => {
          const [hands, gets] = [said?.handed.get(at), said?.got.get(at)];
          const beside = calls.flatMap((other) => (other.at === at && other.call !== call ? [other.call.to] : []));
          const only = runsFor(call.to, beside);
          const passed = { ...(hands === undefined ? {} : { hands }), ...(gets === undefined ? {} : { gets }) };
          return { ...call, ...passed, ...(only === null ? {} : { runsFor: only }) };
        });
        const path = codeOf(components.get(key.split('#')[0] as ComponentKey)?.path ?? '');
        const placeAt = (line: number): Place => ({ component: key, path, line });
        const ownObject = triggers.find(({ component }) => component === key)?.object ?? null;
        const submits = (said?.submits ?? []).map((one): ApexSubmit => {
          const object = (one.ofTrigger ? ownObject : null) ?? objectOf(one.type);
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
        // Which request it answers, and how, is not read.
        for (const at of said?.answers ?? [])
          files.count('element-not-read', 'Apex.ProcessWorkitemRequest', key, path, at.line);
        return [
          key,
          {
            key,
            calls: callsHere,
            reads: [...reads].sort(),
            writes,
            effects: [...effects, ...(notKnown.get(key) ?? [])],
            submits,
            flows,
            handsOn,
            gives: said?.gives ?? [],
            named: [...new Set([...named, ...(said?.named ?? []).flatMap((one) => classOf(one, key) ?? [])])].sort(),
            byName: (said?.byName ?? []).length > 0,
            uses: [...uses].sort(),
            savesOfPage: (said?.savesOfPage ?? []).map(({ action, at, on, order, branch }) => ({
              action,
              place: placeAt(at.line),
              spot: { on, order, branch },
            })),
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

const spotOf = (one: Spot | undefined): Spot | null =>
  one === undefined ? null : { on: one.on, order: one.order, branch: one.branch };

/**
 * Says of a call to a method, made at one place with the calls to some others, for the instances of which classes it
 * runs. `null` where it runs whatever the instance is: it is the method the code names, and no override of it.
 */
function overridesIn(
  code: FileCode,
  supertypes: ReadonlyMap<ComponentKey, readonly ComponentKey[]>,
): (to: ComponentKey, beside: readonly ComponentKey[]) => readonly ComponentKey[] | null {
  const subtypes = new Map<ComponentKey, ComponentKey[]>();
  for (const [key, all] of supertypes) for (const one of all) subtypes.set(one, [...(subtypes.get(one) ?? []), key]);
  const last = (key: ComponentKey): string => /method:[^#]*$/.exec(key)?.[0] ?? '';
  const isInterface = (key: ComponentKey): boolean => code.classes.get(key)?.kind === 'interface';
  /** The class whose method runs for an instance of a class. */
  const holderOf = (key: ComponentKey, method: string): ComponentKey | null =>
    linesOf(supertypes, key).find(
      (one) => !isInterface(one) && code.lines.has(`${one}${one.includes('#') ? '/' : '#'}${method}` as ComponentKey),
    ) ?? null;
  const known = new Map<ComponentKey, readonly ComponentKey[]>();
  return (to, beside) => {
    const method = last(to);
    const of = parentKey(to);
    if (method === '' || of === undefined || beside.length === 0) return null;
    const isAbove = (one: ComponentKey): boolean => {
      const other = parentKey(one);
      if (other === undefined || other === of || last(one) !== method) return false;
      return linesOf(supertypes, of).includes(other) || (isInterface(other) && !isInterface(of));
    };
    if (!beside.some(isAbove)) return null;
    let found = known.get(to);
    if (found === undefined) {
      const below = new Set([of]);
      // A set goes on through what is added to it while it is read.
      for (const one of below) for (const next of subtypes.get(one) ?? []) below.add(next);
      known.set(to, (found = [...below].filter((one) => holderOf(one, method) === of).sort()));
    }
    return found;
  };
}

/** A class with the classes and interfaces above it, the nearest first. It ends where classes extend each other. */
export function linesOf(
  supertypes: ReadonlyMap<ComponentKey, readonly ComponentKey[]>,
  key: ComponentKey,
): ComponentKey[] {
  const line: ComponentKey[] = [];
  for (let level = [key]; level.length > 0;) {
    line.push(...level);
    level = [...new Set(level.flatMap((one) => supertypes.get(one) ?? []))].filter((one) => !line.includes(one));
  }
  return line;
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
  return new Map(
    [...code.classes].map(([key, said]): [ComponentKey, ApexClassFacts] => {
      const line = linesOf(supertypes, key);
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
        {
          key,
          name: components.get(key)?.name ?? nameIn(key),
          test: isTest(key),
          abstract: said.kind !== 'class' || said.modifiers.includes('abstract'),
          roles,
          open,
          initialisers,
        },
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
