/**
 * The walk along a chain: from what a start does to the automation that each change of a record sets off, and on from
 * there, until nothing new is set off or six links are behind it.
 *
 * What it gives keeps every link with both of its ends, so the same chain can be read from its end back to its start.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { testedPaths, type Condition, type Known } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import {
  canonical,
  isByTheWay,
  leftBy,
  linkByHand,
  linkOf,
  linkOfUser,
  linksOfSubmit,
  type Link,
} from '../facts/links.ts';
import { fieldOf, weakest, type Effect, type Listener } from '../facts/model.ts';
import { literal } from '../facts/values.ts';
import type { ListedProcess } from '../report.ts';
import { does, type Act, type Piece, type Pieces } from './acts.ts';

/** The most links that a chain follows one after another. */
const MOST_LINKS = 6;

/** The most values of a field that are kept of a record that several ways lead to. One of many rules nothing out. */
const FEW_VALUES = 4;

type LinkKind = NonNullable<ListedProcess['links']>[number]['kind'];

/** An act that belongs to a chain. */
export interface Taken {
  readonly act: Act;
  readonly piece: Piece;
  /** How many links lead to it. */
  readonly depth: number;
  /** The weakest tier on the way to it. */
  readonly tier: ConfidenceTier;
  /**
   * Whether the chain comes by it without bringing it about (`isByTheWay`). It is a step that may happen, and nothing is
   * followed from it.
   */
  readonly aside: boolean;
}

/** A piece that a chain comes to, with the acts it can come to there. */
interface Visit {
  readonly piece: Piece;
  readonly depth: number;
  readonly acts: ReadonlyMap<string, Taken>;
}

/** What led from an act to a piece. */
interface ChainLink {
  readonly from: Act;
  readonly to: ComponentKey;
  readonly kind: LinkKind;
  readonly tier: ConfidenceTier;
  readonly aside: boolean;
}

/** A link while the walk is going on, with the acts that the chain comes to by the way through it. */
interface OpenLink extends ChainLink {
  readonly asides: readonly Act[];
}
const nameOfLink = ({ from, to, kind }: ChainLink): string => `${from.piece} ${from.id} ${kind} ${to}`;

export interface Chain {
  readonly starts: readonly Piece[];
  /** The pieces in the order in which the chain comes to them. Two that it comes to at once stand by their keys. */
  readonly visits: readonly Visit[];
  readonly links: readonly ChainLink[];
}

/** What a record holds in fields that no automation changes once it is there, by their `canonical` paths. */
type Carried = ReadonlyMap<string, Known>;
const NOTHING_KNOWN: Carried = new Map();

/** An act that something leads to. A decision on the way to it that nobody can decide makes it `probable`. */
interface Reached {
  readonly act: Act;
  readonly tier: ConfidenceTier;
  readonly aside: boolean;
}

/** A link from an act with every act behind it that it can lead to. */
interface Way {
  readonly piece: Piece;
  readonly kind: LinkKind;
  /** The tier of the link itself, by the entry condition of the piece. */
  readonly tier: ConfidenceTier;
  readonly acts: readonly Reached[];
  readonly carried: Carried;
}
/** The same with the link it gives a chain, which is made once for all the chains that go this way. */
interface NamedWay extends Way {
  readonly link: OpenLink;
  readonly name: string;
}

interface OpenVisit {
  readonly piece: Piece;
  readonly depth: number;
  readonly acts: Map<string, Taken>;
  carried: Carried;
}

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);

/** What both know. A field that one of them does not know is not known. */
function eitherOf(one: Carried, other: Carried): Carried {
  return new Map(
    [...one].flatMap(([path, values]) => {
      const more = other.get(path);
      return more === undefined ? [] : [[path, [...new Set([...values, ...more])]] as const];
    }),
  );
}

/** Whether what comes under one condition has come wherever the other one holds, as the parts they are made of say. */
function isWithin(one: Condition, other: Condition): boolean {
  const partsOf = (condition: Condition): string[] =>
    condition.is === 'all' ? condition.of.flatMap(partsOf) : [JSON.stringify(condition)];
  const parts = new Set(partsOf(other));
  return partsOf(one).every((part) => parts.has(part));
}

/** Tells two states of one record apart of which the later one knows less. */
const sizeOf = (carried: Carried): string =>
  `${String(carried.size)}:${String([...carried.values()].reduce((sum, one) => sum + one.length, 0))}`;

export class Walker {
  readonly #facts: ProjectFacts;
  readonly #pieces: Pieces;
  readonly #listeners = new Map<ComponentKey, { readonly listener: Listener; readonly piece: Piece }[]>();
  readonly #approvals = new Map<ComponentKey, Piece[]>();
  /** The fields that some act on the object asks for and nothing changes later, so that they are worth to be carried. */
  readonly #carries = new Map<ComponentKey, readonly string[]>();
  /** The paths of the state fields of an object. */
  readonly #states = new Map<ComponentKey, string[]>();
  readonly #ways = new Map<Act, Map<string, readonly NamedWay[]>>();
  readonly #setsOff = new WeakMap<Effect, Map<Act, boolean>>();
  readonly #setsOffLater = new WeakMap<Effect, Map<Act, boolean>>();
  readonly #valued = new WeakMap<Act, Map<string, Effect>>();
  readonly #tested = new WeakMap<Condition, readonly string[]>();
  /** Whether an effect still sets off an act by the way, by what the chain has set before. */
  readonly #answers = new WeakMap<Act, Map<string, boolean>>();
  readonly #orders = new Map<ComponentKey, number | null>();
  readonly #chains = new Map<string, Chain>();
  readonly #numbers = new WeakMap<Piece, number>();
  #counted = 0;

  constructor(facts: ProjectFacts, pieces: Pieces) {
    this.#facts = facts;
    this.#pieces = pieces;
    for (const listener of [...facts.listeners].sort((one, other) => byText(one.component, other.component))) {
      const piece = pieces.of(listener.component);
      if (piece === null) continue;
      this.#listeners.set(listener.object, [...(this.#listeners.get(listener.object) ?? []), { listener, piece }]);
    }
    for (const { key, object } of [...facts.approvals.values()].sort((one, other) => byText(one.key, other.key))) {
      const piece = pieces.of(key);
      if (piece !== null) this.#approvals.set(object, [...(this.#approvals.get(object) ?? []), piece]);
    }
    for (const { field } of facts.stateFields.values()) {
      this.#states.set(field.object, [...(this.#states.get(field.object) ?? []), canonical(field.name)]);
    }
  }

  /**
   * The chain that starts with everything some pieces do. It is walked once: the groups are put together again each time
   * an approval process turns out to be a start, and most of them stay as they were. `atMost` is how sure it is that
   * the pieces are starts.
   */
  from(starts: readonly Piece[], atMost: ConfidenceTier = 'confirmed'): Chain {
    const numbers = starts
      .map((piece) => {
        // Two pieces can have one key, as those of a class that is both open to a caller and scheduled.
        const number = this.#numbers.get(piece) ?? this.#counted++;
        this.#numbers.set(piece, number);
        return number;
      })
      .join();
    const name = `${numbers} ${atMost}`;
    let chain = this.#chains.get(name);
    if (chain === undefined) this.#chains.set(name, (chain = this.#chainFrom(starts, atMost)));
    return chain;
  }

  /**
   * A record that the chain submits for approval is submitted by nobody else, so a step of a user into the same approval
   * process is left out where the chain gets there without it.
   */
  #chainFrom(starts: readonly Piece[], atMost: ConfidenceTier): Chain {
    const submitted = (chain: Chain, among: (key: ComponentKey) => boolean): ReadonlySet<ComponentKey> =>
      new Set(chain.links.flatMap(({ kind, to }) => (kind === 'flow-to-approval-process' && among(to) ? [to] : [])));
    let chain = this.#walk(starts, atMost, new Set());
    const { links } = chain;
    const isTwice = (key: ComponentKey): boolean =>
      links.some(({ kind, to }) => kind === 'step-left-to-a-user' && to === key);
    for (let without = submitted(chain, isTwice); without.size > 0;) {
      chain = this.#walk(starts, atMost, without);
      const left = submitted(chain, (key) => without.has(key));
      if (left.size === without.size) break;
      // The chain submits it only behind the step of the user, so that step stays.
      without = left;
      if (left.size === 0) chain = this.#walk(starts, atMost, left);
    }
    return chain;
  }

  /** `without`: the approval processes that no user puts a record into. */
  #walk(starts: readonly Piece[], atMost: ConfidenceTier, without: ReadonlySet<ComponentKey>): Chain {
    const visits = new Map<ComponentKey, OpenVisit>();
    const links = new Map<string, OpenLink>();
    let next = new Map<Act, OpenVisit>();
    const take = (visit: OpenVisit, act: Act, depth: number, tier: ConfidenceTier, aside: boolean): void => {
      visit.acts.set(act.id, { act, piece: visit.piece, depth, tier, aside });
      if (!aside) next.set(act, visit);
    };
    for (const piece of starts) {
      const visit: OpenVisit = { piece, depth: 0, acts: new Map(), carried: NOTHING_KNOWN };
      visits.set(piece.key, visit);
      for (const act of piece.acts) take(visit, act, 0, weakest(act.tier, atMost), false);
    }
    for (let depth = 1; depth <= MOST_LINKS && next.size > 0; depth++) {
      // A round goes on from what the round before reached, so that no order among the acts of one round matters.
      const round = [...next].map(([act, visit]) => ({ act, visit, carried: visit.carried }));
      next = new Map();
      const reached = round.flatMap(({ act, visit, carried }) => {
        const tier = visit.acts.get(act.id)?.tier ?? 'possible';
        return this.#waysFrom(act, carried).flatMap((way) =>
          way.kind === 'step-left-to-a-user' && without.has(way.piece.key) ? [] : [{ way, act, tier }],
        );
      });
      for (const { way } of reached) links.set(way.name, way.link);
      for (const { way, tier: before } of reached) {
        let visit = visits.get(way.piece.key);
        const isNew = visit === undefined;
        if (visit === undefined) {
          visit = { piece: way.piece, depth, acts: new Map(), carried: way.carried };
          visits.set(way.piece.key, visit);
        }
        for (const { act, tier: own, aside } of way.acts) {
          const tier = weakest(before, own, act.tier);
          const known = visit.acts.get(act.id);
          // Of several ways of one length the surest counts, and one that brings it about before one by the way.
          const isBetter =
            known === undefined ||
            (known.aside && !aside) ||
            (known.depth === depth && known.aside === aside && weakest(known.tier, tier) !== tier);
          if (isBetter) take(visit, act, depth, tier, aside);
        }
        if (isNew || visit.carried.size === 0) continue;
        const carried = eitherOf(visit.carried, way.carried);
        if (sizeOf(carried) === sizeOf(visit.carried)) continue;
        // Less is known of the record than when the piece was first reached, so more can follow from it.
        visit.carried = carried;
        for (const taken of visit.acts.values()) if (!taken.aside) next.set(taken.act, visit);
      }
    }
    this.#dropRuledOut(starts, visits, links);
    /** How many links lead to what the chain brings about there. It can have come by the piece before that. */
    const depthOf = ({ depth, acts }: OpenVisit): number => {
      const own = [...acts.values()].filter(({ aside }) => !aside).map((one) => one.depth);
      return own.length === 0 ? depth : Math.min(...own);
    };
    const kept = [...visits.values()]
      .map((visit) => ({ ...visit, depth: depthOf(visit) }))
      .sort((one, other) => one.depth - other.depth || byText(one.piece.key, other.piece.key))
      .flatMap(({ piece, depth, acts }): Visit[] => {
        const doing = [...acts.values()].filter(({ act }) => does(act));
        if (depth > 0 && doing.length === 0) return [];
        const onlyAside = depth > 0 && doing.every(({ aside }) => aside);
        // The acts stand in the order of the piece, and not in the one they were reached in.
        const inOrder = piece.acts.flatMap((act) => {
          const taken = acts.get(act.id);
          return taken === undefined || (onlyAside && !does(act)) ? [] : [[act.id, taken] as const];
        });
        return [{ piece, depth, acts: new Map(inOrder) }];
      });
    const there = new Set(kept.map(({ piece }) => piece.key));
    return {
      starts,
      visits: kept,
      links: [...links]
        .sort(([one], [other]) => byText(one, other))
        .flatMap(([, link]) => (there.has(link.to) && there.has(link.from.piece) ? [link] : [])),
    };
  }

  /**
   * Drops what a chain comes to by the way where the chain itself has set a field that is asked for to something else. A
   * flow that writes a note says nothing of the status, but the start that has just cancelled the record does: the alert
   * for booked ones is not sent. Nothing is followed from what is by the way, so it can be dropped after the walk.
   */
  #dropRuledOut(starts: readonly Piece[], visits: Map<ComponentKey, OpenVisit>, links: Map<string, OpenLink>): void {
    const asides = new Map(
      [...visits.values()].flatMap(({ piece, acts }) => {
        const own = [...acts.values()].filter(({ aside }) => aside);
        return own.length === 0 ? [] : [[piece.key, own.map(({ act }) => act)] as const];
      }),
    );
    if (asides.size === 0) return;
    const { objects, approvals } = this.#facts;
    const asked = new Set(
      [...asides].flatMap(([key, acts]) => {
        const approval = approvals.get(key);
        return (approval === undefined ? acts.map(({ when }) => when) : [approval.entry]).flatMap((when) =>
          this.#testedBy(when),
        );
      }),
    );
    /** What the record that set a piece off holds by then, for each piece that something was followed to. */
    const states = new Map<ComponentKey, Carried>(starts.map(({ key }) => [key, NOTHING_KNOWN]));
    /** The effect of an act with what the chain has set in its record before. */
    const effectOf = (act: Act, effect: Effect): Effect => {
      const known = new Map([
        ...(act.record === 'record' && !act.later ? (states.get(act.piece) ?? NOTHING_KNOWN) : []),
        ...[...effect.before].map(([path, values]) => [canonical(path), values] as const),
      ]);
      this.#overlay(known, act, effect, visits.get(act.piece)?.piece.acts ?? [], asked);
      return { ...effect, before: known };
    };
    const ways = new Map<Act, OpenLink[]>();
    for (const link of links.values()) {
      const all = ways.get(link.from);
      if (all === undefined) ways.set(link.from, [link]);
      else all.push(link);
    }
    const open = new Set(states.keys());
    // A set goes on through what is added to it while it is read, also through what was taken from it before.
    for (const key of open) {
      open.delete(key);
      const state = states.get(key) ?? NOTHING_KNOWN;
      for (const act of visits.get(key)?.piece.acts ?? []) {
        const all = (ways.get(act) ?? []).filter(({ aside }) => !aside);
        if (all.length === 0) continue;
        const left: Carried =
          act.effect !== null
            ? leftBy(effectOf(act, act.effect), asked, objects)
            : act.submit !== null && act.record === 'record' && !act.later
              ? state
              : NOTHING_KNOWN;
        // A user who goes on with the record fills in what is empty.
        const byUser = new Map([...left].filter(([, values]) => !values.includes(null)));
        for (const { to, kind } of all) {
          const more = kind === 'step-left-to-a-user' ? byUser : left;
          const before = states.get(to);
          const next = new Map(
            [...(before === undefined ? more : eitherOf(before, more))].filter(
              ([, { length }]) => length <= FEW_VALUES,
            ),
          );
          if (before !== undefined && sizeOf(next) === sizeOf(before)) continue;
          states.set(to, next);
          open.add(to);
        }
      }
    }
    const still = new Map<ComponentKey, Set<Act>>();
    for (const [act, all] of ways) {
      if (act.effect === null || !all.some((link) => link.asides.length > 0)) continue;
      const effect = effectOf(act, act.effect);
      const said = new Set([...act.effect.before.keys()].map(canonical));
      const isNews = (path: string): boolean => effect.before.has(path) && !said.has(path);
      const answers = this.#answers.get(act) ?? new Map<string, boolean>();
      this.#answers.set(act, answers);
      const order = this.#orderOf(effect);
      for (const link of all) {
        const piece = visits.get(link.to)?.piece;
        if (piece === undefined) continue;
        const { listener } = piece;
        const entry = approvals.get(piece.key)?.entry;
        const left = link.asides.filter((one) => {
          const news = this.#testedBy(listener === null ? (entry ?? one.when) : one.when).filter(isNews);
          if (news.length === 0) return true;
          // Many chains leave a record with the same values.
          const name = JSON.stringify([one.piece, one.id, ...news.map((path) => effect.before.get(path) ?? null)]);
          let holds = answers.get(name);
          if (holds === undefined) {
            holds =
              listener === null
                ? this.#ofUser(effect, piece) !== null
                : linkOf(effect, { ...listener, condition: one.when }, objects, order) !== null;
            answers.set(name, holds);
          }
          return holds;
        });
        const kept = still.get(link.to) ?? new Set<Act>();
        still.set(link.to, kept);
        for (const one of left) kept.add(one);
        if (link.aside && left.length === 0) links.delete(nameOfLink(link));
      }
    }
    for (const [key, acts] of asides)
      for (const act of acts) if (still.get(key)?.has(act) !== true) visits.get(key)?.acts.delete(act.id);
  }

  /** The fields that a condition asks for, by their `canonical` paths. */
  #testedBy(condition: Condition): readonly string[] {
    let paths = this.#tested.get(condition);
    if (paths === undefined) this.#tested.set(condition, (paths = testedPaths(condition).map(canonical)));
    return paths;
  }

  /** Puts over what is known of a record what the piece of an act writes to it before that act, at the paths asked for. */
  #overlay(
    known: Map<string, Known>,
    act: Act,
    effect: Effect,
    acts: readonly Act[],
    asked: ReadonlySet<string>,
  ): void {
    // The acts of Apex stand in no order, so each of the others can come before.
    const isInOrder = act.shared === 0;
    for (const one of acts) {
      if (one === act) {
        if (isInOrder) return;
        continue;
      }
      const other = one.effect;
      if (other?.object == null || other.object !== effect.object || (one.later && !act.later)) continue;
      const isSame = one.record !== null && one.record === act.record;
      const paths = other.fields.map(({ path }) => canonical(path)).filter((path) => asked.has(path));
      if (paths.length === 0) continue;
      const left = leftBy({ ...other, before: known }, paths, this.#facts.objects);
      const isSure = isSame && isInOrder && effect.by === 'flow' && other.by === 'flow' && isWithin(one.when, act.when);
      for (const path of paths) {
        const values = left.get(path);
        const before = known.get(path);
        if (values !== undefined && isSure) known.set(path, values);
        else if (values !== undefined && before !== undefined) known.set(path, [...new Set([...before, ...values])]);
        else known.delete(path);
      }
    }
  }

  /** Whether an effect sets off an act of a piece by itself. The answer for an effect of the facts is kept. */
  setsOffAtOnce(effect: Effect, act: Act, { listener }: Piece): boolean {
    // Most acts of a long chain are about other objects, and nothing has to be kept of them.
    if (listener?.object !== effect.object) return false;
    let known = this.#setsOff.get(effect);
    if (known === undefined) this.#setsOff.set(effect, (known = new Map<Act, boolean>()));
    let answer = known.get(act);
    if (answer === undefined) {
      const { objects } = this.#facts;
      const link = linkOf(effect, { ...listener, condition: act.when }, objects, this.#orderOf(effect));
      answer = link !== null && !isByTheWay(effect, act.when, objects);
      known.set(act, answer);
    }
    return answer;
  }

  /** The same, or once a user has gone on with the record. */
  setsOff(effect: Effect, act: Act, piece: Piece): boolean {
    if (this.setsOffAtOnce(effect, act, piece)) return true;
    const { listener } = piece;
    if (effect.object !== listener?.object || !listener.events.includes('update')) return false;
    let known = this.#setsOffLater.get(effect);
    if (known === undefined) this.#setsOffLater.set(effect, (known = new Map<Act, boolean>()));
    let answer = known.get(act);
    if (answer === undefined) {
      const { objects } = this.#facts;
      const left = leftBy(effect, testedPaths(act.when), objects);
      answer = linkByHand(listener.object, left, act.when, objects) !== null;
      known.set(act, answer);
    }
    return answer;
  }

  /**
   * The effect of an act where it sets the field at a path to this one value. Each is made once, so that what it sets
   * off is worked out once for all processes the act is in.
   */
  withValue(act: Act, effect: Effect, path: string, value: string): Effect {
    const known = this.#valued.get(act) ?? new Map<string, Effect>();
    this.#valued.set(act, known);
    const name = JSON.stringify([path, value]);
    let one = known.get(name);
    if (one === undefined) {
      const fields = effect.fields.map((write) =>
        canonical(write.path) === path ? { ...write, values: [literal(value)], always: true } : write,
      );
      known.set(name, (one = { ...effect, fields }));
    }
    return one;
  }

  #orderOf({ from }: Effect): number | null {
    let order = this.#orders.get(from);
    if (order === undefined) {
      order = this.#facts.flows.get(from.split('#')[0] as ComponentKey)?.listener?.order ?? null;
      this.#orders.set(from, order);
    }
    return order;
  }

  #waysFrom(act: Act, carried: Carried): readonly NamedWay[] {
    if (act.effect === null && act.submit === null && act.runs.length === 0) return [];
    // Only an act on the record that set the piece off knows it as the chain left it.
    const known = act.record === 'record' ? carried : NOTHING_KNOWN;
    const name = JSON.stringify([...known]);
    const of = this.#ways.get(act) ?? new Map<string, readonly NamedWay[]>();
    this.#ways.set(act, of);
    let ways = of.get(name);
    if (ways === undefined) {
      const withKnown = <T extends { readonly before: ReadonlyMap<string, Known> }>(one: T): T => ({
        ...one,
        before: new Map([...known, ...one.before]),
      });
      ways = [
        ...(act.effect === null ? [] : this.#fromEffect(act, withKnown(act.effect))),
        ...(act.submit === null ? [] : this.#fromSubmit(withKnown(act.submit), act.shared > 0)),
        ...this.#fromCall(act),
      ].map((way): NamedWay => {
        const { piece, kind, tier, acts } = way;
        const asides = acts.flatMap((one) => (one.aside ? [one.act] : []));
        const link = { from: act, to: piece.key, kind, tier, aside: asides.length === acts.length, asides };
        return { ...way, link, name: nameOfLink(link) };
      });
      of.set(name, ways);
    }
    return ways;
  }

  #fromEffect(act: Act, effect: Effect): Way[] {
    const { object } = effect;
    if (object === null) return [];
    const { objects } = this.#facts;
    const order = this.#orderOf(effect);
    const ways: Way[] = [];
    const carried = leftBy(effect, this.#carriesOf(object), objects);
    /** What stays as it is when a user goes on with the record: he fills in what is empty. */
    const byUser = new Map([...carried].filter(([, values]) => !values.includes(null)));
    const states = leftBy(effect, this.#states.get(object) ?? [], objects);
    const held = [...states].flatMap(([path, values]) => (values.some((one) => one !== null) ? [path] : []));

    for (const { listener, piece } of this.#listeners.get(object) ?? []) {
      const acts = piece.acts.flatMap((one): Reached[] => {
        const link = linkOf(effect, { ...listener, condition: one.when }, objects, order);
        return link === null ? [] : [{ act: one, tier: link.tier, aside: isByTheWay(effect, one.when, objects) }];
      });
      const isApex = effect.by === 'apex' || listener.by === 'trigger';
      const kind =
        effect.by === 'apex'
          ? 'apex-to-record'
          : effect.by === 'flow' && listener.by !== 'workflow-rule' && listener.by !== 'trigger'
            ? 'flow-to-flow'
            : 'other';
      if (acts.length > 0) {
        const { tier } = linkOf(effect, listener, objects, order) ?? { tier: 'probable' };
        // A link that brings nothing about is no sure one, whatever the entry condition says. Nor is one through Apex.
        const isSure = !isApex && acts.some(({ aside }) => !aside);
        ways.push({ piece, kind, tier: isSure ? tier : weakest(tier, 'probable'), acts, carried });
      }
      if (held.length === 0 || !listener.events.includes('update')) continue;
      const direct = new Set(acts.flatMap(({ act: one, aside }) => (aside ? [] : [one.id])));
      const byHand: Reached[] = [];
      for (const one of piece.acts) {
        if (direct.has(one.id)) continue;
        const tested = testedPaths(one.when);
        const writes = one.record === 'record' ? (one.effect?.fields ?? []).map(({ path }) => canonical(path)) : [];
        // Somebody goes on with the record only where the state that the chain left is what the next act is about.
        if (![...tested.map(canonical), ...writes].some((path) => held.includes(path))) continue;
        if (linkByHand(object, leftBy(effect, tested, objects), one.when, objects) !== null)
          byHand.push({ act: one, tier: 'probable', aside: false });
      }
      if (byHand.length > 0)
        ways.push({ piece, kind: 'step-left-to-a-user', tier: 'probable', acts: byHand, carried: byUser });
    }
    for (const piece of this.#approvals.get(object) ?? []) {
      const link = this.#ofUser(effect, piece);
      if (link === null) continue;
      const aside = isByTheWay(effect, this.#facts.approvals.get(piece.key)?.entry ?? { is: 'all', of: [] }, objects);
      ways.push({
        piece,
        kind: 'step-left-to-a-user',
        tier: link.tier,
        acts: piece.acts.map((one) => ({ act: one, tier: link.tier, aside })),
        carried: byUser,
      });
    }
    return ways;
  }

  /** The approval process that a user can put the record into once an effect is done, where the effect has a part in it. */
  #ofUser(effect: Effect, { key }: Piece): Link | null {
    const { approvals, objects } = this.#facts;
    const approval = approvals.get(key);
    if (approval === undefined || effect.object === null) return null;
    const tested = testedPaths(approval.entry);
    const names = tested.map(canonical);
    const isNew = effect.events.includes('create');
    if (!isNew && !effect.fields.some(({ path }) => names.includes(canonical(path)))) return null;
    return (
      linkOfUser(effect, approval, objects) ??
      linkByHand(approval.object, leftBy(effect, tested, objects), approval.entry, objects)
    );
  }

  /** What Apex starts by itself: a flow, with everything it does. */
  #fromCall({ runs }: Act): Way[] {
    return runs.flatMap(({ to, tier }): Way[] => {
      const piece = this.#pieces.of(to);
      if (piece === null) return [];
      const acts = piece.acts.map((one) => ({ act: one, tier, aside: false }));
      return [{ piece, kind: 'other', tier, acts, carried: NOTHING_KNOWN }];
    });
  }

  /** `inApex`: the code of Apex submits, under conditions that are not read. */
  #fromSubmit(submit: NonNullable<Act['submit']>, inApex: boolean): Way[] {
    const { approvals, objects } = this.#facts;
    const active = [...approvals.values()].filter(({ active: isActive }) => isActive);
    return linksOfSubmit(submit, active, objects).flatMap(({ to, tier: said }): Way[] => {
      const tier = inApex ? weakest(said, 'probable') : said;
      const piece = this.#pieces.of(to.key);
      if (piece === null) return [];
      // The flow has submitted the record, so nobody else does.
      const acts = piece.acts.filter(({ kind }) => kind !== 'submit');
      return [
        {
          piece,
          kind: 'flow-to-approval-process',
          tier,
          acts: acts.map((one) => ({ act: one, tier, aside: false })),
          carried: NOTHING_KNOWN,
        },
      ];
    });
  }

  #carriesOf(object: ComponentKey): readonly string[] {
    let paths = this.#carries.get(object);
    if (paths === undefined) {
      const moved = new Set(
        this.#facts.effects.flatMap((one) =>
          one.object !== object || (one.save === 'own' && one.events.every((event) => event === 'create'))
            ? []
            : one.fields.map(({ field }) => field),
        ),
      );
      const asked = (this.#listeners.get(object) ?? []).flatMap(({ piece }) =>
        piece.acts.flatMap(({ when }) => testedPaths(when)),
      );
      paths = [...new Set(asked.map(canonical))].sort().filter((path) => {
        const field = fieldOf(object, path);
        return field !== null && !moved.has(field);
      });
      this.#carries.set(object, paths);
    }
    return paths;
  }
}
