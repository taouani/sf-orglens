/**
 * Every place where something begins, with the chain behind it, and what each chain does to which object. The finder from
 * flows works out where things begin (`findProcesses`), and this one asks it, so that both have the same entry points.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { Effect } from '../facts/model.ts';
import type { Act, Piece } from '../finder/acts.ts';
import type { Chain, Taken, Walker } from '../finder/chain.ts';
import type { Processes } from '../finder/entries.ts';
import type { Start } from '../report.ts';

export interface Origin {
  readonly kind: Start['kind'];
  readonly piece: Piece;
  readonly chain: Chain;
  /** Whether nothing else is known to set it off. Automation that other automation sets off is none. */
  readonly isEntry: boolean;
}

/** Something that a chain does to a record, with every place it can begin at. */
export interface Deed {
  readonly act: Act;
  readonly piece: Piece;
  readonly effect: Effect;
  readonly object: ComponentKey;
  readonly origins: readonly Origin[];
}

/** One name for an act among all pieces. */
export const nameOfAct = ({ piece, id }: Act): string => `${piece} ${id}`;

/** The acts that a chain brings about. What it only comes by is none of its doing. */
export const takenIn = (chain: Chain): Taken[] =>
  chain.visits.flatMap(({ acts }) => [...acts.values()].filter(({ aside }) => !aside));

const isScheduled = ({ listener }: Piece): boolean => listener === null;

/**
 * The places where something begins. A schedule and what a record sets off are among them also where the finder from
 * flows lists them apart, since a job that writes no state can still create the record that has one.
 */
export function originsOf({ processes, housekeeping }: Processes, walker: Walker): Origin[] {
  const found = new Map<string, Origin>();
  const add = (kind: Start['kind'], piece: Piece, isEntry: boolean): void => {
    const name = `${piece.key} ${kind}`;
    const known = found.get(name);
    if (known === undefined || (isEntry && !known.isEntry))
      found.set(name, { kind, piece, chain: walker.from([piece]), isEntry });
  };
  for (const { starts, later } of processes) {
    for (const { kind, piece } of starts) add(kind, piece, true);
    for (const piece of later) add(isScheduled(piece) ? 'schedule' : 'record-change', piece, isScheduled(piece));
  }
  for (const piece of housekeeping) add(isScheduled(piece) ? 'schedule' : 'record-change', piece, true);
  return [...found].sort(([one], [other]) => (one < other ? -1 : 1)).map(([, origin]) => origin);
}

/**
 * What the chains do to the records of each object. An act that several chains come to is one deed. One that only
 * automation comes to which other automation sets off counts too, since a user can save the record that sets it off.
 */
export function deedsOf(origins: readonly Origin[]): ReadonlyMap<ComponentKey, readonly Deed[]> {
  const found = new Map<string, Deed & { readonly origins: Origin[] }>();
  for (const isEntry of [true, false]) {
    const before = new Set(isEntry ? [] : found.keys());
    for (const origin of origins.filter((one) => one.isEntry === isEntry)) {
      for (const { act, piece } of takenIn(origin.chain)) {
        const { effect } = act;
        const name = nameOfAct(act);
        if (effect?.object == null || before.has(name)) continue;
        const known = found.get(name);
        if (known === undefined) found.set(name, { act, piece, effect, object: effect.object, origins: [origin] });
        else if (!known.origins.includes(origin)) known.origins.push(origin);
      }
    }
  }
  return Map.groupBy(found.values(), ({ object }) => object);
}

/** Whether a deed can put a new record there. */
export const canCreate = ({ effect }: Deed): boolean => effect.save === 'own' && effect.events.includes('create');
/** Whether it does so each time. An upsert, and a page with a standard controller, save a record that is there as well. */
export const isBirth = (deed: Deed): boolean => canCreate(deed) && !deed.effect.events.includes('update');
/** Whether somebody sets it off by hand, and not a saved record or the clock. */
export const isOfPerson = ({ kind }: Origin): boolean => kind !== 'record-change' && kind !== 'schedule';

/**
 * The part of a chain that leads to some acts: the pieces they are in, and every piece and link on the way back from there
 * to where the chain starts. What the same start does besides is no part of the life of the record.
 */
export function wayTo(chain: Chain, wanted: ReadonlySet<string>): Chain {
  const { starts, visits, links } = chain;
  const isBrought = links.filter(({ aside }) => !aside);
  const into = Map.groupBy(isBrought, ({ to }) => to);
  const pieces = new Set<ComponentKey>(starts.map(({ key }) => key));
  const open = takenIn(chain)
    .filter(({ act }) => wanted.has(nameOfAct(act)))
    .map(({ piece }) => piece.key);
  const back = new Set(open);
  // A set goes on through what is added to it while it is read.
  for (const key of back) for (const { from } of into.get(key) ?? []) back.add(from.piece);
  for (const key of back) pieces.add(key);
  return {
    starts,
    visits: visits.filter(({ piece }) => pieces.has(piece.key)),
    links: isBrought.filter(({ from, to }) => pieces.has(from.piece) && back.has(to)),
  };
}
