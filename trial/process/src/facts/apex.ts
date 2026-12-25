/**
 * What the stored analysis says of Apex, in the form of the other facts: triggers as listeners, writes of records as
 * effects, and who calls what.
 *
 * Only that is here. How a chain passes through the calls, and which value a field gets, comes with the packages after
 * this one. A condition in Apex is not read at all, so nothing here says when a trigger or a method does something.
 */
import { parentKey, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier, Reference } from '../../../../packages/engine/src/core/references.ts';
import { readMarkup } from '../../../../packages/engine/src/extraction/markup.ts';
import type { StoredComponent, StoredSnapshot } from '../snapshot.ts';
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

/** Something in Apex that runs: a method, a constructor, a trigger, or the start value of a variable. */
export interface ApexMember {
  readonly key: ComponentKey;
  readonly calls: readonly Call[];
  /** The fields it reads, in the code and in queries. */
  readonly reads: readonly ComponentKey[];
  /**
   * The fields it sets, each where it does. The value stays empty until the package that reads values of Apex, and an
   * empty one is counted.
   */
  readonly writes: readonly FieldWrite[];
  /** The records it writes. The fields of an effect are those the same member sets on that object. */
  readonly effects: readonly Effect[];
}

export interface TriggerFacts extends Listener {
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

  const triggers = [...components.values()].flatMap((component) =>
    /^ApexTrigger:[^#]*$/.test(component.key) ? readTrigger(component, snapshot.references, files) : [],
  );

  const callers: Call[] = [];
  const supertypes = new Map<ComponentKey, ComponentKey[]>();
  const held = new Map<
    ComponentKey,
    { calls: Call[]; reads: Set<ComponentKey>; writes: FieldWrite[]; records: Reference[] }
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
      member.writes.push({ field: to, path, values: [], always: false, place: call.place });
      files.count('apex-value-no-literal', 'Apex.writes', from, call.place.path, call.place.line);
    } else if (toType === 'CustomObject' && kind === 'writes') member.records.push(reference);
  }

  const effectOf = (
    from: ComponentKey,
    place: Place,
    op: string,
    object: ComponentKey | null,
    tier: ConfidenceTier,
  ): Effect => ({
    from,
    place,
    by: 'apex',
    object,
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
  const notKnown = new Map<ComponentKey, Effect[]>();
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
  const members = new Map(
    [...new Set([...held.keys(), ...notKnown.keys()])].map((key): [ComponentKey, ApexMember] => {
      const { calls = [], reads = [], writes = [], records = [] } = held.get(key) ?? {};
      const effects = records.map((one) =>
        effectOf(key, placeOf(one), textOf(one.attrs?.['op']), one.to, one.confidence),
      );
      return [
        key,
        { key, calls, reads: [...reads].sort(), writes, effects: [...effects, ...(notKnown.get(key) ?? [])] },
      ];
    }),
  );
  countHidden(snapshot, files);
  return { triggers, members, supertypes, callers };
}

/** The object of a field. */
const ownerOf = (field: ComponentKey): ComponentKey | null => keyOf('CustomObject', nameIn(field).split('.')[0] ?? '');

function readTrigger(component: StoredComponent, references: readonly Reference[], files: Files): TriggerFacts[] {
  const { key, name, path } = component;
  const on = references.find(({ from, kind }) => from === key && kind === 'triggers-on');
  if (on?.to == null || path === null) return [];
  const words = textsOf(on.attrs?.['events']).map((one) => one.split(' '));
  const place = { component: key, path: on.location?.file ?? path, line: on.location?.line ?? 1 };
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
      object: on.to,
      events: [...new Set(words.flatMap(([, event = '']) => EVENTS[event] ?? []))],
      runs: [...new Set(words.flatMap(([when]) => (when === 'before' || when === 'after' ? ([when] as const) : [])))],
      condition: open('the code of the trigger'),
      order: null,
      tier: on.confidence,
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
