/**
 * Which fields each save of a walk through Apex holds.
 *
 * One member can set a field, hand the record to a second, and a third can save it. So each field that is set looks for
 * its save by itself: first in its own member, then in what that member calls with the record, then in the members that
 * lead to it, the nearest first. In one member a field goes with the next save of its record. That is the place in the
 * code and no order of work, which nobody reads. What only fits, with nothing that shows the record on its way, is
 * `possible`. A field that finds no save this way goes with any save of its object, so that it is never dropped.
 */
import { parentKey, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ApexEffect, ApexWrite } from './apex.ts';
import { weakest, type RecordEvent } from './model.ts';

/** A member as one part of a walk runs it: at once, or in a job that runs later. */
export interface Node {
  readonly member: ComponentKey;
  readonly later: boolean;
  /** What it goes on to in the same part, with the records it hands over where the code says it (`Spot.on`). */
  readonly next: readonly { readonly to: Node; readonly hands: readonly string[] | null }[];
}

export interface SetIn {
  readonly node: Node;
  readonly write: ApexWrite;
  readonly object: ComponentKey | null;
  /** Whether something else than a save stores it: the trigger that runs before its records are stored. */
  readonly isStored: boolean;
}

export interface SaveIn {
  readonly node: Node;
  readonly effect: ApexEffect;
}

/** Puts some facts in an order of their own, so that nothing rests on the order of the stored calls. */
export const byTurn = <T>(all: readonly T[], turnOf: (one: T) => string): T[] =>
  all
    .map((one) => ({ one, turn: turnOf(one) }))
    .sort((one, other) => (one.turn < other.turn ? -1 : one.turn > other.turn ? 1 : 0))
    .map(({ one }) => one);
export const placeOf = ({ component, line }: { readonly component: ComponentKey; readonly line: number }): string =>
  `${component} ${String(line).padStart(9, '0')}`;
/** The place of a field that is set, then its name and its values. */
export const turnOfWrite = ({ place, field, path, spot, values }: ApexWrite): string =>
  [
    place === undefined ? '' : placeOf(place),
    String(spot?.order ?? 0).padStart(9, '0'),
    field,
    path,
    JSON.stringify(values),
  ].join(' ');

const changes = (events: readonly RecordEvent[]): boolean => events.includes('create') || events.includes('update');
/** The events of a save that a record can go through, by how the member came by it: a new one is not updated. */
function eventsFor({ record }: ApexWrite, events: readonly RecordEvent[]): readonly RecordEvent[] {
  const wanted: readonly RecordEvent[] =
    record === 'made' ? ['create'] : record === 'stored' || record === 'trigger' ? ['update'] : ['create', 'update'];
  return events.filter((one) => wanted.includes(one));
}
/** Whether two places are on two ways of one `if` or `switch`, so that only one of them runs. */
const excludes = (one: readonly string[], other: readonly string[]): boolean =>
  one.some((way) => {
    const [name] = way.split(':');
    return other.some((each) => each !== way && each.split(':')[0] === name);
  });
const isOfClass = (name: string): boolean => name.startsWith('this.');

const shares = (one: readonly string[], other: readonly string[]): boolean => one.some((name) => other.includes(name));
const namesIn = ({ effect }: SaveIn): readonly string[] => effect.spot?.on ?? [];

/** Whether records that come from outside the member can be among those a save stores. */
const isOpen = (save: SaveIn): boolean =>
  save.effect.records.length === 0 ||
  namesIn(save).length === 0 ||
  namesIn(save).some(isOfClass) ||
  save.effect.records.some((one) => one !== 'made' && one !== 'stored');

/** Those of some saves of one member that come next after a field is set: one, or one on each way of an `if`. */
function nextOf({ spot }: ApexWrite, saves: readonly SaveIn[]): SaveIn[] {
  const next: SaveIn[] = [];
  const orderOf = ({ effect }: SaveIn): number => effect.spot?.order ?? 0;
  for (const save of [...saves].sort((one, other) => orderOf(one) - orderOf(other))) {
    const branch = save.effect.spot?.branch ?? [];
    if (spot === null || orderOf(save) < spot.order || excludes(spot.branch, branch)) continue;
    if (next.every(({ effect }) => excludes(effect.spot?.branch ?? [], branch))) next.push(save);
  }
  return next;
}

/** The saves that a record can go through as it came about, those of its own object before those of none that is known. */
function fitting(write: ApexWrite, saves: Iterable<SaveIn>): SaveIn[] {
  const fit = [...new Set(saves)].filter(({ effect }) => eventsFor(write, effect.events).length > 0);
  const ofObject = fit.filter(({ effect }) => effect.object !== null);
  return ofObject.length > 0 ? ofObject : fit;
}

/**
 * Gives each field that is set to the saves that can hold it, with the tier that fits. One that no save holds is in none.
 * `isRelated` says whether two classes are one, or one is above the other, so that they share their variables.
 */
export function dealOut(
  nodes: readonly Node[],
  writes: readonly SetIn[],
  saves: readonly SaveIn[],
  isRelated: (one: ComponentKey, other: ComponentKey) => boolean,
): ReadonlyMap<SaveIn, readonly ApexWrite[]> {
  const dealt = new Map<SaveIn, ApexWrite[]>(saves.map((one) => [one, []]));
  const byObject = Map.groupBy(
    saves.filter(({ effect }) => changes(effect.events)),
    ({ effect, node }) => `${String(node.later)} ${String(effect.object)}`,
  );
  const callers = new Map<Node, Set<Node>>();
  for (const node of nodes)
    for (const { to } of node.next) callers.set(to, (callers.get(to) ?? new Set<Node>()).add(node));
  const reaches = new Map<Node, ReadonlySet<Node>>();
  /** A node with everything it leads to. */
  const below = (node: Node): ReadonlySet<Node> => {
    let found = reaches.get(node);
    if (found === undefined) {
      const all = new Set([node]);
      // A set goes on through what is added to it while it is read.
      for (const one of all) for (const { to } of one.next) all.add(to);
      reaches.set(node, (found = all));
    }
    return found;
  };
  const ofOneClass = (one: Node, other: Node): boolean => {
    const [of, to] = [parentKey(one.member), parentKey(other.member)];
    return of !== undefined && to !== undefined && isRelated(of, to);
  };

  for (const { node, write, object, isStored } of writes) {
    const on = write.spot?.on ?? [];
    const may = [object, null].flatMap((one) => byObject.get(`${String(node.later)} ${String(one)}`) ?? []);
    if (may.length === 0) continue;
    const take = (found: readonly SaveIn[], isSure: boolean): boolean => {
      for (const save of found)
        dealt.get(save)?.push(isSure ? write : { ...write, tier: weakest(write.tier, 'possible') });
      return found.length > 0;
    };

    // In its own member, the next save of the record counts. Where the member does not say which record is saved, every
    // later save that fits.
    const here = may.filter((one) => one.node === node);
    const own = here.filter((one) => shares(namesIn(one), on));
    if (take(nextOf(write, own), true)) continue;
    const isLeft = own.some(({ effect }) => (effect.spot?.order ?? 0) < (write.spot?.order ?? 0));
    const unclear = here.filter(
      (one) =>
        (on.length === 0 || namesIn(one).length === 0) &&
        (write.spot === null || effectComesAfter(one, write.spot.order)),
    );
    if (!isLeft && take(fitting(write, unclear), true)) continue;
    // A variable of the class is the same one in all its members.
    const held = on.filter(isOfClass);
    const inClass = may.filter((one) => one.node !== node && shares(namesIn(one), held) && ofOneClass(one.node, node));
    if (take(fitting(write, inClass), true)) continue;

    /** The names of the records that a member on the way out hands towards the one that sets the field. */
    const names = new Map<Node, readonly string[]>([[node, on]]);
    const isGiven = write.record === 'given' || write.record === 'open';
    let isTaken = false;
    for (let level = [node]; level.length > 0 && !isTaken;) {
      const sure: SaveIn[] = [];
      const maybe: SaveIn[] = [];
      for (const at of level) {
        const known = at === node || isGiven ? (names.get(at) ?? []) : [];
        if (at !== node) {
          for (const one of may) {
            if (one.node !== at) continue;
            if (shares(namesIn(one), known)) sure.push(one);
            else if (namesIn(one).length === 0 || one.effect.records.includes('open')) maybe.push(one);
          }
        }
        for (const { to, hands } of at.next) {
          const into = hands !== null && shares(hands, known) ? sure : maybe;
          const reached = below(to);
          for (const one of may)
            if (one.node !== node && one.node !== at && reached.has(one.node) && isOpen(one)) into.push(one);
        }
      }
      isTaken = take(fitting(write, sure), true) || take(fitting(write, maybe), false);
      const out = new Set(level.flatMap((at) => [...(callers.get(at) ?? [])]).filter((one) => !names.has(one)));
      for (const caller of out) {
        // It hands the record to the member itself, or to the constructor of the class that keeps it.
        const hands = caller.next.flatMap(({ to, hands: handed }) =>
          level.includes(to) || ofOneClass(to, node) ? (handed ?? []) : [],
        );
        names.set(caller, [...new Set(hands)]);
      }
      level = [...out];
    }
    // A value that is set after the last save of its record is none. Any other is kept, though nothing shows its save.
    if (isTaken || isLeft || isStored) continue;
    const ofObject = may.filter(({ effect }) => effect.object !== null);
    for (const some of [fitting(write, may.filter(isOpen)), fitting(write, may), ofObject, may])
      if (take(some, false)) break;
  }
  return dealt;
}

const effectComesAfter = ({ effect }: SaveIn, order: number): boolean =>
  effect.spot === null || effect.spot.order > order;

/**
 * What a save is that says no object, once it is known which fields it holds: one effect for each object. A record that
 * was made is only created by it, and one that was stored only updated.
 */
export function partsOf(
  events: readonly RecordEvent[],
  fields: readonly ApexWrite[],
): { readonly events: readonly RecordEvent[]; readonly fields: readonly ApexWrite[] }[] {
  const own = events.filter((one) => one === 'create' || one === 'update');
  const ofKind = (event: 'create' | 'update', isOne: (write: ApexWrite) => boolean) =>
    own.includes(event) && fields.some(isOne) ? [{ event, isOne }] : [];
  const isMade = ({ record }: ApexWrite): boolean => record === 'made';
  const isStored = ({ record }: ApexWrite): boolean => record === 'stored' || record === 'trigger';
  const kinds = [...ofKind('create', isMade), ...ofKind('update', isStored)];
  if (kinds.length === 0) return [{ events: own, fields }];
  return kinds.map(({ event, isOne }) => ({
    events: [event],
    // What nobody knows of can be about either.
    fields: fields.filter((one) => isOne(one) || !(isMade(one) || isStored(one))),
  }));
}
