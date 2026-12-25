/**
 * Which lifecycles a project has: rules 1 and 3 of the section "The finder from lifecycles". An object, a state field
 * and a record type give one process, and what a person would not call one is left apart, with the reason.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import type { PathFacts, RecordTypeFacts } from '../facts/objects.ts';
import type { StateField } from '../facts/state-fields.ts';
import type { Walker } from '../finder/chain.ts';
import { goesWith, type Process } from '../finder/entries.ts';
import type { WhyLeftApart } from '../report.ts';
import { allowedBy, isForType, movesOf, NO_STATE, UNKNOWN, type Move } from './moves.ts';
import { isBirth, nameOfAct, wayTo, type Deed, type Origin } from './origins.ts';
import { States } from './states.ts';

export interface Lifecycle {
  /** What the finder from flows knows of a process as well: where it starts, its chain, its main record. */
  readonly process: Process;
  /** The record types that it is the lifecycle of. `null`: nothing tells the record types of the object apart. */
  readonly types: readonly RecordTypeFacts[] | null;
  readonly states: States;
  readonly moves: readonly Move[];
  /** What creates the record. */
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
  readonly births: readonly Deed[];
  readonly paths: readonly PathFacts[];
  /** Its states, for the records of every type. */
  readonly states: States;
}

const byText = (one: string, other: string): number => (one < other ? -1 : one > other ? 1 : 0);
/** What tells one origin from another. Two of one component can differ in what starts them. */
const nameOfOrigin = ({ kind, piece }: Origin): string => `${piece.key} ${kind}`;

/** Which of two state fields says more of a record: one with a path, with more values written, that more asks for. */
const strengthOf = (one: StateField, other: StateField): number =>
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

  /** The states of a field, for some record types or for all. */
  const statesOf = (
    { key, paths }: Pick<Candidate, 'key' | 'paths'>,
    moves: readonly Move[],
    types: readonly RecordTypeFacts[] | null,
    path: PathFacts | null = paths[0] ?? null,
  ): States => {
    const field = objects.field(key);
    const allowed = (types ?? []).map((one) => allowedBy(one, field));
    const values = (field.values ?? [])
      .filter(({ active, name }) => active && (allowed.length === 0 || allowed.some((one) => one?.has(name) !== false)))
      .map(({ name }) => name);
    return new States(field, values, moves, path, walker, objects);
  };

  const candidates = [...stateFields.values()]
    .sort((one, other) => byText(one.field.key, other.field.key))
    .flatMap((state): Candidate[] => {
      const { key, object } = state.field;
      const ofObject = deeds.get(object) ?? [];
      const moves = movesOf(key, ofObject, facts);
      const paths = objects.paths
        .filter(({ active, field }) => active && field === key)
        .sort((one, other) => byText(one.key, other.key));
      const births = ofObject.filter(isBirth);
      const found = { state, key, object, moves, paths, births, states: statesOf({ key, paths }, moves, null) };
      const apart = (why: WhyLeftApart): Candidate[] => {
        leftApart.push({ field: state, why });
        return [];
      };
      // A path says that people take records through the states, whatever else is known of the field.
      if (paths.length > 0) return [found];
      if (goesWith(object)) return apart('goes-with-a-record');
      if (moves.length === 0) return apart('no-automation');
      return moves.some((one) => found.states.isStep(one)) ? [found] : apart('kind');
    });

  /** Those whose value only says how a record is classed. One of them can still go with a state. */
  const classes = new Set(candidates.filter(({ paths, states }) => paths.length === 0 && states.isWorkedOut()));

  /** The acts that move a field of a record that is there already. */
  const actsOf = ({ moves }: Candidate): ReadonlySet<string> =>
    new Set(moves.flatMap(({ deed }) => (isBirth(deed) ? [] : [nameOfAct(deed.act)])));
  /** The field that another one goes with: the one that says the most, so that no field goes with one that goes itself. */
  const leaders = new Map<Candidate, Candidate>();
  for (const one of candidates) {
    if (one.paths.length > 0) continue;
    const own = actsOf(one);
    const [leader] = candidates
      .filter((other) => {
        if (other === one || other.object !== one.object || classes.has(other)) return false;
        const others = actsOf(other);
        return [...own].every((act) => others.has(act)) && strengthOf(other.state, one.state) < 0;
      })
      .sort((first, second) => strengthOf(first.state, second.state));
    if (leader !== undefined) leaders.set(one, leader);
  }
  const isPartOfMaster = ({ object, moves, paths, states }: Candidate): boolean =>
    paths.length === 0 &&
    !moves.some((one) => one.deed.piece.object === object && states.isStep(one)) &&
    objects
      .fieldsWithFiles()
      .some(
        (one) =>
          one.object === object &&
          one.isDetail &&
          one.leadsTo.some((master) =>
            candidates.some((other) => other.object === master && other.object !== object && !classes.has(other)),
          ),
      );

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
    return ofRecordTypes(one).flatMap((group) => {
      const { types, moves, path } = group;
      const states = statesOf(one, moves, types ?? group.all, path);
      if (path === null && !moves.some((move) => states.isStep(move))) return [];
      const process = processOf(one, group, states);
      const companions = together.map((other) => ({ field: other.key, moves: other.moves }));
      return [{ process, types, states, moves, births: group.births, companions }];
    });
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
   * sets it off, however that record came to be.
   */
  function withoutStarts(deed: Deed, others: ReadonlySet<string>): Deed {
    const { piece } = deed;
    const left = deed.origins.filter((one) => !others.has(nameOfOrigin(one)));
    if (left.length > 0 || piece.listener === null) return left.length > 0 ? { ...deed, origins: left } : deed;
    return { ...deed, origins: [{ kind: 'record-change', piece, chain: walker.from([piece]), isEntry: false }] };
  }

  function processOf({ key, object }: Candidate, { types, moves, births, path }: Group, states: States): Process {
    const starts = startsOf(object, moves, births, states, path !== null);
    const isStart = new Set(starts.map(nameOfOrigin));
    const later = new Map(
      [...births, ...moves.map(({ deed }) => deed)]
        .flatMap((deed) => deed.origins)
        .map((one) => [nameOfOrigin(one), one] as const)
        .filter(([name]) => !isStart.has(name))
        .sort(([one], [other]) => byText(one, other)),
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
    object: ComponentKey,
    moves: readonly Move[],
    births: readonly Deed[],
    states: States,
    hasPath: boolean,
  ): Origin[] {
    const from = (all: readonly Deed[]): Origin[] => {
      const found = new Map(all.flatMap((deed) => deed.origins).map((one) => [nameOfOrigin(one), one]));
      return [...found].sort(([one], [other]) => byText(one, other)).map(([, origin]) => origin);
    };
    const creating = from(births);
    // A record that a record of the same object creates, such as the next one of a series, is no first start.
    const fresh = creating.filter(({ piece }) => piece.object !== object);
    if (creating.length > 0) return fresh.length > 0 ? fresh : creating;
    // Where a user who saves the record sets a move off, a page or a job that saves it for a reason of its own is no start.
    const ofUser = (deed: Deed): Deed => {
      const saves = deed.origins.filter(
        ({ isEntry, kind, piece }) => isEntry && kind === 'record-change' && piece.object === object,
      );
      return saves.length === 0 ? deed : { ...deed, origins: saves };
    };
    // A user creates the record. What that save sets off gives it its first state.
    const setting = from(
      moves.flatMap(({ deed, to, atBirth }) => (atBirth && to !== null && states.first.has(to) ? [ofUser(deed)] : [])),
    );
    if (setting.length > 0) return setting;
    // The user also brings it to a state that no automation sets, and the first automation goes on from there.
    const entered = new Set(moves.map(({ to }) => to));
    const isFirst = ({ from: left }: Move): boolean =>
      left === null || left.some((one) => states.first.has(one) || !entered.has(one));
    const moving = from(moves.flatMap((one) => (isFirst(one) ? [ofUser(one.deed)] : [])));
    if (moving.length > 0 || !hasPath) return moving;
    // Only users move it. What they start with is a new record, and what is seen of that is what its save sets off.
    return origins.filter(
      ({ kind, piece }) =>
        kind === 'record-change' && piece.object === object && piece.listener?.events.includes('create') === true,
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
