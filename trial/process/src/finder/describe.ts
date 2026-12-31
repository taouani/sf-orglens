/**
 * Writes the processes that were found as a report: each with its starts, steps, branches, outcomes and variants, and
 * each of those with the places in the files it rests on.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { CONFIDENCE_TIERS, type ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { conditionText } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { canonical } from '../facts/links.ts';
import { fieldOf, keyOf, nameIn, weakest, type FieldWrite, type Place } from '../facts/model.ts';
import { isOnlyName, labelToOpen } from '../facts/openers.ts';
import { whoCan } from '../facts/people.ts';
import { UNKNOWN_KINDS, type ListedProcess, type ProcessReport, type Start } from '../report.ts';
import type { Piece } from './acts.ts';
import type { Taken, Walker } from './chain.ts';
import type { Process, Processes } from './entries.ts';
import { outcomesOf, setByStart } from './outcomes.ts';
import { variantsOf } from './variants.ts';

export type Step = ListedProcess['steps'][number];
type Links = NonNullable<ListedProcess['links']>;

/** The parts of a screen that ask for nothing. */
export const SHOWS_ONLY: ReadonlySet<string> = new Set([
  'ComponentDisplay',
  'DisplayText',
  'Region',
  'RegionContainer',
]);

/**
 * The most steps that a process lists. Where all automation of an org sets each other off, every process would list the
 * steps of all the others, and nobody could read one of them.
 */
const MOST_STEPS = 100;

/** The places a process rests on, each once and numbered. */
export class Evidence {
  readonly places: Place[] = [];
  readonly #known = new Map<string, number>();

  at(places: readonly Place[]): number[] {
    return [
      ...new Set(
        places.map(({ component, path, line }) => {
          const name = JSON.stringify([component, path, line]);
          let index = this.#known.get(name);
          if (index === undefined) {
            index = this.places.length;
            this.#known.set(name, index);
            this.places.push({ component, path, line });
          }
          return index;
        }),
      ),
    ];
  }
}

/** The labels of what a report names, by the keys the engine writes. */
export class Labels {
  readonly #facts: ProjectFacts;
  readonly #found = new Map<string, string>();

  constructor(facts: ProjectFacts) {
    this.#facts = facts;
  }

  add(key: string, label: string | null | undefined): void {
    if (label != null && label.trim() !== '') this.#found.set(key, label.trim());
  }

  component(key: ComponentKey): void {
    const { flows, approvals, actions, apex } = this.#facts;
    const named = flows.get(key) ?? approvals.get(key) ?? actions.get(key) ?? apex.screens.get(key);
    this.add(key, named?.label);
  }

  object(key: ComponentKey): void {
    this.add(key, this.#facts.objects.objects.get(key)?.label);
  }

  field(key: ComponentKey, value: string | null = null): void {
    const { label, object, values } = this.#facts.objects.field(key);
    this.object(object);
    this.add(key, label);
    const named = value === null ? undefined : values?.find(({ name }) => foldName(name) === foldName(value));
    if (named !== undefined) this.add(`${key}#value:${foldName(named.name)}`, named.label);
  }

  /** What selects a variant: a field of the main record, or one with its object in front, with a value. */
  selecting(main: ComponentKey, name: string, value: string): void {
    if (canonical(name) === canonical('RecordTypeId')) {
      const type = this.#facts.objects.typesOf(main).find((one) => foldName(one.name) === foldName(value));
      if (type !== undefined) this.add(type.key, type.label);
      return;
    }
    const field = name.includes('.') ? keyOf('CustomField', name) : fieldOf(main, name);
    if (field !== null) this.field(field, value);
  }

  approver(name: string): void {
    for (const { key, label } of this.#facts.people.approvers.get(foldName(name)) ?? []) this.add(key, label);
  }

  all(): Record<string, string> {
    return Object.fromEntries([...this.#found].sort(([one], [other]) => (one < other ? -1 : 1)));
  }
}

export function reportOf(facts: ProjectFacts, found: Processes, walker: Walker): ProcessReport {
  const labels = new Labels(facts);
  const listed = new Set<ComponentKey>();
  /** The components that a listed process rests on. What was not read of any other is listed apart. */
  const rested = new Set<string>();
  const processes = found.processes.map((one) => {
    for (const { piece, acts } of one.chain.visits)
      if ([...acts.values()].some(({ aside }) => !aside)) for (const key of piece.runs) listed.add(key);
    const { process, parts } = listedProcess(one, facts, walker, labels);
    for (const part of parts) rested.add(part);
    return process;
  });
  return {
    schema: 'process-report/0-trial',
    finder: 'flows',
    apex: facts.usesApex,
    processes,
    housekeeping: found.housekeeping.map(({ place }) => place),
    withoutRecord: found.withoutRecord.map(({ place }) => place),
    notStarted: found.notStarted.map(({ place }) => place),
    unreachable: found.unreachable.map(({ place }) => place),
    unknowns: unknownsOf(rested, facts, false),
    labels: labels.all(),
    coverage: coverageOf(facts, listed),
  };
}

/** How much of the automation belongs to a listed process. `listed` has the components that do. */
export function coverageOf(
  facts: ProjectFacts,
  listed: ReadonlySet<ComponentKey>,
): NonNullable<ProcessReport['coverage']> {
  const active = [...facts.flows.values()].filter((one) => one.active !== false);
  const triggers = facts.apex.triggers.filter((one) => one.active);
  const callers = new Set(
    facts.apex.callers.flatMap(({ from }) => {
      const key = from.split('#')[0] ?? '';
      return /^(LightningComponentBundle|AuraDefinitionBundle|ApexPage):/.test(key) ? [key as ComponentKey] : [];
    }),
  );
  const covered = (of: readonly ComponentKey[]) => ({
    listed: of.filter((key) => listed.has(key)).length,
    of: of.length,
  });
  return {
    activeFlows: covered(active.map(({ key }) => key)),
    triggers: covered(triggers.map(({ component }) => component)),
    callersOfApex: covered([...callers]),
  };
}

function listedProcess(
  process: Process,
  facts: ProjectFacts,
  walker: Walker,
  labels: Labels,
): { readonly process: ListedProcess; readonly parts: ReadonlySet<string> } {
  const { chain, mainRecord, field } = process;
  const { objects } = facts;
  const evidence = new Evidence();
  // The chain goes from every piece of a process at once. In a report the entry points stand first, then what they set
  // off, and what a schedule does comes after all that a person started.
  const later = new Set(process.later.map(({ key }) => key));
  const waits = new Set(
    [...later].filter((key) => facts.flows.get(key)?.schedule != null || facts.apex.classes.has(key)),
  );
  const turnOf = ({ piece, depth }: (typeof chain.visits)[number]): number =>
    waits.has(piece.key) ? 3 : later.has(piece.key) ? 1 : depth === 0 ? 0 : 2;
  const visits = [0, 1, 2, 3].flatMap((turn) => chain.visits.filter((one) => turnOf(one) === turn));
  const taken = visits.flatMap(({ acts }) => [...acts.values()]);
  const starts = process.starts.map((one) => startOf(one, facts, evidence, labels));

  const { listed: shown, left } = nearest(chain);
  const steps = new Map<string, Step>();
  /** What each step writes, each field and value once, in the order they were found. */
  const written = new Map<string, Map<string, NonNullable<Step['writes']>[number]>>();
  for (const one of taken) {
    if (!shown.has(one.piece)) continue;
    const plain = stepOf(one, facts, evidence, labels);
    if (plain === null) continue;
    const step = one.depth === 0 ? plain : leftToOthers(plain);
    // A flow that is called twice has its steps once, and so has a method that many triggers reach.
    const key = `${step.key} ${step.kind}`;
    const before = steps.get(key);
    const writes = written.get(key) ?? new Map<string, NonNullable<Step['writes']>[number]>();
    written.set(key, writes);
    for (const each of step.writes ?? []) {
      const name = JSON.stringify(each);
      if (!writes.has(name)) writes.set(name, each);
    }
    steps.set(key, before === undefined ? step : together(before, step, [...writes.values()]));
  }
  const branches = new Map(
    taken.flatMap(({ act, piece, aside }) =>
      aside || !shown.has(piece)
        ? []
        : act.rules.map((rule) => {
            const branch = { key: act.key, when: conditionText(rule.condition), at: evidence.at([act.place]) };
            return [`${branch.key} ${branch.when}`, branch] as const;
          }),
    ),
  );

  labels.object(mainRecord);
  if (field !== null) labels.field(field);
  const outcomes = outcomesOf(process, facts, walker).map(({ field: set, value, tier, places, setOff }) => {
    labels.field(set, value);
    return {
      object: objects.nameOf(mainRecord),
      field: objects.field(set).name,
      value,
      checkable: value !== null,
      ...(setOff ? { setOff: true as const } : {}),
      tier,
      at: evidence.at(places),
    };
  });
  const sets = setByStart(process, facts).map((set) => {
    labels.field(set);
    return objects.field(set).name;
  });
  const { variants, rowsOf } = variantsOf(process, facts);
  const links = linksOf(process, rowsOf);
  const startsInApex = process.starts.some(
    ({ kind, piece }) => kind === 'page' || kind === 'component' || piece.acts.some(({ shared }) => shared > 0),
  );
  const parts = partsOf(process, rowsOf);
  const listed: ListedProcess = {
    key: process.key,
    ...nameOf(process, facts),
    mainRecord: objects.nameOf(mainRecord),
    starts,
    steps: [...steps.values()],
    ...(left === 0 ? {} : { stepsLeftOut: left }),
    branches: [...branches.values()],
    outcomes,
    ...(sets.length === 0 ? {} : { sets }),
    variants: variants.map(({ key, selects, path, from, places }) => {
      for (const [name, value] of selects) labels.selecting(mainRecord, name, value);
      for (const one of path) labels.approver(one);
      return { key, selects: Object.fromEntries(selects), path, from, at: evidence.at(places) };
    }),
    // What starts in Apex rests on code of which no condition is read, whatever links follow.
    // What the chain only comes by does not make it less sure.
    tier: weakest(
      ...linksOf(process, rowsOf, false).map(({ tier }) => tier),
      startsInApex ? 'probable' : 'confirmed',
      process.tier,
    ),
    evidence: evidence.places,
    links,
    unknowns: unknownsOf(parts, facts),
  };
  return { process: listed, parts };
}

/**
 * The automation whose steps a process lists: what it starts from as a whole, and then what its chain comes to, the
 * nearest first, up to the first that would make more than `MOST_STEPS`. `left` counts the steps of the others.
 */
function nearest({ visits }: Process['chain']): { readonly listed: ReadonlySet<Piece>; readonly left: number } {
  const listed = new Set<Piece>();
  const names = new Set<string>();
  const others = new Set<string>();
  let isFull = false;
  for (const { piece, depth, acts } of visits) {
    const own = [...acts.values()].flatMap(({ act: { kind, key } }) =>
      kind === 'decision' || kind === 'lookup' ? [] : [`${key} ${kind}`],
    );
    if (depth > 0) isFull ||= new Set([...names, ...own]).size > MOST_STEPS;
    if (depth === 0 || !isFull) listed.add(piece);
    for (const one of own) (depth === 0 || !isFull ? names : others).add(one);
  }
  return { listed, left: [...others].filter((one) => !names.has(one)).length };
}

/**
 * What a process is called, and where the name comes from: from a label of its own, from that of the button, the action
 * or the tab that opens it (`opener`), or, where nobody wrote one, from the name of a component.
 */
function nameOf(
  { starts, mainRecord, field }: Process,
  { objects, openers }: ProjectFacts,
): Pick<ListedProcess, 'name' | 'nameFrom'> {
  const [first] = starts;
  const isRecordChange = starts.every(({ kind }) => kind === 'record-change' || kind === 'schedule');
  if (first !== undefined && !isRecordChange) {
    const { key, label } = first.piece;
    if (label !== null && !isOnlyName(label, key)) return { name: label, nameFrom: 'label' };
    const opener = labelToOpen(openers.get(key) ?? []);
    if (opener !== null) return { name: opener, nameFrom: 'opener' };
    return { name: label ?? nameIn(key), nameFrom: 'component' };
  }
  const own = objects.objects.get(mainRecord)?.label ?? null;
  const object = own ?? objects.nameOf(mainRecord);
  if (field === null) return { name: object, nameFrom: own === null ? 'component' : 'label' };
  const { label, name } = objects.field(field);
  return { name: `${object}: ${label ?? name}`, nameFrom: own === null || label === null ? 'component' : 'label' };
}

export function startOf(
  { kind, piece }: Process['starts'][number],
  facts: ProjectFacts,
  evidence: Evidence,
  labels: Labels,
): Start {
  labels.component(piece.key);
  return {
    kind,
    component: piece.key,
    ...(piece.byName === true ? { byName: true as const } : {}),
    who: whoOf(kind, piece, facts),
    at: evidence.at([piece.place]),
  };
}

function whoOf(kind: Start['kind'], piece: Piece, { people, apex }: ProjectFacts): Start['who'] {
  if (kind === 'schedule') return {};
  if (kind === 'page' || kind === 'component') return apex.screens.get(piece.key)?.who ?? {};
  if (kind === 'screen-flow' || piece.object === null) return whoCan(people, piece.key);
  const events = piece.listener?.events ?? ['update'];
  const allows = events.flatMap((event) =>
    event === 'create' ? ['create'] : event === 'update' ? ['edit'] : ['delete'],
  );
  return whoCan(people, piece.object, allows);
}

/** The fields that are set, each with every value it can get. `null` stands for one that the source does not write out. */
function writesOf(object: ComponentKey, fields: readonly FieldWrite[], facts: ProjectFacts, labels: Labels) {
  return fields.flatMap(({ field, path, values }) => {
    const texts = values.map((one) => (one.is === 'literal' ? one.text : one.is === 'empty' ? '' : null));
    const name = path.includes('.') ? path : facts.objects.field(field).name;
    return [...new Set(texts.length === 0 ? [null] : texts)].map((value) => {
      if (value !== null) labels.field(field, value);
      return { field: `${facts.objects.nameOf(object)}.${name}`, value };
    });
  });
}

export function stepOf(
  { act, tier, aside }: Taken,
  facts: ProjectFacts,
  evidence: Evidence,
  labels: Labels,
): Step | null {
  const { kind, key, label, place, step, effect, approvers, users } = act;
  if (kind === 'decision' || kind === 'lookup') return null;
  for (const one of approvers) labels.approver(one);
  labels.component(key);
  const asks = kind === 'screen' ? (step?.asks ?? []).filter(({ type }) => !SHOWS_ONLY.has(type ?? '')) : [];
  if (effect?.object != null) labels.object(effect.object);
  const writes = effect?.object == null ? [] : writesOf(effect.object, effect.fields, facts, labels);
  return {
    key,
    kind,
    ...(label === null || label.trim() === '' ? {} : { label: label.trim() }),
    ...(effect?.object == null ? {} : { object: facts.objects.nameOf(effect.object) }),
    ...(asks.length === 0
      ? {}
      : {
          fields: asks.map(({ name, label: asked, required, fills: [fills] }) => {
            const field = fills === undefined ? null : facts.objects.field(fills);
            return {
              field: field === null ? name : `${facts.objects.nameOf(field.object)}.${field.name}`,
              ...(asked === null || asked.trim() === '' ? {} : { label: asked.trim() }),
              ...(required ? { required } : {}),
            };
          }),
        }),
    ...(writes.length === 0 ? {} : { writes }),
    ...(approvers.length === 0 ? {} : { approvers }),
    ...(users === 0 ? {} : { users }),
    tier: aside ? weakest(tier, 'probable') : tier,
    at: evidence.at([place]),
  };
}

/** A step that the start does not come to itself: something that it sets off through a record does. */
const leftToOthers = ({ tier, at, ...rest }: Step): Step => ({ ...rest, setOff: true, tier, at });

/** One step that stands in a chain twice, as that of a flow with two callers. `writes` is what both write. */
export function together(one: Step, other: Step, writes: NonNullable<Step['writes']>): Step {
  const { setOff, tier, at, ...rest } = one;
  return {
    ...rest,
    ...(writes.length === 0 ? {} : { writes }),
    // What the start comes to itself is no more left to others where they come to it as well.
    ...(setOff === true && other.setOff === true ? { setOff } : {}),
    tier: weakest(tier, other.tier) === tier ? other.tier : tier,
    at,
  };
}

/** The links of a process, counted by kind and tier: all of them, or only those that bring something about. */
export function linksOf({ chain }: Process, rowsOf: readonly ComponentKey[], withAside = true): Links {
  const isMeant = ({ aside }: { readonly aside: boolean }): boolean => withAside || !aside;
  const all: { kind: Links[number]['kind']; tier: ConfidenceTier }[] = [
    ...chain.links.filter(isMeant),
    ...chain.visits.flatMap(({ piece, acts }) =>
      withAside || [...acts.values()].some(isMeant)
        ? piece.calls.map(({ tier, kind }) => ({ kind: kind ?? ('flow-to-flow' as const), tier }))
        : [],
    ),
    ...rowsOf.map(() => ({ kind: 'configuration-rows' as const, tier: 'confirmed' as const })),
  ];
  const kinds = [...new Set(all.map(({ kind }) => kind))].sort();
  return kinds.flatMap((kind) =>
    CONFIDENCE_TIERS.flatMap((tier) => {
      const count = all.filter((one) => one.kind === kind && one.tier === tier).length;
      return count === 0 ? [] : [{ kind, tier, count }];
    }),
  );
}

/**
 * The components whose files a process rests on: every flow that runs with it, what its acts stand in, each flow that a
 * step names and that could not be followed, and each object whose rows it looks up.
 */
export function partsOf({ chain }: Process, rowsOf: readonly ComponentKey[]): Set<string> {
  const whole = (key: string): string => key.split('#')[0] ?? '';
  return new Set<string>([
    ...chain.visits.flatMap(({ piece, acts }) => [
      ...piece.runs,
      ...[...acts.values()].flatMap(({ act }) => [
        whole(act.key),
        ...(act.step?.targets ?? []).flatMap(({ key }) => (key.startsWith('Flow:') ? [whole(key)] : [])),
        ...(act.step?.lookup?.object == null ? [] : [act.step.lookup.object]),
      ]),
    ]),
    ...rowsOf,
  ]);
}

const countsOf = (unknowns: ProjectFacts['unknowns']): ListedProcess['unknowns'] =>
  UNKNOWN_KINDS.flatMap((kind) => {
    const count = unknowns.filter((one) => one.kind === kind).length;
    return count === 0 ? [] : [{ kind, count }];
  });

/** What was not read of the files that some parts are in, or of all the others. */
export const unknownsOf = (parts: ReadonlySet<string>, { unknowns }: ProjectFacts, inside = true) =>
  countsOf(unknowns.filter(({ place }) => parts.has(place.component.split('#')[0] ?? '') === inside));
