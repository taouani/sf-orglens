/**
 * What is inside a flow (decision record 0243): its elements in the order they run, with where each of them leads, and
 * its resources, such as its variables and formulas.
 *
 * An element is shown with everything its file says of it, by the names of the Metadata API. A list of the file is a
 * list here also where it holds one entry, so that a reader finds one form.
 */
import type { JsonValue } from '../core/errors.ts';
import { foldName, parseKey, type ComponentKey } from '../core/keys.ts';
import { FLOW_START, KINDS } from '../extraction/flows.ts';
import { textOf } from '../extraction/values.ts';
import { childOf, type XmlElement } from '../extraction/xml.ts';
import { attributesBy, flag, group, number, text, type AttributeTable } from './view-table.ts';
import type { ComponentToShow, ComponentView, Facts, ShownAttributes, ShownItem, SnapshotContents } from './view.ts';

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

/** What an element of a flow says of the builder and nothing of what the flow does. It is shown with the element alone. */
const OF_THE_BUILDER: ReadonlySet<string> = new Set(['locationX', 'locationY', 'processMetadataValues']);

/** The sections of the resources of a flow, by the group of the file that holds them. Any other group holds elements. */
const RESOURCES: Readonly<Record<string, string>> = {
  variables: 'variables',
  formulas: 'formulas',
  constants: 'constants',
  choices: 'choices',
  dynamicChoiceSets: 'choices',
  textTemplates: 'textTemplates',
  collectionFilterCriteria: 'otherResources',
  dataLookups: 'otherResources',
  exitRules: 'otherResources',
  stages: 'otherResources',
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
  formulas: { dataType: text, scale: number, expression: text },
  constants: { dataType: text, value },
  choices: {
    dataType: text,
    choiceText: text,
    value,
    object: text,
    displayField: text,
    valueField: text,
    picklistObject: text,
    picklistField: text,
  },
  textTemplates: { isViewedAsPlainText: flag, text },
};

const nameOf = (element: XmlElement): string => textOf(childOf(element, 'name')) ?? '';
const isStep = (element: XmlElement): boolean => KINDS.has(element.local) && !Object.hasOwn(RESOURCES, element.local);

/** A way out of an element: the element of the file that says where it leads, and what it is a way for. */
interface Way {
  readonly way: string;
  /** The entry the way is of, such as an outcome of a decision. `null` for a way of the element itself. */
  readonly branch: XmlElement | null;
  /** `null` where the flow ends that way. */
  readonly connector: XmlElement | null;
}

/** The ways out of an element, in the order of the file, with the way taken otherwise after those of its entries. */
function waysOf(element: XmlElement): Way[] {
  const own: Way[] = [];
  const branches: Way[] = [];
  for (const child of element.children) {
    const way = WAYS[child.local];
    if (way !== undefined) own.push({ way, branch: null, connector: child });
    const branch = BRANCHES[child.local];
    // The rules of a screen say what the screen shows, and lead nowhere.
    if (branch === undefined || element.local === 'screens') continue;
    branches.push({ way: branch, branch: child, connector: childOf(child, 'connector') });
  }
  if (element.local === 'decisions' && !own.some((one) => one.way === 'otherwise')) {
    own.push({ way: 'otherwise', branch: null, connector: null });
  }
  const late = (one: Way): number => (one.way === 'fault' ? 2 : one.way === 'otherwise' ? 1 : 0);
  // A start with paths runs its own way at once and the paths later.
  const all = element.local === 'start' ? [...own, ...branches] : [...branches, ...own];
  return all.sort((one, other) => late(one) - late(other));
}

const targetOf = ({ connector }: Way): string | null =>
  connector === null ? null : textOf(childOf(connector, 'targetReference'));

/**
 * The elements of a flow in the order they run: each after those that lead to it, as far as the flow does not go back,
 * and one way of an element to its end before the next. What nothing leads to follows in the order of the file.
 */
function inOrder(root: XmlElement): {
  readonly steps: readonly XmlElement[];
  readonly reached: ReadonlySet<XmlElement>;
} {
  const all = root.children.filter(isStep);
  const byName = new Map<string, XmlElement>();
  // Two elements of one name are a fault of the file. The first one is the component.
  for (const step of [...all].reverse()) if (nameOf(step) !== '') byName.set(foldName(nameOf(step)), step);
  const stepsAfter = (step: XmlElement): XmlElement[] =>
    // A group is run by its elements, and what it does on a fault comes after them.
    [...waysOf(step).map(targetOf), textOf(childOf(step, 'group'))].flatMap((name) => {
      const next = name === null ? undefined : byName.get(foldName(name));
      return next === undefined ? [] : [next];
    });
  const first = textOf(childOf(root, 'startElementReference'));
  const starts = [childOf(root, 'start'), first === null ? undefined : byName.get(foldName(first))];

  // A walk to the end of each way. An element is done when everything after it is, so the order is the reverse of that.
  const reached = new Set<XmlElement>();
  const done: XmlElement[] = [];
  for (const start of starts.reverse()) {
    if (start === null || start === undefined || reached.has(start)) continue;
    reached.add(start);
    // The last way is walked first, so that the first one stands first in the end.
    const open = [{ step: start, left: stepsAfter(start) }];
    for (let at = open.at(-1); at !== undefined; at = open.at(-1)) {
      const next = at.left.pop();
      if (next === undefined) {
        done.push(at.step);
        open.pop();
      } else if (!reached.has(next)) {
        reached.add(next);
        open.push({ step: next, left: stepsAfter(next) });
      }
    }
  }
  return { steps: [...done.reverse(), ...all.filter((step) => !reached.has(step))], reached };
}

/** The attributes of an element of a flow: what it is, where it leads, and everything its file says of it. */
function stepAttributes(facts: Facts, reached: boolean): ShownAttributes {
  const { element } = facts;
  const defaultLabel = facts.text('defaultConnectorLabel');
  const next = waysOf(element).map(({ way, branch, connector }): JsonValue => {
    const of = branch === null ? null : facts.of(branch);
    const target = connector === null ? null : (of ?? facts).of(connector);
    return {
      way,
      name: of?.peek('name') ?? of?.peek('pathName') ?? null,
      label: of === null ? (way === 'otherwise' ? defaultLabel : null) : of.peek('label'),
      to: target?.text('targetReference') ?? null,
      ...target?.others(FLOW_LISTS),
    };
  });
  return {
    kind: KINDS.get(element.local) ?? null,
    label: facts.text('label'),
    description: facts.text('description'),
    next,
    reached,
    ...facts.others(FLOW_LISTS, OF_THE_BUILDER),
  };
}

/** The attributes of a resource of a flow, such as a variable. */
function resourceAttributes(facts: Facts, section: string): ShownAttributes {
  return {
    kind: KINDS.get(facts.element.local) ?? null,
    description: facts.text('description'),
    ...attributesBy(facts, TABLES[section] ?? {}),
    ...facts.others(FLOW_LISTS, OF_THE_BUILDER),
  };
}

/** The attributes of an element or a resource of a flow. */
function attributesOf(facts: Facts, reached: ReadonlySet<XmlElement>): ShownAttributes {
  const section = RESOURCES[facts.element.local];
  facts.text('name');
  return section === undefined ? stepAttributes(facts, reached.has(facts.element)) : resourceAttributes(facts, section);
}

/** Shows a flow, or an element or a resource of one. */
export function viewOfFlow(
  { key, path }: ComponentToShow,
  files: readonly string[],
  facts: Facts,
  snapshot: SnapshotContents,
): ComponentView {
  const { root } = facts.document;
  const { steps, reached } = inOrder(root);
  const view = { file: path, line: facts.line, files, notShown: null };
  if (parseKey(key).subs.length > 0) {
    const attributes = attributesOf(facts, reached);
    return { ...view, attributes, sections: [], elements: facts.rest() };
  }

  const nameIn = (element: XmlElement): string => (element.local === 'start' ? FLOW_START : nameOf(element));
  const keys = new Map(snapshot.partsOf(key).map((part) => [parseKey(part.key).subs[0]?.name ?? '', part.key]));
  const keyOf = new Map<XmlElement, ComponentKey>();
  for (const element of root.children.filter((child) => KINDS.has(child.local))) {
    const name = foldName(nameIn(element));
    const known = keys.get(name);
    if (known !== undefined) keyOf.set(element, known);
    // Of two elements of one name, the first one is the component.
    keys.delete(name);
  }
  const itemOf = (element: XmlElement): ShownItem => {
    const held = facts.of(element);
    const item = {
      key: keyOf.get(element) ?? null,
      name: nameIn(element),
      line: held.line,
      attributes: attributesOf(held, reached),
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
  const sections = [
    { name: 'flowElements', items: steps.map(itemOf) },
    ...[...new Set(Object.values(RESOURCES))].map((name) => ({
      name,
      items: root.children.filter((child) => RESOURCES[child.local] === name).map(itemOf),
    })),
  ];
  return { ...view, attributes, sections, elements: facts.rest() };
}
