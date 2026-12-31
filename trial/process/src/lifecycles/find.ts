/**
 * Which lifecycles a project has: rules 1 and 3 of the section "The finder from lifecycles". An object, a state field
 * and a record type give one process, and what a person would not call one is left apart, with the reason.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import type { PathFacts, RecordTypeFacts } from '../facts/objects.ts';
import type { Place } from '../facts/model.ts';
import type { StateField } from '../facts/state-fields.ts';
import { does, type Piece } from '../finder/acts.ts';
import type { Walker } from '../finder/chain.ts';
import { goesWith, type Process } from '../finder/entries.ts';
import { isLog } from '../finder/words.ts';
import type { WhyLeftApart } from '../report.ts';
import { askedValues } from './asked.ts';
import {
  allowedBy,
  defaultsOf,
  isForType,
  movesOf,
  NO_STATE,
  rulesOutNew,
  stateNamed,
  UNKNOWN,
  type Move,
} from './moves.ts';
import { canCreate, isBirth, isOfPerson, nameOfAct, takenIn, wayTo, type Deed, type Origin } from './origins.ts';
import { States } from './states.ts';

export interface Lifecycle {
  /** What the finder from flows knows of a process as well: where it starts, its chain, its main record. */
  readonly process: Process;
  /** The record types that it is the lifecycle of. `null`: nothing tells the record types of the object apart. */
  readonly types: readonly RecordTypeFacts[] | null;
  /** The record types whose records go through it, also where they are not in its key. `null`: the object has none. */
  readonly ofTypes: readonly RecordTypeFacts[] | null;
  readonly states: States;
  readonly moves: readonly Move[];
  /** What creates the record, or can do so and brings it to no later state. */
  readonly births: readonly Deed[];
  /** The other state fields of the object that only ever move together with this one. */
  readonly companions: readonly { readonly field: ComponentKey; readonly moves: readonly Move[] }[];
}

export interface LeftApart {
  readonly field: StateField;
  readonly why: WhyLeftApart;
}

/** A state field with everything that moves it. */
interface Candidate {
  readonly state: StateField;
  readonly key: ComponentKey;
  readonly object: ComponentKey;
  readonly moves: readonly Move[];
  /** What can create a record of the object. */
  readonly births: readonly Deed[];
  readonly paths: readonly PathFacts[];
  /** The states that automation asks for and that no birth, default or move gives, each with where it is asked for. */
  readonly asked: ReadonlyMap<string, readonly Place[]>;
  /** Its states, for the records of every type. */
  readonly states: States;
}

/** How many triggers and called methods reach code that many starts share. */
const MANY_STARTS = 3;

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);
/** What tells one origin from another. Two of one component can differ in what starts them. */
const nameOfOrigin = ({ kind, piece }: Origin): string => `${piece.key} ${kind}`;

/** Which of two state fields says more of a record: one with a path, with more values written, that more asks for. */
export const strengthOf = (one: StateField, other: StateField): number =>
  Number(other.paths.length > 0) - Number(one.paths.length > 0) ||
  other.written.length - one.written.length ||
  other.testedBy.length - one.testedBy.length ||
  byText(one.field.key, other.field.key);

export function findLifecycles(
  facts: ProjectFacts,
  deeds: ReadonlyMap<ComponentKey, readonly Deed[]>,
  origins: readonly Origin[],
  walker: Walker,
): { readonly lifecycles: readonly Lifecycle[]; readonly leftApart: readonly LeftApart[] } {
  const { objects, stateFields } = facts;
  const leftApart: LeftApart[] = [];
  const allAsked = askedValues(facts);

  /** The states of a field, for some record types or for all. */
  const statesOf = (
    { key, paths, asked }: Pick<Candidate, 'key' | 'paths' | 'asked'>,
    moves: readonly Move[],
    types: readonly RecordTypeFacts[] | null,
    path: PathFacts | null = paths[0] ?? null,
  ): States => {
    const field = objects.field(key);
    const allowed = (types ?? []).map((one) => allowedBy(one, field));
    const values = (field.values ?? [])
      .filter(({ active, name }) => active && (allowed.length === 0 || allowed.some((one) => one?.has(name) !== false)))
      .map(({ name }) => name);
    const own = new Map([...asked].filter(([one]) => values.length === 0 || values.includes(one)));
    return new States({ field, values, moves, path, asked: own }, walker, objects);
  };

  /**
   * The states that automation waits for and that nothing gives a record. Where a record is created with a value that
   * nobody can read, such as one that a user chooses, that can be any of them. Where nothing says the first state, the
   * first of the picklist is taken for it, and a flow that asks for that one waits for nothing.
   */
  const waitedFor = (key: ComponentKey, moves: readonly Move[]): Map<string, Place[]> => {
    const field = objects.field(key);
    const found = new Map<string, Place[]>();
    if (moves.some(({ deed, to }) => canCreate(deed) && to === UNKNOWN)) return found;
    const active = (field.values ?? []).flatMap(({ active: isActive, name }) => (isActive ? [name] : []));
    const given = new Set([...defaultsOf(field), ...moves.flatMap(({ to }) => to ?? [])]);
    const isFirstKnown = defaultsOf(field).length > 0 || moves.some(({ deed, atBirth }) => atBirth || canCreate(deed));
    if (!isFirstKnown && active[0] !== undefined) given.add(active[0]);
    for (const { value, place } of allAsked.get(key) ?? []) {
      const state = stateNamed(field, value);
      if (given.has(state) || (active.length > 0 && !active.includes(state))) continue;
      const places = found.get(state) ?? [];
      if (!places.some((one) => one.path === place.path && one.line === place.line)) places.push(place);
      found.set(state, places);
    }
    // The facts keep the order in which the project was stored, and a report does not depend on it.
    for (const places of found.values())
      places.sort((one, other) => byText(one.path, other.path) || one.line - other.line);
    return new Map([...found].sort(([one], [other]) => byText(one, other)));
  };

  /**
   * Whether only programs keep the records of an object, as a log of what went wrong: nothing but Apex creates one, no
   * person moves one, and the object is a log by its name or its records come from code that many starts share, each of
   * which writes something else as well.
   */
  const isKeptByPrograms = (object: ComponentKey, births: readonly Deed[], steps: readonly Move[]): boolean => {
    const writesMore = ({ chain }: Origin): boolean =>
      takenIn(chain).some(({ act: { effect } }) => effect?.object != null && effect.object !== object);
    return (
      births.length > 0 &&
      births.every(({ act }) => act.shared > 0) &&
      !steps.some(({ deed: { act, origins: from } }) => act.shared < MANY_STARTS && from.some(isOfPerson)) &&
      (isLog(objects.nameOf(object)) ||
        births.every(({ act, origins: from }) => act.shared >= MANY_STARTS && from.every(writesMore)))
    );
  };

  const withSigns = [...stateFields.values()]
    .sort((one, other) => byText(one.field.key, other.field.key))
    .flatMap((state): Candidate[] => {
      const { key, object } = state.field;
      const ofObject = deeds.get(object) ?? [];
      const moves = movesOf(key, ofObject, facts);
      const paths = objects.paths
        .filter(({ active, field }) => active && field === key)
        .sort((one, other) => byText(one.key, other.key));
      const births = ofObject.filter(canCreate);
      const asked = waitedFor(key, moves);
      const states = statesOf({ key, paths, asked }, moves, null);
      const found = { state, key, object, moves, paths, births, asked, states };
      const apart = (why: WhyLeftApart): Candidate[] => {
        leftApart.push({ field: state, why });
        return [];
      };
      // A path says that people take records through the states, whatever else is known of the field.
      if (paths.length > 0) return [found];
      if (goesWith(object)) return apart('goes-with-a-record');
      const steps = moves.filter((one) => states.isStep(one));
      if (isKeptByPrograms(object, births, steps)) return apart('kept-by-programs');
      if (steps.length > 0 || asked.size > 0) return [found];
      return apart(moves.length === 0 ? 'no-automation' : 'kind');
    });
  /** Whether something that was read moves the field, or a path says that people do. */
  const isMoved = ({ moves, paths, states }: Candidate): boolean =>
    paths.length > 0 || moves.some((one) => states.isStep(one));

  /** Those whose value only says how a record is classed. One of them can still go with a state. */
  const classes = new Set(withSigns.filter(({ paths, states }) => paths.length === 0 && states.isWorkedOut()));
  // Where all that speaks for a field is that something waits for a value of it, and another field of the object is one
  // that is seen to move, the first one is more likely a kind or a reason that goes with the other.
  const candidates = withSigns.filter((one) => {
    const isBeside = withSigns.some((other) => other.object === one.object && isMoved(other) && !classes.has(other));
    if (isMoved(one) || !isBeside) return true;
    leftApart.push({ field: one.state, why: one.moves.length === 0 ? 'no-automation' : 'kind' });
    return false;
  });

  /** The acts that move a field of a record that is there already. */
  const actsOf = ({ moves }: Candidate): ReadonlySet<string> =>
    new Set(moves.flatMap(({ deed }) => (isBirth(deed) ? [] : [nameOfAct(deed.act)])));
  /** The field that another one goes with: the one that says the most, so that no field goes with one that goes itself. */
  const leaders = new Map<Candidate, Candidate>();
  for (const one of candidates) {
    const own = actsOf(one);
    if (one.paths.length > 0 || own.size === 0) continue;
    const [leader] = candidates
      .filter((other) => {
        if (other === one || other.object !== one.object || classes.has(other)) return false;
        const others = actsOf(other);
        return [...own].every((act) => others.has(act)) && strengthOf(other.state, one.state) < 0;
      })
      .sort((first, second) => strengthOf(first.state, second.state));
    if (leader !== undefined) leaders.set(one, leader);
  }
  /**
   * Whether the records of an object are only moved along with those they are a detail of: by automation of the master, or
   * by what moves the state of the master as well. A detail with a screen of its own is worked on, also where its own
   * automation then moves the master, as the last payment closes what is paid.
   */
  const isPartOfMaster = ({ object, moves, paths, states }: Candidate): boolean => {
    const steps = moves.filter((one) => states.isStep(one));
    if (paths.length > 0 || steps.length === 0 || steps.some(({ deed }) => deed.piece.object === object)) return false;
    const above = new Set(
      objects.fieldsWithFiles().flatMap((one) => (one.object === object && one.isDetail ? one.leadsTo : [])),
    );
    const masters = candidates.filter((one) => one.object !== object && above.has(one.object) && !classes.has(one));
    const ofMaster = new Set(
      masters
        .flatMap((one) => one.moves)
        .flatMap(({ deed }) => (deed.piece.object === object ? [] : deed.origins.map(nameOfOrigin))),
    );
    return steps.every(
      ({ deed: { piece, origins: from } }) =>
        masters.some((one) => one.object === piece.object) ||
        (masters.length > 0 && from.every((one) => ofMaster.has(nameOfOrigin(one)))),
    );
  };

  const lifecycles = candidates.flatMap((one): Lifecycle[] => {
    if (leaders.has(one)) {
      leftApart.push({ field: one.state, why: 'moves-with-another-field' });
      return [];
    }
    if (classes.has(one)) {
      leftApart.push({ field: one.state, why: 'kind' });
      return [];
    }
    if (isPartOfMaster(one)) {
      leftApart.push({ field: one.state, why: 'part-of-its-master' });
      return [];
    }
    const together = candidates.filter((other) => leaders.get(other) === one);
    const found = ofRecordTypes(one).flatMap((group): Lifecycle[] => {
      const { types, moves, path } = group;
      const states = statesOf(one, moves, types ?? group.all, path);
      const steps = moves.filter((move) => states.isStep(move));
      if (path === null && steps.length === 0 && (isMoved(one) || !states.isWaitedFor)) return [];
      // What brings a record that may be there already to a later state is a step, though it could create one.
      const later = new Set(steps.map(({ deed }) => nameOfAct(deed.act)));
      const births = group.births.filter((deed) => isBirth(deed) || !later.has(nameOfAct(deed.act)));
      const process = processOf(one, { ...group, births }, states);
      const companions = together.map((other) => ({ field: other.key, moves: other.moves }));
      return [{ process, types, ofTypes: group.all, states, moves, births, companions }];
    });
    // Each record type can have nothing but its first state, though the moves of all of them together are more.
    if (found.length === 0) leftApart.push({ field: one.state, why: 'kind' });
    return found;
  });
  return { lifecycles, leftApart: leftApart.sort((one, other) => byText(one.field.field.key, other.field.field.key)) };

  /**
   * The record types of a lifecycle, where automation or a path tells them apart: each set of record types whose records
   * are created and moved in the same ways has a lifecycle of its own. Those that nothing is made for share the one that
   * has no record type in its key, and so do all of them where nothing tells one from the others.
   */
  function ofRecordTypes({ key, object, moves, births, paths }: Candidate): Group[] {
    const field = objects.field(key);
    const all = objects.typesOf(object).sort((one, other) => byText(one.key, other.key));
    const master = paths.find(({ recordType }) => recordType === null) ?? null;
    if (all.length < 2) return [{ types: null, all: null, moves, births, path: paths[0] ?? null }];
    const allowed = new Map(all.map((type) => [type, allowedBy(type, field)]));
    const isAllowed = (state: string, type: RecordTypeFacts): boolean =>
      allowed.get(type)?.has(state) !== false ||
      // A value that no record type allows says nothing of any of them.
      !all.some((other) => allowed.get(other)?.has(state) !== false);
    const isMoveOf = ({ deed, to, from }: Move, type: RecordTypeFacts): boolean =>
      isForType(deed, type, facts) &&
      (to === UNKNOWN || to === NO_STATE || isAllowed(to, type)) &&
      (from === null || from.some((one) => one === NO_STATE || isAllowed(one, type)));
    const ways = all.map((type): Way => {
      const own = moves.filter((one) => isMoveOf(one, type));
      const made = births.filter((one) => isForType(one, type, facts));
      const path = paths.find(({ recordType }) => recordType !== null && foldName(recordType) === foldName(type.name));
      const signature = new Set([
        ...own.map(({ deed, to, from }) => JSON.stringify([deed.piece.key, to, from])),
        ...made.map(({ piece }) => JSON.stringify([piece.key])),
        ...(path === undefined ? [] : [path.key]),
      ]);
      return { type, own, made, path: path ?? master, signature };
    });
    /** Whether a record type has nothing that another lacks, and lacks only what its values do not allow. */
    const hasFewer = (one: Way, other: Way): boolean =>
      one.signature.size < other.signature.size &&
      [...one.signature].every((way) => other.signature.has(way)) &&
      one.made.length === other.made.length &&
      one.path === other.path &&
      other.own.every((move) => one.own.includes(move) || isForType(move.deed, one.type, facts));
    const nameOf = ({ signature }: Way): string => [...signature].sort(byText).join('\n');
    const whole = ways.filter((one) => !ways.some((other) => hasFewer(one, other)));
    const groups = Map.groupBy(ways, (one) => {
      // A record type that only knows fewer of the states goes through the same life, where one other type has it all.
      const fuller = new Set(whole.filter((other) => hasFewer(one, other)).map(nameOf));
      const [only] = fuller;
      return only !== undefined && fuller.size === 1 ? only : nameOf(one);
    });
    return [...groups].flatMap(([name, group]): Group[] => {
      const first = group.find((one) => nameOf(one) === name);
      if (first === undefined) return [];
      const types = group.map(({ type }) => type);
      // What holds for every record type is made for none of them.
      const isPlain =
        groups.size === 1 || [...first.signature].every((one) => ways.every((way) => way.signature.has(one)));
      const own = new Set(first.made.flatMap(({ origins: all }) => all.map(nameOfOrigin)));
      const others = births.flatMap(({ origins: all }) => all.map(nameOfOrigin)).filter((one) => !own.has(one));
      const moved = first.own.map((move) => ({ ...move, deed: withoutStarts(move.deed, new Set(others)) }));
      return [{ types: isPlain ? null : types, all: types, moves: moved, births: first.made, path: first.path }];
    });
  }

  /**
   * A deed without the starts that create records of other types. Where no other start is left, a user who saves a record
   * sets it off, however that record came to be, or submits it with the button.
   */
  function withoutStarts(deed: Deed, others: ReadonlySet<string>): Deed {
    const { piece } = deed;
    const left = deed.origins.filter((one) => !others.has(nameOfOrigin(one)));
    if (left.length > 0) return { ...deed, origins: left };
    const kind = kindOfSelf(piece);
    if (kind === null) return deed;
    return { ...deed, origins: [{ kind, piece, chain: walker.from([piece]), isEntry: kind === 'button' }] };
  }

  /** How a user sets a piece off by itself: he saves a record, or submits one for approval. `null`: it is neither. */
  function kindOfSelf({ key, listener }: Piece): 'record-change' | 'button' | null {
    return listener !== null ? 'record-change' : facts.approvals.has(key) ? 'button' : null;
  }

  function processOf(one: Candidate, group: Group, states: States): Process {
    const { key, object } = one;
    const { types, moves, births } = group;
    const starts = startsOf(one, group, states);
    const isStart = new Set(starts.map(nameOfOrigin));
    const later = new Map(
      [...births, ...moves.map(({ deed }) => deed)]
        .flatMap((deed) => deed.origins)
        .map((origin) => [nameOfOrigin(origin), origin] as const)
        .filter(([name]) => !isStart.has(name))
        .sort(([first], [second]) => byText(first, second)),
    );
    const wanted = new Set([...births, ...moves.map(({ deed }) => deed)].map(({ act }) => nameOfAct(act)));
    const pieces = [...starts, ...later.values()].map(({ piece }) => piece);
    return {
      key: types === null ? key : `${key}>${types.map((type) => type.key).join('+')}`,
      chain: wayTo(walker.from(pieces), wanted),
      starts: starts.map(({ kind, piece }) => ({ kind, piece })),
      later: [...later.values()].map(({ piece }) => piece),
      mainRecord: object,
      field: key,
      // The report of a lifecycle takes its tier from its moves and links, and does not ask this one.
      tier: 'confirmed',
    };
  }

  /** Where the lifecycle starts: what creates the record or sets its first state. */
  function startsOf(
    { key, object, births: allBirths }: Candidate,
    { moves, births, path }: Group,
    states: States,
  ): Origin[] {
    const inOrder = (all: readonly Origin[]): Origin[] =>
      [...new Map(all.map((one) => [nameOfOrigin(one), one]))]
        .sort(([one], [other]) => byText(one, other))
        .map(([, origin]) => origin);
    const from = (all: readonly Deed[]): Origin[] => inOrder(all.flatMap((deed) => deed.origins));
    /** What sets a first state, and is no start for that: it can only bring a record back to it. */
    const isBack = ({ deed, to, atBirth }: Move): boolean =>
      !canCreate(deed) && !atBirth && to !== UNKNOWN && states.first.has(to);
    const giving = new Set(moves.flatMap(({ deed, to }) => (to !== UNKNOWN && states.first.has(to) ? [deed.act] : [])));
    const sure = births.filter(isBirth);
    // What saves a record that may be there already is a start beside others: of what creates one where it sets the first
    // state too, and of the first moves in any case.
    const maybe = births.filter((one) => !isBirth(one));
    const creating = from(sure);
    // A record that a record of the same object creates, such as the next one of a series, is no first start.
    const fresh = creating.filter(({ piece }) => piece.object !== object);
    if (creating.length > 0) {
      const more = maybe.filter(({ act }) => giving.has(act)).flatMap((one) => one.origins);
      return inOrder([...(fresh.length > 0 ? fresh : creating), ...more]);
    }
    // Where a user who saves the record sets a move off, a page or a job that saves it for a reason of its own is no start.
    const ofUser = (deed: Deed): Deed => {
      const saves = deed.origins.filter(({ kind, piece }) => kind === 'record-change' && piece.object === object);
      return saves.length === 0 ? deed : { ...deed, origins: saves };
    };
    // A user creates the record. What that save sets off gives it its first state.
    const setting = moves.flatMap(({ deed, to, atBirth }) =>
      atBirth && to !== null && states.first.has(to) ? [ofUser(deed)] : [],
    );
    if (setting.length > 0) return from([...setting, ...maybe]);
    // The user also brings it to a state that no automation sets, and the first automation goes on from there.
    const entered = new Set(moves.map(({ to }) => to));
    const first = moves.filter(
      (one) =>
        !isBack(one) && (one.from === null || one.from.some((left) => states.first.has(left) || !entered.has(left))),
    );
    // What brings a record back to a first state sets the first automation off again. That is no start of the lifecycle,
    // unless it makes a first move itself.
    const own = new Set(first.map(({ deed }) => deed.piece));
    const back = new Set(moves.filter(isBack).flatMap(({ deed }) => deed.origins.map(nameOfOrigin)));
    const ofFirst = ({ deed }: Move): Deed => {
      const { piece } = deed;
      const left = {
        ...deed,
        origins: deed.origins.filter((one) => own.has(one.piece) || !back.has(nameOfOrigin(one))),
      };
      const kind = kindOfSelf(piece);
      if (piece.object !== object || kind === null) return deed;
      const saved = ofUser(left);
      if (saved !== left) return saved;
      // Whoever saves the record sets its own automation off, whatever else is seen to lead there.
      const itself: Origin = { kind, piece, chain: walker.from([piece]), isEntry: true };
      if (kind === 'button') return left.origins.length > 0 ? left : { ...deed, origins: [itself] };
      return { ...deed, origins: [itself, ...left.origins] };
    };
    const moving = from([...first.map(ofFirst), ...maybe]);
    if (moving.length > 0 || path === null) return moving;
    // Only users move it. What they start with is a new record, and what is seen of that is what its save sets off.
    const known = new Map([[key, states.first]]);
    return origins.filter(
      ({ kind, piece }) =>
        kind === 'record-change' &&
        piece.object === object &&
        piece.listener?.events.includes('create') === true &&
        piece.acts.some((act) => does(act) && !rulesOutNew(act.when, allBirths, facts, object, known)),
    );
  }
}

/** What brings the records of one record type through the states. */
interface Way {
  readonly type: RecordTypeFacts;
  readonly own: readonly Move[];
  readonly made: readonly Deed[];
  readonly path: PathFacts | null;
  /** Each way by its name, to hold it against those of another record type. */
  readonly signature: ReadonlySet<string>;
}

/** The record types that share a lifecycle, with what creates and moves their records. */
interface Group {
  /** `null` where the lifecycle is not told apart by its record types. */
  readonly types: readonly RecordTypeFacts[] | null;
  readonly all: readonly RecordTypeFacts[] | null;
  readonly moves: readonly Move[];
  readonly births: readonly Deed[];
  readonly path: PathFacts | null;
}
