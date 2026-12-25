/**
 * The findings of the review of the facts, each on a small project made for it: what a flow leaves in a record, and
 * which listener a record sets off then.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { linksFrom } from '../src/facts/facts.ts';
import type { FlowFacts } from '../src/facts/flows.ts';
import { conditionText } from '../src/facts/conditions.ts';
import { linksOfSubmit } from '../src/facts/links.ts';
import {
  decide,
  filter,
  flowOn,
  madeProject,
  objectFiles,
  picklist,
  to,
  xml,
  type Made,
  type MadeProject,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

const OBJECT = 'Dispute__c';
const STATUS = 'Dispute_Status__c';
const KIND = 'Dispute_Kind__c';

const text = (stringValue: string): Parts => ({ stringValue });
const named = (elementReference: string): Parts => ({ elementReference });
const sets = (field: string, value: Parts | string): Parts => ({
  field,
  value: typeof value === 'string' ? text(value) : value,
});
const assigns = (assignToReference: string, value: Parts | string, operator = 'Assign'): Parts => ({
  assignToReference,
  operator,
  value: typeof value === 'string' ? text(value) : value,
});
const step = (name: string, next: string | null, parts: Parts = {}): Parts => ({
  name,
  label: name.replaceAll('_', ' '),
  ...(next === null ? {} : { connector: to(next) }),
  ...parts,
});
/** A flow that nothing sets off. */
const flowOf = (first: string, parts: Parts): string =>
  xml('Flow', {
    label: 'Made for a test',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { connector: to(first) },
    ...parts,
  });
/** A flow on a dispute that only listens, for the values of some fields. */
const hears = (fields: Readonly<Record<string, string>>, start: Parts = {}): string =>
  flowOn(OBJECT, {
    filterLogic: 'and',
    filters: Object.entries(fields).map(([field, value]) => filter(field, value)),
    ...start,
  });
const IN_TURN = ['Set_First', 'Set_Second', 'Set_Third'];
/** A flow that sets fields of the record before it is stored, in steps of the names `Set_First` and so on. */
const setsBefore = (start: Parts, steps: readonly Parts[]): string =>
  flowOn(
    OBJECT,
    { triggerType: 'RecordBeforeSave', connector: to('Set_First'), ...start },
    {
      assignments: steps.map((assignmentItems, index) =>
        step(
          IN_TURN[index] ?? '',
          IN_TURN[index + 1] !== undefined && index + 1 < steps.length ? (IN_TURN[index + 1] ?? null) : null,
          {
            assignmentItems,
          },
        ),
      ),
    },
  );
/** A lookup of the first dispute with a value in a field. */
const finds = (field: string, value: string, next: string): Parts =>
  step('Find_It', next, {
    filterLogic: 'and',
    filters: filter(field, value),
    getFirstRecordOnly: true,
    object: OBJECT,
    storeOutputAutomatically: true,
  });
/** An update of the dispute with the id in a resource. */
const moves = (name: string, next: string | null, id: string, field: string, value: string, more: Parts = {}): Parts =>
  step(name, next, {
    filterLogic: 'and',
    filters: { field: 'Id', operator: 'EqualTo', value: named(id) },
    inputAssignments: sets(field, value),
    object: OBJECT,
    ...more,
  });
const submits = (id: string): Parts =>
  step('Submit_It', null, {
    actionName: 'submit',
    actionType: 'submit',
    inputParameters: { name: 'objectId', value: named(id) },
  });
const variable = (name: string, parts: Parts = {}): Parts => ({
  name,
  dataType: 'SObject',
  isCollection: false,
  isInput: false,
  isOutput: false,
  objectType: OBJECT,
  ...parts,
});
const rule = (fullName: string, criteria: Parts, triggerType = 'onAllChanges'): Parts => ({
  fullName,
  active: true,
  ...criteria,
  triggerType,
});
const criterion = (field: string, value: string, operation = 'equals'): Parts => ({
  criteriaItems: { field: `${OBJECT}.${field}`, operation, value },
});
const approval = (label: string, entry: Parts, approved: string): string =>
  xml('ApprovalProcess', {
    active: true,
    allowedSubmitters: { type: 'owner' },
    approvalStep: { assignedApprover: { approver: { type: 'adhoc' } }, label: 'Desk Looks', name: 'Desk_Looks' },
    entryCriteria: entry,
    finalApprovalActions: { action: { name: approved, type: 'FieldUpdate' } },
    label,
    processOrder: 1,
  });

const FILES: Record<string, string> = {
  ...objectFiles(OBJECT, {
    [STATUS]: picklist(['Lodged', 'Under_Assessment', 'Upheld', 'Withdrawn', 'Settled']),
    [KIND]: picklist(['Goodwill', 'Hardship']),
    Dispute_Due__c: { type: 'Date' },
    Dispute_Share__c: { type: 'Percent', precision: 5, scale: 2 },
    Dispute_Note__c: { type: 'Text', length: 255 },
  }),

  // A record type that gives the status a default of its own, and the definition of a flow as an org hands it out.
  'objects/Dispute__c/recordTypes/Kind_By_Type.recordType-meta.xml': xml('RecordType', {
    fullName: 'Kind_By_Type',
    active: true,
    label: 'Kind by type',
    picklistValues: {
      picklist: STATUS,
      values: [
        { fullName: 'Lodged', default: false },
        { fullName: 'Upheld', default: true },
      ],
    },
  }),
  'flowDefinitions/Open_Built.flowDefinition-meta.xml': xml('FlowDefinition', { activeVersionNumber: 1 }),
  'triggers/Dispute_Sleeper.trigger': 'trigger Dispute_Sleeper on Dispute__c (before insert, after insert) {}\n',
  'triggers/Dispute_Sleeper.trigger-meta.xml': xml('ApexTrigger', { apiVersion: '65.0', status: 'Active' }),

  // What listens.
  'flows/Hears_Lodged.flow-meta.xml': hears({ [STATUS]: 'Lodged' }, { recordTriggerType: 'Create' }),
  'flows/Hears_Lodged_Update.flow-meta.xml': hears({ [STATUS]: 'Lodged' }, { recordTriggerType: 'Update' }),
  'flows/Hears_Newly_Lodged.flow-meta.xml': hears(
    { [STATUS]: 'Lodged' },
    { recordTriggerType: 'Update', doesRequireRecordChangedToMeetCriteria: true },
  ),
  'flows/Hears_Upheld.flow-meta.xml': hears({ [STATUS]: 'Upheld' }),
  'flows/Hears_Both.flow-meta.xml': hears({ [STATUS]: 'Lodged', [KIND]: 'Hardship' }),
  'approvalProcesses/Dispute__c.Desk_Of_Upheld.approvalProcess-meta.xml': approval(
    'Desk of upheld',
    criterion(STATUS, 'Upheld'),
    'Move_Back',
  ),

  // A flow on an object that the project holds no file of.
  'flows/Hears_Loose.flow-meta.xml': flowOn(
    'Loose_Dispute__c',
    { triggerType: 'RecordBeforeSave', connector: to('Set_First'), filters: filter(STATUS, 'Lodged') },
    { assignments: step('Set_First', null, { assignmentItems: assigns(`$Record.${STATUS}`, 'Upheld') }) },
  ),

  // Flows before the record is stored.
  'flows/Lodge_Before.flow-meta.xml': flowOn(
    OBJECT,
    { triggerType: 'RecordBeforeSave', recordTriggerType: 'Create', connector: to('Set_It') },
    { recordUpdates: step('Set_It', null, { inputReference: '$Record', inputAssignments: sets(STATUS, 'Lodged') }) },
  ),
  'flows/Two_Steps.flow-meta.xml': setsBefore(
    { filterLogic: 'and', filters: [filter(STATUS, 'Settled'), filter(KIND, 'Goodwill')] },
    [assigns(`$Record.${STATUS}`, 'Lodged'), assigns(`$Record.${KIND}`, 'Hardship')],
  ),
  'flows/Set_Twice.flow-meta.xml': setsBefore({ filters: filter(STATUS, 'Settled') }, [
    assigns(`$Record.${STATUS}`, 'Lodged'),
    assigns(`$Record.${STATUS}`, 'Upheld'),
  ]),

  // Flows that save something in a record they found or created, and go on with it.
  'flows/Find_And_Move.flow-meta.xml': flowOf('Find_It', {
    recordLookups: finds(STATUS, 'Lodged', 'Move_It'),
    recordUpdates: moves('Move_It', 'Submit_It', 'Find_It.Id', STATUS, 'Upheld'),
    actionCalls: submits('Find_It.Id'),
  }),
  'flows/Open_And_Move.flow-meta.xml': flowOf('Open_It', {
    recordCreates: step('Open_It', 'Move_It', {
      inputAssignments: sets(STATUS, 'Lodged'),
      object: OBJECT,
      storeOutputAutomatically: true,
    }),
    recordUpdates: moves('Move_It', 'Submit_It', 'Open_It', STATUS, 'Upheld'),
    actionCalls: submits('Open_It'),
  }),
  'flows/Find_Twice.flow-meta.xml': flowOf('Find_It', {
    recordLookups: finds(STATUS, 'Lodged', 'Move_It'),
    recordUpdates: [
      moves('Move_It', 'Move_Back', 'Find_It.Id', STATUS, 'Upheld'),
      moves('Move_Back', null, 'Find_It.Id', STATUS, 'Lodged'),
    ],
  }),
  'flows/Find_Then_Kind.flow-meta.xml': flowOf('Find_It', {
    recordLookups: finds(KIND, 'Goodwill', 'Set_Kind'),
    recordUpdates: [
      moves('Set_Kind', 'Move_It', 'Find_It.Id', KIND, 'Hardship'),
      moves('Move_It', null, 'Find_It.Id', STATUS, 'Lodged'),
    ],
  }),
  'flows/Fault_Way.flow-meta.xml': flowOf('Find_It', {
    recordLookups: finds(STATUS, 'Lodged', 'Move_It'),
    recordUpdates: [
      moves('Move_It', 'Set_Kind', 'Find_It.Id', STATUS, 'Upheld', { faultConnector: to('After_Fault') }),
      moves('Set_Kind', null, 'Find_It.Id', KIND, 'Hardship'),
      moves('After_Fault', null, 'Find_It.Id', KIND, 'Goodwill'),
    ],
  }),

  // Records whose fields the flow did not set itself, and one that it built.
  'flows/Clone_It.flow-meta.xml': flowOf('Find_It', {
    recordLookups: finds(STATUS, 'Upheld', 'Make_Copy'),
    assignments: step('Make_Copy', 'Save_Copy', {
      assignmentItems: [
        assigns('New_Dispute', named('Find_It')),
        assigns('New_Dispute.Id', named('$GlobalConstant.EmptyString')),
      ],
    }),
    recordCreates: step('Save_Copy', null, { inputReference: 'New_Dispute' }),
    variables: variable('New_Dispute'),
  }),
  'flows/Open_Built.flow-meta.xml': flowOf('Build_It', {
    assignments: step('Build_It', 'Save_It', { assignmentItems: assigns(`New_Dispute.${KIND}`, 'Goodwill') }),
    recordCreates: step('Save_It', null, { inputReference: 'New_Dispute' }),
    variables: variable('New_Dispute'),
  }),

  // A process of Process Builder asks whether a field has changed with a decision of its own.
  'flows/Dispute_Watch.flow-meta.xml': xml('Flow', {
    label: 'Dispute watch',
    processType: 'Workflow',
    status: 'Active',
    startElementReference: 'Prior_Check',
    processMetadataValues: [
      { name: 'ObjectType', value: text(OBJECT) },
      { name: 'ObjectVariable', value: named('myVariable_current') },
      { name: 'OldObjectVariable', value: named('myVariable_old') },
      { name: 'TriggerType', value: text('onAllChanges') },
    ],
    decisions: [
      {
        name: 'Prior_Check',
        label: 'Prior check',
        defaultConnector: to('Which_Way'),
        rules: {
          name: 'Newly_Other',
          conditionLogic: 'and',
          conditions: {
            leftValueReference: `myVariable_current.${STATUS}`,
            operator: 'NotEqualTo',
            rightValue: named(`myVariable_old.${STATUS}`),
          },
          connector: to('Which_Way'),
          label: 'Newly other',
        },
      },
      {
        name: 'Which_Way',
        label: 'Which way',
        rules: {
          name: 'Add_First',
          conditionLogic: 'and',
          conditions: [
            { leftValueReference: 'Newly_Other', operator: 'EqualTo', rightValue: { booleanValue: true } },
            { leftValueReference: `myVariable_current.${STATUS}`, operator: 'EqualTo', rightValue: text('Upheld') },
          ],
          connector: to('Set_Kind'),
          label: 'Add first',
        },
      },
    ],
    recordUpdates: step('Set_Kind', null, {
      inputReference: 'myVariable_current',
      inputAssignments: sets(KIND, 'Hardship'),
    }),
    variables: [variable('myVariable_current', { isInput: true }), variable('myVariable_old', { isInput: true })],
  }),

  // A screen with a field that takes several choices, and a required one that a rule can hide.
  'flows/Open_Typed.flow-meta.xml': xml('Flow', {
    label: 'Open typed',
    processType: 'Flow',
    status: 'Active',
    start: { connector: to('Which_Way') },
    choices: ['Goodwill', 'Hardship', 'Lodged'].map((name) => ({
      name,
      choiceText: name,
      dataType: 'String',
      value: text(name),
    })),
    screens: step('Which_Way', 'Open_It', {
      fields: [
        {
          name: 'Typed_Kind',
          choiceReferences: ['Goodwill', 'Hardship'],
          dataType: 'String',
          fieldText: 'Kind',
          fieldType: 'MultiSelectCheckboxes',
          isRequired: true,
        },
        {
          name: 'Typed_Status',
          choiceReferences: 'Lodged',
          dataType: 'String',
          fieldText: 'Status',
          fieldType: 'DropdownBox',
          isRequired: true,
          visibilityRule: {
            conditionLogic: 'and',
            conditions: {
              leftValueReference: 'Typed_Kind',
              operator: 'EqualTo',
              rightValue: text('Goodwill'),
            },
          },
        },
      ],
    }),
    recordCreates: step('Open_It', null, {
      object: OBJECT,
      inputAssignments: [sets(KIND, named('Typed_Kind')), sets(STATUS, named('Typed_Status'))],
    }),
  }),

  // Formulas that name each other twice, in a chain.
  'flows/Kind_Rule.flow-meta.xml': flowOf('Open_It', {
    formulas: Array.from({ length: 16 }, (_, index) => {
      const before = `{!Kind_Default${String(index - 1)}}`;
      return {
        name: `Kind_Default${String(index)}`,
        dataType: 'String',
        expression:
          index === 0 ? '"Goodwill"' : `BLANKVALUE(${before}, BLANKVALUE(${before}, BLANKVALUE(${before}, ${before})))`,
      };
    }),
    recordCreates: step('Open_It', null, {
      object: OBJECT,
      inputAssignments: sets(KIND, named('Kind_Default15')),
    }),
  }),

  // A list that gets a record on one of two ways, and one more after they meet.
  ...Object.fromEntries(
    (
      [
        ['Add_First', 'Lodged', 'Upheld'],
        ['Add_Second', 'Upheld', 'Lodged'],
      ] as const
    ).map(([name, first, second]) => [
      `flows/${name}.flow-meta.xml`,
      flowOf('Which_Way', {
        decisions: decide('Which_Way', [['Typed_Kind', 'Goodwill', 'Set_First']], 'Set_Second'),
        assignments: [
          step('Set_First', 'Set_Second', {
            assignmentItems: [
              assigns(`First_Dispute.${STATUS}`, first),
              assigns('Gathered', named('First_Dispute'), 'Add'),
            ],
          }),
          step('Set_Second', 'Save_Both', {
            assignmentItems: [
              assigns(`Second_Dispute.${STATUS}`, second),
              assigns('Gathered', named('Second_Dispute'), 'Add'),
            ],
          }),
        ],
        recordCreates: step('Save_Both', null, { inputReference: 'Gathered' }),
        variables: [
          variable('First_Dispute'),
          variable('Second_Dispute'),
          variable('Gathered', { isCollection: true }),
          { name: 'Typed_Kind', dataType: 'String', isCollection: false, isInput: true, isOutput: false },
        ],
      }),
    ]),
  ),

  // Dates, percentages and the empty text.
  'flows/Open_With_Day.flow-meta.xml': flowOf('Open_With_Day', {
    recordCreates: step('Open_With_Day', null, {
      object: OBJECT,
      inputAssignments: [
        sets('Dispute_Due__c', { dateValue: '2027-01-31' }),
        sets('Dispute_Share__c', { numberValue: 10 }),
      ],
    }),
  }),
  'flows/Hears_Day.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Due__c', operator: 'EqualTo', value: { dateValue: '2027-01-31' } },
  }),
  'flows/Hears_Other_Day.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Due__c', operator: 'EqualTo', value: { dateValue: '2027-02-01' } },
  }),
  'flows/Hears_No_Note.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Note__c', operator: 'EqualTo', value: named('$GlobalConstant.EmptyString') },
  }),
  'flows/Hears_A_Note.flow-meta.xml': flowOn(OBJECT, {
    filters: { field: 'Dispute_Note__c', operator: 'NotEqualTo', value: named('$GlobalConstant.EmptyString') },
  }),
  'workflows/Dispute__c.workflow-meta.xml': xml('Workflow', {
    // The field update of the approval process asks for the rules to be looked at again.
    fieldUpdates: {
      fullName: 'Move_Back',
      field: KIND,
      literalValue: 'Hardship',
      name: 'Move back',
      notifyAssignee: false,
      operation: 'Literal',
      protected: false,
      reevaluateOnChange: true,
    },
    rules: [
      rule('Hears_Hardship', criterion(KIND, 'Hardship')),
      rule('Due_Rule', criterion('Dispute_Due__c', '1/31/2027')),
      rule('Due_Today', criterion('Dispute_Due__c', 'TODAY')),
      rule('Share_Rule', { formula: 'Dispute_Share__c = 0.1' }),
      rule('Share_As_Written', criterion('Dispute_Share__c', '10')),
      rule('Share_Is_Other', criterion('Dispute_Share__c', '20')),
    ],
  }),
};

let made: MadeProject;
beforeAll(async () => {
  made = await madeProject(FILES);
}, 60_000);
afterAll(() => {
  made.close();
});

const flow = (name: string): FlowFacts => {
  const found = made.facts.flows.get(`Flow:${name.toLowerCase()}` as ComponentKey);
  if (found === undefined) throw new Error(`There is no flow ${name}.`);
  return found;
};
/** What the effects of a flow, or of one step of it, set off: each listener with the tier of the link. */
function setsOff(name: string, element = ''): Record<string, string> {
  const from = `Flow:${name.toLowerCase()}#element:${element.toLowerCase()}`;
  const effects = flow(name).effects.filter((one) => one.from.startsWith(from));
  if (effects.length === 0) throw new Error(`${from} has no effect.`);
  return Object.fromEntries(
    effects.flatMap((one) =>
      linksFrom(made.facts, one).map((link) => [link.to.component.replace(/^.*[:.]/, ''), link.tier]),
    ),
  );
}
/** The approval processes that the submits of a flow lead into, each with the tier of the link. */
function submitsTo(name: string): Record<string, string> {
  const processes = [...made.facts.approvals.values()];
  return Object.fromEntries(
    flow(name).submits.flatMap((one) =>
      linksOfSubmit(one, processes, made.facts.objects).map((link) => [link.to.name, link.tier]),
    ),
  );
}
const only = (links: Record<string, string>, names: readonly string[]): Record<string, string> =>
  Object.fromEntries(Object.entries(links).filter(([name]) => names.includes(name)));

describe('values that are not what they look like', () => {
  it('compares days of the ISO form, and leaves a day in another form open', () => {
    expect(only(setsOff('Open_With_Day'), ['hears_day', 'hears_other_day', 'due_rule', 'due_today'])).toEqual({
      hears_day: 'confirmed',
      due_rule: 'probable',
      due_today: 'probable',
    });
  });

  it('leaves the number of a formula open against a percentage', () => {
    expect(only(setsOff('Open_With_Day'), ['share_rule', 'share_as_written', 'share_is_other'])).toEqual({
      share_rule: 'probable',
      share_as_written: 'confirmed',
    });
  });

  it('leaves a test for the empty text open on a field that was not set', () => {
    expect(only(setsOff('Open_With_Day'), ['hears_no_note', 'hears_a_note'])).toEqual({
      hears_no_note: 'probable',
      hears_a_note: 'probable',
    });
  });
});

describe('a flow that runs before the record is stored', () => {
  it('reads "Update Triggering Record" as fields of the record that is being saved, and as no update of its own', () => {
    const { effects } = flow('Lodge_Before');
    expect(effects.map(({ save, events, ofTrigger }) => [save, events, ofTrigger])).toEqual([
      ['before', ['create'], true],
    ]);
    expect(only(setsOff('Lodge_Before'), ['hears_lodged', 'hears_lodged_update'])).toEqual({
      hears_lodged: 'confirmed',
    });
  });

  it('judges what the record holds where the flow ends, and not each step alone', () => {
    const { effects } = flow('Two_Steps');
    expect(effects.map((one) => [one.from, one.fields.map(({ path }) => path).sort()])).toEqual([
      ['Flow:two_steps#element:set_second', [KIND, STATUS]],
    ]);
    expect(only(setsOff('Two_Steps'), ['hears_both'])).toEqual({ hears_both: 'confirmed' });
  });

  it('drops a value that a later step always replaces', () => {
    const listeners = ['hears_lodged', 'hears_lodged_update', 'hears_upheld'];
    expect(only(setsOff('Set_Twice'), listeners)).toEqual({ hears_upheld: 'confirmed' });
  });
});

describe('a flow on an object without a file', () => {
  it('listens to the object as the flow writes it, which is probable', () => {
    const { listener, effects } = flow('Hears_Loose');
    expect(listener).toMatchObject({ object: 'CustomObject:loose_dispute__c', tier: 'probable', runs: ['before'] });
    expect(effects.map(({ object, tier, save }) => [object, tier, save])).toEqual([
      ['CustomObject:loose_dispute__c', 'probable', 'before'],
    ]);
    expect(made.facts.listeners.map(({ component }) => component)).toContain('Flow:hears_loose');
  });
});

describe('what a flow saved in a record it found or created', () => {
  it('is what the record holds when the flow submits it', () => {
    expect(submitsTo('Find_And_Move')).toEqual({ Desk_Of_Upheld: 'confirmed' });
    expect(submitsTo('Open_And_Move')).toEqual({ Desk_Of_Upheld: 'confirmed' });
  });

  it('is what a later update changes', () => {
    // The row was found as lodged, and is upheld when it is set to lodged again.
    expect(only(setsOff('Find_Twice', 'Move_Back'), ['hears_newly_lodged'])).toEqual({
      hears_newly_lodged: 'confirmed',
    });
    expect(only(setsOff('Find_Then_Kind', 'Move_It'), ['hears_both'])).toEqual({ hears_both: 'confirmed' });
  });

  it('is not there on the way of a fault, where the save did not happen', () => {
    const before = (element: string): unknown =>
      flow('Fault_Way')
        .effects.find((one) => one.from.endsWith(`:${element}`))
        ?.before.get('dispute_status__c');
    expect(before('set_kind')).toEqual(['Upheld']);
    expect(before('after_fault')).toEqual(['Lodged']);
  });
});

describe('what a flow reads of its own resources', () => {
  const written = (name: string, path: string): unknown[] | undefined =>
    flow(name)
      .effects.flatMap(({ fields }) => fields)
      .find((one) => one.path === path)
      ?.values.map((one) => (one.is === 'literal' ? one.text : one.is));

  it('follows the name of an outcome of a decision that is compared with true', () => {
    const { listener } = flow('Dispute_Watch');
    expect(listener !== null && conditionText(listener.condition)).toBe(
      `myVariable_current.${STATUS} NotEqualTo myVariable_old.${STATUS} AND ` +
        `myVariable_current.${STATUS} EqualTo Upheld`,
    );
    // An update that leaves the status as it was does not set the process off, and one that changes it does.
    expect(only(setsOff('Find_Then_Kind', 'Set_Kind'), ['dispute_watch'])).toEqual({});
    expect(only(setsOff('Find_And_Move', 'Move_It'), ['dispute_watch'])).toEqual({ dispute_watch: 'confirmed' });
  });

  it('takes several choices of one field for a text of its own, and a field a rule can hide for one that can be empty', () => {
    expect(written('Open_Typed', KIND)).toEqual(['Goodwill', 'Hardship', 'not-known']);
    expect(written('Open_Typed', STATUS)).toEqual(['Lodged', 'empty']);
  });

  it('reads formulas that name each other once for each state', () => {
    // Each of the 16 names the one before it four times, which is a thousand million readings without a memory.
    expect(written('Kind_Rule', KIND)).toEqual(['Goodwill']);
  });
});

describe('an answer in an approval process', () => {
  it('sets off no workflow rule, also where its field update asks for the rules to be looked at again', () => {
    const answers = made.facts.effects.filter(({ by }) => by === 'approval-process');
    expect(answers.map(({ reevaluates }) => reevaluates)).toEqual([true]);
    const heard = answers.flatMap((one) => linksFrom(made.facts, one).map(({ to }) => to.by));
    expect(heard).not.toContain('workflow-rule');
    expect(heard).toContain('flow');
    // The same value from a flow sets the rule off.
    expect(only(setsOff('Find_Then_Kind', 'Set_Kind'), ['hears_hardship'])).toEqual({ hears_hardship: 'confirmed' });
  });
});

describe('a record that a flow creates', () => {
  it('is known in full only where the flow built it from an empty variable', () => {
    expect(flow('Clone_It').effects.map(({ complete }) => complete)).toEqual([false]);
    expect(flow('Open_Built').effects.map(({ complete }) => complete)).toEqual([true]);
    // The copy can hold any status, and the record that was built holds none, or the default of a record type.
    expect(only(setsOff('Clone_It'), ['hears_lodged'])).toEqual({ hears_lodged: 'probable' });
    expect(only(setsOff('Open_Built'), ['hears_lodged', 'hears_upheld'])).toEqual({ hears_upheld: 'probable' });
  });

  it('sets off a trigger of its object, which what a flow sets before the save does not do once more', () => {
    expect(only(setsOff('Open_Built'), ['dispute_sleeper'])).toEqual({ dispute_sleeper: 'probable' });
    expect(only(setsOff('Lodge_Before'), ['dispute_sleeper'])).toEqual({});
  });

  it('counts no definition of a flow as something that was not read', () => {
    expect(made.facts.unknowns.filter(({ what }) => what === 'FlowDefinition')).toEqual([]);
  });

  it('keeps each value of a list that was filled on one of two ways and after they met', () => {
    for (const name of ['Add_First', 'Add_Second']) {
      const [status] = flow(name).effects.flatMap(({ fields }) => fields.filter(({ path }) => path === STATUS));
      const values = status?.values.map((one) => (one.is === 'literal' ? one.text : one.is));
      expect([name, values?.sort()]).toEqual([name, ['Lodged', 'Upheld']]);
    }
  });
});
