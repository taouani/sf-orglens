/**
 * What workflow rules do: when each applies, and what it sets off. The actions of a workflow rule, among them the field
 * updates, stand beside the rules in the same file, and approval processes start them too.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ConfidenceTier, Reference } from '../../../../packages/engine/src/core/references.ts';
import { ACTION_TYPES } from '../../../../packages/engine/src/extraction/workflows.ts';
import type { StoredComponent } from '../snapshot.ts';
import { came, criterion, limitsOf, open, withLogic, type Condition, type Known } from './conditions.ts';
import { conditionOfFormula, FIELDS_OF_RECORD, valuesOfFormula } from './formulas.ts';
import {
  fieldOf,
  keyOf,
  nameIn,
  weakest,
  type Effect,
  type FieldWrite,
  type Listener,
  type Place,
  type RecordEvent,
} from './model.ts';
import type { Part } from './part.ts';
import { distinct, EMPTY, literal, notKnown, type Value } from './values.ts';

/** An action that a workflow rule or an approval process starts. */
export interface StartedAction {
  readonly key: ComponentKey | null;
  /** The type as the file writes it: `FieldUpdate`, `Alert`, `Task`. */
  readonly type: string;
  readonly name: string;
  /** Whether it runs some time after the rule applied. */
  readonly later: boolean;
}

/** An action as its own element describes it. */
export interface ActionFacts {
  readonly key: ComponentKey;
  readonly label: string | null;
  readonly place: Place;
  /** What a field update sets. `null` for any other action. */
  readonly update: FieldUpdate | null;
  /** What a task that is created holds, as far as its element writes it out. Left out for any other action. */
  readonly task?: readonly FieldWrite[];
}

interface FieldUpdate {
  /** The object of the field. `null` where the source does not say what the field is. */
  readonly object: ComponentKey | null;
  readonly write: FieldWrite | null;
  /** Whether it sets a field of the parent, and not of the record itself. */
  readonly onParent: boolean;
  /** Whether workflow rules are looked at again after it. */
  readonly reevaluates: boolean;
  readonly tier: ConfidenceTier;
}

export interface RuleFacts {
  readonly key: ComponentKey;
  /** The name, without that of the object. */
  readonly name: string;
  readonly active: boolean;
  readonly place: Place;
  readonly listener: Listener;
  readonly actions: readonly StartedAction[];
}

/** What a file says beside what a process does with it. */
const OF_THE_FILE = ['fullName', 'description', 'failedMigrationToolVersion', 'protected'];

/**
 * The field that a criterion names. It writes the object in front of the field: `Dispute__c.Dispute_Status__c`. With
 * another object in front it is a field of a related record or of the user, and no path says how it is reached.
 */
function fieldIn(name: string, object: string): Value {
  const dot = name.indexOf('.');
  if (dot === -1) return { is: 'field', of: 'record', path: name };
  if (foldName(name.slice(0, dot)) !== object) return notKnown(name);
  return { is: 'field', of: 'record', path: name.slice(dot + 1) };
}

/** The criteria of a workflow rule, or of an approval process or one of its steps. `object` is folded. */
export function criteriaIn(part: Part, object: string): Condition {
  const formula = part.text('formula');
  const logic = part.text('booleanFilter');
  const items = part.parts('criteriaItems').map((item) => {
    const field = item.text('field') ?? '';
    const operation = item.text('operation');
    const value = item.text('value');
    const other = item.text('valueField');
    const read = criterion(fieldIn(field, object), operation, value, other === null ? null : fieldIn(other, object));
    if (read === null) item.notRead(`operation:${operation ?? ''}`);
    return read ?? open(`${field} ${operation ?? '?'} ${value ?? other ?? ''}`);
  });
  if (formula !== null) {
    const read = conditionOfFormula(formula, FIELDS_OF_RECORD);
    if (read === null) part.notRead('formula');
    return read ?? open(formula);
  }
  const joined = withLogic(logic, items);
  if (joined === null) part.notRead('booleanFilter');
  return joined ?? open(logic ?? '');
}

/** The actions a rule or an approval process names. `object` is the name of their object. */
export function actionsIn(part: Part, element: string, object: string, later: boolean): StartedAction[] {
  return part.parts(element).map((one) => {
    const type = one.text('type') ?? '';
    const name = one.text('name') ?? '';
    const component = ACTION_TYPES.get(type);
    if (component === undefined) one.notRead(`type:${type}`);
    return { key: component === undefined ? null : keyOf(component, `${object}.${name}`), type, name, later };
  });
}

/** When a rule is looked at, by its `triggerType`, and whether it applies only to a record that comes to meet it. */
const WHEN: Readonly<Record<string, readonly [events: readonly RecordEvent[], comes: boolean]>> = {
  onCreateOnly: [['create'], false],
  onAllChanges: [['create', 'update'], false],
  onCreateOrTriggeringUpdate: [['create', 'update'], true],
};

export function readRule(part: Part, { key, name, path }: StoredComponent): RuleFacts | null {
  part.aside(OF_THE_FILE);
  const [objectName = '', own = ''] = splitOnce(name);
  const object = keyOf('CustomObject', objectName);
  if (object === null) return null;
  const criteria = criteriaIn(part, foldName(objectName));
  const trigger = part.text('triggerType');
  const when = trigger === null ? undefined : WHEN[trigger];
  if (when === undefined) part.notRead(`triggerType:${trigger ?? ''}`);
  const [events, comes] = when ?? [['create', 'update'] as const, false];
  const place = { component: key, path: path ?? '', line: part.line };
  return {
    key,
    name: own,
    active: part.flag('active') === true,
    place,
    listener: {
      component: key,
      place,
      by: 'workflow-rule',
      object,
      events,
      runs: ['after'],
      condition: comes ? came(criteria) : when === undefined ? open(trigger ?? 'triggerType') : criteria,
      order: null,
      tier: 'confirmed',
    },
    actions: [
      ...actionsIn(part, 'actions', objectName, false),
      ...part.parts('workflowTimeTriggers').flatMap((trigger) => {
        trigger.aside(['offsetFromField', 'timeLength', 'workflowTimeTriggerUnit']);
        return actionsIn(trigger, 'actions', objectName, true);
      }),
    ],
  };
}

const splitOnce = (name: string): string[] => {
  const dot = name.indexOf('.');
  return dot === -1 ? ['', name] : [name.slice(0, dot), name.slice(dot + 1)];
};

/** The element that a user reads as what an action is, by the type of the action. */
const LABELS: Readonly<Record<string, string>> = { WorkflowAlert: 'description', WorkflowTask: 'subject' };

const TASK = 'CustomObject:task' as ComponentKey;
/** The elements of a task that say what a field of the new record holds, with the field. */
const OF_A_TASK: Readonly<Record<string, string>> = { status: 'Status', priority: 'Priority' };

/**
 * Reads an action. Of a field update what it sets is read, of a task what the new record holds, and of any other only
 * its label, since it changes no record of a process.
 */
export function readAction(part: Part, { key, path }: StoredComponent, references: readonly Reference[]): ActionFacts {
  const type = key.slice(0, key.indexOf(':'));
  const place = { component: key, path: path ?? '', line: part.line };
  if (type !== 'WorkflowFieldUpdate') {
    const label = part.text(LABELS[type] ?? 'name') ?? part.text('label');
    // A task is a record like any other, with the status and the priority that its element gives it.
    const task = Object.entries(OF_A_TASK).flatMap(([element, path]): FieldWrite[] => {
      const value = type === 'WorkflowTask' ? part.text(element) : null;
      const field = fieldOf(TASK, path);
      return value === null || field === null ? [] : [{ field, path, values: [literal(value)], always: true, place }];
    });
    part.aside(part.element.children.map(({ local }) => local));
    return { key, label, place, update: null, ...(type === 'WorkflowTask' ? { task } : {}) };
  }
  part.aside([...OF_THE_FILE, 'notifyAssignee']);
  const field = part.text('field') ?? '';
  const onParent = part.text('targetObject') !== null;
  const reevaluates = part.flag('reevaluateOnChange') === true;
  const write = references.find((one) => one.kind === 'writes' && one.toType === 'CustomField' && one.to !== null);
  const object = write?.to == null ? null : keyOf('CustomObject', splitOnce(nameIn(write.to))[0] ?? '');
  if (write === undefined) part.notRead('field');
  const [path_, values] = setBy(part, field);
  return {
    key,
    label: part.text('name'),
    place,
    update: {
      object,
      write: write?.to == null ? null : { field: write.to, path: path_, values, always: true, place },
      onParent,
      reevaluates,
      tier: write?.confidence ?? 'possible',
    },
  };
}

/** What a field update sets, with the path of the field. */
function setBy(part: Part, field: string): readonly [path: string, values: readonly Value[]] {
  const operation = part.text('operation');
  const written = part.text('literalValue');
  const formula = part.text('formula');
  const found = part.text('lookupValue');
  const foundType = part.text('lookupValueType');
  switch (operation) {
    case 'Literal':
      return [field, [literal(written ?? '')]];
    case 'Null':
      return [field, [EMPTY]];
    case 'Formula': {
      const values = formula === null ? null : valuesOfFormula(formula, FIELDS_OF_RECORD);
      if (values === null) part.notRead('formula');
      return [field, values ?? [notKnown(formula ?? '')]];
    }
    case 'LookupValue':
      if (foundType === 'RecordType' && found !== null) return ['RecordType.DeveloperName', [literal(found)]];
      // A user is a person, whose name has no place in a report.
      return [field, [notKnown(foundType === 'User' ? 'a user' : `${foundType ?? ''} ${found ?? ''}`.trim())]];
    case 'NextValue':
    case 'PreviousValue':
      return [field, [notKnown(operation === 'NextValue' ? 'the next value' : 'the value before it')]];
    default:
      part.notRead(`operation:${operation ?? ''}`);
      return [field, [notKnown(operation ?? '')]];
  }
}

/**
 * The effects of actions that start together: the field updates of the record are one save, and so are those of its
 * parent.
 */
export function effectsOfActions(
  actions: readonly StartedAction[],
  actionOf: (key: ComponentKey) => ActionFacts | null,
  of: Pick<Effect, 'from' | 'place' | 'by' | 'events' | 'when' | 'later'>,
  before: ReadonlyMap<string, Known>,
): Effect[] {
  const saves = new Map<string, (ActionFacts & { readonly update: FieldUpdate })[]>();
  for (const { key } of actions) {
    const action = key === null ? null : actionOf(key);
    if (action?.update == null) continue;
    const save = action.update.onParent ? `parent ${action.update.object ?? ''}` : 'record';
    saves.set(save, [...(saves.get(save) ?? []), { ...action, update: action.update }]);
  }
  // Each task is a record that is created, in a save of its own.
  const tasks = actions.flatMap(({ key }): Effect[] => {
    const action = key === null ? null : actionOf(key);
    if (action?.task === undefined) return [];
    return [
      {
        ...of,
        place: action.place,
        object: TASK,
        events: ['create'],
        save: 'own',
        fields: action.task,
        // The subject, the date and the one it is assigned to are set as well, and are not read.
        complete: false,
        ofTrigger: false,
        before: new Map(),
        reevaluates: false,
        tier: 'confirmed',
      },
    ];
  });
  const fieldUpdates = [...saves.values()].flatMap((together): Effect[] => {
    const [first, more] = together;
    if (first === undefined) return [];
    const updates = together.map(({ update }) => update);
    const { object, onParent } = first.update;
    const fields = new Map<ComponentKey, FieldWrite>();
    for (const { write } of updates) {
      if (write === null) continue;
      // Nothing says which of two updates of one field runs last.
      const other = fields.get(write.field);
      const values = other === undefined ? write.values : distinct([...other.values, ...write.values]);
      fields.set(write.field, { ...write, values });
    }
    return [
      {
        ...of,
        place: more === undefined ? first.place : of.place,
        object,
        // The parent is saved by itself, once the record has been stored.
        ...(onParent ? { events: ['update'], save: 'own' } : { save: 'after' }),
        fields: [...fields.values()],
        complete: updates.every(({ write }) => write !== null),
        ofTrigger: !onParent,
        before: onParent ? new Map() : before,
        reevaluates: updates.some((one) => one.reevaluates),
        tier: weakest(...updates.map((one) => one.tier)),
      },
    ];
  });
  return [...fieldUpdates, ...tasks];
}

/** What is known of the fields of a record that meets a condition, by their folded names. */
export const knownWhere = (condition: Condition): Map<string, Known> =>
  new Map(
    [...limitsOf(condition)].flatMap(([field, values]) =>
      field.startsWith('record:') ? [[field.slice('record:'.length), values]] : [],
    ),
  );

/** The effects of a rule: what its field updates set at once, and what they set later. */
export function effectsOfRule(
  { key, place, listener, actions }: RuleFacts,
  actionOf: (key: ComponentKey) => ActionFacts | null,
): Effect[] {
  const { condition: when, events } = listener;
  return [false, true].flatMap((later) =>
    effectsOfActions(
      actions.filter((one) => one.later === later),
      actionOf,
      // An action that runs later saves the record anew.
      { from: key, place, by: 'workflow-rule', events: later ? ['update'] : events, when, later },
      knownWhere(when),
    ),
  );
}
