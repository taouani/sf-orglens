/**
 * The states of one lifecycle and what they say of it: where a record starts, which moves leave a state, in which order
 * a reader follows them, and where the lifecycle ends.
 */
import type { Condition } from '../facts/conditions.ts';
import { canonical, linkOf } from '../facts/links.ts';
import type { Place } from '../facts/model.ts';
import type { FieldFacts, Objects, PathFacts } from '../facts/objects.ts';
import type { Walker } from '../finder/chain.ts';
import { defaultsOf, listsValues, NO_STATE, saysDefault, UNKNOWN, type Move } from './moves.ts';
import { canCreate, isBirth, nameOfAct } from './origins.ts';

/** A move that only a user makes, along a path: into a state that no automation sets. */
export interface UserMove {
  readonly to: string;
  readonly path: PathFacts;
}

export interface Ending {
  /** `null` where the source does not write the value out. */
  readonly state: string | null;
  /** The moves into it. None where only people bring a record there. */
  readonly moves: readonly Move[];
  /** Where the source names a state that only people bring a record to. `null` where a move leads there. */
  readonly named: readonly Place[] | null;
  /** Whether nothing that was read may lead on. A move that does not say what it leaves can leave any state. */
  readonly isSure: boolean;
}

/** What the states of a lifecycle are read from. */
interface Life {
  readonly field: FieldFacts;
  /** The states of the picklist, in its order. Empty where nothing names them. */
  readonly values: readonly string[];
  readonly moves: readonly Move[];
  /** The path that shows the field, where one does. */
  readonly path: PathFacts | null;
  /** The states that automation asks for and that nothing brings a record to, each with where it is asked for. */
  readonly asked: ReadonlyMap<string, readonly Place[]>;
}

/** Whether a move can be of a record that is there already, for all that sets it off. */
const isOnUpdate = ({ deed: { piece } }: Move): boolean => piece.listener?.events.includes('update') !== false;

/** Whether a condition is what is left where every other one of a decision does not hold. */
const isOtherwise = (condition: Condition): boolean => {
  const parts = condition.is === 'all' ? condition.of : [condition];
  return parts.length > 0 && parts.every(({ is }) => is === 'not');
};

/** Where a path shows a state. It names only the states that it has something to say of. */
export const placeOnPath = ({ to, path }: UserMove): Place => ({
  ...path.place,
  line: path.steps.find(({ value }) => value === to)?.line ?? path.place.line,
});

export class States {
  readonly #life: Life;
  readonly #walker: Walker;
  readonly #objects: Objects;
  /** The states a record can have as a new one: by its default, or because what creates it sets them. */
  readonly first: ReadonlySet<string>;
  /** The states among them that are a start: no update leads to them whatever the record held. */
  readonly #begins: ReadonlySet<string>;
  /**
   * Whether a new record has a state before a save of it sets anything off: a default, what creates the record writes, or
   * a default that nothing in the source tells.
   */
  readonly #isBorn: boolean;
  readonly userMoves: readonly UserMove[];
  /** The states in the order in which a record comes to them. */
  readonly order: readonly string[];
  readonly #left = new Map<string, readonly Move[]>();

  constructor(life: Life, walker: Walker, objects: Objects) {
    this.#life = life;
    this.#walker = walker;
    this.#objects = objects;
    const { field, values, moves, path, asked } = life;
    const targets = (which: (move: Move) => boolean): string[] =>
      moves.filter(which).flatMap(({ to }) => (to === UNKNOWN || to === NO_STATE ? [] : [to]));
    const born = new Set([
      ...defaultsOf(field).filter((one) => values.length === 0 || values.includes(one)),
      ...targets(({ deed }) => isBirth(deed)),
    ]);
    if (born.size === 0) {
      // Of what saves new records and stored ones alike, the first state is the one that comes first in the picklist.
      const saved = [...new Set(targets(({ deed }) => canCreate(deed)))];
      const one = values.find((value) => saved.includes(value)) ?? (saved.length === 1 ? saved[0] : undefined);
      if (one !== undefined) born.add(one);
    }
    this.#isBorn = born.size > 0 || !saysDefault(field);
    // Where the default is not known, only what no stored record can get is surely the state of a new one.
    const first = born.size > 0 ? born : new Set(targets((one) => one.atBirth && !(this.#isBorn && isOnUpdate(one))));

    const entered = new Set(targets(() => true));
    const shown = path === null ? [] : values.length > 0 ? values : path.steps.map(({ value }) => value);
    // A path shows the states in their order. Where nothing says the first one, it is the one the path begins with.
    if (first.size === 0 && shown[0] !== undefined && !entered.has(shown[0])) first.add(shown[0]);
    this.first = first;
    this.userMoves =
      path === null ? [] : shown.filter((one) => !entered.has(one) && !first.has(one)).map((to) => ({ to, path }));
    const again = new Set(targets((one) => !canCreate(one.deed) && one.from === null && isOnUpdate(one)));
    const begins = new Set([...first].filter((one) => !again.has(one)));
    this.#begins = begins.size > 0 ? begins : first;
    this.order = this.#inOrder([...new Set([...values, ...shown, ...first, ...entered, ...asked.keys()])], entered);
  }

  /** Whether automation waits for a state that nothing was seen to bring a record to. */
  get isWaitedFor(): boolean {
    return this.#life.asked.size > 0;
  }

  /** The states that a condition asks for and that nothing here sets, so that a user has to bring the record there. */
  #broughtByUser(entered: ReadonlySet<string>): string[] {
    const asked = [...this.#life.moves.flatMap(({ from }) => from ?? []), ...this.#life.asked.keys()];
    return [...new Set(asked)].filter((one) => one !== NO_STATE && !entered.has(one) && !this.first.has(one));
  }

  /** The states by the fewest moves that lead to them, and those of one distance as the picklist has them. */
  #inOrder(all: readonly string[], entered: ReadonlySet<string>): string[] {
    const depths = new Map<string, number>([...this.first].map((one) => [one, 0]));
    for (const one of [...this.#broughtByUser(entered), ...this.userMoves.map(({ to }) => to)]) depths.set(one, 1);
    // A set of states goes on through what is added to it while it is read, so the nearest come first.
    const open = new Set([...depths].sort(([, one], [, other]) => one - other).map(([state]) => state));
    for (const state of open) {
      for (const { to } of this.leaving(state)) {
        if (to === UNKNOWN || to === NO_STATE || depths.has(to)) continue;
        depths.set(to, (depths.get(state) ?? 0) + 1);
        open.add(to);
      }
    }
    const depthOf = (one: string): number => depths.get(one) ?? 1;
    return [...all].sort((one, other) => depthOf(one) - depthOf(other) || all.indexOf(one) - all.indexOf(other));
  }

  /**
   * Whether a move brings a record on that is there already. A value that a new record gets at once is none: a picklist
   * whose values are all of that sort says what kind a record is.
   */
  isStep({ deed, to, from, atBirth }: Move): boolean {
    if (isBirth(deed) || to === NO_STATE) return false;
    // An upsert that sets a first state is taken for the one that creates the record.
    if (canCreate(deed) && to !== UNKNOWN && this.first.has(to)) return false;
    if (atBirth) return this.#isBorn && to !== UNKNOWN && !this.first.has(to);
    if (from !== null) return from.some((one) => one !== to);
    return !(this.first.size === 1 && to !== UNKNOWN && this.first.has(to));
  }

  /**
   * Whether each save of a record works its value out anew: a save of the record sets off every move, none asks what the
   * value was before, and whatever a new record has can come back. Such a value says how a record is classed at the
   * moment, as a priority does, and not how far it has come. One that a start writes when it creates the record is none:
   * the automation goes on from there. Where the default is not known, one flow has to give a value on every way.
   */
  isWorkedOut(): boolean {
    const { moves } = this.#life;
    if (moves.some(({ deed, to }) => canCreate(deed) && to !== UNKNOWN && to !== NO_STATE)) return false;
    const later = moves.filter(({ deed }) => !isBirth(deed));
    const isOfSave = (one: Move): boolean => {
      const { act, piece } = one.deed;
      return one.from === null && act.record === 'record' && piece.listener !== null && isOnUpdate(one);
    };
    if (!this.#isBorn || later.length === 0 || !later.every(isOfSave)) return false;
    const again = new Set(later.map(({ to }) => to));
    if (this.first.size > 0) return [...this.first].every((one) => again.has(one));
    return later.some(({ deed: { act } }) => isOtherwise(act.when));
  }

  /** The moves that leave a state for another one. */
  leaving(state: string): readonly Move[] {
    let moves = this.#left.get(state);
    if (moves === undefined)
      this.#left.set(state, (moves = this.#life.moves.filter((one) => this.#leaves(one, state))));
    return moves;
  }

  #leaves(move: Move, state: string): boolean {
    const { to, from } = move;
    if (to === state || isBirth(move.deed)) return false;
    if (from !== null) return from.includes(state);
    if (to === NO_STATE) return false;
    // A record has to be somewhere before it is moved, and where nothing says where, that is where it started.
    if (this.#begins.has(state) && this.isStep(move) && (to === UNKNOWN || !this.first.has(to))) return true;
    return this.#setsOff(state, move);
  }

  /**
   * Whether what sets the state also sets the move off, each time: the act that writes it writes another field as well,
   * which the automation with the move asks for. One that only may set it off leaves the record in the state otherwise.
   */
  #setsOff(state: string, { deed: { act, piece } }: Move): boolean {
    const { listener } = piece;
    // No condition of Apex is read, so nothing says that its code sets a value after this one and not instead of it.
    if (listener === null || act.record !== 'record' || act.shared > 0) return false;
    return this.#life.moves.some(({ deed, to }) => {
      if (to !== state || deed.piece === piece) return false;
      const effect = this.#walker.withValue(deed.act, deed.effect, canonical(this.#life.field.name), state);
      const link = linkOf(effect, { ...listener, condition: act.when }, this.#objects);
      return link?.tier === 'confirmed';
    });
  }

  /**
   * Where the lifecycle ends: the states a move leads to and none leaves, and those that only people bring a record to.
   * A move that does not say what it leaves may leave any of them, so an end beside one is not sure.
   */
  endings(): Ending[] {
    const { moves } = this.#life;
    const into = Map.groupBy(
      moves.filter(({ to }) => to !== NO_STATE),
      ({ to }) => to,
    );
    const states = [...into.keys()].flatMap((one) => one ?? []);
    const entered = new Set(states);
    const ofPeople = this.#endsOfPeople(entered);
    // What only a user does leaves where a record starts. It takes no end from the automation, since a path does not
    // say that the state before the next one is left: a request that was turned down stands beside one that was not.
    const isLeftByUser = this.userMoves.length > 0 || this.#broughtByUser(entered).length > 0 || ofPeople.length > 0;
    const isEnd = (state: string): boolean =>
      this.leaving(state).length === 0 && !(isLeftByUser && this.first.has(state));
    const placeOf = (state: string): number => this.order.indexOf(state);
    let ends = states.filter(isEnd);
    if (ends.length === 0 && ofPeople.length === 0 && !into.has(UNKNOWN)) {
      // The states go round. The last one is that from which every move leads back to one nearer to the start.
      ends = states.filter(
        (state) =>
          !this.first.has(state) &&
          this.leaving(state).every(({ to }) => to !== UNKNOWN && placeOf(to) < placeOf(state)),
      );
    }
    const isSure = (state: string): boolean => !this.#mayLeave(state);
    const closed = this.#closed();
    // Where the picklist says which states close a record and one of those is an end, a state that it does not call
    // closed and that something may leave is none.
    const isClosing = ends.some((one) => closed.has(one));
    return [
      ...ends
        .filter((one) => !isClosing || closed.has(one) || isSure(one))
        .sort((one, other) => placeOf(one) - placeOf(other))
        .map((state): Ending => ({ state, moves: into.get(state) ?? [], named: null, isSure: isSure(state) })),
      ...ofPeople.map(([state, named]): Ending => ({ state, moves: [], named, isSure: isSure(state) })),
      ...(into.has(UNKNOWN) ? [{ state: null, moves: into.get(UNKNOWN) ?? [], named: null, isSure: true }] : []),
    ];
  }

  /** Whether a move that does not say what it leaves may lead on from a state. */
  #mayLeave(state: string): boolean {
    return this.#life.moves.some((one) => one.from === null && one.to !== state && this.isStep(one));
  }

  /** The states that the picklist calls closed, as a standard value set does. */
  #closed(): ReadonlySet<string> {
    const { field, values } = this.#life;
    return new Set((field.values ?? []).flatMap(({ closed, name }) => (closed && values.includes(name) ? [name] : [])));
  }

  /**
   * The ends that no automation sets, each with where the source names it: the states that the picklist calls closed.
   * Where it calls none so, those that automation waits for, unless a move may lead on from there, and the last state of
   * a path that is the last of the picklist too. A path names only the states it has something to say of, so without the
   * picklist its last one is none.
   */
  #endsOfPeople(entered: ReadonlySet<string>): (readonly [state: string, named: readonly Place[]])[] {
    const { field, values, path, asked } = this.#life;
    const isLeft = (state: string): boolean =>
      entered.has(state) || this.first.has(state) || this.leaving(state).length > 0;
    const closed = this.#closed();
    const last = this.userMoves.at(-1)?.to;
    const isLast = last !== undefined && listsValues(field) && values.at(-1) === last;
    const waited = [...asked.keys()].filter((one) => !this.#mayLeave(one));
    const ends = closed.size > 0 ? [...closed] : [...new Set([...waited, ...(isLast ? [last] : [])])];
    const placesOf = (state: string): readonly Place[] => {
      const places = asked.get(state) ?? [];
      if (path !== null) return [placeOnPath({ to: state, path }), ...places];
      return places.length > 0 || field.place === null ? places : [field.place];
    };
    return ends
      .filter((one) => !isLeft(one))
      .sort((one, other) => this.order.indexOf(one) - this.order.indexOf(other))
      .map((one) => [one, placesOf(one)] as const);
  }

  /** The states that a record can go on from in more than one way, each with its moves out. */
  forks(): { readonly state: string; readonly moves: readonly Move[] }[] {
    return this.order.flatMap((state) => {
      const seen = new Set<string>();
      const moves = this.leaving(state).filter(({ deed, to }) => {
        const name = JSON.stringify([nameOfAct(deed.act), to]);
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
      });
      return new Set(moves.map(({ to }) => to)).size < 2 ? [] : [{ state, moves }];
    });
  }

  /**
   * The place of a move among the others for a reader: by the state it leads to. One that leads back stands behind the
   * moves into the state it leaves.
   */
  placeOf({ to, from }: Pick<Move, 'to' | 'from'>): number {
    const placeIn = (state: string): number => this.order.indexOf(state);
    const place = to === null ? -1 : placeIn(to);
    if (place === -1) return this.order.length;
    const left = (from ?? []).map(placeIn).filter((one) => one !== -1);
    return left.length > 0 && left.every((one) => one > place) ? Math.min(...left) + 0.5 : place;
  }
}
