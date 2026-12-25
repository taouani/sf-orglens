/**
 * The states of one lifecycle and what they say of it: where a record starts, which moves leave a state, in which order
 * a reader follows them, and where the lifecycle ends.
 */
import { canonical, linkOf } from '../facts/links.ts';
import type { FieldFacts, Objects, PathFacts } from '../facts/objects.ts';
import type { Walker } from '../finder/chain.ts';
import { defaultsOf, NO_STATE, UNKNOWN, type Move } from './moves.ts';
import { isBirth, nameOfAct } from './origins.ts';

/** A move that only a user makes, along a path: into a state that no automation sets. */
export interface UserMove {
  readonly to: string;
  readonly path: PathFacts;
}

export interface Ending {
  /** `null` where the source does not write the value out. */
  readonly state: string | null;
  /** The moves into it. None where only a user moves a record there. */
  readonly moves: readonly Move[];
  readonly byUser: UserMove | null;
}

/** Whether a move can be of a record that is there already, for all that sets it off. */
const isOnUpdate = ({ deed: { piece } }: Move): boolean => piece.listener?.events.includes('update') !== false;

export class States {
  readonly #field: FieldFacts;
  readonly #moves: readonly Move[];
  readonly #walker: Walker;
  readonly #objects: Objects;
  /** The states a record can have as a new one: by its default, or because what creates it sets them. */
  readonly first: ReadonlySet<string>;
  /** The states among them that are a start: no update leads to them whatever the record held. */
  readonly #begins: ReadonlySet<string>;
  /** Whether a default or what creates the record says the first state, and not only what a save of it sets off. */
  readonly #isBorn: boolean;
  readonly userMoves: readonly UserMove[];
  /** The states in the order in which a record comes to them. */
  readonly order: readonly string[];
  readonly #left = new Map<string, readonly Move[]>();

  /** `values`: the states of the picklist, in its order. `path`: the one that shows the field, where one does. */
  constructor(
    field: FieldFacts,
    values: readonly string[],
    moves: readonly Move[],
    path: PathFacts | null,
    walker: Walker,
    objects: Objects,
  ) {
    this.#field = field;
    this.#moves = moves;
    this.#walker = walker;
    this.#objects = objects;
    const targets = (which: (move: Move) => boolean): string[] =>
      moves.filter(which).flatMap(({ to }) => (to === UNKNOWN || to === NO_STATE ? [] : [to]));
    const born = new Set([
      ...defaultsOf(field).filter((one) => values.length === 0 || values.includes(one)),
      ...targets(({ deed }) => isBirth(deed)),
    ]);
    this.#isBorn = born.size > 0;
    const first = this.#isBorn ? born : new Set(targets(({ atBirth }) => atBirth));

    const entered = new Set(targets(() => true));
    const shown = path === null ? [] : values.length > 0 ? values : path.steps.map(({ value }) => value);
    // A path shows the states in their order. Where nothing says the first one, it is the one the path begins with.
    if (first.size === 0 && shown[0] !== undefined && !entered.has(shown[0])) first.add(shown[0]);
    this.first = first;
    this.userMoves =
      path === null ? [] : shown.filter((one) => !entered.has(one) && !first.has(one)).map((to) => ({ to, path }));
    const again = new Set(targets((one) => !isBirth(one.deed) && one.from === null && isOnUpdate(one)));
    const begins = new Set([...first].filter((one) => !again.has(one)));
    this.#begins = begins.size > 0 ? begins : first;
    this.order = this.#inOrder([...new Set([...values, ...first, ...entered])], entered);
  }

  /** The states that a condition asks for and that nothing here sets, so that a user has to bring the record there. */
  #broughtByUser(entered: ReadonlySet<string>): string[] {
    const asked = this.#moves.flatMap(({ from }) => from ?? []);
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
    if (atBirth) return this.#isBorn && to !== UNKNOWN && !this.first.has(to);
    if (from !== null) return from.some((one) => one !== to);
    return !(this.first.size === 1 && to !== UNKNOWN && this.first.has(to));
  }

  /**
   * Whether each save of a record works its value out anew: a save of the record sets off every move, none asks what the
   * value was before, and whatever a new record has can come back. Such a value says how a record is classed at the
   * moment, as a priority does, and not how far it has come.
   */
  isWorkedOut(): boolean {
    const moves = this.#moves.filter(({ deed }) => !isBirth(deed));
    const isOfSave = (one: Move): boolean => {
      const { act, piece } = one.deed;
      return one.from === null && act.record === 'record' && piece.listener !== null && isOnUpdate(one);
    };
    const again = new Set(moves.map(({ to }) => to));
    return this.#isBorn && moves.every(isOfSave) && [...this.first].every((one) => again.has(one));
  }

  /** The moves that leave a state for another one. */
  leaving(state: string): readonly Move[] {
    let moves = this.#left.get(state);
    if (moves === undefined) this.#left.set(state, (moves = this.#moves.filter((one) => this.#leaves(one, state))));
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
    return this.#moves.some(({ deed, to }) => {
      if (to !== state || deed.piece === piece) return false;
      const effect = this.#walker.withValue(deed.act, deed.effect, canonical(this.#field.name), state);
      const link = linkOf(effect, { ...listener, condition: act.when }, this.#objects);
      return link?.tier === 'confirmed';
    });
  }

  /** Where the lifecycle ends: the states a move leads to and none leaves. */
  endings(): Ending[] {
    const into = Map.groupBy(
      this.#moves.filter(({ to }) => to !== NO_STATE),
      ({ to }) => to,
    );
    const states = [...into.keys()].flatMap((one) => one ?? []);
    const entered = new Set(states);
    // What only a user does leaves where a record starts. It takes no end from the automation, since a path does not
    // say that the state before the next one is left: a request that was turned down stands beside one that was not.
    const isLeftByUser = this.userMoves.length > 0 || this.#broughtByUser(entered).length > 0;
    const isEnd = (state: string): boolean =>
      this.leaving(state).length === 0 && !(isLeftByUser && this.first.has(state));
    const placeOf = (state: string): number => this.order.indexOf(state);
    const ofUser = this.#endsOfUser();
    let ends = states.filter(isEnd);
    if (ends.length === 0 && ofUser.length === 0 && !into.has(UNKNOWN)) {
      // The states go round. The last one is that from which every move leads back to one nearer to the start.
      ends = states.filter(
        (state) =>
          !this.first.has(state) &&
          this.leaving(state).every(({ to }) => to !== UNKNOWN && placeOf(to) < placeOf(state)),
      );
    }
    return [
      ...ends
        .sort((one, other) => placeOf(one) - placeOf(other))
        .map((state): Ending => ({ state, moves: into.get(state) ?? [], byUser: null })),
      ...ofUser.map((byUser): Ending => ({ state: byUser.to, moves: [], byUser })),
      ...(into.has(UNKNOWN) ? [{ state: null, moves: into.get(UNKNOWN) ?? [], byUser: null }] : []),
    ];
  }

  /** Of the states on a path that only a user sets: those the picklist calls closed, or else the last of the path. */
  #endsOfUser(): UserMove[] {
    const closed = new Set((this.#field.values ?? []).flatMap((one) => (one.closed ? [one.name] : [])));
    if (closed.size > 0) return this.userMoves.filter(({ to }) => closed.has(to));
    const last = this.userMoves.at(-1);
    const values = (this.#field.values ?? []).filter(({ name }) => this.order.includes(name));
    return last === undefined || (values.length > 0 && values.at(-1)?.name !== last.to) ? [] : [last];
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
