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
import { saysWhich } from './apex-code.ts';
import { weakest, type RecordEvent } from './model.ts';

/** A member as one part of a walk runs it: at once, or in a job that runs later. */
export interface Node {
  readonly member: ComponentKey;
  readonly later: boolean;
  /** The records it gives back, as `Spot.on` has them. */
  readonly gives: readonly string[];
  /** What it goes on to in the same part, with the records it hands over and those it gets back. */
  readonly next: readonly {
    readonly to: Node;
    readonly hands: readonly string[];
    readonly gets: readonly string[];
  }[];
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
const TURNS = new WeakMap<ApexWrite, string>();
/** The place of a field that is set, then its name and its values. */
export function turnOfWrite(write: ApexWrite): string {
  let turn = TURNS.get(write);
  if (turn === undefined) {
    const { place, field, path, spot, values } = write;
    const order = String(spot?.order ?? 0).padStart(9, '0');
    turn = [place === undefined ? '' : placeOf(place), order, field, path, JSON.stringify(values)].join(' ');
    TURNS.set(write, turn);
  }
  return turn;
}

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
  !saysWhich(namesIn(save)) ||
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
  const changing = saves.filter(({ effect }) => changes(effect.events));
  const partOf = ({ later }: Node, object: ComponentKey | null): string => `${String(later)} ${String(object)}`;
  const byObject = Map.groupBy(changing, ({ effect, node }) => partOf(node, effect.object));
  const byNode = Map.groupBy(changing, ({ node }) => node);
  const callers = new Map<Node, Set<Node>>();
  for (const node of nodes)
    for (const { to } of node.next) callers.set(to, (callers.get(to) ?? new Set<Node>()).add(node));
  const found = new Map<string, ReadonlyMap<Node, ReadonlySet<SaveIn>>>();
  /**
   * For each member the nearest saves of an object that it comes to, its own first, which a record that is handed to it
   * can go through. They are worked out from the saves backwards, once for all writes that ask the same.
   */
  const nearestTo = (object: ComponentKey | null, write: ApexWrite): ReadonlyMap<Node, ReadonlySet<SaveIn>> => {
    const name = `${String(object)} ${eventsFor(write, ['create', 'update']).join()}`;
    const known = found.get(name);
    if (known !== undefined) return known;
    const nearest = new Map<Node, Set<SaveIn>>();
    for (const save of changing) {
      const { node, effect } = save;
      if (effect.object !== object || !isOpen(save) || eventsFor(write, effect.events).length === 0) continue;
      nearest.set(node, (nearest.get(node) ?? new Set<SaveIn>()).add(save));
    }
    for (let level = new Map(nearest); level.size > 0;) {
      const next = new Map<Node, Set<SaveIn>>();
      for (const [node, some] of level) {
        for (const caller of callers.get(node) ?? []) {
          if (nearest.has(caller)) continue;
          const all = next.get(caller) ?? new Set<SaveIn>();
          for (const one of some) all.add(one);
          next.set(caller, all);
        }
      }
      for (const [node, some] of next) nearest.set(node, some);
      level = next;
    }
    found.set(name, nearest);
    return nearest;
  };
  const ofOneClass = (one: Node, other: Node): boolean => {
    const [of, to] = [parentKey(one.member), parentKey(other.member)];
    return of !== undefined && to !== undefined && isRelated(of, to);
  };

  for (const { node, write, object, isStored } of writes) {
    const on = write.spot?.on ?? [];
    const may = [object, null].flatMap((one) => byObject.get(partOf(node, one)) ?? []);
    if (may.length === 0) continue;
    const take = (some: readonly SaveIn[], isSure: boolean): boolean => {
      for (const save of some)
        dealt.get(save)?.push(isSure ? write : { ...write, tier: weakest(write.tier, 'possible') });
      return some.length > 0;
    };

    // In its own member, the next save of the record counts. Where the member does not say which record is saved, every
    // later save that fits.
    const here = may.filter((one) => one.node === node);
    const own = here.filter((one) => shares(namesIn(one), on));
    if (take(nextOf(write, own), true)) continue;
    const isLeft = own.some(({ effect }) => (effect.spot?.order ?? 0) < (write.spot?.order ?? 0));
    const unclear = here.filter(
      (one) =>
        !(saysWhich(on) && saysWhich(namesIn(one))) && (write.spot === null || effectComesAfter(one, write.spot.order)),
    );
    if (!isLeft && take(fitting(write, unclear), true)) continue;
    // A variable of the class is the same one in all its members.
    const held = on.filter(isOfClass);
    const inClass = may.filter((one) => one.node !== node && shares(namesIn(one), held) && ofOneClass(one.node, node));
    if (take(fitting(write, inClass), true)) continue;

    const isElsewhere = may.some(({ node: at, effect }) => at !== node && eventsFor(write, effect.events).length > 0);
    if (isElsewhere && takeOutside(node, write, object, take)) continue;
    // A value that is set after the last save of its record is none. Any other is kept, though nothing shows its save.
    if (isLeft || isStored) continue;
    const ofObject = may.filter(({ effect }) => effect.object !== null);
    for (const some of [fitting(write, may.filter(isOpen)), fitting(write, may), ofObject, may])
      if (take(some, false)) break;
  }
  return dealt;

  /**
   * Looks for the save of a field in what its member calls, then in the members that lead to it and in what those call,
   * the nearest first.
   */
  function takeOutside(
    node: Node,
    write: ApexWrite,
    object: ComponentKey | null,
    take: (some: readonly SaveIn[], isSure: boolean) => boolean,
  ): boolean {
    /** What the record goes by in each member on the way out: it is handed towards the one that sets the field, or back. */
    const names = new Map<Node, readonly string[]>([[node, write.spot?.on ?? []]]);
    const isGiven = write.record === 'given' || write.record === 'open';
    const below = [...new Set([object, null])].map((one) => nearestTo(one, write));
    for (let level = [node]; level.length > 0;) {
      const sure: SaveIn[] = [];
      const maybe: SaveIn[] = [];
      for (const at of level) {
        const known = names.get(at) ?? [];
        for (const one of at === node ? [] : (byNode.get(at) ?? [])) {
          if (one.effect.object !== object && one.effect.object !== null) continue;
          if (shares(namesIn(one), known)) sure.push(one);
          else if (!saysWhich(namesIn(one)) || one.effect.records.includes('open')) maybe.push(one);
        }
        for (const { to, hands } of at.next) {
          const into = shares(hands, known) ? sure : maybe;
          for (const nearest of below)
            for (const one of nearest.get(to) ?? []) if (one.node !== node && one.node !== at) into.push(one);
        }
      }
      if (take(fitting(write, sure), true) || take(fitting(write, maybe), false)) return true;
      const inLevel = new Set(level);
      const out = new Set(level.flatMap((at) => [...(callers.get(at) ?? [])]).filter((one) => !names.has(one)));
      for (const caller of out) {
        const passed = caller.next.flatMap(({ to, hands, gets }) => {
          // It hands the record to the member itself, or to the constructor of the class that keeps it.
          const handed = isGiven && (inLevel.has(to) || ofOneClass(to, node)) ? hands : [];
          return shares(names.get(to) ?? [], to.gives) ? [...handed, ...gets] : handed;
        });
        names.set(caller, [...new Set(passed)]);
      }
      level = [...out];
    }
    return false;
  }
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
