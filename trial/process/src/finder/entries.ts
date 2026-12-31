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
import { fieldOf, isSetup, nameIn, type Effect } from '../facts/model.ts';
import type { StateField } from '../facts/state-fields.ts';
import type { Value } from '../facts/values.ts';
import type { Start } from '../report.ts';
import { actsOnWay, does, type Act, type Piece, type Pieces } from './acts.ts';
import type { Chain, Walker } from './chain.ts';
import { fieldsComeTo, namesState } from './telling.ts';
import { isLog, NO_NAME, nameOfStart, speaksOf, WordList, wordsIn, type StartName } from './words.ts';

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
  /** What would be a process if anybody could open it, and nobody can (`ScreenFacts.shut`). */
  readonly unreachable: readonly Piece[];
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
 * The records that go with another one, as Salesforce has them for every org: activities, mails, posts, notes and files,
 * the people of a team or with a role in a record, and the ways to reach a person. A flow that sets a status and leaves a task behind is about the record with the status.
 */
const GOES_WITH: ReadonlySet<string> = new Set([
  'accountcontactrelation',
  'accountcontactrole',
  'accountteammember',
  'attachment',
  'casecomment',
  'casecontactrole',
  'caseteammember',
  'contactpointaddress',
  'contactpointconsent',
  'contactpointemail',
  'contactpointphone',
  'contentdocument',
  'contentdocumentlink',
  'contentnote',
  'contentversion',
  'contractcontactrole',
  'emailmessage',
  'entitysubscription',
  'event',
  'feedcomment',
  'feeditem',
  'note',
  'opportunitycontactrole',
  'opportunityteammember',
  'task',
  'topicassignment',
]);
/** Of these, what somebody has to do. A note or a post leaves no work behind. */
const ACTIVITIES: ReadonlySet<string> = new Set(['event', 'task']);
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

const nameOf = ({ key, label }: Piece): StartName => nameOfStart([label ?? '', nameIn(key)]);

/** An object that an act writes a record of, or submits one of. */
interface Written {
  readonly act: Act;
  readonly object: ComponentKey;
}

export function findProcesses(facts: ProjectFacts, pieces: Pieces, walker: Walker): Processes {
  const { objects, stateFields } = facts;
  const withoutRecord = new Map<ComponentKey, Piece>();
  // Both are asked for each start and each record it writes, so they are worked out once.
  const statesByObject = new Map<ComponentKey, StateField[]>();
  for (const one of stateFields.values())
    statesByObject.set(one.field.object, [...(statesByObject.get(one.field.object) ?? []), one]);
  const statesOf = (object: ComponentKey): readonly StateField[] => statesByObject.get(object) ?? [];
  const mastersOf = new Map<ComponentKey, Set<ComponentKey>>();
  const allFields = objects.fieldsWithFiles();
  for (const { object, isDetail, leadsTo } of allFields)
    if (isDetail) mastersOf.set(object, new Set([...(mastersOf.get(object) ?? []), ...leadsTo]));
  const isDetailOf = (object: ComponentKey, master: ComponentKey): boolean =>
    mastersOf.get(object)?.has(master) === true;
  /** The objects whose records somebody answers, or that come in several kinds. */
  const handled = new Set(
    [...facts.approvals.values(), ...objects.recordTypes.values()].flatMap((one) => (one.active ? [one.object] : [])),
  );
  /**
   * With how many words the name of a start speaks of an object. One with all the words of `Waiver_Step__c` has those of
   * `Waiver__c` too, and speaks of the step.
   */
  const heardOf = (name: StartName, object: ComponentKey): number => {
    const own = wordsIn(objects.nameOf(object));
    return speaksOf(name, own) ? own.length : 0;
  };
  const waitedFor = fieldsComeTo(facts.listeners);
  /** The objects with a picklist that says how far a record has come, by its name or since automation waits for that. */
  const withProgress = new Set(
    allFields.flatMap(({ key, kind, name, object }) =>
      kind === 'picklist' && (namesState(name) || waitedFor.has(key)) ? [object] : [],
    ),
  );
  /**
   * Whether an object only keeps what programs did, so that nobody works on its records: by its name, and only where
   * nothing says otherwise. It has no state, no record types and no approval process, and the start of a person that
   * writes it, `name`, does not speak of it: "Log a call" is about the log of the call.
   */
  const isOnlyLog = (object: ComponentKey, name: StartName = NO_NAME): boolean => {
    return (
      isLog(objects.nameOf(object)) &&
      statesOf(object).length === 0 &&
      !handled.has(object) &&
      heardOf(name, object) === 0
    );
  };
  /**
   * Whether a user fills in the records of an object on the screens of a start: more of the answers go there than into
   * any other object. The hours that somebody enters are his work, whatever the name of their object is. A log of a change
   * that keeps some of the answers beside the change is still a log.
   */
  const isFilledIn = (object: ComponentKey, acts: readonly Act[]): boolean => {
    const answers = new Map<ComponentKey, Set<string>>();
    for (const { effect } of acts) {
      if (effect?.object == null) continue;
      const known = answers.get(effect.object) ?? new Set<string>();
      for (const { values } of effect.fields)
        for (const { asked } of values) if (asked !== undefined) known.add(foldName(asked));
      answers.set(effect.object, known);
    }
    const own = answers.get(object)?.size ?? 0;
    return own > 0 && [...answers].every(([other, { size }]) => other === object || size < own);
  };
  /** Whether an object holds how the org is set up: a custom setting, or a type of custom metadata. */
  const isOfSetup = (object: ComponentKey): boolean =>
    objects.objects.get(object)?.isSetting === true || nameIn(object).endsWith('__mdt');
  /** Whether what happens to a record of an object is a part of a process about `main`, as far as the two are known. */
  const isWithin = (object: ComponentKey | undefined, main: ComponentKey | null): boolean =>
    object === undefined || main === null || main === object || goesWith(object) || isDetailOf(object, main);

  /**
   * The object that decides, of those some acts write, in the order they write them: one with a state field, one that
   * is no detail of another, the one that the name of the start speaks of, one whose code the fewest starts share, the
   * last. A helper that many share, such as one that keeps a log, says the least of what a start is about. `details`
   * has the objects whose records were given the id of another record.
   */
  const deciding = (
    written: readonly Written[],
    name: StartName,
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
    const named = left.map((object) => ({ object, count: heardOf(name, object) })).filter(({ count }) => count > 0);
    const most = Math.max(...named.map(({ count }) => count));
    const [spokenOf, others] = named.filter(({ count }) => count === most);
    if (spokenOf !== undefined && others === undefined) return spokenOf.object;
    const least = Math.min(...left.map(sharedBy));
    return left.find((object) => sharedBy(object) === least) ?? null;
  };
  /**
   * The object that some acts are about: one they create, or else one they update, or else one they submit. `name` is
   * that of the start.
   */
  const mainOf = (acts: readonly Act[], name: StartName = NO_NAME): ComponentKey | null => {
    // What a start keeps in a setting is no record of its own, but where that is all it is about, as on a page for setup.
    const others = acts.filter(({ effect }) => effect?.object == null || !isOfSetup(effect.object));
    return mainOfThese(others, name) ?? (others.length < acts.length ? mainOfThese(acts, name) : null);
  };
  const mainOfThese = (acts: readonly Act[], name: StartName): ComponentKey | null => {
    const writing = (event: 'create' | 'update'): Written[] =>
      acts.flatMap((act) => {
        const { effect } = act;
        return effect?.object != null && effect.events.includes(event) && !isEvent(effect.object)
          ? [{ act, object: effect.object }]
          : [];
      });
    const updated = writing('update');
    const creates = writing('create');
    // An activity, a note, a file, a post or a share goes with a record, wherever the start writes any other record. A
    // log of what a program did does too, but not one that a user fills in.
    const own = creates.filter(
      ({ object }) => !goesWith(object) && (!isOnlyLog(object, name) || isFilledIn(object, acts)),
    );
    const moved = new Set(
      updated.flatMap(({ act, object }) =>
        act.effect?.fields.some(({ field }) => stateFields.has(field)) ? object : [],
      ),
    );
    /** Whether an act only leaves something without a state beside a record that the start moves, as a survey does. */
    const isBeside = ({ act, object }: Written): boolean => {
      if (statesOf(object).length > 0 || moved.has(object)) return false;
      const [of] = (act.effect?.fields ?? [])
        .flatMap(({ field }) => objects.field(field).leadsTo)
        .filter((one) => moved.has(one));
      // Where the name speaks of what is new and less of the other one, as in "Ask for a survey", it is about that.
      return of !== undefined && heardOf(name, object) <= heardOf(name, of);
    };
    // A detail of a record that is there already is a part of that record, and no record of its own.
    const made = (own.length > 0 || updated.length > 0 ? own : creates).filter(
      (one) => !updated.some((other) => isDetailOf(one.object, other.object)) && !isBeside(one),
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
      deciding(made, name, details) ??
      deciding(updated, name) ??
      deciding(
        acts.flatMap((act) => (act.submit?.object == null ? [] : [{ act, object: act.submit.object }])),
        name,
      )
    );
  };
  /** Of some acts that write a record, those in the code that the fewest starts reach. Its own is what one reaches alone. */
  const ownOf = (acts: readonly Act[]): readonly Act[] => {
    const writing = acts.filter(
      ({ effect }) =>
        effect?.object != null && !goesWith(effect.object) && !isEvent(effect.object) && !isOfSetup(effect.object),
    );
    const least = Math.max(1, Math.min(...writing.map(({ shared }) => shared)));
    return acts.filter(({ shared }) => shared <= least);
  };
  /**
   * Whether the record a start writes in its own code says more of it than the one that all its code is about. It does
   * not where only the other one has a state or is what the name of the start speaks of, and not where only the other one
   * is created, unless only the own one has a state: then a service that many starts share does the work, and the code of
   * the start keeps something beside it. A record that a start moves says more than a line of its history that is new.
   */
  const saysMore = (own: ComponentKey, main: ComponentKey, acts: readonly Act[], name: StartName): boolean => {
    const isCreated = (object: ComponentKey): boolean =>
      acts.some(({ effect }) => effect?.object === object && effect.events.includes('create'));
    const [hasState, otherHasState] = [statesOf(own).length > 0, statesOf(main).length > 0];
    return (
      (hasState || !otherHasState) &&
      (isCreated(own) || !isCreated(main) || (hasState && !otherHasState)) &&
      heardOf(name, own) >= heardOf(name, main)
    );
  };
  const mainOfChain = (chain: Chain, piece: Piece): ComponentKey | null => {
    const deepest = Math.max(0, ...chain.visits.map(({ depth }) => depth));
    for (let depth = 0; depth <= deepest; depth++) {
      // What a start writes itself and through the Apex it calls stands at one depth. What only few starts reach says
      // the most of this one: a helper that many starts call writes the same record for each of them.
      const acts = actsAt(chain, depth);
      const own = mainOf(ownOf(acts), nameOf(piece));
      const main = mainOf(acts, nameOf(piece));
      if (own !== null && (main === null || saysMore(own, main, acts, nameOf(piece)))) return own;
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

  /**
   * The record that a user answers in a screen flow: two ways of an answer, picked, ticked or typed, give one state field
   * of a stored record different values, such as "Approve" and "Reject". What only one of the ways creates, such as the
   * order after an approval, does not decide there. `null` where the flow is no such answer.
   */
  const answeredIn = (piece: Piece, main: ComponentKey): ComponentKey | null => {
    for (const decision of piece.acts) {
      if (decision.kind !== 'decision') continue;
      if (!decision.rules.some(({ condition }) => choicesAskedFor(condition, null).length > 0)) continue;
      const ways = ownActsOfWays(piece, decision);
      const others = piece.acts.filter((act) => !ways.some((acts) => acts.includes(act)));
      if (objectsOf(others).has(main) || ways.filter((acts) => objectsOf(acts).has(main)).length !== 1) continue;
      /** The values of each state field, with the way that gives each. */
      const given = new Map<ComponentKey, Map<string, number>>();
      for (const [way, { effect }] of ways.flatMap((acts, index) => acts.map((act) => [index, act] as const))) {
        if (effect === null || effect.events.includes('create')) continue;
        for (const { field, values } of effect.fields.filter((one) => stateFields.has(one.field))) {
          const known = given.get(field) ?? new Map<string, number>();
          for (const one of values) if (one.is === 'literal') known.set(foldName(one.text), way);
          given.set(field, known);
        }
      }
      const answer = strongest([...given].flatMap(([field, by]) => (new Set(by.values()).size > 1 ? [field] : [])));
      if (answer !== null) return objects.field(answer).object;
    }
    return null;
  };

  const { starts: opened, notStarted } = flowsOfPeople(facts, pieces);
  const screens = opened.flatMap((whole) => {
    const found = new Map<ComponentKey, { piece: Piece; chain: Chain; main: ComponentKey }>();
    const name = nameOf(whole);
    /** The record that some acts are about, where it is one that somebody would start for. */
    const about = (acts: readonly Act[]): ComponentKey | null => {
      const main = mainOf(acts, name);
      if (main === null || goesWith(main)) return null;
      return isOnlyLog(main, name) && !isFilledIn(main, acts) ? null : main;
    };
    const isPart = (one: ComponentKey, other: ComponentKey): boolean =>
      isDetailOf(one, other) || isDetailOf(other, one);
    for (const one of byChoice(whole, about, isPart)) {
      const chain = walker.from([one]);
      const written = mainOfChain(chain, one);
      const main = written === null ? null : (answeredIn(one, written) ?? written);
      const known = main === null ? undefined : found.get(main);
      // Two choices about one record are two ways of one process.
      const ids = new Set([...(known?.piece.acts ?? []), ...one.acts].map(({ id }) => id));
      const piece = known === undefined ? one : { ...whole, acts: whole.acts.filter(({ id }) => ids.has(id)) };
      if (main !== null) found.set(main, { piece, chain: known === undefined ? chain : walker.from([piece]), main });
    }
    if (found.size === 0) withoutRecord.set(whole.key, whole);
    return [...found.values()];
  });

  // A screen flow that one other flow calls, and that is about a record of its own, is a process as well as a part of its
  // caller. A person comes to it through the caller, so that is a start of it too. One that several flows call is a
  // helper of them all.
  const calledFlows = calledByOne(facts, pieces).flatMap((piece) => {
    const callers = opened.filter((one) => one !== piece && one.runs.has(piece.key));
    const chain = walker.from([piece]);
    const main = mainOfChain(chain, piece);
    const isPart = screens.some(
      (one) => one.piece.runs.has(piece.key) && main !== null && (one.main === main || isDetailOf(main, one.main)),
    );
    if (main === null || callers.length === 0 || goesWith(main) || isPart || opened.includes(piece)) return [];
    return [{ piece, callers, chain, main }];
  });

  // A class that a caller outside the org can call, a page and a component are starts as a screen flow is, where what
  // they run writes a record.
  const inApex = startsInApex(facts, pieces);
  const unreachable: Piece[] = [];
  const open = inApex.flatMap(({ piece, kind, isUnseen }) => {
    if (kind === 'schedule' || kind === 'record-change') return [];
    const chain = walker.from([piece]);
    const main = mainOfChain(chain, piece);
    if (main !== null && facts.apex.screens.get(piece.key)?.shut === true) {
      unreachable.push(piece);
      return [];
    }
    if (main !== null) return [{ piece, chain, main, kind }];
    // A page or a component that only reads is no start at all. One that writes where nobody sees it is one of which
    // no record is known, and so is a class that data names: somebody set it up to run.
    if (kind === 'api' || isUnseen || piece.byName === true || piece.acts.some(does))
      withoutRecord.set(piece.key, piece);
    return [];
  });

  /** The automation that a record sets off, with the object it is about. */
  const listening = [...new Set(facts.listeners.map(({ component }) => component))].sort().flatMap((key) => {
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

  // A class that a trigger makes by a name is automation too. Which record sets it off stands in the data that names it,
  // so it is about what it writes.
  const named = inApex.flatMap(({ piece, kind }) => {
    if (kind !== 'record-change') return [];
    const object = mainOf(ownOf(piece.acts)) ?? mainOf(piece.acts);
    if (object === null) withoutRecord.set(piece.key, piece);
    return object === null ? [] : [{ piece, object }];
  });
  const automation = [...listening, ...named];

  /**
   * Whether an act leaves a record that somebody has to work on: no log, and nothing that only goes with another one or
   * is a part of the record at hand, `own`.
   */
  const makesWork = ({ effect }: Act, own: ComponentKey | null): boolean => {
    const object = effect?.object ?? null;
    if (object === null || effect?.save !== 'own' || !effect.events.includes('create')) return false;
    if (own !== null && (object === own || isDetailOf(object, own))) return false;
    if (isOfSetup(object) || isEvent(object) || isOnlyLog(object) || isCopy(effect)) return false;
    return !goesWith(object) || ACTIVITIES.has(nameIn(object));
  };
  /**
   * Whether a new record only keeps what another one holds, such as a snapshot of it: a field is copied that is no link
   * and no name, and nothing says that somebody works on the new one. It gets no owner and no value of a picklist, has
   * no state, no picklist that could be one and no kinds, and is of an object of the project: a task or a case is there
   * to be worked on.
   */
  const isCopy = ({ object, fields }: Effect): boolean =>
    object !== null &&
    nameIn(object).endsWith('__c') &&
    statesOf(object).length === 0 &&
    !withProgress.has(object) &&
    !handled.has(object) &&
    fields.some(
      ({ field, values }) =>
        objects.field(field).leadsTo.length === 0 &&
        values.some((one) => !/(^|\.)(id|name)$/i.test(copiedFrom(one) ?? 'id')),
    ) &&
    !fields.some(
      ({ field, path, values }) =>
        foldName(path) === 'ownerid' ||
        (objects.field(field).kind === 'picklist' && values.some(({ is }) => is === 'literal')),
    );
  /**
   * Whether an act hands a record that is there already to another owner. One that takes over the owner of another
   * record only keeps the two in step.
   */
  const handsOn = ({ effect }: Act): boolean =>
    effect?.object != null &&
    !(effect.save === 'own' && effect.events.includes('create')) &&
    effect.fields.some(
      ({ path, values }) =>
        foldName(path) === 'ownerid' &&
        (values.length === 0 || values.some((one) => !/(^|\.)owner\.?id$/i.test(copiedFrom(one) ?? ''))),
    );

  /**
   * What automation without a state field of its own begins: a record of an object with a state field that it creates or
   * moves on, or a record that it submits for approval. `null` where it only tidies.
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
    if (submitted != null) {
      const object = submitted.object ?? own;
      return { object, field: strongest(fieldsOf(object)) };
    }
    const moved = strongest(writtenBy(piece.acts));
    return moved === null ? null : { object: objects.field(moved).object, field: moved };
  };

  /**
   * The groups of the automation that no start of a person reaches, by object and state field, and the automation among
   * it that is about no state and begins nothing. There is no group without a state field, but for a record submitted
   * and for work that is left to somebody.
   *
   * Automation of an object with a state that a start about another record sets off is a later step there. The life of
   * its own record is a process all the same, unless that record is a part of the other one.
   */
  const groupsOf = (humans: readonly Human[]): { groups: Map<string, Group>; tidying: readonly Piece[] } => {
    const reached = new Set(humans.flatMap(({ chain }) => broughtAbout(chain)));
    const known = new Map<ComponentKey, ReadonlySet<string>>();
    const reachedAt = (object: ComponentKey): ReadonlySet<string> => {
      const found =
        known.get(object) ??
        new Set(humans.flatMap(({ chain, main }) => (isWithin(object, main) ? broughtAbout(chain) : [])));
      known.set(object, found);
      return found;
    };
    const groups = new Map<string, Group>();
    const tidy: Piece[] = [];
    for (const { piece, object: own } of automation) {
      const home = homeOf(piece, own);
      if (isCovered(piece, home === null ? reached : reachedAt(own))) continue;
      // A record with a state has a life that is seen here, and what a save of it sets off is part of the work on it:
      // such automation is of its object, beside the processes of the state fields. Without a state field it tidies.
      const ofObject = statesOf(own).length > 0 ? { object: own, field: null } : null;
      // Without any state, automation that leaves work to somebody is more than tidying. Code that several starts share
      // says nothing of this one.
      const leaves = piece.acts.some((act) => act.shared < 2 && (makesWork(act, own) || handsOn(act)));
      const ofWork = leaves ? { object: own, field: null } : null;
      const about = home === null ? (begins(piece, own) ?? ofObject ?? ofWork) : { object: own, field: home };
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
   * How sure it is that an approval process starts with the button. Something that leads to it can be what submits to it,
   * and so can code that submits records of an object that nobody knows. Then no user does.
   */
  const tierOfButton = ({ key }: Piece): ConfidenceTier => {
    if (comeTo.has(key)) return 'probable';
    const name = foldName(facts.approvals.get(key)?.name ?? '');
    return submitted.some((one) => one === null || foldName(one) === name) ? 'probable' : 'confirmed';
  };

  // An approval process that no chain reaches starts with the button. Its own chain then takes automation from the
  // groups, which can leave another one unreached, so this goes on until nothing changes.
  const approvals = [...facts.approvals.keys()].sort().flatMap((key) => pieces.of(key) ?? []);
  const buttons = new Map<ComponentKey, { readonly piece: Piece; readonly chain: Chain }>();
  /** The approval processes that something leads to, whatever it is about. */
  const comeTo = new Set<ComponentKey>();
  let groups: Map<string, Group>;
  let tidying: readonly Piece[];
  for (;;) {
    const humans: Human[] = [
      ...screens,
      ...calledFlows,
      ...open,
      ...[...buttons.values()].map(({ piece, chain }) => ({ chain, main: piece.object })),
    ];
    ({ groups, tidying } = groupsOf(humans));
    const automatic = [...groups.values()].flatMap(({ chain, object }) =>
      chain === null ? [] : [{ chain, main: object }],
    );
    const all = [...humans, ...automatic];
    // One that a process about another record comes to is a step there, and still what somebody decides about its own.
    const reached = new Set(
      all.flatMap(({ chain, main }) => brings(chain).filter((key) => isWithin(facts.approvals.get(key)?.object, main))),
    );
    for (const key of all.flatMap(({ chain }) => brings(chain))) comeTo.add(key);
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
    ...calledFlows.map(({ piece, callers, chain, main }): Process => ({
      key: `${piece.key}>${main}`,
      chain,
      starts: [piece, ...callers].map((one) => ({ kind: 'screen-flow', piece: one })),
      later: [],
      mainRecord: main,
      field: null,
      tier: 'confirmed',
    })),
    ...open.map(({ piece, chain, main, kind }) => processOf(piece, kind, chain, main)),
    ...[...buttons.values()].map(({ piece, chain }) =>
      processOf(piece, 'button', chain, piece.object ?? mainOfChain(chain, piece), tierOfButton(piece)),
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
    unreachable: unreachable.sort(byKey),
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

  /**
   * The record that a schedule without a state field works on: one it creates for somebody, one it submits, or else one
   * that it hands to another owner. Where all it leaves is an activity, it is about the record it goes through. `null`
   * where it only tidies: it corrects a field, adds something up, keeps a log or deletes. A value of a picklist says
   * nothing of its own: a job that works out a level every night writes several of them.
   */
  function workOf(piece: Piece): ComponentKey | null {
    const made = piece.acts.filter((act) => makesWork(act, null));
    const own = made.filter(({ effect }) => effect?.object != null && !goesWith(effect.object));
    const others = piece.acts.filter((act) => act.submit !== null || handsOn(act));
    const main = own.length > 0 ? mainOf(own) : mainOf(others);
    if (main === null) return made.length === 0 ? null : (goesThrough(piece) ?? mainOf(made));
    // The parts that a schedule adds to a record are of that record.
    return piece.object !== null && isDetailOf(main, piece.object) ? piece.object : main;
  }
  /**
   * The object whose records a schedule goes through: that of its start, of its first lookup, or the one of which its
   * code reads the most fields.
   */
  function goesThrough(piece: Piece): ComponentKey | null {
    if (piece.object !== null) return piece.object;
    const isAbout = (object: ComponentKey): boolean =>
      !goesWith(object) && !isSetup(object) && !isOfSetup(object) && facts.exports.of(object) === null;
    const looked = piece.acts.flatMap(({ step }) => step?.lookup?.object ?? []).find(isAbout);
    if (looked !== undefined) return looked;
    const read = new Set([...piece.members].flatMap((member) => facts.apex.members.get(member)?.reads ?? []));
    const counts = new Map<ComponentKey, number>();
    for (const field of read) {
      const { object } = objects.field(field);
      if (isAbout(object)) counts.set(object, (counts.get(object) ?? 0) + 1);
    }
    const most = Math.max(...counts.values());
    const [only, more] = [...counts].filter(([, count]) => count === most);
    return only === undefined || more !== undefined ? null : only[0];
  }

  /**
   * Puts each scheduled flow, and each scheduled or batch class, to the process whose state field it writes. One that
   * writes none and leaves work to somebody is a process of its own.
   */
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
        const main = workOf(piece);
        const own = main === null ? null : processOf(piece, 'schedule', walker.from([piece]), main);
        if (own !== null) {
          // A class that is open to a caller as well has a process of its own for each.
          const key = list.has(own.key) ? `${own.key} schedule` : own.key;
          list.set(key, { ...own, key });
        } else if (piece.acts.some(does)) cleans.push(piece);
        else withoutRecord.set(piece.key, piece);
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

/**
 * The path by which a value is taken from a field of a record, `null` where it is something else. Of Apex the facts keep
 * the words of the code, `one.OwnerId`. What starts with a "$" is a resource of a flow and no record.
 */
const copiedFrom = (value: Value): string | null =>
  value.is === 'field' ? value.path : value.is === 'not-known' && /^\w+\./.test(value.text) ? value.text : null;

/** The flows that run at a time of their own, in the order of their keys. */
const scheduledFlows = ({ flows }: ProjectFacts, pieces: Pieces): Piece[] =>
  [...flows.values()]
    .filter(({ schedule }) => schedule !== null)
    .sort(byKey)
    .flatMap(({ key }) => pieces.of(key) ?? []);

/** The chain of a start of a person, with its main record. */
interface Human {
  readonly chain: Chain;
  readonly main: ComponentKey | null;
}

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

/** What answers a question, and is no kind of work that a user picks from a menu. */
const YES_OR_NO = new WordList(['false', 'no', 'true', 'yes']);

/** The fields of the screens of a piece that offer a user some choices, by their folded names. */
const choicesIn = ({ acts }: Piece): ReadonlySet<string> =>
  new Set(
    acts.flatMap(({ step }) =>
      (step?.asks ?? []).flatMap(({ name, choices }) => (choices.length === 0 ? [] : [foldName(name)])),
    ),
  );

/**
 * The choices of a user that a condition asks for: a field of a screen that offers some (`offered`) is held against a
 * value that is written out. What a user types or ticks is no such choice, and counts where `offered` is `null`.
 */
function choicesAskedFor(condition: Condition, offered: ReadonlySet<string> | null): string[] {
  if (condition.is === 'all' || condition.is === 'any')
    return condition.of.flatMap((one) => choicesAskedFor(one, offered));
  if (condition.is === 'not' || condition.is === 'came') return choicesAskedFor(condition.of, offered);
  if (condition.is !== 'test') return [];
  const { left, right } = condition;
  const held = (one: Value, value: Value): string[] =>
    one.asked !== undefined && offered?.has(foldName(one.asked)) !== false && value.is === 'literal'
      ? [foldName(value.text)]
      : [];
  return [...held(left, right), ...held(right, left)];
}

/** What a piece does on each way of a decision and on no other one. */
function ownActsOfWays(piece: Piece, decision: Act): readonly (readonly Act[])[] {
  const leads = new Set([
    ...decision.rules.map(({ to }) => to),
    ...(decision.step?.ways ?? []).flatMap(({ way, to }) => (way === 'otherwise' ? [to] : [])),
  ]);
  const ways = [...leads].map((to) => new Set(actsOnWay(piece, decision, to)));
  return ways.map((acts, at) => [...acts].filter((act) => !ways.some((one, other) => other !== at && one.has(act))));
}

/** The objects that some acts write or submit a record of, without what only goes with another record. */
const objectsOf = (acts: readonly Act[]): ReadonlySet<ComponentKey> =>
  new Set(
    acts
      .flatMap(({ effect, submit }) => [effect?.object ?? [], submit?.object ?? []].flat())
      .filter((one) => !goesWith(one)),
  );

/**
 * A screen flow as the starts it stands for. Where a user picks one of some choices, each leads to a record of another
 * object, and nothing beside the choices writes a record, it is several starts behind one screen: one for each object,
 * without what only the other choices do. Any other flow is one start.
 *
 * `about` gives the record that some acts are about, or `null` where nobody would start for it. Two ways that write the
 * same object, or of which one writes a part of what the other one writes (`isPart`), are two answers in one piece of
 * work, such as "Approve" and "Reject".
 */
function byChoice(
  piece: Piece,
  about: (acts: readonly Act[]) => ComponentKey | null,
  isPart: (one: ComponentKey, other: ComponentKey) => boolean,
): Piece[] {
  const offered = choicesIn(piece);
  for (const [index, decision] of piece.acts.entries()) {
    if (decision.kind !== 'decision') continue;
    const asked = decision.rules.flatMap(({ condition }) => choicesAskedFor(condition, offered));
    if (!asked.some((one) => !YES_OR_NO.has(one))) continue;
    const ways = ownActsOfWays(piece, decision).map((own) => ({ own, main: about(own), writes: objectsOf(own) }));
    const objects = new Set(ways.flatMap(({ main }) => main ?? []));
    const chosen = new Set(ways.flatMap(({ own }) => own));
    // What the flow does before it comes to the choice stands beside it, also where a choice leads back there.
    const beside = piece.acts.filter((act, at) => at < index || !chosen.has(act));
    if (objects.size < 2 || about(beside) !== null) continue;
    const isOneWork = ways.some(({ main, writes }) =>
      ways.some(
        (other) =>
          main !== null &&
          other.main !== null &&
          other.main !== main &&
          (isPart(main, other.main) || [...writes].some((one) => other.writes.has(one))),
      ),
    );
    if (isOneWork) continue;
    return [...objects].flatMap((object) => {
      const others = new Set(ways.flatMap(({ own, main }) => (main === null || main === object ? [] : own)));
      return byChoice({ ...piece, acts: piece.acts.filter((act) => !others.has(act)) }, about, isPart);
    });
  }
  return [piece];
}

/**
 * How something starts that others make by a name: where a trigger is among them, by the record that sets that off. What
 * makes it can be made by a name itself, and two of them can make each other.
 */
function kindOfMaker(from: readonly ApexStart[]): Start['kind'] {
  const makers = new Set(from);
  const all = new Set<Start['kind']>();
  // A set gives what is added while it is walked, too.
  for (const one of makers) {
    if (one.from !== undefined) for (const maker of one.from) makers.add(maker);
    else if (one.by === 'trigger') all.add('record-change');
    else if (one.by === 'page' || one.by === 'component') all.add(one.by);
    else all.add(one.as.some((as) => RUNS_AT_ITS_TIME.has(as)) ? 'schedule' : 'api');
  }
  return (['record-change', 'page', 'component', 'api'] as const).find((one) => all.has(one)) ?? 'schedule';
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
    // A class that a trigger, a job or a page makes by a name starts as those do.
    if (start.from !== undefined) add(kindOfMaker(start.from), start);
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
  }): boolean =>
    kind === 'schedule' && methods.every(({ as, from }) => from === undefined && !as.includes('schedulable'));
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

/** The flows with screens that exactly one other flow calls, in the order of their keys. */
function calledByOne({ flows }: ProjectFacts, pieces: Pieces): Piece[] {
  const callers = new Map<ComponentKey, Set<ComponentKey>>();
  for (const flow of flows.values()) {
    if (pieces.of(flow.key) === null) continue;
    for (const to of pieces.callsOf(flow))
      if (to !== flow.key) callers.set(to, (callers.get(to) ?? new Set()).add(flow.key));
  }
  return [...callers]
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .flatMap(([key, by]) => (by.size === 1 && flows.get(key)?.onScreen === true ? (pieces.of(key) ?? []) : []));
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
