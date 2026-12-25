/**
 * The tables of a flow and of a file of workflow rules (decision record 0243).
 *
 * The table of the elements of a flow names where each leads and the main facts of what it does, each on a line of its
 * own. The settings of a screen and the like are left to the answer about the element alone, which has everything.
 */
import type { JsonValue, ShownAttributes, ShownItem } from '@sf-orglens/engine';
import { also, LINE, NAME, of, oneLine, shortened, type Column } from './show-columns.ts';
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

/** The element by which a file says where a way leads. A way has it where the file says that in a form of its own. */
const TARGET = 'targetReference';

/**
 * One way out of an element: `-> Save_Invoice`, `Is Paid -> Done`, `otherwise (ends)`. A way whose target the file
 * names in a form that is not understood does not end: it says what the file writes, `-> ? (targetReference ...)`.
 * One whose file names an empty target, or none, ends.
 */
function wayText(way: JsonObject, whole: boolean): string {
  const { way: kind, name, label, to, ...rest } = way;
  const called = shownValue(label) || shownValue(name);
  const said =
    kind === 'otherwise'
      ? `otherwise${called === '' || called === 'Default Outcome' ? '' : ` (${called})`}`
      : [WAYS[shownValue(kind)] ?? '', called].filter((one) => one !== '').join(' ');
  const leadsTo = shownValue(to);
  const { [TARGET]: written, ...others } = rest;
  // What the file writes of the target of a way that leads nowhere that is understood stands in the place of the
  // target. Where the way leads somewhere, the tag of its connector can say such a name too, and that is one more
  // thing the file says of the way, which stands with the rest.
  const target = written === undefined ? '' : shownValue({ [TARGET]: written });
  const leads = leadsTo !== '' ? `-> ${leadsTo}` : target === '' ? '(ends)' : `-> ? (${target})`;
  const beside = whole ? shownValue(leadsTo === '' ? others : rest) : '';
  return [said, leads, beside === '' ? '' : `(${beside})`].filter((one) => one !== '').join(' ');
}
/** Every way out of an element, each on a line. `whole` says everything the file says of one, for the element alone. */
export const waysText = (next: JsonValue | undefined, whole = false): string =>
  objectsOf(next)
    .map((way) => oneLine(wayText(way, whole)))
    .join('\n');

/** A fact that the table of the elements says: the attributes it reads, and what it says of them, a line for each. */
type Fact = readonly [names: readonly string[], said: (attributes: ShownAttributes) => readonly string[]];
/** A fact of a few attributes, with a word before it. It says nothing where the file gives none of them. */
const fact = (word: string, ...names: readonly string[]): Fact => [
  names,
  (attributes) => {
    const values = names.map((name) => shownValue(attributes[name])).filter((value) => value !== '');
    return values.length === 0 ? [] : [`${word} ${values.join(' ')}`];
  },
];
const conditions = (word: string, list: string, logic: string): Fact => [
  [list, logic],
  (attributes) => {
    const text = conditionsText(attributes[list], attributes[logic]);
    return text === '' ? [] : [`${word} ${text}`];
  },
];
/** The entries of a list by the first name each says. */
const namesOf = (word: string, list: string, ...by: readonly string[]): Fact => [
  [list],
  (attributes) => {
    const names = objectsOf(attributes[list]).map(
      (entry) => by.map((name) => shownValue(entry[name])).find((name) => name !== '') ?? '?',
    );
    return names.length === 0 ? [] : [`${word} ${names.join(', ')}`];
  },
];
/** What a list of assignments sets. One to which the file gives no value says so. */
const setting = (word: string, list: string): Fact => [
  [list],
  (attributes) => {
    const all = objectsOf(attributes[list]).map((entry) => shownValue({ value: null, ...entry }));
    return all.length === 0 ? [] : [`${word} ${all.join('; ')}`];
  },
];
/** A fact of each entry of a list, on a line of its own. */
const eachOf = (list: string, said: (entry: JsonObject) => string): Fact => [
  [list],
  (attributes) => objectsOf(attributes[list]).map(said),
];
/** A fact that is said only of the elements of a kind, or only of those of every other kind. */
const where = (isOf: (kind: JsonValue | undefined) => boolean, [names, said]: Fact): Fact => [
  names,
  (attributes) => (isOf(attributes['kind']) ? said(attributes) : []),
];
const ofScreen = (kind: JsonValue | undefined): boolean => kind === 'screen';

/** The fields of a screen, those in its sections and columns in the place of these. */
const fieldsOf = (fields: JsonValue | undefined): readonly JsonObject[] =>
  objectsOf(fields).flatMap((field) => {
    const inside = fieldsOf(field['fields']);
    return inside.length === 0 ? [field] : inside;
  });

/** How long before or after something: `3 Days after Due_Date__c`, `2 days before Due_Date__c`. */
const offsetText = (length: string, unit: string, from: string): string =>
  `${length.replace(/^-/, '')} ${unit} ${length.startsWith('-') ? 'before' : 'after'} ${from}`;

/** When a path of a start runs: `After Due Date runs 3 Days after Due_Date__c`. */
function pathText(path: JsonObject): string {
  const offset = shownValue(path['offsetNumber']);
  const from = shownValue(path['recordField']) || 'the flow starts';
  const type = shownValue(path['pathType']);
  const when = offset === '' ? type : offsetText(offset, shownValue(path['offsetUnit']), from);
  return `${shownValue(path['label']) || shownValue(path['name']) || 'The path'} runs ${when}`;
}

/** The element that says that a change of the record has to be why the conditions of a start or an outcome fit. */
const CHANGED = 'doesRequireRecordChangedToMeetCriteria';
const conditionOf = (rule: JsonObject): string =>
  `if ${conditionsText(rule['conditions'], rule['conditionLogic']) || '(no condition)'}`;
/** When an outcome of a decision is taken: `if Amount__c > 100.0`. */
const outcomeText = (rule: JsonObject): string =>
  `${conditionOf(rule)}${rule[CHANGED] === true ? ', and a change made it so' : ''}`;
/** What a rule of a screen does, and when: `if Country = "FR": isVisible of City is false`. */
const ruleText = (rule: JsonObject): string =>
  `${conditionOf(rule)}: ${objectsOf(rule['ruleActions'])
    .map(
      ({ attribute, fieldReference, value }) =>
        `${shownValue(attribute)} of ${shownValue(fieldReference)} is ${shownValue(value) || '(no value)'}`,
    )
    .join(', ')}`;

/** What a wait waits for: `AlarmEvent with AlarmTime = varDue, if Status__c = "Sent"`. */
function eventText(event: JsonObject): string {
  const says = (word: string, said: string): string => (said === '' ? '' : `${word} ${said}`);
  const said = [
    ['eventType', 'object', 'recordTriggerType'].map((name) => shownValue(event[name])).filter((one) => one !== ''),
    says('with', shownValue(event['inputParameters'])),
    says('if', conditionsText(event['conditions'], event['conditionLogic'])),
    says('where', conditionsText(event['filters'], event['filterLogic'])),
  ]
    .flat()
    .filter((one) => one !== '');
  // An event keeps its line, which stands beside that of its way.
  return said.join(' ') || '-';
}

/** The facts of an element that its table says, in this order. */
const FACTS: readonly Fact[] = [
  // An outcome says its conditions on the line of its way, and an event what it is.
  where((kind) => !ofScreen(kind), eachOf('rules', outcomeText)),
  eachOf('waitEvents', eventText),
  [
    ['triggerType', 'object', 'recordTriggerType'],
    (attributes) => [
      ['triggerType', 'object', 'recordTriggerType']
        .map((name) => shownValue(attributes[name]))
        .filter((one) => one !== '')
        .join(', '),
    ],
  ],
  fact('', 'actionType', 'actionName'),
  fact('flow', 'flowName'),
  fact('', 'collectionProcessorType'),
  fact('over', 'collectionReference'),
  // The variable that holds one entry of the list after the other.
  fact('each one in', 'assignNextValueToReference'),
  [['iterationOrder'], ({ iterationOrder }) => (iterationOrder === 'Desc' ? ['from the last to the first'] : [])],
  fact('record', 'inputReference'),
  conditions('where', 'filters', 'filterLogic'),
  conditions('where', 'conditions', 'conditionLogic'),
  fact('if', 'filterFormula'),
  [[CHANGED], (attributes) => (attributes[CHANGED] === true ? ['only when a change made it so'] : [])],
  [
    ['sortField', 'sortOrder'],
    ({ sortField, sortOrder }) => {
      const [by, order] = [shownValue(sortField), shownValue(sortOrder)];
      if (by !== '') return [`sorted by ${by} ${order}`.trimEnd()];
      return order === '' ? [] : [`sortOrder ${order}`];
    },
  ],
  fact('at most', 'limit'),
  setting('sets', 'assignmentItems'),
  setting('with', 'inputAssignments'),
  setting('with', 'inputParameters'),
  setting('maps', 'mapItems'),
  fact('gives', 'outputAssignments'),
  fact('gives', 'outputParameters'),
  fact('into', 'outputReference'),
  fact('its id into', 'assignRecordIdToReference'),
  [
    ['fields'],
    ({ fields }) => {
      const names = fieldsOf(fields).map(
        (field) =>
          ['name', 'objectFieldReference', 'extensionName', 'fieldType']
            .map((name) => shownValue(field[name]))
            .find((name) => name !== '') ?? '?',
      );
      return names.length === 0 ? [] : [`shows ${names.join(', ')}`];
    },
  ],
  where(ofScreen, eachOf('rules', ruleText)),
  namesOf('steps', 'stageSteps', 'label', 'name'),
  namesOf('says', 'customErrorMessages', 'errorMessage'),
  eachOf('scheduledPaths', pathText),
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
  return [...FACTS.flatMap(([, said]) => said(attributes)), ...others]
    .map(shortened)
    .filter((line) => line !== '')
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
const later = (trigger: JsonObject): string =>
  `${offsetText(
    shownValue(trigger['timeLength']),
    shownValue(trigger['workflowTimeTriggerUnit']),
    shownValue(trigger['offsetFromField']) || 'the rule starts',
  )}:`;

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
    {
      header: 'SENDER',
      cell: ({ attributes }) =>
        [attributes['senderType'], attributes['senderAddress']]
          .map(shownValue)
          .filter((one) => one !== '')
          .join(' '),
    },
    cut('DESCRIPTION', 'description'),
  ],
  outboundMessages: [LINE, NAME, of('ENDPOINT', 'endpointUrl'), cut('FIELDS', 'fields')],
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
        return days === '' ? '' : offsetText(days, 'days', from === '' ? 'the rule starts' : from);
      },
    },
  ],
};
