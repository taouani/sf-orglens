/**
 * What the file of a flow says, element by element, in the order the elements run.
 *
 * Which elements there are, where each leads and in which order they run is worked out by the engine for its view of a
 * flow (`engines/view-flows.ts`), and taken from there. This file adds what each element says: what it compares, what
 * it writes, what it asks a user. `flows.ts` works out what that means.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { viewOfFlow } from '../../../../packages/engine/src/engines/view-flows.ts';
import { Facts, type SnapshotContents } from '../../../../packages/engine/src/engines/view.ts';
import { FLOW_START, KINDS, holdsNoContent } from '../../../../packages/engine/src/extraction/flows.ts';
import { textOf } from '../../../../packages/engine/src/extraction/values.ts';
import { childOf, type XmlDocument, type XmlElement } from '../../../../packages/engine/src/extraction/xml.ts';
import { Part, type NotRead } from './part.ts';
import { withoutAddresses } from './values.ts';

/** A value as the file writes it. */
export type Written =
  | { readonly is: 'literal' | 'formula' | 'other'; readonly text: string }
  | { readonly is: 'empty' }
  /** The name of a resource of the flow, with a path of fields where it has one. */
  | { readonly is: 'reference'; readonly text: string };

/** Conditions with the logic between them. A condition can itself be such a group. */
export interface Tests {
  readonly logic: string | null;
  readonly of: readonly (FileTest | Tests)[];
  /** The formula that stands in the place of the conditions, where the element has one. */
  readonly formula: string | null;
}
interface FileTest {
  /** The field that is compared, or the resource. */
  readonly left: string;
  readonly operator: string | null;
  readonly right: Written;
}

/** A field or a resource that gets a value. */
interface Setting {
  readonly to: string;
  readonly operator: string;
  readonly value: Written;
}

export interface Way {
  /** What the way is for, in the words of the engine: `next`, `outcome`, `otherwise`, `fault`, `path`, `each` and others. */
  readonly way: string;
  readonly name: string | null;
  readonly label: string | null;
  /** The folded name of the element it leads to. `null` where the flow ends. */
  readonly to: string | null;
}

/** A field of a screen. */
export interface FileField {
  readonly name: string;
  readonly label: string | null;
  readonly type: string | null;
  readonly required: boolean;
  /** Whether a rule says when the field is shown. The rule itself is not read. */
  readonly conditional: boolean;
  /** The field of a record it is bound to, with the variable that holds the record: `varInvoice.Due_Date__c`. */
  readonly bound: string | null;
  /** The component of the screen, such as `c:invoiceSummary`. */
  readonly component: string | null;
  readonly choices: readonly string[];
  /** The variables that get what the component gives back. */
  readonly outputs: readonly string[];
  readonly line: number;
}

/** An outcome of a decision, or an event of a wait. */
export interface FileRule {
  readonly name: string | null;
  readonly label: string | null;
  readonly tests: Tests;
  /** Whether it holds only for a record that came to meet it with this change. */
  readonly changedOnly: boolean;
  /** Of a wait: what it waits for, such as `AlarmEvent`. */
  readonly event: string | null;
  readonly line: number;
}

export interface FileAction {
  readonly type: string | null;
  readonly name: string | null;
  readonly inputs: readonly { readonly name: string; readonly value: Written }[];
}

/** A step of a stage of an orchestration. */
interface StageStep {
  readonly name: string | null;
  readonly label: string | null;
  readonly action: FileAction;
  readonly entry: Tests;
  readonly assignees: readonly { readonly type: string | null; readonly value: Written }[];
  readonly line: number;
}

/** A resource that gets something a step gives back. */
interface Output {
  readonly to: string;
  /** The field of the row it comes from, where the file names one. */
  readonly from: string | null;
  /** The variable of the subflow, or the output of the action, that it comes from. */
  readonly name: string | null;
}

/** An element of a flow. What its kind does not have is `null` or empty. */
export interface FileStep {
  readonly name: string;
  readonly label: string | null;
  /** The name of the element in the file, such as `recordUpdates`. */
  readonly group: string;
  /** The kind the engine gives it, such as `update`. `unknown` for one it does not know. */
  readonly kind: string;
  readonly line: number;
  readonly ways: readonly Way[];
  /** Whether the flow comes to it. */
  readonly reached: boolean;
  /** The object it names, and the variable with the record it writes. */
  readonly object: string | null;
  readonly record: string | null;
  readonly filters: Tests;
  /** The fields it sets. */
  readonly fields: readonly Setting[];
  /** The resources it sets, in the order of the file. */
  readonly settings: readonly Setting[];
  /** The resources that get something the step gives back. */
  readonly outputs: readonly Output[];
  readonly upserts: boolean;
  readonly rules: readonly FileRule[];
  /** The list a loop goes over, or a step that filters or sorts one. */
  readonly list: string | null;
  readonly firstOnly: boolean;
  readonly sort: readonly { readonly field: string; readonly descending: boolean }[];
  readonly action: FileAction | null;
  readonly flow: string | null;
  readonly asks: readonly FileField[];
  readonly stageSteps: readonly StageStep[];
}

/** The start of a flow. A flow of Process Builder has none, and says the same in values of the builder. */
interface FileStart {
  readonly trigger: string | null;
  readonly recordTrigger: string | null;
  readonly object: string | null;
  readonly tests: Tests;
  readonly changedOnly: boolean;
  readonly schedule: string | null;
  /** The paths that run later, each with when it does. */
  readonly paths: readonly {
    readonly name: string | null;
    readonly label: string | null;
    readonly when: string;
    readonly line: number;
  }[];
  readonly line: number;
}

interface FileVariable {
  readonly name: string;
  readonly dataType: string | null;
  readonly input: boolean;
  /** Whether a flow that calls this one gets it back. */
  readonly output: boolean;
  readonly collection: boolean;
  /** The object of the record it holds, where it holds one. */
  readonly object: string | null;
  readonly value: Written | null;
}

export interface FlowFile {
  readonly label: string | null;
  readonly status: string | null;
  readonly processType: string | null;
  readonly order: number | null;
  readonly start: FileStart | null;
  /** The folded name of the first element of a flow without a start, as an older file names it. */
  readonly first: string | null;
  readonly steps: readonly FileStep[];
  readonly variables: readonly FileVariable[];
  /** The constants and the choices, by their folded names. A choice with no value has the text `null`. */
  readonly constants: ReadonlyMap<string, Written>;
  readonly choices: ReadonlyMap<string, Written>;
  /** The sets of choices whose choices are read at run time, by their folded names. */
  readonly choiceSets: ReadonlySet<string>;
  readonly formulas: ReadonlyMap<string, string>;
  /** What Process Builder says of the process, by name: `TriggerType`, `ObjectVariable`. */
  readonly builder: ReadonlyMap<string, string>;
  /** Whether the file shows nothing of what the flow does, as that of a flow of a managed package. */
  readonly hidden: boolean;
  readonly notRead: readonly NotRead[];
}

/** Where an element leads. The engine has read it, and the ways of a step hold it. */
const WAYS_OUT = [
  'actionCallPaths',
  'connector',
  'connectors',
  'defaultConnector',
  'defaultConnectorLabel',
  'faultConnector',
  'nextValueConnector',
  'noMoreValuesConnector',
  'timeoutConnector',
];

/**
 * What a flow says that has no part in a process, by the types of the library: how an element looks, where it stands,
 * how Salesforce runs it. It is not counted. Nothing else of a flow is put aside: what is not read is counted.
 */
export const LEFT_ASIDE = {
  Flow: [
    'accessType',
    'apiVersion',
    'areMetricsLoggedToDataCloud',
    'customProperties',
    'dataSpace',
    'description',
    'environments',
    'fullName',
    'interviewLabel',
    'isAdditionalPermissionRequiredToRun',
    'isOverridable',
    'isTemplate',
    'migratedFromWorkflowRuleName',
    'overriddenFlow',
    'runInMode',
    'sourceTemplate',
    // A text with merge fields, which is only ever sent or shown.
    'textTemplates',
    'timeZoneSidKey',
  ],
  // What the builder keeps.
  FlowBaseElement: ['processMetadataValues'],
  FlowElement: ['description', 'processMetadataValues'],
  FlowNode: ['description', 'elementSubtype', 'group', 'locationX', 'locationY', 'name', 'processMetadataValues'],
  FlowNodeGroup: ['groupType', 'sourceBranchApiName', 'sourceReference'],
  // When a start runs in detail. That it runs on a schedule, and how often, is read.
  FlowStart: ['flowRunAsUser', 'label', 'maxBatchSize'],
  FlowSchedule: [
    'dayOfMonthToRun',
    'daysOfWeekToRun',
    'endDate',
    'endTime',
    'frequencyNumber',
    'startDate',
    'startTime',
  ],
  FlowScheduledPath: ['maxBatchSize'],
  // How a screen looks, and what moves through it.
  FlowScreen: [
    'allowBack',
    'allowFinish',
    'allowPause',
    'backButtonLabel',
    'helpText',
    'isAsyncLoadingScreen',
    'loadingMessage',
    'nextOrFinishButtonLabel',
    'pauseButtonLabel',
    'pausedText',
    'showFooter',
    'showHeader',
    'stageReference',
    'styleSettings',
  ],
  FlowScreenField: [
    'dataType',
    'dataTypeMappings',
    'defaultSelectedChoiceReference',
    'defaultValue',
    'description',
    'helpText',
    'inputParameters',
    'inputsOnNextNavToAssocScrn',
    'isDisabled',
    'isReadOnly',
    'isVisible',
    'processMetadataValues',
    'regionContainerType',
    'scale',
    'sourceTemplateApiName',
    'sourceTemplateProviderType',
    'storeOutputAutomatically',
    'styleProperties',
  ],
  FlowRule: ['isGroupedConditions'],
  // When a wait ends. That it waits, and for which event, is what is read of it.
  FlowWait: ['timeZoneId'],
  FlowWaitEvent: [
    'associatedElement',
    'inputParameters',
    'maxBatchSize',
    'offset',
    'offsetUnit',
    'outputParameters',
    'resumeDate',
    'resumeDateReference',
    'resumeTime',
  ],
  FlowLoop: ['iterationOrder'],
  FlowCollectionProcessor: ['collectionProcessorType'],
  FlowRecordCreate: ['doesUpsertAllOrNone', 'storeOutputAutomatically'],
  FlowRecordLookup: ['assignNullValuesIfNoRecordsFound', 'queriedFields', 'storeOutputAutomatically'],
  // How an action is run. How long it is waited for goes with the way it takes when the time is over.
  FlowActionCall: [
    'dataTypeMappings',
    'flowTransactionModel',
    'isWaitUntilCompleted',
    'nameSegment',
    'offset',
    'offsetUnit',
    'storeOutputAutomatically',
    'timeoutPathUsage',
    'versionString',
  ],
  FlowSubflow: ['storeOutputAutomatically'],
  FlowStageStep: ['canAssigneeEdit', 'debugSimulateStep', 'requiresAsyncProcessing', 'runAsUser', 'sldsIcon'],
  // It stops the save with a message, and that is what its kind says.
  FlowCustomError: ['customErrorMessages'],
  FlowElementReferenceOrValue: ['formulaDataType'],
  FlowVariable: ['apexClass', 'objectType', 'scale'],
  FlowConstant: ['dataType'],
  // That a user types something beside a choice is seen where its value is read.
  FlowChoice: ['choiceIcon', 'choiceText', 'dataType', 'userInput'],
  FlowDynamicChoiceSet: ['dataType', 'displayField', 'valueField'],
  FlowFormula: ['dataType', 'scale'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/** Puts aside what the table names for the types of an element, and the ways out of it. */
function leave(part: Part | null, ...types: readonly (keyof typeof LEFT_ASIDE)[]): void {
  part?.aside([...WAYS_OUT, ...types.flatMap((type): readonly string[] => LEFT_ASIDE[type])]);
}

const NO_TESTS: Tests = { logic: null, of: [], formula: null };
const EMPTY: Written = { is: 'empty' };

/** Values a file writes out, by the name of the element. */
const LITERALS = [
  'stringValue',
  'numberValue',
  'booleanValue',
  'dateValue',
  'dateTimeValue',
  'timeValue',
  'sobjectValue',
];

/** A value. Where the file gives none, the field or the variable is emptied. */
function writtenIn(part: Part | null): Written {
  if (part === null) return EMPTY;
  const reference = part.text('elementReference');
  if (reference !== null) return { is: 'reference', text: reference };
  const formula = part.text('formulaExpression');
  leave(part, 'FlowElementReferenceOrValue');
  if (formula !== null) return { is: 'formula', text: formula };
  for (const name of LITERALS) {
    const text = part.text(name);
    if (text === null) continue;
    // A text that is one merge field and nothing else is the value of that resource.
    const alone = /^\{!([^{}]+)\}$/.exec(text)?.[1]?.trim();
    if (alone !== undefined) return { is: 'reference', text: alone };
    return { is: text.includes('{!') ? 'other' : 'literal', text };
  }
  const other = part.rest()[0];
  return other === undefined ? EMPTY : { is: 'other', text: other.what };
}

/** A condition of a decision, or a group of them. */
function conditionIn(part: Part): FileTest | Tests {
  const inner = part.parts('conditions');
  leave(part, 'FlowBaseElement');
  const left = part.text('leftValueReference');
  if (inner.length > 0) return { logic: part.text('conditionLogic'), of: inner.map(conditionIn), formula: null };
  return { left: left ?? '', operator: part.text('operator'), right: writtenIn(part.part('rightValue')) };
}

/** The conditions of an element, under the names the element gives them: `conditions` and `conditionLogic`. */
function testsIn(part: Part, conditions = 'conditions', logic = 'conditionLogic'): Tests {
  return { logic: part.text(logic), of: part.parts(conditions).map(conditionIn), formula: null };
}

/** The filters of an element that reads or writes records, or the formula in their place. */
function filtersIn(part: Part, formula: string | null = null): Tests {
  return {
    logic: part.text('filterLogic'),
    of: part.parts('filters').map((filter) => {
      leave(filter, 'FlowBaseElement');
      return {
        left: filter.text('field') ?? '',
        operator: filter.text('operator'),
        right: writtenIn(filter.part('value')),
      };
    }),
    formula,
  };
}

/** The settings of a list of assignments. `to` is the name of the element that says what is set. */
function settingsIn(part: Part, group: string, to: string): Setting[] {
  return part.parts(group).map((one) => {
    leave(one, 'FlowBaseElement');
    return { to: one.text(to) ?? '', operator: one.text('operator') ?? 'Assign', value: writtenIn(one.part('value')) };
  });
}

function fieldsIn(screen: Part): FileField[] {
  return screen.parts('fields').flatMap((field) => {
    leave(field, 'FlowScreenField');
    const name = field.text('name');
    const one = {
      name: name ?? '',
      label: plain(field.written('fieldText')),
      type: field.text('fieldType'),
      required: field.flag('isRequired') === true,
      conditional: field.element.children.some(({ local }) => local === 'visibilityRule'),
      bound: field.text('objectFieldReference'),
      component: field.text('extensionName'),
      choices: field.texts('choiceReferences'),
      outputs: outputsIn(field).map(({ to }) => to),
      line: field.line,
    };
    // Sections and columns hold fields and are none themselves.
    return [...(name === null || one.type?.startsWith('Region') === true ? [] : [one]), ...fieldsIn(field)];
  });
}

/** A text without the marks of rich text, for a label. */
function plain(text: string | null): string | null {
  const read = (text ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return read === '' ? null : read;
}

/** An action with its inputs. `prefix` stands in front of the names of its elements in a step of a stage. */
function actionIn(part: Part, prefix = 'action', inputs = 'inputParameters'): FileAction {
  return {
    type: part.text(`${prefix}Type`),
    name: part.text(`${prefix}Name`),
    inputs: part.parts(inputs).map((one) => {
      leave(one, 'FlowBaseElement');
      return { name: one.text('name') ?? '', value: writtenIn(one.part('value')) };
    }),
  };
}

/** The variables that get what an element gives back. */
function outputsIn(part: Part): Output[] {
  const single = ['outputReference', 'assignRecordIdToReference', 'assignNextValueToReference'].flatMap((name) => {
    const to = part.text(name);
    return to === null ? [] : [{ to, from: null, name: null }];
  });
  const listed = [...part.parts('outputAssignments'), ...part.parts('outputParameters')].flatMap((one) => {
    leave(one, 'FlowBaseElement');
    const [to, name] = [one.text('assignToReference'), one.text('name')];
    return to === null ? [] : [{ to, from: one.text('field'), name }];
  });
  return [...single, ...listed];
}

/** Reads one element by its kind. Of an element that is read as a whole nowhere, everything it says is left to be counted. */
function readStep(part: Part): Partial<FileStep> {
  leave(part, 'FlowNode');
  part.text('label');
  switch (part.element.local) {
    case 'screens': {
      leave(part, 'FlowScreen');
      return { asks: fieldsIn(part) };
    }
    case 'assignments':
      return { settings: settingsIn(part, 'assignmentItems', 'assignToReference') };
    case 'decisions':
      return {
        rules: part.parts('rules').map((rule) => {
          leave(rule, 'FlowElement', 'FlowRule');
          return {
            name: rule.text('name'),
            label: rule.text('label'),
            tests: testsIn(rule),
            changedOnly: rule.flag('doesRequireRecordChangedToMeetCriteria') === true,
            event: null,
            line: rule.line,
          };
        }),
      };
    case 'waits':
      leave(part, 'FlowWait');
      return {
        rules: part.parts('waitEvents').map((event) => {
          leave(event, 'FlowElement', 'FlowWaitEvent');
          return {
            name: event.text('name'),
            label: event.text('label'),
            tests: testsIn(event),
            changedOnly: false,
            event: event.text('eventType'),
            line: event.line,
          };
        }),
      };
    case 'loops':
      leave(part, 'FlowLoop');
      return { list: part.text('collectionReference'), outputs: outputsIn(part) };
    case 'collectionProcessors':
      leave(part, 'FlowCollectionProcessor');
      return { list: part.text('collectionReference'), outputs: outputsIn(part) };
    case 'recordCreates':
    case 'recordUpdates':
    case 'recordDeletes':
      leave(part, 'FlowRecordCreate');
      return {
        object: part.text('object'),
        record: part.text('inputReference'),
        filters: filtersIn(part),
        fields: settingsIn(part, 'inputAssignments', 'field'),
        upserts: part.flag('doesUpsert') === true,
        outputs: outputsIn(part),
      };
    case 'recordLookups': {
      leave(part, 'FlowRecordLookup');
      const field = part.text('sortField');
      const descending = part.text('sortOrder') === 'Desc';
      return {
        object: part.text('object'),
        filters: filtersIn(part),
        firstOnly: part.flag('getFirstRecordOnly') === true,
        sort: field === null ? [] : [{ field, descending }],
        outputs: outputsIn(part),
      };
    }
    case 'actionCalls':
      leave(part, 'FlowActionCall');
      return { action: actionIn(part), outputs: outputsIn(part) };
    case 'apexPluginCalls':
      return { action: { type: 'apex-plugin', name: part.text('apexClass'), inputs: [] }, outputs: outputsIn(part) };
    case 'subflows':
      leave(part, 'FlowSubflow');
      return {
        flow: part.text('flowName'),
        action: {
          type: 'flow',
          name: part.text('flowName'),
          inputs: settingsIn(part, 'inputAssignments', 'name').map(({ to, value }) => ({ name: to, value })),
        },
        outputs: outputsIn(part),
      };
    case 'orchestratedStages':
      return {
        stageSteps: part.parts('stageSteps').map((step) => {
          leave(step, 'FlowElement', 'FlowStageStep');
          const subtype = step.text('stepSubtype');
          if (subtype !== null && !STAGE_STEPS.has(subtype)) step.notRead(`stepSubtype:${subtype}`);
          if (step.flag('shouldLock') === true) step.notRead('shouldLock');
          return {
            name: step.text('name'),
            label: step.text('label'),
            action: actionIn(step),
            entry: testsIn(step, 'entryConditions', 'entryConditionLogic'),
            assignees: step.parts('assignees').map((one) => {
              leave(one, 'FlowBaseElement');
              return { type: one.text('assigneeType'), value: writtenIn(one.part('assignee')) };
            }),
            line: step.line,
          };
        }),
      };
    case 'customErrors':
      leave(part, 'FlowCustomError');
      return {};
    case 'groups':
      leave(part, 'FlowNodeGroup');
      return {};
    default:
      return {};
  }
}

/**
 * The groups of the file that `readStep` reads. A step of any other kind stands in the flow with its ways, and is
 * counted, since nobody knows what it does.
 */
export const STEPS_READ: ReadonlySet<string> = new Set([
  'actionCalls',
  'apexPluginCalls',
  'assignments',
  'collectionProcessors',
  'customErrors',
  'decisions',
  'ends',
  'groups',
  'loops',
  'orchestratedStages',
  'recordCreates',
  'recordDeletes',
  'recordLookups',
  'recordRollbacks',
  'recordUpdates',
  'screens',
  'subflows',
  'waits',
]);
/** The resources that are read. */
export const RESOURCES_READ: ReadonlySet<string> = new Set([
  'choices',
  'constants',
  'dynamicChoiceSets',
  'formulas',
  'textTemplates',
  'variables',
]);

/** The kinds of step of a stage that are read: one for a user, and one that runs a flow. Any other is counted. */
const STAGE_STEPS: ReadonlySet<string> = new Set(['BackgroundStep', 'InteractiveStep']);

/** The kinds of trigger of a start that are read. A flow with any other is counted. */
const TRIGGERS: ReadonlySet<string> = new Set([
  'None',
  'PlatformEvent',
  'RecordAfterSave',
  'RecordBeforeDelete',
  'RecordBeforeSave',
  'Scheduled',
]);

function readStart(part: Part): FileStart {
  leave(part, 'FlowNode', 'FlowStart');
  const trigger = part.text('triggerType');
  if (trigger !== null && !TRIGGERS.has(trigger)) part.notRead(`triggerType:${trigger}`);
  const schedule = part.part('schedule');
  leave(schedule, 'FlowSchedule');
  return {
    trigger,
    recordTrigger: part.text('recordTriggerType'),
    object: part.text('object'),
    tests: filtersIn(part, part.text('filterFormula')),
    changedOnly: part.flag('doesRequireRecordChangedToMeetCriteria') === true,
    schedule: schedule === null ? null : (schedule.text('frequency') ?? 'Once'),
    paths: part.parts('scheduledPaths').map((path) => {
      leave(path, 'FlowElement', 'FlowScheduledPath');
      const type = path.text('pathType');
      const offset = [
        path.text('offsetNumber'),
        path.text('offsetUnit'),
        path.text('timeSource'),
        path.text('recordField'),
      ];
      return {
        name: path.text('name'),
        label: path.text('label'),
        when: type ?? offset.filter((one) => one !== null).join(' '),
        line: path.line,
      };
    }),
    line: part.line,
  };
}

/** The view of a flow asks a snapshot for the keys of its elements, which are built here another way. */
const NO_SNAPSHOT: SnapshotContents = {
  below: () => [],
  read: () => new Uint8Array(),
  component: () => null,
  partsOf: () => [],
  described: () => null,
};

const NOTHING_SAID: Omit<FileStep, 'name' | 'label' | 'group' | 'kind' | 'line' | 'ways' | 'reached'> = {
  object: null,
  record: null,
  filters: NO_TESTS,
  fields: [],
  settings: [],
  outputs: [],
  upserts: false,
  rules: [],
  list: null,
  firstOnly: false,
  sort: [],
  action: null,
  flow: null,
  asks: [],
  stageSteps: [],
};

/** Reads the file of a flow, whose root element is `Flow`. */
export function readFlowFile(document: XmlDocument, key: ComponentKey, name: string): FlowFile {
  const { root } = document;
  const flow = new Part(document, root, 'Flow');
  leave(flow, 'Flow');

  const view = viewOfFlow({ key, name, path: '' }, [], new Facts(document, root), NO_SNAPSHOT);
  const shown = view.sections.find((section) => section.name === 'flowElements')?.items ?? [];
  // The view gives an element by its name and its line, and the element of the file is found by both.
  const elements = new Map<string, XmlElement[]>();
  const at = (called: string, line: number | null): string => `${String(line)}:${foldName(called)}`;
  const nameOf = (element: XmlElement): string =>
    element.local === 'start' ? FLOW_START : (textOf(childOf(element, 'name')) ?? '');
  for (const element of root.children) {
    const place = at(nameOf(element), flow.lineOf(element));
    elements.set(place, [...(elements.get(place) ?? []), element]);
  }
  const steps = shown.flatMap((item): FileStep[] => {
    const element = elements.get(at(item.name, item.line))?.shift();
    if (element === undefined) return [];
    const group = element.local;
    // The start is read below, and a kind that is not read stays with the flow, which counts it.
    const read = STEPS_READ.has(group) ? readStep(flow.child(element, group)) : {};
    const ways = item.attributes['next'] as unknown as readonly Way[];
    return [
      {
        ...NOTHING_SAID,
        ...read,
        name: item.name,
        label: withoutAddresses(textOf(childOf(element, 'label'))),
        group,
        kind: KINDS.get(group) ?? 'unknown',
        line: item.line ?? flow.lineOf(element),
        ways: ways.map(({ way, name: called, label, to }) => ({
          way,
          name: called,
          label: withoutAddresses(label),
          to: to === null ? null : foldName(to),
        })),
        reached: item.attributes['reached'] === true,
      },
    ];
  });

  const start = flow.part('start');
  const first = flow.text('startElementReference');
  const written = (group: string, type: 'FlowConstant' | 'FlowChoice'): Map<string, Written> =>
    new Map(
      flow.parts(group).map((one) => {
        leave(one, 'FlowElement', type);
        const held =
          childOf(one.element, 'value') === null
            ? { is: 'other' as const, text: one.text('name') ?? '' }
            : writtenIn(one.part('value'));
        // What a user types beside a choice stands in the place of its value.
        const typed = childOf(one.element, 'userInput') !== null;
        return [foldName(one.text('name') ?? ''), typed ? { is: 'other', text: one.text('name') ?? '' } : held];
      }),
    );
  const file = {
    label: flow.text('label'),
    status: flow.text('status'),
    processType: flow.text('processType'),
    order: flow.number('triggerOrder'),
    start: start === null ? null : readStart(start),
    first: first === null ? null : foldName(first),
    steps,
    variables: flow.parts('variables').map((one) => {
      leave(one, 'FlowElement', 'FlowVariable');
      const value = one.part('value');
      return {
        name: one.text('name') ?? '',
        dataType: one.text('dataType'),
        input: one.flag('isInput') === true,
        output: one.flag('isOutput') === true,
        collection: one.flag('isCollection') === true,
        object: one.text('objectType'),
        value: value === null ? null : writtenIn(value),
      };
    }),
    constants: written('constants', 'FlowConstant'),
    choices: written('choices', 'FlowChoice'),
    choiceSets: new Set(
      flow.parts('dynamicChoiceSets').map((one) => {
        leave(one, 'FlowElement', 'FlowDynamicChoiceSet');
        // Each goes with the element beside it, which is counted: the filters, the sort, the field of a picklist.
        for (const name of ['filterLogic', 'sortOrder', 'picklistObject']) one.text(name);
        return foldName(one.text('name') ?? '');
      }),
    ),
    formulas: new Map(
      flow.parts('formulas').map((one) => {
        leave(one, 'FlowElement', 'FlowFormula');
        return [foldName(one.text('name') ?? ''), one.text('expression') ?? ''];
      }),
    ),
    builder: new Map(
      flow.parts('processMetadataValues').map((one) => {
        const value = one.part('value');
        const held = value === null ? EMPTY : writtenIn(value);
        return [one.text('name') ?? '', held.is === 'empty' ? '' : held.text];
      }),
    ),
    hidden: holdsNoContent(document),
  };
  return { ...file, notRead: flow.rest() };
}
