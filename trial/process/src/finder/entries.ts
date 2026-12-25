/**
 * Where processes start, and which record each is about: rules 1, 2 and 4 of the section "The finder from flows".
 *
 * Every way a person starts something gives a process of its own. What records set off, and no such start reaches, is
 * put together by object and state field, so that a list of processes does not become a list of automation.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { testedPaths } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { fieldOf, nameIn } from '../facts/model.ts';
import type { StateField } from '../facts/state-fields.ts';
import type { Start } from '../report.ts';
import { does, type Act, type Piece, type Pieces } from './acts.ts';
import type { Chain, Walker } from './chain.ts';

/** A process before it is described. */
export interface Process {
  readonly key: string;
  readonly chain: Chain;
  readonly starts: readonly { readonly kind: Start['kind']; readonly piece: Piece }[];
  readonly mainRecord: ComponentKey;
  /** The state field that a process without a start of a person is about. */
  readonly field: ComponentKey | null;
}

export interface Processes {
  readonly processes: readonly Process[];
  /** Scheduled automation that writes no state field. */
  readonly housekeeping: readonly Piece[];
  /**
   * Starts that are no process: nothing that is read of them creates, updates or submits a record. A screen flow that
   * only sends a mail or only deletes is among them, and so is automation that does nothing at all.
   */
  readonly withoutRecord: readonly Piece[];
}

const byKey = (one: { readonly key: string }, other: { readonly key: string }): number =>
  one.key < other.key ? -1 : one.key > other.key ? 1 : 0;

const isEvent = (object: ComponentKey): boolean => /(__e|changeevent)$/.test(nameIn(object));

/**
 * The records that go with another one, as Salesforce has them for every org: activities, mails, posts, notes and files.
 * A flow that sets a status and leaves a task behind is about the record with the status.
 */
const GOES_WITH: ReadonlySet<string> = new Set([
  'attachment',
  'casecomment',
  'contentdocument',
  'contentdocumentlink',
  'contentnote',
  'contentversion',
  'emailmessage',
  'event',
  'feedcomment',
  'feeditem',
  'note',
  'task',
]);
const goesWith = (object: ComponentKey): boolean => {
  const name = nameIn(object);
  return GOES_WITH.has(name) || /__(share|feed|history)$/.test(name);
};

/** The parts of a chain that it brings about, at one distance from its start. */
const actsAt = (chain: Chain, depth: number): Act[] =>
  chain.visits.flatMap(({ acts }) =>
    [...acts.values()].flatMap((one) => (one.depth === depth && !one.aside ? [one.act] : [])),
  );

/** The acts that a chain brings about, by their names. */
const broughtAbout = (chain: Chain): string[] =>
  chain.visits.flatMap(({ piece, acts }) =>
    [...acts.values()].flatMap(({ act, aside }) => (aside ? [] : [`${piece.key} ${act.id}`])),
  );
const isCovered = ({ key, acts }: Piece, by: ReadonlySet<string>): boolean =>
  acts.filter(does).every(({ id }) => by.has(`${key} ${id}`));

export function findProcesses(facts: ProjectFacts, pieces: Pieces, walker: Walker): Processes {
  const { objects, stateFields } = facts;
  const withoutRecord = new Map<ComponentKey, Piece>();
  const statesOf = (object: ComponentKey): StateField[] =>
    [...stateFields.values()].filter(({ field }) => field.object === object);
  const isDetailOf = (object: ComponentKey, master: ComponentKey): boolean =>
    objects.fieldsWithFiles().some((one) => one.object === object && one.isDetail && one.leadsTo.includes(master));

  /**
   * The object that decides, of those some acts write, in the order they write them: one with a state field, one that
   * is no detail of another, the last. `details` has the objects whose records were given the id of another record.
   */
  const deciding = (
    written: readonly ComponentKey[],
    details: ReadonlyMap<ComponentKey, ReadonlySet<ComponentKey>> = new Map(),
  ): ComponentKey | null => {
    let left = [...new Set([...written].reverse())];
    const keep = (which: (object: ComponentKey) => boolean): void => {
      const some = left.filter(which);
      if (some.length > 0) left = some;
    };
    keep((object) => statesOf(object).length > 0);
    keep(
      (object) =>
        !left.some(
          (other) => other !== object && (isDetailOf(object, other) || details.get(object)?.has(other) === true),
        ),
    );
    return left[0] ?? null;
  };
  /** The object that some acts are about: one they create, or else one they update, or else one they submit. */
  const mainOf = (acts: readonly Act[]): ComponentKey | null => {
    const writing = (event: 'create' | 'update'): { readonly act: Act; readonly object: ComponentKey }[] =>
      acts.flatMap((act) => {
        const { effect } = act;
        return effect?.object != null && effect.events.includes(event) && !isEvent(effect.object)
          ? [{ act, object: effect.object }]
          : [];
      });
    const updated = writing('update').map(({ object }) => object);
    const creates = writing('create');
    // An activity, a note, a file, a post or a share goes with a record, wherever the start writes any other record.
    const own = creates.filter(({ object }) => !goesWith(object));
    // A detail of a record that is there already is a part of that record, and no record of its own.
    const made = (own.length > 0 || updated.length > 0 ? own : creates).filter(
      ({ object }) => !updated.some((other) => isDetailOf(object, other)),
    );
    // A record that is given the id of another one the same start created is a detail of it, whatever the field is.
    const details = new Map<ComponentKey, Set<ComponentKey>>();
    for (const { act, object } of made) {
      for (const other of made) {
        if (other.object === object || other.act.piece !== act.piece || other.act.record === null) continue;
        if (!act.idsOf.includes(other.act.record)) continue;
        details.set(object, (details.get(object) ?? new Set()).add(other.object));
      }
    }
    return (
      deciding(
        made.map(({ object }) => object),
        details,
      ) ??
      deciding(updated) ??
      deciding(acts.flatMap(({ submit }) => submit?.object ?? []))
    );
  };
  const mainOfChain = (chain: Chain): ComponentKey | null => {
    const deepest = Math.max(0, ...chain.visits.map(({ depth }) => depth));
    for (let depth = 0; depth <= deepest; depth++) {
      const main = mainOf(actsAt(chain, depth));
      if (main !== null) return main;
    }
    return null;
  };

  /** Of some state fields the one that says the most: with a path, with the most values written, tested the most. */
  const strongest = (fields: readonly ComponentKey[]): ComponentKey | null => {
    const known = [...new Set(fields)].flatMap((one) => stateFields.get(one) ?? []);
    const [first] = known.sort(
      (one, other) =>
        Number(other.paths.length > 0) - Number(one.paths.length > 0) ||
        other.written.length - one.written.length ||
        other.testedBy.length - one.testedBy.length ||
        byKey(one.field, other.field),
    );
    return first?.field.key ?? null;
  };
  const writtenBy = (acts: readonly Act[]): ComponentKey[] =>
    acts
      .flatMap(({ effect }) => (effect?.fields ?? []).map(({ field }) => field))
      .filter((one) => stateFields.has(one));
  /** The state field that automation is about: one it writes in its object, or else one it asks for. */
  const homeOf = (piece: Piece, object: ComponentKey): ComponentKey | null => {
    const ofObject = (field: ComponentKey): boolean => stateFields.get(field)?.field.object === object;
    const tested = piece.acts.flatMap(({ when, rules }) =>
      [when, ...rules.map(({ condition }) => condition)].flatMap((one) =>
        testedPaths(one).flatMap((path) => fieldOf(piece.object ?? object, path) ?? []),
      ),
    );
    return strongest(writtenBy(piece.acts).filter(ofObject)) ?? strongest(tested.filter(ofObject));
  };

  const screens = screenFlows(facts, pieces).flatMap((piece) => {
    const chain = walker.from([piece]);
    const main = mainOfChain(chain);
    if (main === null) withoutRecord.set(piece.key, piece);
    return main === null ? [] : [{ piece, chain, main }];
  });

  /** The automation that a record sets off, with the object it is about. */
  const automation = [...new Set(facts.listeners.map(({ component }) => component))].sort().flatMap((key) => {
    const piece = pieces.of(key);
    if (piece?.listener == null) return [];
    if (!piece.acts.some(does)) {
      withoutRecord.set(key, piece);
      return [];
    }
    const { object } = piece.listener;
    // An event is no record that somebody works on. What it brings about is.
    return [{ piece, object: (isEvent(object) ? mainOf(piece.acts) : null) ?? object }];
  });

  /** The groups of the automation that no start of a person reaches, by object and state field. */
  const groupsOf = (humans: readonly Chain[]): Map<string, Group> => {
    const reached = new Set(humans.flatMap(broughtAbout));
    const groups = new Map<string, Group>();
    for (const { piece, object } of automation) {
      if (isCovered(piece, reached)) continue;
      const field = homeOf(piece, object);
      const key = field ?? object;
      const group = groups.get(key) ?? { key, object, field, pieces: [], chain: null };
      groups.set(key, { ...group, pieces: [...group.pieces, piece] });
    }
    const walked = new Map([...groups].sort().map(([key, one]) => [key, { ...one, chain: walker.from(one.pieces) }]));
    // What only other automation sets off, and what is about no state, is a later step of the process that sets it off.
    for (const [key, { field, pieces: own }] of [...walked]) {
      if (field !== null) continue;
      const others = new Set([...walked].flatMap(([other, { chain }]) => (other === key ? [] : broughtAbout(chain))));
      if (own.every((piece) => isCovered(piece, others))) walked.delete(key);
    }
    return walked;
  };

  // An approval process that no chain reaches starts with the button. Its own chain then takes automation from the
  // groups, which can leave another one unreached, so this goes on until nothing changes.
  const approvals = [...facts.approvals.keys()].sort().flatMap((key) => pieces.of(key) ?? []);
  const buttons = new Map<ComponentKey, { readonly piece: Piece; readonly chain: Chain }>();
  let groups: Map<string, Group>;
  for (;;) {
    const humans = [...screens, ...buttons.values()].map(({ chain }) => chain);
    groups = groupsOf(humans);
    const all = [...humans, ...[...groups.values()].flatMap(({ chain }) => chain ?? [])];
    const reached = new Set(all.flatMap((chain) => brings(chain)));
    const left = approvals.filter(({ key }) => !reached.has(key) && !buttons.has(key));
    if (left.length === 0) break;
    const chains = new Map(left.map((piece) => [piece.key, walker.from([piece])]));
    const first = firstOf(
      left.map(({ key }) => key),
      (from, to) => {
        const chain = chains.get(from);
        return chain !== undefined && brings(chain).includes(to);
      },
    );
    for (const piece of left) {
      const chain = chains.get(piece.key);
      if (chain !== undefined && first.includes(piece.key)) buttons.set(piece.key, { piece, chain });
    }
  }

  const found: Process[] = [
    ...screens.map(({ piece, chain, main }) => processOf(piece, 'screen-flow', chain, main)),
    ...[...buttons.values()].map(({ piece, chain }) =>
      processOf(piece, 'button', chain, piece.object ?? mainOfChain(chain)),
    ),
    ...[...groups.values()].map(({ key, object, field, pieces: starts, chain }): Process => ({
      key,
      chain: chain ?? walker.from(starts),
      starts: starts.map((piece) => ({ kind: 'record-change', piece })),
      mainRecord: object,
      field,
    })),
  ].flatMap((one) => one ?? []);
  const { processes, housekeeping } = withSchedules(found);
  return {
    processes: [...processes].sort(byKey),
    housekeeping,
    withoutRecord: [...withoutRecord.values()].sort(byKey),
  };

  function processOf(piece: Piece, kind: Start['kind'], chain: Chain, main: ComponentKey | null): Process | null {
    if (main === null) return null;
    return { key: `${piece.key}>${main}`, chain, starts: [{ kind, piece }], mainRecord: main, field: null };
  }

  /** Puts each scheduled flow to the process whose state field it writes. */
  function withSchedules(before: readonly Process[]): {
    processes: readonly Process[];
    housekeeping: readonly Piece[];
  } {
    const list = new Map(before.map((one) => [one.key, one]));
    const cleans: Piece[] = [];
    const scheduled = [...facts.flows.values()].filter(({ schedule }) => schedule !== null).sort(byKey);
    for (const piece of scheduled.flatMap(({ key }) => pieces.of(key) ?? [])) {
      const fields = writtenBy(piece.acts);
      const field = strongest(fields);
      const object = field === null ? undefined : stateFields.get(field)?.field.object;
      if (field === null || object === undefined) {
        (piece.acts.some(does) ? cleans : []).push(piece);
        if (!piece.acts.some(does)) withoutRecord.set(piece.key, piece);
        continue;
      }
      // Of several starts of a person that lead to the field, nothing says which of them the schedule goes on with.
      const humans = [...list.values()].filter(
        (one) => one.field === null && one.mainRecord === object && writtenBy(actsOf(one.chain)).includes(field),
      );
      const joined =
        [...list.values()].find((one) => one.field === field) ?? (humans.length === 1 ? humans[0] : undefined);
      const starts = [...(joined?.starts ?? []), { kind: 'schedule' as const, piece }];
      const chain = walker.from(starts.map((one) => one.piece));
      list.set(
        joined?.key ?? field,
        joined === undefined ? { key: field, chain, starts, mainRecord: object, field } : { ...joined, chain, starts },
      );
    }
    return { processes: [...list.values()], housekeeping: cleans };
  }
}

interface Group {
  readonly key: string;
  readonly object: ComponentKey;
  readonly field: ComponentKey | null;
  readonly pieces: readonly Piece[];
  readonly chain: Chain | null;
}

/** The acts that a chain brings about. */
const actsOf = (chain: Chain): Act[] =>
  chain.visits.flatMap(({ acts }) => [...acts.values()].flatMap(({ act, aside }) => (aside ? [] : [act])));

/** The pieces that a chain brings about, but for its starts. */
const brings = (chain: Chain): ComponentKey[] =>
  chain.visits.flatMap(({ piece, depth, acts }) =>
    depth > 0 && [...acts.values()].some(({ aside }) => !aside) ? [piece.key] : [],
  );

/**
 * Those of some keys that none of the others leads to. Of several that lead to each other the first one stands for all.
 */
function firstOf(
  keys: readonly ComponentKey[],
  leads: (from: ComponentKey, to: ComponentKey) => boolean,
): ComponentKey[] {
  const behind = new Map(keys.map((key) => [key, new Set(keys.filter((other) => other !== key && leads(key, other)))]));
  // What leads to a key that leads on leads there as well.
  for (const between of keys)
    for (const from of behind.values()) if (from.has(between)) for (const to of behind.get(between) ?? []) from.add(to);
  return keys.filter(
    (key) =>
      !keys.some(
        (other) =>
          other !== key &&
          behind.get(other)?.has(key) === true &&
          (behind.get(key)?.has(other) !== true || other < key),
      ),
  );
}

/** The screen flows that a person starts. One that only other flows call belongs to them. */
function screenFlows({ flows, people }: ProjectFacts, pieces: Pieces): Piece[] {
  const active = [...flows.values()].filter(({ key }) => pieces.of(key) !== null).sort(byKey);
  const calls = new Map(active.map((one) => [one.key, new Set(pieces.callsOf(one))]));
  const called = new Set([...calls].flatMap(([from, to]) => [...to].filter((one) => one !== from)));
  const isStart = ({ key, listener, schedule, onScreen }: (typeof active)[number]): boolean =>
    listener !== null || schedule !== null || (onScreen && (people.opened.has(key) || !called.has(key)));
  const reached = new Set<ComponentKey>();
  const reach = (key: ComponentKey): void => {
    for (const one of calls.get(key) ?? []) {
      if (reached.has(one)) continue;
      reached.add(one);
      reach(one);
    }
  };
  const starts = active.filter(isStart);
  for (const { key } of starts) reach(key);
  // Called by nothing that starts: flows that call each other, or one that a flow with no start of its own calls.
  const left = active.filter((one) => one.onScreen && !starts.includes(one) && !reached.has(one.key));
  const first = firstOf(
    left.map(({ key }) => key),
    (from, to) => calls.get(from)?.has(to) === true,
  );
  return active.flatMap((one) =>
    one.onScreen && one.listener === null && one.schedule === null && (starts.includes(one) || first.includes(one.key))
      ? (pieces.of(one.key) ?? [])
      : [],
  );
}
