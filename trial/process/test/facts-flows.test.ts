/** What a flow does, on flows made for the test: each has a form that is ordinary in the projects of real orgs. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { conditionText } from '../src/facts/conditions.ts';
import type { FlowFacts, FlowStep } from '../src/facts/flows.ts';
import { linksOfSubmit } from '../src/facts/links.ts';
import type { Effect } from '../src/facts/model.ts';
import { EMPTY, literal, notKnown } from '../src/facts/values.ts';
import { filter, flowOn, madeProject, objectFiles, picklist, to, xml, type MadeProject } from './made.ts';

const says = (leftValueReference: string, operator: string, stringValue: string) => ({
  leftValueReference,
  operator,
  rightValue: { stringValue },
});
const sets = (assignToReference: string, stringValue: string, operator = 'Assign') => ({
  assignToReference,
  operator,
  value: { stringValue },
});
const passes = (assignToReference: string, elementReference: string, operator = 'Assign') => ({
  assignToReference,
  operator,
  value: { elementReference },
});

const FILES = {
  ...objectFiles('Waiver__c', {
    Waiver_Stage__c: picklist(['Lodged', 'Under_Assessment', 'Upheld', 'Withdrawn'], true),
    Waiver_Kind__c: picklist(['Goodwill', 'Hardship']),
    Amount_Band__c: picklist(['Under_100', 'From_100']),
    Waiver_Amount__c: { type: 'Currency', precision: 18, scale: 2 },
    Waiver_Note__c: { type: 'Text', length: 255 },
  }),
  ...objectFiles('Waiver_Told__e', { Waiver_Note__c: { type: 'Text', length: 255 } }, { eventType: 'HighVolume' }),
  'objects/Waiver__c/recordTypes/Hardship.recordType-meta.xml': xml('RecordType', {
    fullName: 'Hardship',
    active: true,
    label: 'Hardship',
  }),
  'approvalProcesses/Waiver__c.Desk_Round.approvalProcess-meta.xml': xml('ApprovalProcess', {
    active: true,
    allowedSubmitters: { type: 'owner' },
    approvalStep: { assignedApprover: { approver: { type: 'adhoc' } }, label: 'Desk Looks', name: 'Desk_Looks' },
    entryCriteria: { criteriaItems: { field: 'Waiver__c.Waiver_Stage__c', operation: 'equals', value: 'Lodged' } },
    label: 'Desk Round',
    processOrder: 1,
  }),

  // A flow that runs before the record is stored, and sets fields of the record itself.
  'flows/Band_Of_Waiver.flow-meta.xml': flowOn(
    'Waiver__c',
    { triggerType: 'RecordBeforeSave', connector: to('Is_Large'), filters: filter('Waiver_Stage__c', 'Lodged') },
    {
      triggerOrder: 10,
      decisions: {
        name: 'Is_Large',
        label: 'Is large',
        defaultConnector: to('First_Band'),
        rules: {
          name: 'Large_Waiver',
          conditionLogic: 'and',
          conditions: [
            { ...says('$Record.Waiver_Amount__c', 'GreaterThanOrEqualTo', ''), rightValue: { numberValue: 100 } },
            {
              ...says('$Record.Waiver_Amount__c', 'NotEqualTo', ''),
              rightValue: { elementReference: '$Record__Prior.Waiver_Amount__c' },
            },
          ],
          connector: to('Second_Band'),
          label: 'Large waiver',
        },
      },
      assignments: [
        { name: 'First_Band', label: 'First', assignmentItems: sets('$Record.Amount_Band__c', 'Under_100') },
        {
          name: 'Second_Band',
          label: 'Second',
          assignmentItems: [sets('$Record.Amount_Band__c', 'From_100'), sets('$Record.Waiver_Note__c', '')],
        },
      ],
    },
  ),

  // A loop over found records that gathers them, and saves them together.
  'flows/Withdraw_Old_Waivers.flow-meta.xml': xml('Flow', {
    label: 'Withdraw old waivers',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: { schedule: { frequency: 'Daily' }, triggerType: 'Scheduled', connector: to('Old_Waivers') },
    recordLookups: {
      name: 'Old_Waivers',
      label: 'Old waivers',
      connector: to('Each_Waiver'),
      filterLogic: 'and',
      filters: filter('Waiver_Stage__c', 'Lodged'),
      getFirstRecordOnly: false,
      object: 'Waiver__c',
      sortField: 'CreatedDate',
      sortOrder: 'Desc',
      storeOutputAutomatically: true,
    },
    loops: {
      name: 'Each_Waiver',
      label: 'Each waiver',
      collectionReference: 'Old_Waivers',
      nextValueConnector: to('Withdraw_It'),
      noMoreValuesConnector: to('Save_Them'),
    },
    assignments: {
      name: 'Withdraw_It',
      label: 'Withdraw it',
      assignmentItems: [sets('Each_Waiver.Waiver_Stage__c', 'Withdrawn'), passes('Gathered', 'Each_Waiver', 'Add')],
      connector: to('Each_Waiver'),
    },
    recordUpdates: {
      name: 'Save_Them',
      label: 'Save them',
      inputReference: 'Gathered',
      faultConnector: to('Tell_Others'),
    },
    recordCreates: {
      name: 'Tell_Others',
      label: 'Tell others',
      object: 'Waiver_Told__e',
      inputAssignments: { field: 'Waiver_Note__c', value: { elementReference: '$Flow.FaultMessage' } },
    },
    variables: { name: 'Gathered', dataType: 'SObject', isCollection: true, objectType: 'Waiver__c' },
  }),

  // A flow in the form of older files, without a start, that keeps what it finds in variables.
  'flows/Found_Waiver.flow-meta.xml': xml('Flow', {
    label: 'Found waiver',
    processType: 'AutoLaunchedFlow',
    startElementReference: 'Look_It_Up',
    recordLookups: {
      name: 'Look_It_Up',
      label: 'Look it up',
      connector: to('Which_Stage'),
      filters: { ...filter('Id', ''), value: { elementReference: 'recordId' } },
      object: 'Waiver__c',
      outputAssignments: { assignToReference: 'Found_Stage', field: 'Waiver_Stage__c' },
    },
    decisions: {
      name: 'Which_Stage',
      label: 'Which stage',
      rules: { name: 'Is_Lodged', conditions: says('Found_Stage', 'EqualTo', 'Lodged'), connector: to('Uphold_It') },
    },
    recordUpdates: {
      name: 'Uphold_It',
      label: 'Uphold it',
      filters: { ...filter('Id', ''), value: { elementReference: 'recordId' } },
      inputAssignments: { field: 'Waiver_Stage__c', value: { stringValue: 'Upheld' } },
      object: 'Waiver__c',
    },
    variables: [
      { name: 'recordId', dataType: 'String', isInput: true },
      { name: 'Found_Stage', dataType: 'String' },
    ],
  }),

  // A process of Process Builder: every rule is looked at in turn, and the second only for a record that comes to it.
  'flows/Waiver_Rules_Process.flow-meta.xml': xml('Flow', {
    label: 'Waiver rules process',
    processType: 'Workflow',
    status: 'Active',
    startElementReference: 'myDecision',
    processMetadataValues: [
      { name: 'ObjectType', value: { stringValue: 'Waiver__c' } },
      { name: 'ObjectVariable', value: { elementReference: 'myVariable_current' } },
      { name: 'OldObjectVariable', value: { elementReference: 'myVariable_old' } },
      { name: 'TriggerType', value: { stringValue: 'onAllChanges' } },
    ],
    decisions: [
      {
        name: 'myDecision',
        label: 'myDecision',
        defaultConnector: to('myDecision2'),
        rules: {
          name: 'myRule_1',
          conditions: { ...says('formula_myRule_1', 'EqualTo', ''), rightValue: { booleanValue: true } },
          connector: to('myRule_1_A1'),
          label: 'Is upheld',
        },
      },
      {
        name: 'myDecision2',
        label: 'myDecision2',
        rules: {
          name: 'myRule_3',
          conditions: says('myVariable_current.Waiver_Stage__c', 'EqualTo', 'Withdrawn'),
          connector: to('myRule_3_A1'),
          doesRequireRecordChangedToMeetCriteria: true,
          label: 'Is withdrawn',
        },
      },
    ],
    formulas: {
      name: 'formula_myRule_1',
      dataType: 'Boolean',
      expression: 'ISPICKVAL({!myVariable_current.Waiver_Stage__c}, "Upheld")',
    },
    recordUpdates: ['myRule_1_A1', 'myRule_3_A1'].map((name) => ({
      name,
      label: name,
      filters: { ...filter('Id', ''), value: { elementReference: 'myVariable_current.Id' } },
      inputAssignments: { field: 'Waiver_Note__c', value: { stringValue: `Set by ${name}` } },
      object: 'Waiver__c',
    })),
    variables: ['myVariable_current', 'myVariable_old'].map((name, index) => ({
      name,
      dataType: 'SObject',
      isInput: index === 0,
      objectType: 'Waiver__c',
    })),
  }),

  // An event that is published, and the flow that hears it.
  'flows/Waiver_Told.flow-meta.xml': flowOn(
    'Waiver_Told__e',
    { triggerType: 'PlatformEvent', recordTriggerType: [], connector: to('Lodge_A_Copy') },
    {
      recordLookups: {
        name: 'Kind_Of_Record',
        label: 'Kind of record',
        connector: to('Set_Record_Kind'),
        filterLogic: 'and',
        filters: [filter('SobjectType', 'Waiver__c'), filter('DeveloperName', 'Hardship')],
        getFirstRecordOnly: true,
        object: 'RecordType',
        storeOutputAutomatically: true,
      },
      assignments: [
        {
          name: 'Lodge_A_Copy',
          label: 'Lodge a copy',
          assignmentItems: [
            sets('New_Waiver.waiver_stage__C', 'Lodged'),
            sets('New_Waiver.Waiver_Kind__c', 'Hardship'),
          ],
          connector: to('Kind_Of_Record'),
        },
        {
          name: 'Set_Record_Kind',
          label: 'Set record kind',
          assignmentItems: passes('New_Waiver.RecordTypeId', 'Kind_Of_Record.Id'),
          connector: to('Lodge_It'),
        },
      ],
      recordCreates: {
        name: 'Lodge_It',
        label: 'Lodge it',
        connector: to('Submit_The_Copy'),
        inputReference: 'New_Waiver',
      },
      actionCalls: {
        name: 'Submit_The_Copy',
        label: 'Submit the copy',
        actionName: 'submit',
        actionType: 'submit',
        inputParameters: [
          { name: 'objectId', value: { elementReference: 'New_Waiver.Id' } },
          { name: 'processDefinitionNameOrId', value: { stringValue: 'desk_round' } },
        ],
      },
      variables: { name: 'New_Waiver', dataType: 'SObject', objectType: 'Waiver__c' },
    },
  ),

  // An orchestration, a path that runs later, a wait, and an update that reads the record before the change.
  'flows/Waiver_Rounds.flow-meta.xml': xml('Flow', {
    label: 'Waiver rounds',
    processType: 'Orchestrator',
    status: 'Active',
    start: {
      object: 'Waiver__c',
      triggerType: 'RecordAfterSave',
      recordTriggerType: 'Update',
      filterFormula: 'AND(ISCHANGED({!$Record.Waiver_Stage__c}), ISPICKVAL({!$Record.Waiver_Stage__c}, "Lodged"))',
      connector: to('First_Round'),
    },
    orchestratedStages: {
      name: 'First_Round',
      label: 'First round',
      stageSteps: {
        name: 'Desk_Decides',
        actionName: 'Found_Waiver',
        actionType: 'stepBackground',
        assignees: [
          { assignee: { stringValue: 'Waiver_Desk' }, assigneeType: 'Queue' },
          { assignee: { stringValue: 'someone@example.com' }, assigneeType: 'User' },
          { assignee: { elementReference: '$Record.OwnerId' }, assigneeType: 'User' },
        ],
        entryConditionLogic: 'and',
        entryConditions: says('$Record.Waiver_Kind__c', 'EqualTo', 'Goodwill'),
        label: 'Desk decides',
      },
    },
  }),
  'flows/Waiver_Half_Way.flow-meta.xml': flowOn(
    'Waiver__c',
    {
      doesRequireRecordChangedToMeetCriteria: true,
      filters: filter('Waiver_Stage__c', 'Under_Assessment'),
      scheduledPaths: {
        name: 'Two_Days_On',
        connector: to('Late_Reminder'),
        label: 'Two days on',
        offsetNumber: 2,
        offsetUnit: 'Days',
        timeSource: 'RecordTriggerEvent',
      },
      connector: to('Mark_It'),
    },
    {
      recordUpdates: [
        {
          name: 'Mark_It',
          label: 'Mark it',
          connector: to('Is_Still_There'),
          inputAssignments: { field: 'waiver_stage__c', value: { elementReference: 'Next_Stage' } },
          inputReference: '$Record',
        },
        {
          name: 'Mark_Again',
          label: 'Mark again',
          inputAssignments: { field: 'Waiver_Note__c', value: {} },
          inputReference: '$Record',
        },
        {
          name: 'Late_Reminder',
          label: 'Late reminder',
          inputAssignments: { field: 'Waiver_Note__c', value: { stringValue: 'Late' } },
          inputReference: '$Record',
        },
      ],
      waits: {
        name: 'Is_Still_There',
        label: 'Is still there',
        defaultConnector: to('Mark_Again'),
        waitEvents: {
          name: 'An_Hour_On',
          conditionLogic: 'no_conditions',
          connector: to('Mark_Again'),
          eventType: 'AlarmEvent',
          label: 'An hour on',
        },
      },
      constants: { name: 'Next_Stage', dataType: 'String', value: { stringValue: 'Upheld' } },
    },
  ),

  // What is not read, and what cannot be.
  'flows/Waiver_Left_Aside.flow-meta.xml': xml('Flow', {
    label: 'Left aside',
    processType: 'AutoLaunchedFlow',
    status: 'Draft',
    start: { connector: to('In_Words') },
    transforms: {
      name: 'In_Words',
      label: 'In words',
      connector: to('In_Which_Way'),
      dataType: 'String',
      transformValues: { transformValueActions: { transformType: 'Map' } },
    },
    decisions: {
      name: 'In_Which_Way',
      label: 'In which way',
      rules: [
        {
          name: 'One_Way',
          conditionLogic: '1 AND 2',
          conditions: says('$Flow.CurrentDate', 'EqualTo', ''),
          label: 'One way',
        },
        { name: 'Other_Way', conditions: says('$Flow.CurrentDate', 'IsYesterday', 'true'), label: 'Other way' },
      ],
    },
  }),
  'flows/Broken_Flow.flow-meta.xml':
    '<?xml version="1.0"?><Flow xmlns="http://soap.sforce.com/2006/04/metadata"><label>Broken',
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
const effect = (flowName: string, step: string): Effect => {
  const from = `Flow:${flowName.toLowerCase()}#element:${step.toLowerCase()}`;
  const found = flow(flowName).effects.find((one) => one.from === from);
  if (found === undefined) throw new Error(`${from} has no effect.`);
  return found;
};
const step = (flowName: string, name: string): FlowStep => {
  const found = flow(flowName).steps.find((one) => one.name === name);
  if (found === undefined) throw new Error(`There is no step ${name}.`);
  return found;
};
const written = (one: Effect): unknown[] => one.fields.map(({ path, values, always }) => [path, values, always]);

describe('a flow before the record is stored', () => {
  it('sets fields of the record itself, by the way it takes', () => {
    const { listener, effects } = flow('Band_Of_Waiver');
    expect(listener).toMatchObject({ by: 'flow', events: ['create', 'update'], runs: ['before'], order: 10 });
    expect(effects.map((one) => [one.save, one.ofTrigger, one.events, written(one)])).toEqual([
      [
        'before',
        true,
        ['create', 'update'],
        [
          ['Amount_Band__c', [literal('From_100')], true],
          ['Waiver_Note__c', [EMPTY], true],
        ],
      ],
      ['before', true, ['create', 'update'], [['Amount_Band__c', [literal('Under_100')], true]]],
    ]);
    expect(effects[0] !== undefined && conditionText(effects[0].when)).toBe(
      'Waiver_Stage__c EqualTo Lodged AND $Record.Waiver_Amount__c GreaterThanOrEqualTo 100 AND ' +
        '$Record.Waiver_Amount__c NotEqualTo $Record__Prior.Waiver_Amount__c',
    );
    expect([...(effects[0]?.before ?? [])]).toEqual([['waiver_stage__c', ['Lodged']]]);
  });
});

describe('a flow that gathers records in a loop', () => {
  it('knows what it saves, and what the records held', () => {
    const save = effect('Withdraw_Old_Waivers', 'Save_Them');
    expect(save).toMatchObject({
      object: 'CustomObject:waiver__c',
      events: ['update'],
      ofTrigger: false,
      complete: true,
    });
    expect(written(save)).toEqual([['Waiver_Stage__c', [literal('Withdrawn')], false]]);
  });

  it('is started by the clock, and sorts what it finds', () => {
    const { listener, schedule } = flow('Withdraw_Old_Waivers');
    expect([listener, schedule?.frequency, schedule?.object]).toEqual([null, 'Daily', null]);
    expect(step('Withdraw_Old_Waivers', 'Old_Waivers').lookup).toMatchObject({
      object: 'CustomObject:waiver__c',
      firstOnly: false,
      sort: [{ field: 'CreatedDate', descending: true }],
    });
  });

  it('comes to the way of a fault, and publishes an event there', () => {
    expect(step('Withdraw_Old_Waivers', 'Save_Them').ways).toContainEqual({
      way: 'fault',
      name: null,
      label: null,
      to: 'tell_others',
    });
    expect(effect('Withdraw_Old_Waivers', 'Tell_Others')).toMatchObject({
      object: 'CustomObject:waiver_told__e',
      events: ['create'],
    });
  });
});

describe('a flow in an older form', () => {
  it('keeps what it finds in variables, and says nothing of whether it is active', () => {
    const { active, listener, steps } = flow('Found_Waiver');
    expect([active, listener]).toEqual([null, null]);
    expect(steps.map(({ name, reached }) => [name, reached])).toEqual([
      ['Look_It_Up', true],
      ['Which_Stage', true],
      ['Uphold_It', true],
    ]);
  });

  it('knows that two steps with the same id mean the same record', () => {
    const uphold = effect('Found_Waiver', 'Uphold_It');
    expect([...uphold.before]).toEqual([['waiver_stage__c', ['Lodged']]]);
    expect(written(uphold)).toEqual([['Waiver_Stage__c', [literal('Upheld')], true]]);
  });
});

describe('a process of Process Builder', () => {
  it('listens with the conditions under which it does something', () => {
    const { listener } = flow('Waiver_Rules_Process');
    expect(listener).toMatchObject({ by: 'process', object: 'CustomObject:waiver__c', events: ['create', 'update'] });
    expect(listener !== null && conditionText(listener.condition)).toBe(
      'ISPICKVAL(myVariable_current.Waiver_Stage__c, "Upheld") OR ' +
        '(NOT (ISPICKVAL(myVariable_current.Waiver_Stage__c, "Upheld")) AND ' +
        'NEWLY (myVariable_current.Waiver_Stage__c EqualTo Withdrawn))',
    );
  });

  it('writes to the record that set it off', () => {
    const [first, second] = flow('Waiver_Rules_Process').effects;
    expect([first?.ofTrigger, second?.ofTrigger]).toEqual([true, true]);
    expect([...(second?.before ?? [])]).toEqual([['waiver_stage__c', ['Withdrawn']]]);
  });
});

describe('a flow that hears an event', () => {
  it('fills a record in an assignment, whatever the case of the letters', () => {
    expect(flow('Waiver_Told').listener).toMatchObject({ object: 'CustomObject:waiver_told__e', events: ['create'] });
    const create = effect('Waiver_Told', 'Lodge_It');
    expect(create.object).toBe('CustomObject:waiver__c');
    expect(create.fields.map(({ field, path, values }) => [field, path, values])).toEqual([
      ['CustomField:waiver__c.waiver_stage__c', 'waiver_stage__C', [literal('Lodged')]],
      ['CustomField:waiver__c.waiver_kind__c', 'Waiver_Kind__c', [literal('Hardship')]],
      [
        'CustomField:waiver__c.recordtypeid',
        'RecordTypeId',
        [{ is: 'field', of: 'row', path: 'Id', rows: 'kind_of_record' }],
      ],
      // The record type has a name, which the filter of the lookup gives, and an id, which no source does.
      ['CustomField:waiver__c.recordtypeid', 'RecordType.DeveloperName', [literal('Hardship')]],
    ]);
  });

  it('submits the record it created, with what it put into it', () => {
    const [submit] = flow('Waiver_Told').submits;
    expect(submit).toMatchObject({ object: 'CustomObject:waiver__c', process: 'desk_round', ofTrigger: false });
    if (submit === undefined) return;
    const links = linksOfSubmit(submit, [...made.facts.approvals.values()], made.facts.objects);
    expect(links.map(({ to: process, tier }) => [process.name, tier])).toEqual([['Desk_Round', 'confirmed']]);
  });
});

describe('stages, waits and paths that run later', () => {
  it('reads who works on a step of a stage, and what it runs', () => {
    const { listener } = flow('Waiver_Rounds');
    expect(listener !== null && conditionText(listener.condition)).toBe(
      'ISCHANGED($Record.Waiver_Stage__c) AND ISPICKVAL($Record.Waiver_Stage__c, "Lodged")',
    );
    const [round] = step('Waiver_Rounds', 'First_Round').stageSteps;
    expect(round).toMatchObject({
      label: 'Desk decides',
      action: { type: 'stepBackground', name: 'Found_Waiver' },
      assignees: [
        { type: 'Queue', values: [literal('Waiver_Desk')] },
        // The name of one user is not kept.
        { type: 'User', values: [notKnown('a user')] },
        { type: 'User', values: [{ is: 'field', of: 'record', path: 'OwnerId' }] },
      ],
    });
    expect(round !== undefined && conditionText(round.condition)).toBe('$Record.Waiver_Kind__c EqualTo Goodwill');
  });

  it('tells what comes later, and knows what the flow itself has saved', () => {
    const { listener, paths } = flow('Waiver_Half_Way');
    expect(listener !== null && conditionText(listener.condition)).toBe(
      'NEWLY (Waiver_Stage__c EqualTo Under_Assessment)',
    );
    expect(paths.map(({ label, when }) => [label, when])).toEqual([['Two days on', '2 Days RecordTriggerEvent']]);
    expect(['Mark_It', 'Mark_Again', 'Late_Reminder'].map((name) => effect('Waiver_Half_Way', name).later)).toEqual([
      false,
      true,
      true,
    ]);
    expect(written(effect('Waiver_Half_Way', 'Mark_It'))).toEqual([['waiver_stage__c', [literal('Upheld')], true]]);
    expect([...effect('Waiver_Half_Way', 'Mark_It').before]).toEqual([['waiver_stage__c', ['Under_Assessment']]]);
    expect([...effect('Waiver_Half_Way', 'Mark_Again').before]).toEqual([['waiver_stage__c', ['Upheld']]]);
    expect([...effect('Waiver_Half_Way', 'Late_Reminder').before]).toEqual([['waiver_stage__c', ['Under_Assessment']]]);
  });
});

describe('what is not read', () => {
  const counted = (name: string): string[] =>
    made.facts.unknowns
      .filter(({ place }) => place.component === `Flow:${name.toLowerCase()}`)
      .map(({ kind, what }) => `${kind} ${what}`);

  it('is counted, with a condition that stays open', () => {
    expect(counted('Waiver_Left_Aside')).toEqual([
      'element-not-read Flow.transforms',
      'element-not-read logic:1 AND 2',
      'element-not-read operator:IsYesterday',
    ]);
    expect(step('Waiver_Left_Aside', 'In_Words')).toMatchObject({ kind: 'transform', reached: true });
    expect(step('Waiver_Left_Aside', 'In_Which_Way').rules.map(({ condition }) => condition.is)).toEqual([
      'open',
      'open',
    ]);
  });

  it('never stops the others: a broken file is one entry', () => {
    expect(counted('Broken_Flow')).toEqual(['element-not-read file']);
    expect(made.facts.flows.has('Flow:broken_flow' as ComponentKey)).toBe(false);
  });

  it('leaves out of the active automation what is a draft, and keeps a flow that does not say it', () => {
    expect(flow('Waiver_Left_Aside').active).toBe(false);
    expect(made.facts.effects.some(({ from }) => from.startsWith('Flow:found_waiver#'))).toBe(true);
  });

  it('says of a value that nobody knows what the file writes there', () => {
    expect(written(effect('Withdraw_Old_Waivers', 'Tell_Others'))).toEqual([
      ['Waiver_Note__c', [notKnown('$Flow.FaultMessage')], true],
    ]);
  });
});
