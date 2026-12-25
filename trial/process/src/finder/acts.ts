/**
 * One form for everything that automation does, whichever kind it is: a flow with the flows it calls, a workflow rule, an
 * approval process, a trigger with the classes behind it. The walk along a chain (`chain.ts`) reads nothing else.
 *
 * A flow that another one calls is no piece of its own. Its elements stand in the caller, once for each call, with what
 * the caller hands over in place of its input variables. So a subflow that sets a status it is given sets that status,
 * and one that works on a record it is handed works on the record of the caller.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier } from '../../../../packages/engine/src/core/references.ts';
import { reachFrom, startsOf, type ApexReach, type ApexStart } from '../facts/apex-graph.ts';
import { effectsOfApproval, type ApprovalFacts } from '../facts/approvals.ts';
import { all, ALWAYS, open, type Condition } from '../facts/conditions.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import type { FlowFacts, FlowInputValue, FlowStageStep, FlowStep, Hands, LookupTest, Submit } from '../facts/flows.ts';
import { keyOf, weakest, type Effect, type Listener, type Place } from '../facts/model.ts';
import type { ScreenFacts } from '../facts/pages.ts';
import { notKnown, type Value } from '../facts/values.ts';
import { effectsOfRule, knownWhere, type RuleFacts } from '../facts/workflows.ts';

/** What an act is in a report, with two more: a decision gives branches, and a lookup can give variants. */
type ActKind =
  'screen' | 'create' | 'update' | 'delete' | 'submit' | 'approve' | 'send' | 'call' | 'decision' | 'lookup';

export interface Act {
  /** One name for the act in its piece. */
  readonly id: string;
  /** The automation that runs, which a record or a person sets off. */
  readonly piece: ComponentKey;
  /** The flow, the rule or the approval process it stands in: the piece, or a flow the piece calls. */
  readonly component: ComponentKey;
  /** The element or the component that a report names. */
  readonly key: ComponentKey;
  readonly kind: ActKind;
  readonly label: string | null;
  readonly place: Place;
  /** What holds when the piece comes to it, as far as the start, the decisions and the callers say so. */
  readonly when: Condition;
  readonly later: boolean;
  /** The tier of the calls on the way to it. */
  readonly tier: ConfidenceTier;
  readonly effect: Effect | null;
  readonly submit: Submit | null;
  /** The record it writes or submits: the one that set the piece off, a row of a lookup, or one the piece created. */
  readonly record: string | null;
  /** The step of the flow. Its values are those of the flow itself, and those of `rules`, `tests` and the like of the caller. */
  readonly step: FlowStep | null;
  /** The names of the calls and the steps that lead to it, the last one its own. */
  readonly position: readonly string[];
  readonly rules: readonly {
    readonly name: string | null;
    readonly label: string | null;
    readonly condition: Condition;
    readonly to: string | null;
  }[];
  readonly tests: readonly LookupTest[];
  /** What a lookup asks of a row, with the logic between its filters. The fields of the row are of the kind `row`. */
  readonly filters: Condition;
  /** The name that values of the kind `row` call the rows of a lookup by. */
  readonly rows: string | null;
  /** The values it hands to an action. */
  readonly hands: readonly Value[];
  /** Who answers or works on it: roles, queues and fields by their names, and how many users. */
  readonly approvers: readonly string[];
  readonly users: number;
  /** Whether it is an action of the final approval or the final rejection. */
  readonly isFinal: boolean;
  /** The records its piece created whose ids it writes into the record it creates, by the words for them. */
  readonly idsOf: readonly string[];
  /** The pieces it runs by itself, with no record in between: the flow that Apex starts. */
  readonly runs: readonly { readonly to: ComponentKey; readonly tier: ConfidenceTier }[];
  /**
   * For an act of Apex, how many triggers and methods that something outside Apex calls or Salesforce runs reach the
   * code that does it. 0 for what is no Apex. A helper that many share says little of what a start is about.
   */
  readonly shared: number;
}

/** Automation that runs as a whole. */
export interface Piece {
  readonly key: ComponentKey;
  readonly label: string | null;
  readonly place: Place;
  /** The object of the record that sets it off, or that it goes through. */
  readonly object: ComponentKey | null;
  readonly listener: Listener | null;
  /** In the order in which they run, as far as the files say so. */
  readonly acts: readonly Act[];
  /** Every flow and component that runs with it, itself among them. */
  readonly runs: ReadonlySet<ComponentKey>;
  /** Each flow in it by the calls that lead to it (`position`). */
  readonly flows: ReadonlyMap<string, FlowFacts>;
  /** The lookup behind each name that values of the kind `row` give to rows, such as that of a loop over them. */
  readonly lookups: ReadonlyMap<string, string>;
  /** The calls of flows in it, each with the tier of the stored reference, and the calls into Apex, with their `kind`. */
  readonly calls: readonly {
    readonly from: ComponentKey;
    readonly to: ComponentKey;
    readonly tier: ConfidenceTier;
    readonly kind?: 'flow-to-apex' | 'trigger-to-apex';
  }[];
}

/** The actions of a flow that tell somebody something, by the names of the Metadata API. */
export const SENDS: ReadonlySet<string> = new Set([
  'addMessageToQuipChat',
  'analyticsSendDigestAsSlackMsg',
  'blngSendDunningEmail',
  'chatterPost',
  'customNotificationAction',
  'dynamicSendSurveyInvitation',
  'emailAlert',
  'emailSimple',
  'itsmCreateFeedPost',
  'liveMessageNotification',
  'marketingEmail',
  'notifyAssignedUser',
  'notifyPartnerOrderExpiry',
  'notifySubscriberOrderExpiry',
  'notifyUser',
  'outboundMessage',
  'pardotSlackCompletionActionNotification',
  'rebookNotifyForFieldService',
  'scheduleEmail',
  'sendChannelMessage',
  'sendContractForESignature',
  'sendConversationMessages',
  'sendCrossChannelNotification',
  'sendEmailMessage',
  'sendInvSlotReleaseWarningNotfy',
  'sendMeetingRequest',
  'sendMessagesOnDemand',
  'sendMobileAppInAppMessage',
  'sendMobileAppMessage',
  'sendMobileAppNewsflashMessage',
  'sendMsTeamsNotification',
  'sendMultiChannelNotification',
  'sendNotification',
  'sendNtfcnsForSvcMgmnt',
  'sendPartnerOfferToCustomer',
  'sendRcsMessage',
  'sendSalesAgentNtfcnInSlack',
  'sendSmsMessage',
  'sendSurveyInvitation',
  'sendToMceEmail',
  'sendWhatsAppMessage',
  'slackAgentSendDirectMessage',
  'slackPostMessage',
  'slackSendMessageToLaunchFlow',
]);

/** The actions of a workflow rule that do. A task is a record, though no file says more of it than its subject. */
const KIND_OF_ACTION: Readonly<Record<string, ActKind>> = {
  WorkflowAlert: 'send',
  WorkflowOutboundMessage: 'send',
  WorkflowTask: 'create',
};

/** The most calls of flows that are followed in one piece. A call beyond it stays a step of its own. */
const MOST_CALLS = 500;

/** Whether an act does something that a process consists of. A screen, a call that nobody follows and a lookup do not. */
export const does = ({ kind }: Act): boolean =>
  kind !== 'screen' && kind !== 'call' && kind !== 'decision' && kind !== 'lookup';

/**
 * A field that is set in a record while it is created, by a field update or by a flow before the record is saved, is an
 * update of that record: the record is created by whatever set the automation off. Only what deletes is a delete.
 */
const kindOfEffect = ({ events, save }: Effect): ActKind =>
  events.includes('create') && save === 'own'
    ? 'create'
    : events.length > 0 && events.every((event) => event === 'delete')
      ? 'delete'
      : 'update';

const NOTHING: Omit<Act, 'id' | 'piece' | 'component' | 'key' | 'kind' | 'label' | 'place' | 'when'> = {
  later: false,
  tier: 'confirmed',
  effect: null,
  submit: null,
  record: null,
  step: null,
  position: [],
  rules: [],
  tests: [],
  filters: ALWAYS,
  rows: null,
  hands: [],
  approvers: [],
  users: 0,
  isFinal: false,
  idsOf: [],
  runs: [],
  shared: 0,
};

/** What a piece has that calls no flow. */
const alone = (key: ComponentKey): Pick<Piece, 'runs' | 'flows' | 'lookups' | 'calls'> => ({
  runs: new Set([key]),
  flows: new Map(),
  lookups: new Map(),
  calls: [],
});

/** One run of a flow: the piece itself, or a call in it. */
interface Frame {
  /** What stands in front of the names of its steps, so that two calls of one flow are told apart. */
  readonly prefix: string;
  readonly position: readonly string[];
  readonly flow: FlowFacts;
  /** What the caller hands over, by the folded names of the variables. `null` for the piece itself. */
  readonly given: ReadonlyMap<string, FlowInputValue> | null;
  /** The record that the flow takes for the one that set it off. */
  readonly self: Hands | null;
  readonly when: Condition;
  readonly later: boolean;
  readonly tier: ConfidenceTier;
}

/** Puts what a caller hands over in the place of the variables of a flow it calls. */
class Handed {
  readonly #frame: Frame;

  constructor(frame: Frame) {
    this.#frame = frame;
  }

  values(value: Value): readonly Value[] {
    const { prefix, given, self } = this.#frame;
    if (given === null) return [value];
    if (value.is === 'field') {
      if (value.of === 'row') return [value.rows === undefined ? value : { ...value, rows: `${prefix}${value.rows}` }];
      return self === 'record' ? [value] : [this.#fieldOf(self, value.path) ?? notKnown(`$Record.${value.path}`)];
    }
    if (value.is !== 'not-known') return [value];
    const dot = value.text.indexOf('.');
    const input = given.get(foldName(dot === -1 ? value.text : value.text.slice(0, dot)));
    if (input === undefined) return [value];
    if (dot === -1) return input.values;
    return [this.#fieldOf(input.hands, value.text.slice(dot + 1)) ?? value];
  }

  /** A field of a record that was handed over. */
  #fieldOf(record: Hands | null, path: string): Value | null {
    if (record === 'record') return { is: 'field', of: 'record', path };
    return record !== null && 'rows' in record ? { is: 'field', of: 'row', path, rows: record.rows } : null;
  }

  record(record: Hands | null, variable: string | null): Hands | null {
    const { prefix, given, self } = this.#frame;
    if (given === null) return record;
    if (record === 'record') return self;
    if (record !== null)
      return 'rows' in record ? { rows: `${prefix}${record.rows}` } : { created: `${prefix}${record.created}` };
    return (variable === null ? null : given.get(variable)?.hands) ?? null;
  }

  input(input: FlowInputValue): FlowInputValue {
    const values = input.values.flatMap((one) => this.values(one));
    const [only, more] = input.values;
    // A variable that is handed on stands for what its own caller gave it.
    const passed = only?.is === 'not-known' && more === undefined ? foldName(only.text) : null;
    return { name: input.name, values, hands: this.record(input.hands, passed) };
  }

  condition(condition: Condition): Condition {
    if (this.#frame.given === null) return condition;
    switch (condition.is) {
      case 'all':
      case 'any':
        return { ...condition, of: condition.of.map((one) => this.condition(one)) };
      case 'not':
      case 'came':
        return { ...condition, of: this.condition(condition.of) };
      case 'test': {
        const only = (value: Value): Value => {
          const [one, more] = this.values(value);
          // One of several values decides nothing.
          return one === undefined || more !== undefined ? value : one;
        };
        return { ...condition, left: only(condition.left), right: only(condition.right) };
      }
      default:
        return condition;
    }
  }
}

/** Reads the pieces of a project, each once. */
export class Pieces {
  readonly #facts: ProjectFacts;
  readonly #known = new Map<ComponentKey, Piece | null>();
  /** Where a walk through Apex can begin, by trigger and method. Empty in a run without Apex. */
  #apexStarts: ReadonlyMap<ComponentKey, ApexStart> | null = null;
  /** The methods that an element of a flow calls. */
  #apexCalled: ReadonlyMap<ComponentKey, Act['runs']> | null = null;
  readonly #reaches = new Map<ComponentKey, ApexReach>();
  #shared: ReadonlyMap<ComponentKey, number> | null = null;
  readonly #together = new Map<string, Piece>();

  constructor(facts: ProjectFacts) {
    this.#facts = facts;
  }

  /** The piece with a key. `null` where it is not active, hides what it does, or is of a type that is not read. */
  of(key: ComponentKey): Piece | null {
    let piece = this.#known.get(key);
    if (piece === undefined) this.#known.set(key, (piece = this.#make(key)));
    return piece;
  }

  #make(key: ComponentKey): Piece | null {
    const { flows, rules, approvals } = this.#facts;
    const flow = this.#runnable(key);
    if (flow !== null) return this.#ofFlow(flow);
    const rule = rules.get(key);
    if (rule?.active === true) return this.#ofRule(rule);
    const approval = approvals.get(key);
    if (approval?.active === true && !flows.has(key)) return this.#ofApproval(approval);
    const start = this.#startsInApex().get(key);
    if (start?.screen !== undefined) return this.ofScreen(start.screen);
    return start === undefined ? null : this.#ofApex(start);
  }

  #startsInApex(): ReadonlyMap<ComponentKey, ApexStart> {
    const { apex, usesApex } = this.#facts;
    this.#apexStarts ??= new Map((usesApex ? startsOf(apex) : []).map((one) => [one.member, one]));
    return this.#apexStarts;
  }

  /** Every trigger, and every method that something outside Apex calls or Salesforce runs. None in a run without Apex. */
  startsInApex(): readonly ApexStart[] {
    return [...this.#startsInApex().values()];
  }

  /** How many of those starts reach each member over the stored calls. */
  #sharing(): ReadonlyMap<ComponentKey, number> {
    if (this.#shared === null) {
      const { members } = this.#facts.apex;
      const counts = new Map<ComponentKey, number>();
      for (const start of this.#startsInApex().keys()) {
        const seen = new Set([start]);
        const open = [start];
        for (let at = open.pop(); at !== undefined; at = open.pop()) {
          counts.set(at, (counts.get(at) ?? 0) + 1);
          for (const { to } of members.get(at)?.calls ?? []) {
            if (seen.has(to)) continue;
            seen.add(to);
            open.push(to);
          }
        }
      }
      this.#shared = counts;
    }
    return this.#shared;
  }

  /**
   * Some methods taken together as one piece that no record sets off: those a class offers to a caller outside the org,
   * those Salesforce runs of a scheduled or a batch class, or those a page or a component runs. `key` is the class or
   * the component, and `as` tells two pieces of one class apart.
   */
  ofMethods(key: ComponentKey, as: string, methods: readonly ComponentKey[]): Piece {
    const name = `${as} ${key}`;
    let piece = this.#together.get(name);
    if (piece !== undefined) return piece;
    const { apex } = this.#facts;
    const acts: Act[] = [];
    const runs = new Set([key]);
    for (const member of methods) {
      const base = { piece: key, name: '', when: open('Apex'), later: false, tier: 'probable' as const, position: [] };
      const called = this.#actsOfApex(member, base, false);
      acts.push(...called.acts);
      for (const one of called.classes) runs.add(one);
    }
    // No fact gives the line of a class or a method, so it stands at the top of a file that holds code of it.
    const inside = [...apex.members.values()].filter((one) => one.key.startsWith(`${key}#`));
    const [path] = inside
      .flatMap((one) => [...one.calls, ...one.writes, ...one.effects])
      .flatMap((one) => one.place?.path ?? [])
      .sort();
    piece = {
      key,
      label: apex.classes.get(key)?.name ?? null,
      place: { component: key, path: path ?? acts[0]?.place.path ?? '', line: 1 },
      object: null,
      listener: null,
      acts,
      runs,
      flows: new Map(),
      lookups: new Map(),
      calls: [],
    };
    this.#together.set(name, piece);
    return piece;
  }

  /**
   * A page or a component as one piece: every method that it and what it holds run, taken together, and what it saves
   * through a standard controller. Nothing says which button a user presses, or in which order.
   */
  ofScreen({ key, kind, name, label, methods, direct }: ScreenFacts): Piece {
    const { runs, acts } = this.ofMethods(key, kind, [...new Set(methods.map(({ method }) => method))].sort());
    const saves = this.#savesOf(key, direct, '', ALWAYS);
    // No fact gives the file of a page or a component, so it is that of what it runs itself, or else of what it holds.
    const places = [...methods, ...direct].map(({ from, place }) => ({
      component: from,
      path: place.path,
      name: `${from === key ? '' : from} ${place.path}`,
    }));
    const [own] = places.sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0));
    return {
      key,
      label: label ?? name,
      place: { component: own?.component ?? key, path: own?.path ?? '', line: 1 },
      object: null,
      listener: null,
      acts: [...saves, ...acts],
      runs: new Set([...this.#heldBy(key), ...runs]),
      flows: new Map(),
      lookups: new Map(),
      calls: [],
    };
  }

  /**
   * The components that a step of a flow shows: those of a screen, which the file names as `c:name`, and one that an
   * action opens. An Aura component comes before a Lightning web component of its name, as the engine has it.
   */
  #shownBy({ asks, targets }: FlowStep): ScreenFacts[] {
    const { apex, usesApex } = this.#facts;
    if (!usesApex) return [];
    const named = asks.flatMap(({ component }) => /^c:(\w+)$/i.exec(component ?? '')?.[1] ?? []);
    const found = [
      ...targets.map(({ key }) => apex.screens.get(key)),
      ...named.map((name) =>
        ['AuraDefinitionBundle', 'LightningComponentBundle']
          .flatMap((type) => keyOf(type, name) ?? [])
          .map((key) => apex.screens.get(key))
          .find((one) => one !== undefined),
      ),
    ];
    return [...new Set(found.flatMap((one) => one ?? []))];
  }

  /** The components that some flow shows which can run. */
  shownByFlows(): ReadonlySet<ComponentKey> {
    const flows = [...this.#facts.flows.keys()].flatMap((key) => this.#runnable(key) ?? []);
    return new Set(flows.flatMap(({ steps }) => steps.flatMap((step) => this.#shownBy(step).map(({ key }) => key))));
  }

  /** A page or a component with everything it holds, and what that holds. */
  #heldBy(key: ComponentKey): ReadonlySet<ComponentKey> {
    const found = new Set([key]);
    // A set goes on through what is added to it while it is read.
    for (const one of found) for (const held of this.#facts.apex.screens.get(one)?.holds ?? []) found.add(held);
    return found;
  }

  /**
   * What the buttons of a standard controller do to its record. They are written out in the page, and whether the
   * record is a new one is not. A form or a script that writes shows nobody what it writes, so it gives no act.
   */
  #savesOf(piece: ComponentKey, direct: ScreenFacts['direct'], prefix: string, when: Condition): Act[] {
    const name = ({ from, place, action }: ScreenFacts['direct'][number]): string =>
      `${from} ${String(place.line).padStart(9, '0')} ${action ?? ''}`;
    const inOrder = [...direct].sort((one, other) => (name(one) < name(other) ? -1 : 1));
    return inOrder.flatMap(({ how, object, action, from, place }, index): Act[] => {
      if (how !== 'standard-controller' || object === null) return [];
      const effect: Effect = {
        from,
        place,
        // The standard controller is code of Salesforce, and its conditions are not to be read either.
        by: 'apex',
        object,
        events: action === 'delete' ? ['delete'] : ['create', 'update'],
        save: 'own',
        fields: [],
        complete: false,
        ofTrigger: false,
        when,
        before: new Map(),
        later: false,
        reevaluates: false,
        tier: 'probable',
      };
      const id = `${prefix}standard controller ${String(index)}`;
      const kind = kindOfEffect(effect);
      return [
        { ...NOTHING, id, piece, component: from, key: from, kind, label: null, place, when, tier: 'probable', effect },
      ];
    });
  }

  /** The methods of Apex that an element of a flow calls, as the snapshot stores the calls. */
  #calledBy(element: ComponentKey): Act['runs'] {
    if (this.#apexCalled === null) {
      const called = new Map<ComponentKey, { to: ComponentKey; tier: ConfidenceTier }[]>();
      for (const { member, callers } of this.#startsInApex().values()) {
        for (const { from, tier } of callers) {
          if (!from.startsWith('Flow:')) continue;
          const known = called.get(from) ?? [];
          called.set(from, known);
          if (!known.some(({ to }) => to === member)) known.push({ to: member, tier });
        }
      }
      for (const known of called.values()) known.sort((one, other) => (one.to < other.to ? -1 : 1));
      this.#apexCalled = called;
    }
    return this.#apexCalled.get(element) ?? [];
  }

  /**
   * The members that a walk from a trigger or a method comes to, where a call that can run the method of any class that
   * overrides it is followed only into the classes the walk made an instance of. A handler calls `run` of its base class,
   * which calls `this.after`: the stored calls lead from there to the method of every handler of the project, and only
   * the one of the handler that was made runs. Where the code makes no instance that is seen, none is followed.
   */
  #onTheWay(start: ComponentKey): ReadonlySet<ComponentKey> {
    const { members, classes, supertypes } = this.#facts.apex;
    const whole = (key: ComponentKey): ComponentKey => (key.split('#')[0] ?? key) as ComponentKey;
    const above = (key: ComponentKey, seen = new Set<ComponentKey>()): Set<ComponentKey> => {
      for (const one of supertypes.get(key) ?? []) {
        if (seen.has(one)) continue;
        seen.add(one);
        above(one, seen);
      }
      return seen;
    };
    const nameOfMethod = (key: ComponentKey): string => key.slice(key.indexOf('#') + 1).split('(')[0] ?? '';
    const made = new Set<ComponentKey>();
    for (;;) {
      const before = made.size;
      const found = new Set([start]);
      const open = [start];
      for (let at = open.pop(); at !== undefined; at = open.pop()) {
        const said = members.get(at);
        const go = (to: ComponentKey): void => {
          if (found.has(to)) return;
          found.add(to);
          open.push(to);
        };
        for (const call of said?.calls ?? []) {
          const of = whole(call.to);
          if (call.via === 'new') {
            const instance = call.to.replace(/[#/]ctor:[^/]*$/, '') as ComponentKey;
            made.add(instance);
            for (const one of classes.get(instance)?.initialisers ?? []) go(one);
          }
          // Another call at the same place to the method of that name of a class above it: this one overrides it.
          const higher = above(of);
          const overrides =
            call.to.includes('#') &&
            (said?.calls ?? []).some(
              (other) =>
                other !== call &&
                other.place.line === call.place.line &&
                higher.has(whole(other.to)) &&
                nameOfMethod(other.to) === nameOfMethod(call.to),
            );
          if (!overrides || made.has(of)) go(call.to);
        }
        for (const { to } of said?.handsOn ?? []) {
          if (to === null) continue;
          made.add(to);
          for (const { method, as } of classes.get(to)?.open ?? [])
            if (as === 'queueable' || as === 'batch' || as === 'schedulable') go(method);
        }
      }
      // An instance that is made later in the walk than the call can be the one the call runs.
      if (made.size === before) return found;
    }
  }

  /**
   * Everything Apex reaches from a trigger or a method, by the walk of the facts over the members on the way. The others
   * are taken from it before the walk, so that a save holds no field that only another handler sets, and so that a
   * project where every handler has one base class is not walked as a whole from each of its triggers.
   */
  #reachOf(member: ComponentKey): ApexReach {
    let reach = this.#reaches.get(member);
    if (reach === undefined) {
      const { apex } = this.#facts;
      const way = this.#onTheWay(member);
      const members = new Map(
        [...way].flatMap((key) => {
          const said = apex.members.get(key);
          return said === undefined ? [] : [[key, said] as const];
        }),
      );
      const all = reachFrom({ ...apex, members }, member);
      reach = { ...all, members: all.members.filter((one) => way.has(one.member)) };
      this.#reaches.set(member, reach);
    }
    return reach;
  }

  /**
   * What Apex does from a trigger or a method, as acts: one for each save of records, each submit and each flow it
   * starts, of everything the stored calls reach. No condition of the code is read, so every act is `probable` at most,
   * and they stand in the order in which the walk found them, which says nothing of the order in which they run.
   */
  #actsOfApex(
    member: ComponentKey,
    base: Pick<Act, 'piece' | 'when' | 'later' | 'tier' | 'position'> & { readonly name: string },
    ofTrigger: boolean,
  ): { readonly acts: Act[]; readonly classes: readonly ComponentKey[] } {
    const reach = this.#reachOf(member);
    const whole = (key: ComponentKey): ComponentKey => (key.split('#')[0] ?? key) as ComponentKey;
    const sharedBy = (key: ComponentKey): number => this.#sharing().get(key) ?? 1;
    const tier = weakest(base.tier, 'probable');
    const common = { ...NOTHING, piece: base.piece, label: null, when: base.when, position: base.position };
    const acts: Act[] = [];
    // The walk finds things in the order of the stored calls, which says nothing. So they stand by where they are.
    const placed = <T extends { readonly place: Place }>(all: readonly T[], more: (one: T) => string): T[] =>
      all
        .map((one) => ({ one, name: `${one.place.component} ${String(one.place.line).padStart(9, '0')} ${more(one)}` }))
        .sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0))
        .map(({ one }) => one);
    const lineOf = ({ component, line }: Place): string => `${component} ${String(line).padStart(9, '0')}`;
    /** The same for the fields of a save, and for the place of what a trigger sets before the save: its first field. */
    const settled = (effect: Effect): Effect => {
      const name = (one: Effect['fields'][number]): string =>
        `${one.field} ${one.path} ${one.place === undefined ? '' : lineOf(one.place)}`;
      const fields = [...effect.fields].sort((one, other) => (name(one) < name(other) ? -1 : 1));
      const [first] = fields
        .flatMap((one) => one.place ?? [])
        .sort((one, other) => (lineOf(one) < lineOf(other) ? -1 : 1));
      return { ...effect, fields, place: effect.save === 'before' && first !== undefined ? first : effect.place };
    };
    const effects = placed(
      reach.effects.map(settled),
      (one) => `${String(one.later)} ${String(one.object)} ${one.events.join()}`,
    );
    for (const [index, effect] of effects.entries()) {
      const later = base.later || effect.later;
      acts.push({
        ...common,
        id: `${base.name}apex ${member} save ${String(index)}`,
        component: whole(effect.from),
        key: effect.from,
        kind: kindOfEffect(effect),
        place: effect.place,
        later,
        tier: weakest(tier, effect.tier),
        // The records of a trigger are those that set it off. A method that a flow calls is handed ids, and no record.
        effect: { ...effect, later, ofTrigger: ofTrigger && effect.ofTrigger },
        record: ofTrigger && effect.ofTrigger ? 'record' : null,
        shared: sharedBy(effect.from),
      });
    }
    for (const [index, one] of placed(reach.submits, (each) => String(each.object)).entries()) {
      const at = one.place.component;
      const isOwn = ofTrigger && one.ofTrigger;
      acts.push({
        ...common,
        id: `${base.name}apex ${member} submit ${String(index)}`,
        component: whole(at),
        key: at,
        kind: 'submit',
        place: one.place,
        later: base.later || one.later,
        tier,
        record: isOwn ? 'record' : null,
        submit: {
          from: at,
          place: one.place,
          object: one.object,
          before: new Map(),
          process: one.process,
          ofTrigger: isOwn,
          skipsCriteria: one.skipsCriteria,
          when: base.when,
        },
        shared: sharedBy(at),
      });
    }
    for (const [index, { flow, place }] of placed(reach.flows, ({ name }) => name).entries()) {
      acts.push({
        ...common,
        id: `${base.name}apex ${member} flow ${String(index)}`,
        component: whole(place.component),
        key: place.component,
        kind: 'call',
        place,
        later: base.later,
        tier,
        runs: flow === null || this.#runnable(flow) === null ? [] : [{ to: flow, tier: 'probable' }],
        shared: sharedBy(place.component),
      });
    }
    return { acts, classes: [...new Set(reach.members.map((one) => whole(one.member)))].sort() };
  }

  /** A trigger, or a method that something outside Apex calls or Salesforce runs, with everything its calls reach. */
  #ofApex({ member }: ApexStart): Piece {
    const { apex } = this.#facts;
    const trigger = apex.triggers.find(({ component }) => component === member) ?? null;
    const when = trigger?.condition ?? open('Apex');
    const base = { piece: member, name: '', when, later: false, tier: 'probable' as const, position: [] };
    const { acts, classes } = this.#actsOfApex(member, base, trigger !== null);
    const of = (member.split('#')[0] ?? member) as ComponentKey;
    const [first] = acts;
    return {
      key: member,
      label: trigger?.name ?? apex.classes.get(of)?.name ?? null,
      // No fact gives the line of a method, so a method stands where it first does something.
      place: trigger?.place ?? first?.place ?? { component: of, path: '', line: 1 },
      object: trigger?.object ?? null,
      listener: trigger,
      acts,
      runs: new Set([member, of, ...classes]),
      flows: new Map(),
      lookups: new Map(),
      // What a trigger does rests on its code, of which no condition is read.
      calls: [{ from: member, to: member, tier: 'probable', kind: 'trigger-to-apex' }],
    };
  }

  /** A flow that can run. One without a status is left to the deployment, and counts as active. */
  #runnable(key: ComponentKey | null): FlowFacts | null {
    const flow = key === null ? undefined : this.#facts.flows.get(key);
    return flow === undefined || flow.active === false || flow.hidden ? null : flow;
  }

  /** The flow that an action or a step of a stage runs. */
  #called(action: FlowStageStep['action'] | null): FlowFacts | null {
    // A step of an orchestration has a type of its own for each way to run a flow, and names the flow like the others.
    if (action?.name == null || !/^(flow|step\w+|\w+flow)$/i.test(action.type ?? '')) return null;
    return this.#runnable(keyOf('Flow', action.name));
  }

  /** The flows that a flow calls by itself, whether or not it comes to the call. */
  callsOf({ steps }: FlowFacts): ComponentKey[] {
    return steps.flatMap(({ action, stageSteps }) =>
      [action, ...stageSteps.map((one) => one.action)].flatMap((one) => this.#called(one)?.key ?? []),
    );
  }

  /** Whether a step of a stage shows somebody a flow with screens, as an interactive step of an orchestration does. */
  runsScreens({ steps }: FlowFacts): boolean {
    return steps.some(({ stageSteps }) => stageSteps.some(({ action }) => this.#called(action)?.onScreen === true));
  }

  /** The flows that Apex starts by name. None in a run without Apex. */
  startedByApex(): ReadonlySet<ComponentKey> {
    const starts = [...this.#startsInApex().keys()];
    return new Set(starts.flatMap((member) => this.#reachOf(member).flows.flatMap(({ flow }) => flow ?? [])));
  }

  #ofFlow(flow: FlowFacts): Piece {
    const { key, label, listener, schedule } = flow;
    const object = listener?.object ?? schedule?.object ?? null;
    const place = listener?.place ?? flow.place;
    const acts: Act[] = [];
    const runs = new Set([key]);
    const calls: Piece['calls'][number][] = [];
    const lookups = new Map<string, string>();
    const entered = new Map<string, FlowFacts>();
    /** The objects of the rows and of the records it created, by the words for the record. */
    const objects = new Map<string, ComponentKey | null>([['record', object]]);
    const enter = (frame: Frame, within: readonly ComponentKey[]): void => {
      const handed = new Handed(frame);
      entered.set(frame.position.join('>'), frame.flow);
      // The names a record that this run creates goes by: that of the step, and that of the variable with it or its id.
      const creating = new Set(
        frame.flow.effects.flatMap(({ from, events }) => (events.includes('create') ? [from] : [])),
      );
      const createdAs = new Map<string, string>();
      for (const one of frame.flow.steps) {
        const made = one.record?.is ?? null;
        if (creating.has(one.key ?? frame.flow.key))
          createdAs.set(foldName(one.name), `created ${frame.prefix}${foldName(one.name)}`);
        if (one.record !== null && made !== null && made !== 'record' && 'created' in made)
          createdAs.set(one.record.name, `created ${frame.prefix}${made.created}`);
      }
      /** The records created before whose ids an effect writes: `Create_It`, `created.Id`, or what a caller handed over. */
      const idsIn = (effect: Effect): string[] => [
        ...new Set(
          effect.fields.flatMap(({ values }) =>
            values.flatMap((value) => {
              if (value.is !== 'not-known') return [];
              const [head = '', path, more] = value.text.split('.');
              if (more !== undefined || (path !== undefined && foldName(path) !== 'id')) return [];
              const here = createdAs.get(foldName(head));
              if (here !== undefined) return [here];
              const given = handed.record(null, foldName(head));
              return given !== null && given !== 'record' && 'created' in given ? [`created ${given.created}`] : [];
            }),
          ),
        ),
      ];
      for (const step of frame.flow.steps) {
        if (!step.reached) continue;
        const position = [...frame.position, foldName(step.name)];
        const base = {
          ...NOTHING,
          piece: key,
          component: frame.flow.key,
          key: step.key ?? frame.flow.key,
          label: step.label,
          place: step.place,
          when: all([frame.when, handed.condition(step.when)]),
          later: frame.later || step.later,
          tier: frame.tier,
          step,
          position,
        };
        const add = (kind: ActKind, more: Partial<Act> = {}): void => {
          acts.push({ ...base, id: `${position.join('>')} ${kind}`, kind, ...more });
        };
        const rows = `${frame.prefix}${foldName(step.name)}`;
        if (step.rowsOf !== null) lookups.set(rows, `${frame.prefix}${step.rowsOf}`);
        /** The words for a record. Every name for the rows of a lookup means the same rows. */
        const named = (record: Hands | null): string | null => {
          if (record === null || record === 'record') return record;
          return 'rows' in record ? `rows ${lookups.get(record.rows) ?? record.rows}` : `created ${record.created}`;
        };
        if (step.kind === 'screen') add('screen');
        /** A method of Apex stands in the flow as a flow it calls does: with what it writes. */
        const runMethod = (to: ComponentKey, by: ConfidenceTier): void => {
          const named = { ...base, name: `${position.join('>')} `, tier: weakest(base.tier, by) };
          const called = this.#actsOfApex(to, named, false);
          acts.push(...called.acts);
          for (const one of called.classes) runs.add(one);
          calls.push({ from: base.key, to, tier: weakest(by, 'probable'), kind: 'flow-to-apex' });
        };
        // So does a component that a screen shows, with every method it runs.
        for (const screen of this.#shownBy(step)) {
          const { key: shown } = screen;
          for (const one of this.#heldBy(shown)) runs.add(one);
          acts.push(...this.#savesOf(key, screen.direct, `${position.join('>')} ${shown} `, base.when));
          const tiers = Map.groupBy(screen.methods, ({ method }) => method);
          for (const [method, by] of [...tiers].sort()) runMethod(method, weakest(...by.map(({ tier }) => tier)));
        }
        if (step.kind === 'decision') {
          add('decision', {
            rules: step.rules.map((one) => ({ ...one, condition: handed.condition(one.condition) })),
          });
        }
        if (step.lookup !== null) {
          objects.set(`rows ${rows}`, step.lookup.object);
          add('lookup', {
            rows,
            filters: handed.condition(step.lookup.filters),
            tests: step.lookup.tests.map((one) => ({
              ...one,
              values: one.values.flatMap((value) => handed.values(value)),
            })),
          });
        }
        const effects = frame.flow.effects.filter(({ from }) => from === base.key);
        const record = handed.record(step.record?.is ?? null, step.record?.name ?? null);
        for (const effect of effects) {
          const own = effect.ofTrigger ? handed.record('record', null) : record;
          const creates = effect.events.includes('create') && effect.save === 'own';
          add(kindOfEffect(effect), {
            // A record that is created is known by its step, so that what comes after in the flow is known to be about it.
            record: named(own) ?? (creates ? `created ${rows}` : null),
            effect: frame.given === null ? effect : handedOn(effect, handed, own, base),
            idsOf: creates ? idsIn(effect) : [],
          });
          if (effect.events.includes('create')) objects.set(`created ${rows}`, effect.object);
        }
        const { action } = step;
        if (action === null && step.stageSteps.length === 0) continue;
        const inputs = (action?.inputs ?? []).map((one) => handed.input(one));
        const hands = inputs.flatMap(({ values }) => values);
        const submit = frame.flow.submits.find(({ from }) => from === base.key);
        if (submit !== undefined) {
          const name = named(submit.ofTrigger ? handed.record('record', null) : record);
          add('submit', {
            record: name,
            submit: {
              ...submit,
              object: submit.object ?? (name === null ? null : (objects.get(name) ?? null)),
              ofTrigger: name === 'record',
              when: base.when,
              before: new Map([...(name === 'record' ? knownWhere(base.when) : []), ...submit.before]),
            },
          });
          continue;
        }
        const call = (of: FlowStageStep['action'], when: Condition, one: string, later: boolean): void => {
          const flowCalled = this.#called(of);
          if (flowCalled === null || within.includes(flowCalled.key) || calls.length >= MOST_CALLS) return;
          const given = new Map(of.inputs.map((input) => [foldName(input.name), handed.input(input)]));
          const target = step.targets.find(({ key: named }) => named === flowCalled.key);
          const tier = target?.tier ?? 'confirmed';
          calls.push({ from: base.key, to: flowCalled.key, tier });
          runs.add(flowCalled.key);
          enter(
            {
              prefix: `${frame.prefix}${foldName(step.name)}${one}>`,
              position: [...position, one],
              flow: flowCalled,
              given: new Map([...given].filter(([name]) => flowCalled.inputs.includes(name))),
              // A process that another one calls takes the record it is handed for its own.
              self: [...given.values()].find((input) => input.hands !== null)?.hands ?? null,
              when: all([base.when, when]),
              later: base.later || later,
              tier: weakest(base.tier, tier),
            },
            [...within, flowCalled.key],
          );
        };
        if (action !== null) {
          add(SENDS.has(action.type ?? '') ? 'send' : 'call', { hands });
          call(action, ALWAYS, '', false);
          for (const { to, tier } of this.#calledBy(base.key)) runMethod(to, tier);
        }
        for (const [index, stage] of step.stageSteps.entries()) {
          const given = stage.assignees.flatMap(({ values }) => values);
          const names = given.flatMap((one) => (one.is === 'literal' ? [one.text] : []));
          const one = stage.name ?? String(index);
          add(/approval/i.test(stage.action.type ?? '') ? 'approve' : 'call', {
            id: `${position.join('>')} step ${one}`,
            label: stage.label ?? step.label,
            when: all([base.when, handed.condition(stage.condition)]),
            approvers: names,
            users: given.length - names.length,
          });
          call(stage.action, handed.condition(stage.condition), foldName(one), true);
        }
      }
    };
    enter(
      { prefix: '', position: [], flow, given: null, self: 'record', when: ALWAYS, later: false, tier: 'confirmed' },
      [key],
    );
    return { key, label, place, object, listener, acts, runs, flows: entered, lookups, calls };
  }

  #ofRule(rule: RuleFacts): Piece {
    const { key, name, place, listener } = rule;
    const actionOf = (one: ComponentKey) => this.#facts.actions.get(one) ?? null;
    const base = { ...NOTHING, piece: key, component: key, when: listener.condition };
    const acts = effectsOfRule(rule, actionOf).map((effect, index): Act => ({
      ...base,
      id: `update ${String(index)}`,
      key: effect.place.component,
      kind: kindOfEffect(effect),
      label: actionOf(effect.place.component)?.label ?? name,
      place: effect.place,
      later: effect.later,
      effect,
      record: effect.ofTrigger ? 'record' : null,
    }));
    for (const [index, action] of rule.actions.entries()) {
      if (action.key?.startsWith('WorkflowFieldUpdate:') === true) continue;
      const known = action.key === null ? null : actionOf(action.key);
      acts.push({
        ...base,
        id: `action ${String(index)}`,
        key: action.key ?? key,
        kind: KIND_OF_ACTION[action.key?.split(':')[0] ?? ''] ?? 'call',
        label: known?.label ?? action.name,
        place: known?.place ?? place,
        later: action.later,
      });
    }
    // What waits for its time comes after what runs at once.
    const order = [...acts.filter(({ later }) => !later), ...acts.filter(({ later }) => later)];
    return { key, label: name, place, object: listener.object, listener, acts: order, ...alone(key) };
  }

  #ofApproval(approval: ApprovalFacts): Piece {
    const { key, label, name, place, object, entry, steps } = approval;
    const actionOf = (one: ComponentKey) => this.#facts.actions.get(one) ?? null;
    const base = { ...NOTHING, piece: key, component: key, record: 'record' };
    const effects = effectsOfApproval(approval, actionOf);
    const acts: Act[] = [];
    const moment = (on: string, step: string | null): void => {
      for (const one of approval.moments.filter((each) => each.on === on && each.step === step)) {
        const id = `${on} ${step ?? ''}`;
        const isFinal = step === null && (on === 'approve' || on === 'reject');
        const later = on !== 'submit';
        for (const [index, effect] of effects.filter((each) => each.moment === one).entries()) {
          acts.push({
            ...base,
            id: `${id} update ${String(index)}`,
            key: effect.place.component,
            kind: 'update',
            label: actionOf(effect.place.component)?.label ?? null,
            place: effect.place,
            when: effect.when,
            later,
            effect,
            record: effect.ofTrigger ? 'record' : null,
            isFinal,
          });
        }
        for (const [index, action] of one.actions.entries()) {
          const kind = KIND_OF_ACTION[action.key?.split(':')[0] ?? ''];
          const known = action.key === null ? null : actionOf(action.key);
          if (kind === undefined || action.key === null) continue;
          acts.push({
            ...base,
            id: `${id} action ${String(index)}`,
            key: action.key,
            kind,
            label: known?.label ?? action.name,
            place: known?.place ?? one.place,
            when: entry,
            later,
            record: null,
          });
        }
      }
    };
    acts.push({ ...base, id: 'enter', key, kind: 'submit', label, place, when: entry });
    moment('submit', null);
    for (const step of steps) {
      acts.push({
        ...base,
        id: `step ${step.name}`,
        key: keyOf('ApprovalProcess', key.slice(key.indexOf(':') + 1), step.name) ?? key,
        kind: 'approve',
        label: step.label ?? step.name,
        place: step.place,
        when: all([entry, step.condition]),
        later: true,
        approvers: step.approvers.flatMap((one) => one.name ?? []),
        users: step.approvers.filter(({ type }) => type === 'user').length,
      });
      moment('approve', step.name);
      moment('reject', step.name);
    }
    moment('approve', null);
    moment('reject', null);
    moment('recall', null);
    return { key, label: label ?? name, place, object, listener: null, acts, ...alone(key) };
  }
}

/** An effect of a flow that is called, with what the caller gives in place of its variables. */
function handedOn(
  effect: Effect,
  handed: Handed,
  record: Hands | null,
  { when, later }: Pick<Act, 'when' | 'later'>,
): Effect {
  const ofTrigger = record === 'record';
  return {
    ...effect,
    fields: effect.fields.map((one) => ({ ...one, values: one.values.flatMap((value) => handed.values(value)) })),
    ofTrigger,
    when,
    later: effect.later || later,
    before: new Map([...(ofTrigger ? knownWhere(when) : []), ...effect.before]),
  };
}

/** Whether a flow can come to an act after another one of the same run. */
export function comesAfter({ flows }: Piece, first: Act, second: Act): boolean {
  const same = first.position.findIndex((name, index) => name !== second.position[index]);
  const [from, to] = [first.position[same], second.position[same]];
  const flow = flows.get(first.position.slice(0, Math.max(0, same)).join('>'));
  if (from === undefined || to === undefined || flow === undefined) return false;
  const ways = new Map(flow.steps.map(({ name, ways: out }) => [foldName(name), out]));
  const seen = new Set<string>();
  const waiting = [from];
  for (let name = waiting.pop(); name !== undefined; name = waiting.pop()) {
    for (const { to: next } of ways.get(name) ?? []) {
      if (next === to) return true;
      if (next === null || seen.has(next)) continue;
      seen.add(next);
      waiting.push(next);
    }
  }
  return false;
}
