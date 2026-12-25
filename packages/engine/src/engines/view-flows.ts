/**
 * What is inside a flow (decision record 0243): its elements in the order they run, with where each of them leads, and
 * its resources, such as its variables and formulas.
 *
 * An element is shown with everything its file says of it, by the names of the Metadata API. A list of the file is a
 * list here also where it holds one entry, so that a reader finds one form.
 */
import type { JsonValue } from '../core/errors.ts';
import { foldName, parseKey, type ComponentKey } from '../core/keys.ts';
import { FLOW_START, holdsNoContent, KINDS, NO_ELEMENTS } from '../extraction/flows.ts';
import { textOf } from '../extraction/values.ts';
import { childOf, type XmlElement } from '../extraction/xml.ts';
import { attributesBy, flag, group, number, text, written, type AttributeTable } from './view-table.ts';
import {
  saidAsText,
  type ComponentToShow,
  type ComponentView,
  type Facts,
  type NotShown,
  type ShownAttributes,
  type ShownItem,
  type SnapshotContents,
} from './view.ts';

/**
 * The elements of a file of a flow that can stand more than once, by the types `@salesforce/types` 1.9.0 declares. No
 * type has an element of the same name that stands once. A test holds the list against the library.
 */
export const FLOW_LISTS: ReadonlySet<string> = new Set([
  ...[...KINDS.keys()].filter((group) => group !== 'start'),
  'actionCallPaths',
  'actions',
  'assignees',
  'assignmentItems',
  'attributes',
  'autoApprovalActionInputParameters',
  'autoApprovalActionOutputParameters',
  'capabilityTypes',
  'choiceReferences',
  'collectionElements',
  'conditions',
  'connectors',
  'customErrorMessages',
  'customProperties',
  'dataTypeMappings',
  'engagementSignals',
  'entryActionInputParameters',
  'entryActionOutputParameters',
  'entryConditions',
  'environments',
  'exitActionInputParameters',
  'exitActionOutputParameters',
  'exitConditions',
  'fields',
  'filterOptions',
  'filters',
  'handlers',
  'inputAssignments',
  'inputParameters',
  'inputs',
  'mapItems',
  'outputAssignments',
  'outputConfigParams',
  'outputParameters',
  'paths',
  'processMetadataValues',
  'queriedFields',
  'relatedRecords',
  'ruleActions',
  'rules',
  'scheduledPaths',
  'sortOptions',
  'stageSteps',
  'styleSettings',
  'transformValueActions',
  'transformValues',
  'triggers',
  'waitEvents',
]);

/** What a flow does next, by the element that says where an element leads. A test holds them against the library. */
export const WAYS: Readonly<Record<string, string>> = {
  connector: 'next',
  connectors: 'next',
  defaultConnector: 'otherwise',
  faultConnector: 'fault',
  nextValueConnector: 'each',
  noMoreValuesConnector: 'after-last',
  timeoutConnector: 'timeout',
};

/** The entries of an element that lead somewhere on their own, each by its `connector`, and what their way is called. */
export const BRANCHES: Readonly<Record<string, string>> = {
  actionCallPaths: 'path',
  paths: 'path',
  rules: 'outcome',
  scheduledPaths: 'path',
  waitEvents: 'event',
};

/** The actions a start can hold in the place of an element of its own, each with connectors as an action has them. */
export const ACTIONS_OF_START: readonly string[] = ['fanOutAction', 'listAction'];

/**
 * The way that is taken where no other one is, by the group of the element. A file names it only where it leads
 * somewhere, so without it the flow ends there. An experiment has nothing but its paths, and a group is no step of the
 * flow: its elements are. Any other element goes on by its connector.
 */
const PLAIN_WAY: Readonly<Record<string, string | null>> = {
  decisions: 'otherwise',
  experiments: null,
  groups: null,
  loops: 'after-last',
  waits: 'otherwise',
};
/** The ways that stand behind the others of an element: those taken where no entry of it fits, and those on a failure. */
const LATE: Readonly<Record<string, number>> = { 'after-last': 1, otherwise: 1, timeout: 2, fault: 3 };

/** What an element of a flow says of the builder and nothing of what the flow does. It is shown with the element alone. */
const OF_THE_BUILDER: ReadonlySet<string> = new Set(['locationX', 'locationY', 'processMetadataValues']);

/** The section of the elements that do something. */
const STEPS = 'flowElements';
const OTHERS = 'otherResources';
/** The sections of the resources of a flow, by the group of the file that holds them. Any other group holds elements. */
const RESOURCES: Readonly<Record<string, string>> = {
  variables: 'variables',
  formulas: 'formulas',
  constants: 'constants',
  choices: 'choices',
  dynamicChoiceSets: 'choices',
  textTemplates: 'textTemplates',
  collectionFilterCriteria: OTHERS,
  dataLookups: OTHERS,
  exitRules: OTHERS,
  stages: OTHERS,
};

/** A value as the file writes it, by its type: `{ stringValue: 'Draft' }`, `{ elementReference: 'varRate' }`. */
const value = group(FLOW_LISTS);

/** The attributes of the resources in each section. */
const TABLES: Readonly<Record<string, AttributeTable>> = {
  variables: {
    dataType: text,
    objectType: text,
    apexClass: text,
    isCollection: flag,
    isInput: flag,
    isOutput: flag,
    scale: number,
    value,
  },
  formulas: { dataType: text, scale: number, expression: written },
  constants: { dataType: text, value },
  choices: {
    dataType: text,
    choiceText: written,
    value,
    object: text,
    displayField: text,
    valueField: text,
    picklistObject: text,
    picklistField: text,
  },
  textTemplates: { isViewedAsPlainText: flag, text: written },
};

const nameOf = (element: XmlElement): string | null => textOf(childOf(element, 'name'));

/** A way out of an element: the element of the file that says where it leads, and what it is a way for. */
interface Way {
  readonly way: string;
  /** The entry the way is of, such as an outcome of a decision. `null` for a way of the element itself. */
  readonly branch: XmlElement | null;
  /** `null` where the flow ends that way. */
  readonly connector: XmlElement | null;
}

/** The ways out of an element that its file names, in the order of the file. */
function namedWays(element: XmlElement): Way[] {
  const known = KINDS.has(element.local);
  return element.children.flatMap((child): Way[] => {
    const way = WAYS[child.local];
    if (way !== undefined) return [{ way, branch: null, connector: child }];
    if (element.local === 'start' && ACTIONS_OF_START.includes(child.local)) return namedWays(child);
    // The rules of a screen say what the screen shows, and lead nowhere.
    const branch = element.local === 'screens' ? undefined : BRANCHES[child.local];
    const connector = childOf(child, 'connector');
    if (branch === undefined && (known || connector === null)) return [];
    // Of a kind of element that is not known, whatever holds a connector is a way.
    return [{ way: branch ?? 'path', branch: child, connector }];
  });
}

/** The ways out of an element, with the one that is taken where no other is, also where the flow ends there. */
function waysOf(element: XmlElement): Way[] {
  const named = namedWays(element);
  const group = element.local;
  const plain = !KINDS.has(group) ? null : Object.hasOwn(PLAIN_WAY, group) ? PLAIN_WAY[group] : 'next';
  const isStart = group === 'start';
  // An action with paths goes one of them. A start with paths runs its own way at once, and the paths later.
  const asEntries = plain === 'next' && !isStart && named.some((one) => one.branch !== null);
  const ends = plain !== null && plain !== undefined && !asEntries && !named.some((one) => one.way === plain);
  const all: Way[] = ends ? [...named, { way: plain, branch: null, connector: null }] : named;
  const place = ({ way, branch }: Way): number => (isStart && branch === null ? -1 : (LATE[way] ?? 0));
  return all.sort((one, other) => place(one) - place(other));
}

/**
 * Where a way leads, as the answer gives it under `to`: the order of the elements and what is reached follow a way only
 * where the file names its target in the form that is understood.
 */
const targetOf = ({ connector }: Way): string | null =>
  connector === null ? null : saidAsText(connector, 'targetReference');

/** The elements and the resources of a flow by their sections, each in the order of the file. */
function partsOf(root: XmlElement): ReadonlyMap<string, readonly XmlElement[]> {
  const sections = new Map<string, XmlElement[]>([STEPS, ...Object.values(RESOURCES)].map((name) => [name, []]));
  const unknown = new Set<XmlElement>();
  const targets = new Set([foldName(saidAsText(root, 'startElementReference') ?? '')]);
  for (const element of root.children) {
    const { local } = element;
    if (NO_ELEMENTS.has(local) || (!KINDS.has(local) && (element.children.length === 0 || nameOf(element) === null))) {
      continue;
    }
    if (!KINDS.has(local)) unknown.add(element);
    const section = Object.hasOwn(RESOURCES, local) ? RESOURCES[local] : undefined;
    sections.get(section ?? STEPS)?.push(element);
    if (section === undefined) for (const way of waysOf(element)) targets.add(foldName(targetOf(way) ?? ''));
  }
  // What a kind that is not known is, an element or a resource, shows in whether the flow goes through it.
  const isStep = (element: XmlElement): boolean =>
    !unknown.has(element) || targets.has(foldName(nameOf(element) ?? '')) || namedWays(element).length > 0;
  const steps = sections.get(STEPS) ?? [];
  const others = sections.get(OTHERS);
  for (const element of steps) if (!isStep(element)) others?.push(element);
  return sections.set(STEPS, steps.filter(isStep));
}

/**
 * The elements of a flow in the order they run: each after those that lead to it, as far as the flow does not go back,
 * and one way of an element before the next. What the flow does not come to follows, in an order of the same kind.
 */
function inOrder(
  root: XmlElement,
  all: readonly XmlElement[],
): { readonly steps: readonly XmlElement[]; readonly reached: ReadonlySet<XmlElement> } {
  const byName = new Map<string, XmlElement>();
  // Two elements of one name are a fault of the file. The first one is the component.
  for (const step of [...all].reverse()) {
    const name = nameOf(step);
    if (name !== null && step.local !== 'start') byName.set(foldName(name), step);
  }
  const called = (name: string | null): XmlElement[] => {
    const step = name === null ? undefined : byName.get(foldName(name));
    return step === undefined ? [] : [step];
  };
  const stepsAfter = (step: XmlElement): XmlElement[] =>
    // A group is run by its elements, and what it does on a fault comes after them.
    [...waysOf(step).map(targetOf), saidAsText(step, 'group')].flatMap(called);

  const seen = new Set<XmlElement>();
  /** The elements that a walk comes to from some, each after those that lead to it. */
  const walk = (from: readonly XmlElement[]): XmlElement[] => {
    // A walk to the end of each way. An element is done when everything after it is, so the order is the reverse.
    const done: XmlElement[] = [];
    for (const first of [...from].reverse()) {
      if (seen.has(first)) continue;
      seen.add(first);
      // The last way is walked first, so that the first one stands first in the end.
      const open = [{ step: first, left: stepsAfter(first) }];
      for (let at = open.at(-1); at !== undefined; at = open.at(-1)) {
        const next = at.left.pop();
        if (next === undefined) {
          done.push(at.step);
          open.pop();
        } else if (!seen.has(next)) {
          seen.add(next);
          open.push({ step: next, left: stepsAfter(next) });
        }
      }
    }
    return done.reverse();
  };
  const reached = walk([
    ...all.filter((step) => step.local === 'start').slice(0, 1),
    ...called(saidAsText(root, 'startElementReference')),
  ]);
  // Of what is left, a chain is shown from its first element on.
  const left = all.filter((step) => !seen.has(step));
  const ledTo = new Set(left.flatMap((step) => stepsAfter(step).filter((next) => next !== step)));
  const chains = walk(left.filter((step) => !ledTo.has(step)));
  // What is still left goes round in a circle, which has no first element.
  const circles = left.flatMap((step) => walk([step]));
  return { steps: [...reached, ...chains, ...circles], reached: new Set(reached) };
}

/** What kind of thing an element of the file is. Of a kind that is not known, the name of the element is all there is. */
const kindOf = ({ local }: XmlElement): ShownAttributes =>
  KINDS.has(local) ? { kind: KINDS.get(local) ?? null } : { kind: 'unknown', element: local };
/**
 * The names under which an entry of a flow says something that no element of that name says: of an element, and of a
 * way out of an element. What a file writes under one stands in `(written)`. An entry says `element` only where its
 * kind is not known, and a resource says neither where it leads nor that it is reached, so only what an entry says
 * itself is kept apart in it (`ownOf`). A test holds that the Salesforce library declares no element of such a name.
 */
export const OWN_OF_FLOW = {
  step: ['kind', 'element', 'next', 'reached'],
  way: ['way', 'name', 'label', 'to'],
} as const;
/** The names an entry says something of its own under: what kind of thing it is, and for an element where it leads. */
const ownOf = (kind: ShownAttributes, step: boolean): string[] =>
  OWN_OF_FLOW.step.filter((name) => Object.hasOwn(kind, name) || (step && name !== 'element'));

/** The attributes of an element of a flow: what it is, where it leads, and everything its file says of it. */
function stepAttributes(facts: Facts, reached: boolean): ShownAttributes {
  const { element } = facts;
  // The start has no name that the answer says in another place.
  if (element.local !== 'start') facts.text('name');
  const ways = waysOf(element);
  const defaultLabel = ways.some((one) => one.way === 'otherwise') ? facts.text('defaultConnectorLabel') : null;
  const next = ways.map(({ way, branch, connector }): JsonValue => {
    const of = branch === null ? null : facts.of(branch);
    const target = connector === null ? null : facts.of(connector);
    const said = {
      way,
      // A path of a start that has no name runs as its type says: `AsyncAfterCommit`.
      name: of?.peek('name') ?? of?.peek('pathName') ?? of?.peek('pathType') ?? null,
      label: of === null ? (way === 'otherwise' ? defaultLabel : null) : of.peek('label'),
      to: target?.text('targetReference') ?? null,
    };
    // What the connector says beside where it leads, such as that it goes back to an element.
    return target === null ? said : target.withRest(said, { lists: FLOW_LISTS, own: OWN_OF_FLOW.way });
  });
  const kind = kindOf(element);
  return facts.withRest(
    { ...kind, label: facts.text('label'), description: facts.text('description'), next, reached },
    { lists: FLOW_LISTS, without: OF_THE_BUILDER, own: ownOf(kind, true) },
  );
}

/** The attributes of a resource of a flow, such as a variable. */
function resourceAttributes(facts: Facts, section: string): ShownAttributes {
  facts.text('name');
  const kind = kindOf(facts.element);
  return facts.withRest(
    { ...kind, description: facts.text('description'), ...attributesBy(facts, TABLES[section] ?? {}) },
    { lists: FLOW_LISTS, without: OF_THE_BUILDER, own: ownOf(kind, false) },
  );
}

const NO_CONTENT: NotShown = {
  reason: 'content-hidden',
  message:
    'Its file holds no element and no status of the flow, as Salesforce hands out a flow of a managed package that does not show its content.',
};

/** Shows a flow, or an element or a resource of one. */
export function viewOfFlow(
  { key, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts,
  snapshot: SnapshotContents,
): ComponentView {
  const { document } = facts;
  const { root } = document;
  const parts = partsOf(root);
  const { steps, reached } = inOrder(root, parts.get(STEPS) ?? []);
  const attributesOf = (held: Facts, section: string): ShownAttributes =>
    section === STEPS ? stepAttributes(held, reached.has(held.element)) : resourceAttributes(held, section);
  const view = { file: path, line: facts.line, files, notShown: null };
  if (parseKey(key).subs.length > 0) {
    const [section = STEPS] = [...parts].find(([, elements]) => elements.includes(facts.element)) ?? [];
    return { ...view, attributes: attributesOf(facts, section), sections: [], elements: facts.rest() };
  }

  const nameIn = (element: XmlElement): string => (element.local === 'start' ? FLOW_START : (nameOf(element) ?? ''));
  const keys = new Map(snapshot.partsOf(key).map((part) => [parseKey(part.key).subs[0]?.name ?? '', part.key]));
  const keyOf = new Map<XmlElement, ComponentKey>();
  for (const element of root.children.filter((child) => !NO_ELEMENTS.has(child.local))) {
    const name = foldName(nameIn(element));
    const known = keys.get(name);
    if (known !== undefined) keyOf.set(element, known);
    // Of two elements of one name, the first one is the component.
    keys.delete(name);
  }
  const itemOf = (element: XmlElement, section: string): ShownItem => {
    const held = facts.of(element);
    const item = {
      key: keyOf.get(element) ?? null,
      name: nameIn(element),
      line: held.line,
      attributes: attributesOf(held, section),
    };
    held.take();
    return item;
  };
  const start = facts.group('start');
  const attributes = {
    label: facts.text('label'),
    description: facts.text('description'),
    processType: facts.text('processType'),
    status: facts.text('status'),
    apiVersion: facts.text('apiVersion'),
    runInMode: facts.text('runInMode'),
    triggerType: start?.peek('triggerType') ?? null,
    object: start?.peek('object') ?? null,
    recordTriggerType: start?.peek('recordTriggerType') ?? null,
    triggerOrder: facts.number('triggerOrder'),
    startElementReference: facts.text('startElementReference'),
  };
  const sections = [...parts].map(([name, elements]) => ({
    name,
    items: (name === STEPS ? steps : elements).map((element) => itemOf(element, name)),
  }));
  const notShown = holdsNoContent(document) ? NO_CONTENT : null;
  return { ...view, notShown, attributes, sections, elements: facts.rest() };
}
