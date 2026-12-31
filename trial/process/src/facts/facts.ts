/**
 * The facts of a snapshot that both finders rest on: what each flow, workflow rule, approval process and piece of Apex
 * does to records, what sets it off, which fields hold a state, and everything that was not read.
 *
 * `linksFrom` answers what an effect sets off. No fact is made up here: what the source does not say is open, `null` or
 * in `unknowns`.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { Reference } from '../../../../packages/engine/src/core/references.ts';
import type { StoredComponent, StoredSnapshot } from '../snapshot.ts';
import { effectsOfApproval, readApproval, type ApprovalFacts } from './approvals.ts';
import { readApex, type ApexFacts } from './apex.ts';
import { reachFrom, startsOf } from './apex-graph.ts';
import { writesOfCalled } from './calls.ts';
import type { Manifest } from '../manifest.ts';
import { Exports } from './exports.ts';
import { Files, type Unknown } from './files.ts';
import { readFlow, type FlowFacts } from './flows.ts';
import { linkOf, type Link } from './links.ts';
import { keyOf, type Effect, type Listener } from './model.ts';
import { Objects } from './objects.ts';
import { readOpeners, type Opener } from './openers.ts';
import { readPeople, type PeopleFacts } from './people.ts';
import { stateFieldsOf, type StateField } from './state-fields.ts';
import { effectsOfRule, readAction, readRule, type ActionFacts, type RuleFacts } from './workflows.ts';

export interface ProjectFacts {
  /** Every flow, also one that is not active. */
  readonly flows: ReadonlyMap<ComponentKey, FlowFacts>;
  /** Every workflow rule and approval process, also one that is not active. */
  readonly rules: ReadonlyMap<ComponentKey, RuleFacts>;
  readonly approvals: ReadonlyMap<ComponentKey, ApprovalFacts>;
  /** The actions that rules and approval processes start: field updates, mails, tasks. */
  readonly actions: ReadonlyMap<ComponentKey, ActionFacts>;
  /** Apex as the analysis stores it, also where `usesApex` is false: a report counts what it left out. */
  readonly apex: ApexFacts;
  /** Whether Apex is among the effects, the listeners, the signs of a state field and the unknowns. */
  readonly usesApex: boolean;
  readonly people: PeopleFacts;
  /** The quick actions, buttons, links and tabs that open a page, a component or a flow, by what they open. */
  readonly openers: ReadonlyMap<ComponentKey, readonly Opener[]>;
  readonly objects: Objects;
  readonly exports: Exports;
  /** The effects and the listeners of the automation that is active. */
  readonly effects: readonly Effect[];
  readonly listeners: readonly Listener[];
  readonly stateFields: ReadonlyMap<ComponentKey, StateField>;
  readonly unknowns: readonly Unknown[];
}

/**
 * Types of automation, and of ways a user starts something, that the trial has no reader for. Each component of one is
 * counted.
 */
const TYPES_NOT_READ: ReadonlySet<string> = new Set([
  'ActionPlanTemplate',
  'AssignmentRules',
  'AutoResponseRules',
  'Bot',
  'EntitlementProcess',
  'EscalationRules',
  'MilestoneType',
  'OmniIntegrationProcedure',
  'OmniScript',
  'QuickAction',
  'WorkflowFlowAction',
  'WorkflowKnowledgePublish',
  'WorkflowSend',
]);

const ACTIONS: ReadonlySet<string> = new Set([
  'WorkflowAlert',
  'WorkflowFieldUpdate',
  'WorkflowOutboundMessage',
  'WorkflowTask',
]);

const typeOf = (key: ComponentKey): string => key.slice(0, key.indexOf(':'));

/** Reads the facts. `configuration` are the export files of a manifest. With `apex` off, nothing of Apex takes part. */
export function readFacts(
  snapshot: StoredSnapshot,
  configuration: Manifest['configuration'] = [],
  { apex: usesApex = true }: { readonly apex?: boolean } = {},
): ProjectFacts {
  const files = new Files(snapshot);
  const byFrom = new Map<ComponentKey, Reference[]>();
  for (const one of snapshot.references) {
    const known = byFrom.get(one.from);
    if (known === undefined) byFrom.set(one.from, [one]);
    else known.push(one);
  }
  const from = (key: ComponentKey): readonly Reference[] => byFrom.get(key) ?? [];

  const flows = new Map<ComponentKey, FlowFacts>();
  const rules = new Map<ComponentKey, RuleFacts>();
  const approvals = new Map<ComponentKey, ApprovalFacts>();
  const actions = new Map<ComponentKey, ActionFacts>();
  const keep = <T>(into: Map<ComponentKey, T>, { key }: StoredComponent, made: T | null): void => {
    if (made !== null) into.set(key, made);
  };
  const readFlowOf = flowReader(snapshot, files, from);
  for (const component of snapshot.components.values()) {
    const { key, path } = component;
    const type = typeOf(key);
    if (type === 'Flow' && !key.includes('#')) keep(flows, component, readFlowOf(component));
    else if (type === 'WorkflowRule')
      keep(
        rules,
        component,
        files.readPart(component, (part) => readRule(part, component)),
      );
    else if (type === 'ApprovalProcess') {
      keep(
        approvals,
        component,
        files.readPart(component, (part) => readApproval(part, component)),
      );
    } else if (ACTIONS.has(type)) {
      keep(
        actions,
        component,
        files.readPart(component, (part) => readAction(part, component, from(key))),
      );
    } else if (TYPES_NOT_READ.has(type) && path !== null) files.count('element-not-read', type, key, path);
  }
  const objects = new Objects(snapshot, files);
  const people = readPeople(snapshot, files);
  // What nobody follows is not counted as unknown either, so the account of a run without Apex is one of its own.
  const apex = readApex(snapshot, usesApex ? files : new Files(snapshot));
  if (usesApex) {
    const places = startsOf(apex).flatMap(({ member, of }) => reachFrom(apex, member, of).noOverride);
    for (const [, { component, path, line }] of new Map(places.map((one) => [`${one.path} ${String(one.line)}`, one])))
      files.count('element-not-read', 'Apex.call of no known override', component, path, line);
  }

  // A file that does not say whether the flow is active is one of a project that leaves it to the deployment.
  const activeFlows = [...flows.values()].filter(({ active }) => active !== false);
  const activeRules = [...rules.values()].filter(({ active }) => active);
  const activeApprovals = [...approvals.values()].filter(({ active }) => active);
  const actionOf = (key: ComponentKey): ActionFacts | null => actions.get(key) ?? null;
  const effects = [
    ...activeFlows.flatMap((one) => one.effects),
    ...activeRules.flatMap((one) => effectsOfRule(one, actionOf)),
    ...activeApprovals.flatMap((one) => effectsOfApproval(one, actionOf)),
    ...(usesApex ? [...apex.members.values()].flatMap((one) => one.effects) : []),
  ];
  const listeners = [
    ...activeFlows.flatMap(({ listener }) => listener ?? []),
    ...activeRules.map(({ listener }) => listener),
    ...(usesApex ? apex.triggers.filter(({ active }) => active) : []),
  ];
  for (const { component, object, place } of listeners) {
    // Any change of a record can publish one, if somebody turned that on, and no file here says it.
    if (object.endsWith('changeevent'))
      files.count('element-not-read', 'change event', component, place.path, place.line);
  }
  const { components, references } = snapshot;
  // What a trigger sets before the save is no save of a member. The walk from the trigger gives it.
  const beforeSave = (usesApex ? apex.triggers : [])
    .filter(({ active }) => active)
    .flatMap(({ component }) => reachFrom(apex, component).effects.filter(({ save }) => save === 'before'));
  const states = stateFieldsOf({
    flows: activeFlows,
    approvals: activeApprovals,
    effects: [...effects, ...beforeSave],
    handedOn: writesOfCalled(activeFlows),
    objects,
    components,
    references,
  });
  for (const { field } of states.notKnown) {
    // A name with two parts before its ending is one of a package.
    const kind = /(^|\.)\w+?__\w+__\w+$/.test(field.key) ? 'managed-package' : 'element-not-read';
    files.count(kind, 'type of a field', field.key, field.place?.path ?? '');
  }
  return {
    flows,
    rules,
    approvals,
    actions,
    apex,
    usesApex,
    people,
    openers: readOpeners(snapshot, files),
    objects,
    exports: new Exports(configuration, files, components, objects),
    effects,
    listeners,
    stateFields: states.fields,
    unknowns: files.unknowns,
  };
}

/**
 * Reads flows, each once, and a flow that another one calls before the caller, which asks what it gets back. A call that
 * leads back to its caller is not followed, whichever of them is read first.
 */
function flowReader(
  { components, references: stored }: Pick<StoredSnapshot, 'components' | 'references'>,
  files: Files,
  references: (from: ComponentKey) => readonly Reference[],
): (component: StoredComponent) => FlowFacts | null {
  const calls = new Map<ComponentKey, Set<ComponentKey>>();
  for (const { from, to, toType } of stored) {
    if (to === null || toType !== 'Flow' || typeOf(from) !== 'Flow') continue;
    const caller = from.split('#')[0] as ComponentKey;
    calls.set(caller, (calls.get(caller) ?? new Set()).add(to));
  }
  const leadsTo = (from: ComponentKey, to: ComponentKey): boolean => {
    const seen = new Set([from]);
    // A set can grow while it is gone through.
    for (const one of seen) for (const next of calls.get(one) ?? []) seen.add(next);
    return seen.has(to);
  };
  const known = new Map<ComponentKey, FlowFacts | null>();
  const read = (component: StoredComponent): FlowFacts | null => {
    const { key, name } = component;
    const before = known.get(key);
    if (before !== undefined) return before;
    const called = (flow: string): FlowFacts | null => {
      const to = keyOf('Flow', flow);
      const component = to === null ? undefined : components.get(to);
      if (to === null || component === undefined || leadsTo(to, key)) return null;
      const facts = read(component);
      return facts === null || facts.hidden || facts.active === false ? null : facts;
    };
    const facts = files.read(component, (entry) => {
      const flow = readFlow(entry.document, { key, name, path: entry.path, references, called });
      if (flow.hidden) files.count('managed-package', 'Flow', key, entry.path);
      else files.leftOf(entry, flow.notRead);
      return flow;
    });
    known.set(key, facts);
    return facts;
  };
  return read;
}

/** Everything that an effect sets off among the active automation, with the link to each. */
export function linksFrom(
  { flows, listeners, objects }: Pick<ProjectFacts, 'flows' | 'listeners' | 'objects'>,
  effect: Effect,
): (Link & { readonly to: Listener })[] {
  const flow = effect.from.split('#')[0] as ComponentKey;
  const order = flows.get(flow)?.listener?.order ?? null;
  return listeners.flatMap((to) => {
    const link = linkOf(effect, to, objects, order);
    return link === null ? [] : [{ ...link, to }];
  });
}
