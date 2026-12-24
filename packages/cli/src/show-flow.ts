/**
 * The tables of a flow and of a file of workflow rules (decision record 0243).
 *
 * The table of the elements of a flow names where each leads and the main facts of what it does, each on a line of its
 * own. The settings of a screen and the like are left to the answer about the element alone, which has everything.
 */
import type { JsonValue, ShownAttributes, ShownItem } from '@sf-orglens/engine';
import { also, LINE, NAME, of, shortened, type Column } from './show-columns.ts';
import { conditionsText, isObject, objectsOf, shownValue, withConditions, type JsonObject } from './show-values.ts';

/** What the ways out of an element are called, and an outcome, a path or an event by its label. */
const WAYS: Readonly<Record<string, string>> = {
  'after-last': 'after the last',
  each: 'for each',
  event: 'on',
  fault: 'on a fault',
  otherwise: 'otherwise',
  path: 'path',
  timeout: 'on a timeout',
};

/** One way out of an element: `-> Save_Invoice`, `Is Paid -> Done`, `otherwise (ends)`. */
function wayText(way: JsonObject): string {
  const kind = shownValue(way['way']);
  const label = shownValue(way['label']) || shownValue(way['name']);
  const said =
    kind === 'otherwise'
      ? `otherwise${label === '' || label === 'Default Outcome' ? '' : ` (${label})`}`
      : [WAYS[kind] ?? '', label].filter((one) => one !== '').join(' ');
  const to = shownValue(way['to']);
  return [said, to === '' ? '(ends)' : `-> ${to}`].filter((one) => one !== '').join(' ');
}
/** Every way out of an element, each on a line. */
export function waysText(next: JsonValue | undefined): string {
  const ways = objectsOf(next);
  return ways.length === 0 ? '(ends)' : ways.map(wayText).join('\n');
}

type Fact = readonly [names: readonly string[], said: (attributes: ShownAttributes) => string];
/** A fact of one attribute, with a word before it. */
const fact = (word: string, name: string): Fact => [
  [name],
  (attributes) => {
    const value = shownValue(attributes[name]);
    return value === '' ? '' : `${word} ${value}`.trim();
  },
];
const joined = (word: string, separator: string, ...names: readonly string[]): Fact => [
  names,
  (attributes) => {
    const values = names.map((name) => shownValue(attributes[name])).filter((value) => value !== '');
    return values.length === 0 ? '' : `${word} ${values.join(separator)}`.trim();
  },
];
const conditions = (word: string, list: string, logic: string): Fact => [
  [list, logic],
  (attributes) => {
    const text = conditionsText(attributes[list], attributes[logic]);
    return text === '' ? '' : `${word} ${text}`;
  },
];
/** The entries of a list by the first name each says. */
const namesOf = (word: string, list: string, ...by: readonly string[]): Fact => [
  [list],
  (attributes) => {
    const names = objectsOf(attributes[list]).map(
      (entry) => by.map((name) => shownValue(entry[name])).find((name) => name !== '') ?? '?',
    );
    return names.length === 0 ? '' : `${word} ${names.join(', ')}`;
  },
];

/** When a path of a start runs: `After Due Date runs 3 Days after Due_Date__c`. */
function pathText(path: JsonObject): string {
  const offset = shownValue(path['offsetNumber']);
  const from = shownValue(path['recordField']) || 'the flow starts';
  const when =
    offset === ''
      ? shownValue(path['pathType'])
      : `${offset.replace(/^-/, '')} ${shownValue(path['offsetUnit'])} ${offset.startsWith('-') ? 'before' : 'after'} ${from}`;
  return `${shownValue(path['label']) || shownValue(path['name'])} runs ${when}`.trim();
}

/** The facts of an element that its table says, in this order, each with the attributes it reads. */
const FACTS: readonly Fact[] = [
  // An outcome says its conditions on the line of its way.
  [
    ['rules'],
    ({ rules }) =>
      objectsOf(rules)
        .map((rule) => `if ${conditionsText(rule['conditions'], rule['conditionLogic'])}`)
        .join('\n'),
  ],
  joined('', ', ', 'triggerType', 'object', 'recordTriggerType'),
  joined('', ' ', 'actionType', 'actionName'),
  fact('flow', 'flowName'),
  fact('', 'collectionProcessorType'),
  fact('over', 'collectionReference'),
  fact('record', 'inputReference'),
  conditions('where', 'filters', 'filterLogic'),
  conditions('where', 'conditions', 'conditionLogic'),
  fact('if', 'filterFormula'),
  joined('sorted by', ' ', 'sortField', 'sortOrder'),
  fact('at most', 'limit'),
  fact('sets', 'assignmentItems'),
  fact('with', 'inputAssignments'),
  fact('with', 'inputParameters'),
  fact('maps', 'mapItems'),
  fact('gives', 'outputAssignments'),
  fact('gives', 'outputParameters'),
  joined('into', ', ', 'outputReference', 'assignRecordIdToReference', 'assignNextValueToReference'),
  namesOf('shows', 'fields', 'name', 'objectFieldReference', 'extensionName', 'fieldType'),
  namesOf('steps', 'stageSteps', 'label', 'name'),
  namesOf('says', 'customErrorMessages', 'errorMessage'),
  [['scheduledPaths'], ({ scheduledPaths }) => objectsOf(scheduledPaths).map(pathText).join('\n')],
  [['iterationOrder'], ({ iterationOrder }) => (iterationOrder === 'Desc' ? 'from the last to the first' : '')],
];

/** What the table leaves to the answer about the element alone: how the builder and a screen show it, and details. */
const LEFT_OUT: ReadonlySet<string> = new Set([
  'allowBack',
  'allowFinish',
  'allowPause',
  'assignNullValuesIfNoRecordsFound',
  'description',
  'elementSubtype',
  'flowTransactionModel',
  'getFirstRecordOnly',
  'kind',
  'label',
  'nameSegment',
  'next',
  'queriedFields',
  'reached',
  'showFooter',
  'showHeader',
  'storeOutputAutomatically',
  'versionString',
]);
const SAID: ReadonlySet<string> = new Set(FACTS.flatMap(([names]) => names));

/** A value without what the builder of flows keeps for itself in the entries of an element. */
function withoutBuilder(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return (value as readonly JsonValue[]).map(withoutBuilder);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, one]) =>
      name === 'processMetadataValues' ? [] : [[name, withoutBuilder(one)]],
    ),
  );
}

/** The main facts of an element, each on a line. */
function detailsOf(item: ShownItem): string {
  const attributes = Object.fromEntries(
    Object.entries(item.attributes).map(([name, value]) => [name, withoutBuilder(value)]),
  );
  const others = Object.entries(withConditions(attributes)).flatMap(([name, value]) => {
    const said = SAID.has(name) || LEFT_OUT.has(name) || value === false ? '' : shownValue(value);
    return said === '' ? [] : [`${name} ${said}`];
  });
  return [...FACTS.map(([, said]) => said(attributes)), ...others]
    .filter((line) => line !== '')
    .flatMap((lines) => lines.split('\n').map(shortened))
    .join('\n');
}

/** The type of a variable, a formula or a choice: `String`, `Invoice__c`, `Invoice__c[]` for a collection. */
const typeOf = ({ attributes }: ShownItem): string => {
  const type =
    shownValue(attributes['objectType']) || shownValue(attributes['apexClass']) || shownValue(attributes['dataType']);
  return `${type}${attributes['isCollection'] === true ? '[]' : ''}`;
};
const TYPE: Column = { header: 'TYPE', cell: typeOf };
const cut = (header: string, name: string): Column => ({
  header,
  cell: ({ attributes }) => shortened(shownValue(attributes[name])),
});

export const FLOW_COLUMNS: Readonly<Record<string, readonly Column[]>> = {
  flowElements: [
    LINE,
    of('KIND', 'kind'),
    NAME,
    { header: 'NEXT', cell: ({ attributes }) => waysText(attributes['next']), lines: true },
    { header: 'DETAILS', cell: detailsOf, lines: true },
  ],
  variables: [
    LINE,
    TYPE,
    NAME,
    {
      header: 'USE',
      cell: ({ attributes }) =>
        [attributes['isInput'] === true ? 'input' : '', attributes['isOutput'] === true ? 'output' : '']
          .filter((use) => use !== '')
          .join(', '),
    },
    cut('VALUE', 'value'),
    cut('DESCRIPTION', 'description'),
  ],
  formulas: [LINE, TYPE, NAME, cut('EXPRESSION', 'expression')],
  constants: [LINE, TYPE, NAME, cut('VALUE', 'value')],
  choices: [
    LINE,
    of('KIND', 'kind'),
    TYPE,
    NAME,
    {
      header: 'SHOWS',
      cell: ({ attributes }) => {
        const from = (object: string, field: string): string =>
          [attributes[object], attributes[field]]
            .map(shownValue)
            .filter((one) => one !== '')
            .join('.');
        return shortened(
          shownValue(attributes['choiceText']) ||
            from('object', 'displayField') ||
            from('picklistObject', 'picklistField') ||
            shownValue(attributes['collectionReference']),
        );
      },
    },
    {
      header: 'VALUE',
      cell: ({ attributes }) => shownValue(attributes['value']) || shownValue(attributes['valueField']),
    },
  ],
  textTemplates: [LINE, NAME, cut('TEXT', 'text')],
  otherResources: [LINE, of('KIND', 'kind'), NAME, also('kind')],
};

/** What an action of a rule is, and its name: `Task Follow_Up`. */
const actionsText = (actions: JsonValue | undefined): string =>
  objectsOf(actions)
    .map((action) => `${shownValue(action['type'])} ${shownValue(action['name'])}`)
    .join('\n');
/** When the actions of a rule run that do not run at once: `3 Days after Invoice__c.Due_Date__c`. */
function later(trigger: JsonObject): string {
  const length = shownValue(trigger['timeLength']);
  const before = length.startsWith('-');
  const from = shownValue(trigger['offsetFromField']) || 'the rule starts';
  return `${length.replace(/^-/, '')} ${shownValue(trigger['workflowTimeTriggerUnit'])} ${before ? 'before' : 'after'} ${from}:`;
}

export const WORKFLOW_COLUMNS: Readonly<Record<string, readonly Column[]>> = {
  rules: [
    LINE,
    NAME,
    of('ACTIVE', 'active'),
    of('TRIGGER', 'triggerType'),
    {
      header: 'ACTIONS',
      cell: ({ attributes }) =>
        [
          actionsText(attributes['actions']),
          ...objectsOf(attributes['workflowTimeTriggers']).flatMap((one) => [later(one), actionsText(one['actions'])]),
        ]
          .filter((line) => line !== '')
          .join('\n'),
      lines: true,
    },
    {
      header: 'CONDITION',
      cell: ({ attributes }) =>
        shortened(
          shownValue(attributes['formula']) || conditionsText(attributes['criteriaItems'], attributes['booleanFilter']),
        ),
    },
  ],
  fieldUpdates: [
    LINE,
    NAME,
    {
      header: 'FIELD',
      cell: ({ attributes }) =>
        [attributes['targetObject'], attributes['field']]
          .map(shownValue)
          .filter((one) => one !== '')
          .join('.'),
    },
    of('OPERATION', 'operation'),
    {
      header: 'VALUE',
      cell: ({ attributes }) =>
        shortened(
          ['literalValue', 'formula', 'lookupValue']
            .map((name) => shownValue(attributes[name]))
            .find((one) => one !== '') ?? '',
        ),
    },
  ],
  alerts: [
    LINE,
    NAME,
    of('TEMPLATE', 'template'),
    {
      header: 'RECIPIENTS',
      cell: ({ attributes }) =>
        [
          ...objectsOf(attributes['recipients']).map((one) =>
            [one['type'], one['field'], one['recipient']]
              .map(shownValue)
              .filter((said) => said !== '')
              .join(' '),
          ),
          shownValue(attributes['ccEmails']),
        ]
          .filter((one) => one !== '')
          .join('\n'),
      lines: true,
    },
  ],
  outboundMessages: [LINE, NAME, of('ENDPOINT', 'endpointUrl'), of('FIELDS', 'fields')],
  tasks: [
    LINE,
    NAME,
    of('SUBJECT', 'subject'),
    {
      header: 'ASSIGNED TO',
      cell: ({ attributes }) =>
        [attributes['assignedToType'], attributes['assignedTo']]
          .map(shownValue)
          .filter((one) => one !== '')
          .join(' '),
    },
    {
      header: 'DUE',
      cell: ({ attributes }) => {
        const days = shownValue(attributes['dueDateOffset']);
        const from = shownValue(attributes['offsetFromField']);
        return days === '' ? '' : `${days} days after ${from === '' ? 'the rule starts' : from}`;
      },
    },
  ],
};
