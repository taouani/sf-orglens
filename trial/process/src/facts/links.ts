/**
 * Which effect sets off which listener, and how sure that is.
 *
 * The rules, from the plan of the trial:
 *
 * - `confirmed`: the values that are written meet the entry condition as written.
 * - `probable`: the object and the operation fit, and a part of the condition cannot be decided. So is every link from
 *   Apex or to a trigger, and every record that a user submits for approval.
 * - `possible`: a stored reference the link rests on is `possible`.
 * - There is no link where the condition is known not to hold.
 *
 * Two things are taken for granted. An effect changes each field it sets, unless a condition says that the field had
 * that value already. And what sets a record off is one save: a condition is asked of the record as that save leaves it.
 *
 * Which automation runs in a save, and which comes first, follows the order of execution as Salesforce documents it.
 * It was written from knowledge of that order and checked against no org.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { ALWAYS, decide, limitsOf, testedPaths, type Condition, type Known, type RecordState } from './conditions.ts';
import type { ApprovalFacts } from './approvals.ts';
import { foldName } from './folded.ts';
import type { Submit } from './flows.ts';
import { fieldOf, weakest, type Effect, type FieldWrite, type Listener, type RecordEvent } from './model.ts';
import { isRecordType, type Objects } from './objects.ts';
import type { Value } from './values.ts';

export interface Link {
  readonly tier: ConfidenceTier;
  /** The parts of the condition that could not be decided, as the source writes them. */
  readonly open: readonly string[];
}

/** One name for a field, whichever way a record type is named. */
export function canonical(path: string): string {
  let name = NAMES.get(path);
  if (name === undefined) NAMES.set(path, (name = isRecordType(path) ? 'recordtype.developername' : foldName(path)));
  return name;
}
/** Each name that was asked for, since the walk asks for the same few again and again. */
const NAMES = new Map<string, string>();

/** The ways the values of an effect can fall out, up to this many. Beyond it, a field with several is not known. */
const MOST_WAYS = 64;

/** What an effect writes, once for each way it can fall out. A field that is not in one was not set on that way. */
function ways(fields: readonly FieldWrite[]): ReadonlyMap<string, Value | null>[] {
  let all: ReadonlyMap<string, Value | null>[] = [new Map()];
  for (const { path, values, always } of fields) {
    // `null` is a value that nobody read.
    const each: (Value | null | 'unset')[] = [
      ...(values.length === 0 ? [null] : values),
      ...(always ? [] : ['unset' as const]),
    ];
    const taken = all.length * each.length > MOST_WAYS ? [null] : each;
    all = all.flatMap((way) => taken.map((one) => (one === 'unset' ? way : new Map(way).set(canonical(path), one))));
  }
  return all;
}

/** Whether an effect is a save of its own, and not a part of the one that set its automation off. */
const savesAnew = ({ save, by, later }: Effect): boolean => save === 'own' || later || by === 'approval-process';

/** The record as one event of an effect leaves it, on one of its ways. */
function stateAfter(
  effect: Effect,
  event: RecordEvent,
  written: ReadonlyMap<string, Value | null>,
  objects: Objects,
): RecordState {
  const { object, save, complete, when } = effect;
  const created = event === 'create';
  const known = new Map([...effect.before].map(([path, values]) => [canonical(path), values]));
  const ofTrigger = limitsOf(when);
  /** The values that a written value stands for. */
  const meant = (value: Value | null): Known | null => {
    if (value === null || value.is === 'not-known') return null;
    if (value.is === 'literal') return [value.text];
    if (value.is === 'empty') return [null];
    // A copy of a field of the record that set the automation off holds what the conditions say of it.
    return value.of === 'row' ? null : (ofTrigger.get(`${value.of}:${foldName(value.path)}`) ?? null);
  };
  const same = (path: string, one: string, other: string): boolean | null =>
    object === null ? null : objects.same(object, path, one, other);
  const now = (path: string): Known | null => {
    const name = canonical(path);
    const value = written.get(name);
    if (value !== undefined) return meant(value);
    const before = known.get(name);
    if (before !== undefined) return before;
    if (!created || !complete || save !== 'own' || object === null) return null;
    const field = fieldOf(object, path);
    return field === null ? null : objects.field(field).unset;
  };
  // In a save that is going on, the record before is the one before that save, of which nothing is known here.
  const before = (path: string): Known | null =>
    created ? [null] : savesAnew(effect) ? (known.get(canonical(path)) ?? null) : null;
  return {
    created,
    now,
    before,
    same,
    isPercent: (path) => object !== null && objects.isPercent(object, path),
    changed: (path) => {
      const name = canonical(path);
      if (written.has(name)) {
        const [one, more] = now(path) ?? [];
        const [other, others] = before(path) ?? [];
        if (one === undefined || other === undefined || more !== undefined || others !== undefined) return true;
        return !(one === other || (one !== null && other !== null && same(path, one, other) === true));
      }
      // What else the save changed is known only where the effect is the whole of it. A field that is computed, or one
      // of another record, can change without being set.
      if (save !== 'own' || !complete || name.includes('.') || object === null) return null;
      const field = fieldOf(object, path);
      return field !== null && objects.field(field).computed ? null : false;
    },
  };
}

/** The answer over every way: that it can hold, that it cannot, or what is open. */
interface Answer {
  readonly holds: boolean | null;
  readonly open: readonly string[];
}

function anyWay(answers: readonly Answer[]): Answer {
  if (answers.some(({ holds }) => holds === true)) return { holds: true, open: [] };
  // Of the ways that are open, the one with the least that is not known says the most.
  const [open] = answers
    .filter(({ holds }) => holds === null)
    .sort((one, other) => one.open.length - other.open.length);
  return open ?? { holds: false, open: [] };
}

/** Whether a record can meet a condition once an effect is done. */
function meets(effect: Effect, condition: Condition, events: readonly RecordEvent[], objects: Objects): Answer {
  const tested = new Set(testedPaths(condition).map(canonical));
  const all = ways(effect.fields.filter(({ path }) => tested.has(canonical(path))));
  return anyWay(
    events.flatMap((event) => all.map((way) => decide(condition, stateAfter(effect, event, way, objects)))),
  );
}

/** The single tests of a condition. */
const testsIn = (condition: Condition): Condition[] =>
  condition.is === 'all' || condition.is === 'any'
    ? condition.of.flatMap(testsIn)
    : condition.is === 'not' || condition.is === 'came'
      ? testsIn(condition.of)
      : [condition];

/**
 * Whether an effect meets an open condition only by the way: the condition asks for a field that the effect does not set
 * and of which nothing is known, and nothing that the effect sets decides any part of it. An update of the due date says
 * nothing of a flow that asks for the status. The record met the condition before it, or did not, and a chain through
 * such a link would lead from every update of an object to all of its automation.
 */
export function isByTheWay(effect: Effect, condition: Condition, objects: Objects): boolean {
  // Of a new record it is known what it starts with, and that nothing ran before.
  if (effect.events.some((event) => event !== 'update')) return false;
  const set = new Set(effect.fields.map(({ path }) => canonical(path)));
  let asksForMore = false;
  for (const one of testsIn(condition)) {
    const tested = testedPaths(one).map(canonical);
    if (tested.length === 0) continue;
    const isKnown = meets(effect, one, effect.events, objects).holds !== null;
    if (tested.some((path) => set.has(path))) {
      if (isKnown) return false;
    } else if (!isKnown) asksForMore = true;
  }
  return asksForMore;
}

/** Where a flow stands among those of its moment. One without an order runs between 1000 and 1001. */
const rank = (order: number | null): number => order ?? 1000.5;

/**
 * Whether a listener runs after an effect in the same save. `null`: nothing says it. A listener that does so was set off
 * by the save, and not by the effect, but for a trigger, which runs again after a field update.
 */
function comesAfter(effect: Effect, listener: Listener, order: number | null): boolean | null {
  const { by, runs } = listener;
  if (effect.save === 'before') {
    if (!runs.includes('before') || by === 'trigger') return true;
    if (effect.place.component.startsWith(`${listener.component}#`)) return false;
    return rank(listener.order) === rank(order) ? null : rank(listener.order) > rank(order);
  }
  if (by === 'trigger') return true;
  // A flow that runs before the record is stored has run by then. Whether it runs again where the update is a save of
  // its own is not known here.
  if (!runs.includes('after')) return savesAnew(effect) ? null : false;
  // Workflow rules are looked at again only where a field update asks for it. A field update of an approval process
  // sets off no workflow rule, as the help of Salesforce says in "Considerations for Field Update Actions".
  if (by === 'workflow-rule') return effect.reevaluates && effect.by !== 'approval-process';
  return true;
}

/**
 * The link from an effect to a listener. `null`: there is none. `order` is that of the flow the effect is in, where it
 * sets fields of the record that is being saved.
 */
export function linkOf(effect: Effect, listener: Listener, objects: Objects, order: number | null = null): Link | null {
  if (effect.object === null || effect.object !== listener.object) return null;
  const { by, condition } = listener;
  let known: boolean | null = true;
  let heard: readonly RecordEvent[] = effect.events;
  if (effect.save !== 'own') {
    known = comesAfter(effect, listener, order);
    if (known === false) return null;
    const again = by === 'trigger' && effect.save === 'after';
    // A trigger runs once more after a field update, and hears a record that changes, also where it was created.
    if (again) heard = ['update'];
    else if (!savesAnew(effect)) {
      // The save sets the listener off with or without the effect, unless the listener asks for a field the effect sets.
      const set = new Set(effect.fields.map(({ path }) => canonical(path)));
      if (!testedPaths(condition).some((path) => set.has(canonical(path)))) return null;
    }
  }
  const events = heard.filter((one) => listener.events.includes(one));
  if (events.length === 0) return null;
  const { holds, open } = meets(effect, condition, events, objects);
  if (holds === false) return null;
  // No org confirmed in which order a flow or a trigger runs after an answer in an approval process.
  const answered = effect.by === 'approval-process' && by !== 'workflow-rule';
  const parts = [
    ...open,
    ...(known === null ? ['the order in the save'] : []),
    ...(answered ? ['the order after an answer in an approval process'] : []),
  ];
  const apex = by === 'trigger' || effect.by === 'apex';
  const tested = new Set(testedPaths(condition).map(canonical));
  const written = effect.fields.flatMap(({ path, tier }) => (tested.has(canonical(path)) ? (tier ?? []) : []));
  return {
    tier: weakest(effect.tier, listener.tier, ...written, apex || parts.length > 0 ? 'probable' : 'confirmed'),
    open: parts,
  };
}

/** What is known of a record that a flow submits, or that an effect leaves behind for a user to submit. */
const stateOfKnown = (object: ComponentKey, known: ReadonlyMap<string, Known>, objects: Objects): RecordState => ({
  created: false,
  now: (path) => known.get(canonical(path)) ?? null,
  before: () => null,
  changed: () => null,
  same: (path, one, other) => objects.same(object, path, one, other),
  isPercent: (path) => objects.isPercent(object, path),
});

/**
 * The approval processes that a submit of a flow can lead into. `processes` are the active ones. Where the flow names
 * none, Salesforce takes the first whose entry criteria the record meets, in their order.
 */
export function linksOfSubmit(
  submit: Submit,
  processes: readonly ApprovalFacts[],
  objects: Objects,
): (Link & { readonly to: ApprovalFacts })[] {
  const { object, process, skipsCriteria } = submit;
  if (object === null) return [];
  const known = new Map([...submit.before].map(([path, values]) => [canonical(path), values]));
  const state = stateOfKnown(object, known, objects);
  const links: (Link & { to: ApprovalFacts })[] = [];
  const inOrder = processes
    .filter((one) => one.object === object && (process === null || foldName(one.name) === foldName(process)))
    .sort((one, other) => (one.order ?? 0) - (other.order ?? 0));
  for (const to of inOrder) {
    const { holds, open } = decide(process !== null && skipsCriteria ? ALWAYS : to.entry, state);
    if (holds === false) continue;
    // Each process says once what is open of those before it.
    const parts = [...new Set([...open, ...links.flatMap((one) => one.open)])];
    links.push({ to, tier: parts.length === 0 ? 'confirmed' : 'probable', open: parts });
    // No later process gets a record that this one takes.
    if (process === null && holds === true) break;
  }
  return links;
}

/**
 * The link from an effect to an approval process that a user puts the record into, with the button of Salesforce. It is
 * `probable` at most, since nothing in the source says that the user does. `null`: the record cannot enter.
 */
export function linkOfUser(effect: Effect, process: ApprovalFacts, objects: Objects): Link | null {
  if (effect.object !== process.object || effect.events.every((one) => one === 'delete')) return null;
  const { holds, open } = meets(
    effect,
    process.entry,
    effect.events.filter((one) => one !== 'delete'),
    objects,
  );
  return holds === false ? null : { tier: weakest(effect.tier, 'probable'), open };
}

/**
 * What the fields at some paths can hold in the record an effect leaves behind, by `canonical` path. A field of which
 * that is not known is left out.
 */
export function leftBy(effect: Effect, paths: Iterable<string>, objects: Objects): Map<string, Known> {
  const left = new Map<string, Known>();
  for (const path of paths) {
    const name = canonical(path);
    const all = ways(effect.fields.filter((one) => canonical(one.path) === name));
    const held = effect.events
      .filter((event) => event !== 'delete')
      .flatMap((event) => all.map((way) => stateAfter(effect, event, way, objects).now(path)));
    const known = held.flatMap((one) => one ?? []);
    if (held.length > 0 && !held.includes(null)) left.set(name, [...new Set(known)]);
  }
  return left;
}

/**
 * The link to something that asks for more than a record holds so far: a field that the chain left empty, such as the
 * answer of an approver. Somebody fills it in, and what already has a value keeps it. `known` is what the record holds,
 * from `leftBy`. `null`: no empty field is asked for, or it cannot hold whatever somebody fills in.
 */
export function linkByHand(
  object: ComponentKey,
  known: ReadonlyMap<string, Known>,
  condition: Condition,
  objects: Objects,
): Link | null {
  const given = new Map(
    [...known].flatMap(([path, values]) => {
      const texts = values.filter((one) => one !== null);
      return texts.length === 0 ? [] : [[path, texts] as const];
    }),
  );
  const isEmpty = (path: string): boolean => known.has(canonical(path)) && !given.has(canonical(path));
  if (!testedPaths(condition).some(isEmpty)) return null;
  const { holds, open } = decide(condition, {
    created: false,
    now: (path) => given.get(canonical(path)) ?? null,
    before: (path) => given.get(canonical(path)) ?? null,
    changed: (path) => (given.has(canonical(path)) ? false : isEmpty(path) ? true : null),
    same: (path, one, other) => objects.same(object, path, one, other),
    isPercent: (path) => objects.isPercent(object, path),
  });
  return holds === false ? null : { tier: 'probable', open };
}
