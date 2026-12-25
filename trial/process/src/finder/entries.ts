/**
 * Where processes start, and which record each is about: rules 1, 2 and 4 of the section "The finder from flows".
 *
 * Every way a person starts something gives a process of its own. What records set off, and no such start reaches, is
 * put together by object and state field, so that a list of processes does not become a list of automation.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import type { ClassRole } from '../facts/apex.ts';
import { reachFrom, type ApexStart } from '../facts/apex-graph.ts';
import { limitsOf, testedPaths, type Condition } from '../facts/conditions.ts';
import { canonical } from '../facts/links.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import type { FlowFacts } from '../facts/flows.ts';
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
  /**
   * What the chain goes from as well and is no entry point: automation of a group that other automation of the group
   * sets off, and a schedule that goes on with the records of a process that a person starts.
   */
  readonly later: readonly Piece[];
  readonly mainRecord: ComponentKey;
  /** The state field that a process without a start of a person is about. */
  readonly field: ComponentKey | null;
  /** How sure it is that it starts this way, as far as the automation around it says so. */
  readonly tier: ConfidenceTier;
}

export interface Processes {
  readonly processes: readonly Process[];
  /**
   * Automation that is listed apart: a schedule that writes no state field, and what a record sets off that neither
   * writes nor asks for one, begins no record with a state and submits none.
   */
  readonly housekeeping: readonly Piece[];
  /**
   * Starts that are no process: nothing that is read of them creates, updates or submits a record. A screen flow that
   * only sends a mail or only deletes is among them, and so is automation that does nothing at all.
   */
  readonly withoutRecord: readonly Piece[];
  /** Flows that could run, and that nothing in the snapshot starts, as far as it is followed. They are in no process. */
  readonly notStarted: readonly Piece[];
}

/** What a class is open as to a caller outside the org. Such a class is a start of the kind `api`. */
const OPEN_TO_OUTSIDE: ReadonlySet<ClassRole> = new Set(['rest', 'webservice', 'inbound-mail']);
/** What Salesforce runs at a time of its own, as a schedule of a flow does. */
const RUNS_AT_ITS_TIME: ReadonlySet<ClassRole> = new Set(['schedulable', 'batch']);

const byKey = (one: { readonly key: string }, other: { readonly key: string }): number =>
  one.key < other.key ? -1 : one.key > other.key ? 1 : 0;

const byMember = (one: ApexStart, other: ApexStart): number =>
  one.member < other.member ? -1 : one.member > other.member ? 1 : 0;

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
export const goesWith = (object: ComponentKey): boolean => {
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

/** An object that an act writes a record of, or submits one of. */
interface Written {
  readonly act: Act;
  readonly object: ComponentKey;
}

export function findProcesses(facts: ProjectFacts, pieces: Pieces, walker: Walker): Processes {
  const { objects, stateFields } = facts;
  const withoutRecord = new Map<ComponentKey, Piece>();
  const statesOf = (object: ComponentKey): StateField[] =>
    [...stateFields.values()].filter(({ field }) => field.object === object);
  const isDetailOf = (object: ComponentKey, master: ComponentKey): boolean =>
    objects.fieldsWithFiles().some((one) => one.object === object && one.isDetail && one.leadsTo.includes(master));

  /**
   * The object that decides, of those some acts write, in the order they write them: one with a state field, one that
   * is no detail of another, one whose code the fewest starts share, the last. A helper that many share, such as one
   * that keeps a log, says the least of what a start is about. `details` has the objects whose records were given the id
   * of another record.
   */
  const deciding = (
    written: readonly Written[],
    details: ReadonlyMap<ComponentKey, ReadonlySet<ComponentKey>> = new Map(),
  ): ComponentKey | null => {
    let left = [...new Set(written.map(({ object }) => object).reverse())];
    const sharedBy = (object: ComponentKey): number =>
      Math.min(...written.flatMap((one) => (one.object === object ? [one.act.shared] : [])));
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
    const least = Math.min(...left.map(sharedBy));
    return left.find((object) => sharedBy(object) === least) ?? null;
  };
  /** The object that some acts are about: one they create, or else one they update, or else one they submit. */
  const mainOf = (acts: readonly Act[]): ComponentKey | null => {
    const writing = (event: 'create' | 'update'): Written[] =>
      acts.flatMap((act) => {
        const { effect } = act;
        return effect?.object != null && effect.events.includes(event) && !isEvent(effect.object)
          ? [{ act, object: effect.object }]
          : [];
      });
    const updated = writing('update');
    const creates = writing('create');
    // An activity, a note, a file, a post or a share goes with a record, wherever the start writes any other record.
    const own = creates.filter(({ object }) => !goesWith(object));
    // A detail of a record that is there already is a part of that record, and no record of its own.
    const made = (own.length > 0 || updated.length > 0 ? own : creates).filter(
      ({ object }) => !updated.some((other) => isDetailOf(object, other.object)),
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
      deciding(made, details) ??
      deciding(updated) ??
      deciding(acts.flatMap((act) => (act.submit?.object == null ? [] : [{ act, object: act.submit.object }])))
    );
  };
  const mainOfChain = (chain: Chain): ComponentKey | null => {
    const deepest = Math.max(0, ...chain.visits.map(({ depth }) => depth));
    for (let depth = 0; depth <= deepest; depth++) {
      // What a start writes itself and through the Apex it calls stands at one depth, and is taken together.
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

  const { starts: opened, notStarted } = flowsOfPeople(facts, pieces);
  const screens = opened.flatMap((piece) => {
    const chain = walker.from([piece]);
    const main = mainOfChain(chain);
    if (main === null) withoutRecord.set(piece.key, piece);
    return main === null ? [] : [{ piece, chain, main }];
  });

  // A class that a caller outside the org can call, a page and a component are starts as a screen flow is, where what
  // they run writes a record.
  const inApex = startsInApex(facts, pieces);
  const open = inApex.flatMap(({ piece, kind, isUnseen }) => {
    if (kind === 'schedule') return [];
    const chain = walker.from([piece]);
    const main = mainOfChain(chain);
    if (main !== null) return [{ piece, chain, main, kind }];
    // A page or a component that only reads is no start at all. One that writes where nobody sees it is one of which
    // no record is known.
    if (kind === 'api' || isUnseen || piece.acts.some(does)) withoutRecord.set(piece.key, piece);
    return [];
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

  /**
   * What automation without a state field of its own begins: a record of an object with a state field that it creates,
   * or a record that it submits for approval. `null` where it only tidies.
   */
  const begins = (piece: Piece, own: ComponentKey): Pick<Group, 'object' | 'field'> | null => {
    const fieldsOf = (object: ComponentKey): ComponentKey[] => statesOf(object).map(({ field }) => field.key);
    for (const { effect } of piece.acts) {
      const object = effect?.object ?? null;
      if (object === null || effect?.save !== 'own' || !effect.events.includes('create')) continue;
      if (fieldsOf(object).length === 0) continue;
      const written = writtenBy(piece.acts).filter((field) => fieldsOf(object).includes(field));
      return { object, field: strongest(written) ?? strongest(fieldsOf(object)) };
    }
    const submitted = piece.acts.find(({ submit }) => submit !== null)?.submit;
    if (submitted == null) return null;
    const object = submitted.object ?? own;
    return { object, field: strongest(fieldsOf(object)) };
  };

  /**
   * The groups of the automation that no start of a person reaches, by object and state field, and the automation among
   * it that is about no state and begins nothing. There is no group without a state field, but for a record submitted.
   */
  const groupsOf = (humans: readonly Chain[]): { groups: Map<string, Group>; tidying: readonly Piece[] } => {
    const reached = new Set(humans.flatMap(broughtAbout));
    const groups = new Map<string, Group>();
    const tidy: Piece[] = [];
    for (const { piece, object: own } of automation) {
      if (isCovered(piece, reached)) continue;
      const home = homeOf(piece, own);
      // A record with a state has a life that is seen here, and what a save of it sets off is part of the work on it:
      // such automation is of its object, beside the processes of the state fields. Without a state field it tidies.
      const ofObject = statesOf(own).length > 0 ? { object: own, field: null } : null;
      const about = home === null ? (begins(piece, own) ?? ofObject) : { object: own, field: home };
      if (about === null) {
        tidy.push(piece);
        continue;
      }
      const { object, field } = about;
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
    const inGroups = new Set([...walked.values()].flatMap(({ chain }) => broughtAbout(chain)));
    return { groups: walked, tidying: tidy.filter((piece) => !isCovered(piece, inGroups)) };
  };

  /**
   * The entry points of a group: its automation that no other automation of it sets off. What waits for a person to go
   * on with the record is one, and of automation that sets each other off the first by its key stands for all.
   */
  const entriesOf = (all: readonly Piece[], chain: Chain): Piece[] => {
    const leads = new Set(
      chain.links.flatMap(({ from, to, kind, aside }) =>
        aside || kind === 'step-left-to-a-user' ? [] : [`${from.piece} ${to}`],
      ),
    );
    const first = new Set(
      firstOf(
        all.map(({ key }) => key),
        (from, to) => leads.has(`${from} ${to}`),
      ),
    );
    return all.filter(({ key }) => first.has(key));
  };

  /** What is submitted with no object that is known: the approval process it names, or `null` where it names none. */
  const submitted = [
    ...opened,
    ...notStarted,
    ...automation.map(({ piece }) => piece),
    ...scheduledFlows(facts, pieces),
  ]
    .concat(inApex.map(({ piece }) => piece))
    .flatMap(({ acts }) => acts.flatMap(({ submit }) => (submit?.object === null ? [submit.process] : [])));
  /**
   * How sure it is that an approval process starts with the button. Code that submits records of an object that nobody
   * knows can be what submits to it, and then no user does.
   */
  const tierOfButton = ({ key }: Piece): ConfidenceTier => {
    const name = foldName(facts.approvals.get(key)?.name ?? '');
    return submitted.some((one) => one === null || foldName(one) === name) ? 'probable' : 'confirmed';
  };

  // An approval process that no chain reaches starts with the button. Its own chain then takes automation from the
  // groups, which can leave another one unreached, so this goes on until nothing changes.
  const approvals = [...facts.approvals.keys()].sort().flatMap((key) => pieces.of(key) ?? []);
  const buttons = new Map<ComponentKey, { readonly piece: Piece; readonly chain: Chain }>();
  let groups: Map<string, Group>;
  let tidying: readonly Piece[];
  for (;;) {
    const humans = [...screens, ...open, ...buttons.values()].map(({ chain }) => chain);
    ({ groups, tidying } = groupsOf(humans));
    const all = [...humans, ...[...groups.values()].flatMap(({ chain }) => chain ?? [])];
    const reached = new Set(all.flatMap((chain) => brings(chain)));
    const left = approvals.filter(({ key }) => !reached.has(key) && !buttons.has(key));
    if (left.length === 0) break;
    const chains = new Map(left.map((piece) => [piece.key, walker.from([piece], tierOfButton(piece))]));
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
    ...open.map(({ piece, chain, main, kind }) => processOf(piece, kind, chain, main)),
    ...[...buttons.values()].map(({ piece, chain }) =>
      processOf(piece, 'button', chain, piece.object ?? mainOfChain(chain), tierOfButton(piece)),
    ),
    ...[...groups.values()].map(({ key, object, field, pieces: all, chain: walked }): Process => {
      const chain = walked ?? walker.from(all);
      const entries = entriesOf(all, chain);
      return {
        key,
        chain,
        starts: entries.map((piece) => ({ kind: 'record-change', piece })),
        later: all.filter((piece) => !entries.includes(piece)),
        mainRecord: object,
        field,
        tier: 'confirmed',
      };
    }),
  ].flatMap((one) => one ?? []);
  const { processes, housekeeping } = withSchedules(found);
  return {
    processes: [...processes].sort(byKey),
    housekeeping: [...housekeeping, ...tidying].sort(byKey),
    withoutRecord: [...withoutRecord.values()].sort(byKey),
    notStarted,
  };

  function processOf(
    piece: Piece,
    kind: Start['kind'],
    chain: Chain,
    main: ComponentKey | null,
    tier: ConfidenceTier = 'confirmed',
  ): Process | null {
    if (main === null) return null;
    const key = `${piece.key}>${main}`;
    return { key, chain, starts: [{ kind, piece }], later: [], mainRecord: main, field: null, tier };
  }

  /** Puts each scheduled flow, and each scheduled or batch class, to the process whose state field it writes. */
  function withSchedules(before: readonly Process[]): {
    processes: readonly Process[];
    housekeeping: readonly Piece[];
  } {
    const list = new Map(before.map((one) => [one.key, one]));
    const cleans: Piece[] = [];
    const classes = inApex.flatMap(({ piece, kind }) => (kind === 'schedule' ? [piece] : []));
    /** Whether a person starts it. A group of automation can be without a state field as well. */
    const isOfPerson = ({ starts }: Process): boolean =>
      starts.some(({ kind }) => kind !== 'record-change' && kind !== 'schedule');
    for (const piece of [...scheduledFlows(facts, pieces), ...classes]) {
      const fields = writtenBy(piece.acts);
      const field = strongest(fields);
      const object = field === null ? undefined : stateFields.get(field)?.field.object;
      if (field === null || object === undefined) {
        (piece.acts.some(does) ? cleans : []).push(piece);
        if (!piece.acts.some(does)) withoutRecord.set(piece.key, piece);
        continue;
      }
      // Of several starts of a person that lead to the field, the schedule goes on with the one that leaves a value its
      // filter asks for. Where none or several do, nothing says which, and it is a process of its own.
      const humans = [...list.values()].filter(
        (one) => isOfPerson(one) && one.mainRecord === object && writtenBy(actsOf(one.chain)).includes(field),
      );
      const path = objects.field(field).name;
      const filter = facts.flows.get(piece.key)?.schedule?.condition;
      const asked = [...(filter === undefined ? [] : [filter]), ...piece.acts.map(({ when }) => when)].flatMap((one) =>
        valuesAskedFor(one, path),
      );
      const leaving = humans.filter((one) => {
        const left = valuesLeft(one.chain, field);
        return asked.some((value) => left.some((other) => objects.same(object, path, value, other) !== false));
      });
      const [only, more] = humans.length > 1 ? leaving : humans;
      const group = [...list.values()].find((one) => one.field === field);
      const joined = group ?? (more === undefined ? only : undefined);
      // In a process of a person the schedule is a later step. Among automation, and alone, it is where things start.
      const isLater = joined !== undefined && isOfPerson(joined);
      const starts = [...(joined?.starts ?? []), ...(isLater ? [] : [{ kind: 'schedule' as const, piece }])];
      const later = [...(joined?.later ?? []), ...(isLater ? [piece] : [])];
      const chain = walker.from([...starts.map((one) => one.piece), ...later]);
      list.set(
        joined?.key ?? field,
        joined === undefined
          ? { key: field, chain, starts, later, mainRecord: object, field, tier: 'confirmed' }
          : { ...joined, chain, starts, later },
      );
    }
    return { processes: [...list.values()], housekeeping: cleans };
  }
}

/** The flows that run at a time of their own, in the order of their keys. */
const scheduledFlows = ({ flows }: ProjectFacts, pieces: Pieces): Piece[] =>
  [...flows.values()]
    .filter(({ schedule }) => schedule !== null)
    .sort(byKey)
    .flatMap(({ key }) => pieces.of(key) ?? []);

interface Group {
  readonly key: string;
  readonly object: ComponentKey;
  readonly field: ComponentKey | null;
  readonly pieces: readonly Piece[];
  readonly chain: Chain | null;
}

/** The values that a condition asks for in a field of the record, given by its name. */
function valuesAskedFor(condition: Condition, path: string): string[] {
  return [...limitsOf(condition)].flatMap(([name, values]) =>
    name.startsWith('record:') && canonical(name.slice('record:'.length)) === canonical(path)
      ? values.flatMap((one) => one ?? [])
      : [],
  );
}

/** The values that a chain writes out for a field. */
const valuesLeft = (chain: Chain, field: ComponentKey): string[] =>
  actsOf(chain).flatMap(({ effect }) =>
    (effect?.fields ?? [])
      .filter((one) => one.field === field)
      .flatMap(({ values }) => values.flatMap((value) => (value.is === 'literal' ? [value.text] : []))),
  );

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

interface StartInApex {
  readonly piece: Piece;
  readonly kind: Start['kind'];
  /** Whether it writes in a way that nobody reads: from a script or through a form of Salesforce. */
  readonly isUnseen: boolean;
}

/**
 * The starts in Apex that no record sets off, each with the methods that run there taken together: a class that is open
 * to a caller outside the org, a scheduled or a batch class, and a page or a component that a user opens. A method that
 * only a flow, a page or a component calls belongs to those, and a component that only flows show belongs to them. So
 * does a batch class that other Apex starts, whatever it writes: nobody but its caller starts it, as far as is seen.
 */
function startsInApex({ apex }: ProjectFacts, pieces: Pieces): StartInApex[] {
  const whole = (key: ComponentKey): ComponentKey => (key.split('#')[0] ?? key) as ComponentKey;
  const found = new Map<string, { key: ComponentKey; kind: Start['kind']; methods: ApexStart[] }>();
  const add = (kind: Start['kind'], start: ApexStart): void => {
    // The class that runs, where the method stands in a class above it.
    const key = whole(start.of ?? start.member);
    const known = found.get(`${key} ${kind}`) ?? { key, kind, methods: [] };
    found.set(`${key} ${kind}`, known);
    known.methods.push(start);
  };
  const opened: StartInApex[] = [];
  const ofFlows = pieces.shownByFlows();
  for (const start of pieces.startsInApex()) {
    const { member, as, screen } = start;
    if (as.some((one) => OPEN_TO_OUTSIDE.has(one))) add('api', start);
    if (as.some((one) => RUNS_AT_ITS_TIME.has(one))) add('schedule', start);
    if (screen === undefined) continue;
    const { openedBy, kind, direct } = screen;
    if (ofFlows.has(member) && openedBy.every((one) => one.startsWith('Flow:'))) continue;
    const isUnseen = direct.some(({ how }) => how !== 'standard-controller');
    opened.push({ piece: pieces.ofScreen(screen), kind, isUnseen });
  }
  /** What each other start reaches of its own code and of the code it hands on. */
  const isBatch = ({
    kind,
    methods,
  }: {
    readonly kind: Start['kind'];
    readonly methods: readonly ApexStart[];
  }): boolean => kind === 'schedule' && methods.every(({ as }) => !as.includes('schedulable'));
  const batches = [...found.values()].filter(isBatch);
  const startedBy = (starts: readonly ApexStart[]): ReadonlySet<ComponentKey> =>
    new Set(starts.flatMap(({ member, of }) => reachFrom(apex, member, of).members.map((one) => one.member)));
  const byOthers = startedBy(
    pieces.startsInApex().filter(
      ({ by, as, callers }) =>
        // A method that is open to a component and that nothing calls starts nothing.
        (by !== 'open' && (by !== 'caller' || callers.length > 0)) ||
        as.some((one) => OPEN_TO_OUTSIDE.has(one) || one === 'schedulable'),
    ),
  );
  const open = batches.filter(({ methods }) => !methods.some(({ member }) => byOthers.has(member)));
  const reached = new Map(open.map(({ key, methods }) => [key, startedBy(methods)]));
  const first = new Set(
    firstOf(
      open.map(({ key }) => key),
      (from, to) =>
        open.some(({ key, methods }) => key === to && methods.some(({ member }) => reached.get(from)?.has(member))),
    ),
  );
  const own = [...found.values()].filter((one) => !isBatch(one) || first.has(one.key));
  const classes = own.map(({ key, kind, methods }) => ({
    piece: pieces.ofMethods(key, kind, methods.sort(byMember)),
    kind,
    isUnseen: false,
  }));
  const nameOf = ({ piece, kind }: StartInApex): string => `${piece.key} ${kind}`;
  return [...classes, ...opened].sort((one, other) => (nameOf(one) < nameOf(other) ? -1 : 1));
}

/**
 * The flows that a person starts: those with screens, and an orchestration that nothing starts by itself and whose steps
 * show screens to somebody. One that only other flows call belongs to them. `notStarted` has every other flow that
 * nothing starts, and those that only such a flow calls.
 */
function flowsOfPeople(
  { flows, people }: ProjectFacts,
  pieces: Pieces,
): { readonly starts: readonly Piece[]; readonly notStarted: readonly Piece[] } {
  const active = [...flows.values()].filter(({ key }) => pieces.of(key) !== null).sort(byKey);
  const calls = new Map(active.map((one) => [one.key, new Set(pieces.callsOf(one))]));
  const called = new Set([...calls].flatMap(([from, to]) => [...to].filter((one) => one !== from)));
  const byApex = pieces.startedByApex();
  const isAutomatic = ({ key, listener, schedule }: FlowFacts): boolean =>
    listener !== null || schedule !== null || byApex.has(key);
  const isOpened = (one: FlowFacts): boolean =>
    one.onScreen
      ? people.opened.has(one.key) || !called.has(one.key)
      : pieces.runsScreens(one) && !called.has(one.key) && !isAutomatic(one);
  const reached = new Set<ComponentKey>();
  // A set goes on through what is added to it while it is read.
  const reach = (from: readonly FlowFacts[]): void => {
    const open = new Set(from.map(({ key }) => key));
    for (const key of open) {
      reached.add(key);
      for (const one of calls.get(key) ?? []) open.add(one);
    }
  };
  const starts = active.filter((one) => isAutomatic(one) || isOpened(one));
  reach(starts);
  // Called by nothing that starts: flows that call each other, or one that a flow with no start of its own calls.
  const left = active.filter((one) => one.onScreen && !reached.has(one.key));
  const first = firstOf(
    left.map(({ key }) => key),
    (from, to) => calls.get(from)?.has(to) === true,
  );
  reach(left);
  const pieceOf = ({ key }: FlowFacts): readonly Piece[] => {
    const piece = pieces.of(key);
    return piece === null ? [] : [piece];
  };
  return {
    starts: active
      .filter((one) => (one.listener === null && one.schedule === null && isOpened(one)) || first.includes(one.key))
      .flatMap(pieceOf),
    notStarted: active.filter(({ key }) => !reached.has(key)).flatMap(pieceOf),
  };
}
