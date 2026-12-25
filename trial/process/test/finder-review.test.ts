/**
 * The finder from flows on projects made for a test: what a review of it found, each on the least project that shows it.
 */
import { describe, expect, it } from 'vitest';
import {
  PATH,
  WAIVER,
  approval,
  decide,
  fieldUpdate,
  filter,
  flow,
  flowOf,
  flowOn,
  given,
  input,
  keysOf,
  madeReport,
  nameOf,
  objectFiles,
  screenFlow,
  setTo,
  startingAt,
  step,
  stepsOf,
  to,
  valuesOf,
  xml,
  type Made,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

/** A screen flow with these elements after its first screen. */
const asking = (parts: Parts, next: string): string =>
  screenFlow('Ask for a waiver', 'Say_More', { screens: step('Say_More', next), ...parts });

describe('the main record of a start that creates several records', () => {
  /** A flow that creates a record of each object in turn, each with these fields. */
  const creates = (records: readonly (readonly [object: string, fields: Parts[]])[]): string =>
    asking(
      {
        recordCreates: records.map(([object, fields], index) =>
          step(`Create_${String(index)}`, records[index + 1] === undefined ? null : `Create_${String(index + 1)}`, {
            object,
            inputAssignments: [setTo('Name', 'A name'), ...fields],
          }),
        ),
      },
      'Create_0',
    );
  const mainOf = async (files: Record<string, string>, made: string): Promise<string | undefined> => {
    const report = await madeReport({ ...files, [flow('Ask_For_A_Waiver')]: made });
    return report.processes[0]?.mainRecord;
  };
  const look = objectFiles('Waiver_Look__c', {});
  const line = objectFiles('Waiver_Line__c', {});

  it('is the one whose id the others are given, whatever the field between them is', async () => {
    // A lookup that no file defines: the line holds the id of the record created before it.
    const withId = creates([
      ['Waiver_Look__c', []],
      ['Waiver_Line__c', [setTo('Waiver_Look__c', '@Create_0')]],
    ]);
    expect(await mainOf({ ...look, ...line }, withId)).toBe('Waiver_Look__c');
    // Without the id, nothing says which is the detail, and the one created last decides.
    const without = creates([
      ['Waiver_Look__c', []],
      ['Waiver_Line__c', []],
    ]);
    expect(await mainOf({ ...look, ...line }, without)).toBe('Waiver_Line__c');
  });

  it('is a standard object whose details hold its id', async () => {
    const contact = creates([
      ['Account', []],
      ['Contact', [setTo('AccountId', '@Create_0')]],
    ]);
    expect(await mainOf({}, contact)).toBe('Account');
  });

  it('is never an activity where the start creates another record, also where it updates nothing', async () => {
    const task = creates([
      ['Case', []],
      ['Task', []],
    ]);
    expect(await mainOf({}, task)).toBe('Case');
  });

  it('is the record that a variable holds, where its details are given the id in the variable', async () => {
    const made = asking(
      {
        recordCreates: [
          step('Create_First', 'Create_Parts', { inputReference: 'first_made' }),
          step('Create_Parts', null, {
            object: 'Waiver_Line__c',
            inputAssignments: setTo('Waiver_Look__c', '@first_made.Id'),
          }),
        ],
        variables: {
          name: 'first_made',
          dataType: 'SObject',
          objectType: 'Waiver_Look__c',
          isCollection: false,
          isInput: false,
          isOutput: false,
        },
      },
      'Create_First',
    );
    expect(await mainOf({ ...look, ...line }, made)).toBe('Waiver_Look__c');
  });

  it('is the record that a subflow creates and gives back, where a detail is given its id', async () => {
    const created = {
      [flow('Lodge_The_Waiver')]: flowOf('Lodge the waiver', 'Make_It', {
        recordCreates: step('Make_It', null, {
          object: 'Waiver_Look__c',
          inputAssignments: setTo('Name', 'A name'),
          assignRecordIdToReference: 'newId',
        }),
        variables: { name: 'newId', dataType: 'String', isCollection: false, isInput: false, isOutput: true },
      }),
    };
    /** The id is written by the name of the step, or by that of the variable that gets it. */
    const withId = (value: string, fills: Parts): string =>
      asking(
        {
          subflows: step('Go_On', 'Create_Parts', { flowName: 'Lodge_The_Waiver', ...fills }),
          recordCreates: step('Create_Parts', null, {
            object: 'Waiver_Line__c',
            inputAssignments: setTo('Waiver_Look__c', value),
          }),
          variables: { name: 'lookId', dataType: 'String', isCollection: false, isInput: false, isOutput: false },
        },
        'Go_On',
      );
    const files = { ...look, ...line, ...created };
    expect(await mainOf(files, withId('@Go_On.newId', {}))).toBe('Waiver_Look__c');
    const fills = { outputAssignments: { assignToReference: 'lookId', name: 'newId' } };
    expect(await mainOf(files, withId('@lookId', fills))).toBe('Waiver_Look__c');
  });

  it('is the record whose id a subflow is handed for the detail it creates', async () => {
    const lineIn = {
      [flow('Lodge_The_Waiver')]: flowOf('Lodge the waiver', 'Make_It', {
        recordCreates: step('Make_It', null, {
          object: 'Waiver_Line__c',
          inputAssignments: setTo('Waiver_Look__c', '@lookId'),
        }),
        variables: given('lookId'),
      }),
    };
    const made = asking(
      {
        recordCreates: step('Create_First', 'Go_On', {
          object: 'Waiver_Look__c',
          inputAssignments: setTo('Name', 'A name'),
          assignRecordIdToReference: 'firstId',
        }),
        subflows: step('Go_On', null, { flowName: 'Lodge_The_Waiver', inputAssignments: input('lookId', '@firstId') }),
        variables: { name: 'firstId', dataType: 'String', isCollection: false, isInput: false, isOutput: false },
      },
      'Create_First',
    );
    expect(await mainOf({ ...look, ...line, ...lineIn }, made)).toBe('Waiver_Look__c');
  });
});

describe('a start without a main record', () => {
  it('is a screen flow that only deletes, or only sends a mail', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Goes')]: asking(
        {
          recordDeletes: step('Drop_It', null, {
            object: 'Waiver__c',
            filters: { field: 'Name', operator: 'EqualTo', value: { stringValue: 'A name' } },
          }),
        },
        'Drop_It',
      ),
      [flow('Waiver_Told')]: asking(
        {
          actionCalls: step('Tell_It', null, {
            actionName: 'emailSimple',
            actionType: 'emailSimple',
            inputParameters: input('emailBody', 'Hello'),
          }),
        },
        'Tell_It',
      ),
    });
    expect(report.processes).toEqual([]);
    expect(report.withoutRecord?.map(nameOf)).toEqual(['waiver_goes', 'waiver_told']);
  });
});

describe('a flow that creates a record and submits it itself', () => {
  it('leaves the first stage no outcome, whatever the approval process asks for', async () => {
    const report = await madeReport({
      ...WAIVER,
      'approvalProcesses/Waiver__c.Waiver_Desk.approvalProcess-meta.xml': approval('Waiver desk', null, {
        approve: 'Uphold_It',
        reject: 'Turn_It_Down',
      }),
      'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
        fieldUpdates: [
          fieldUpdate('Uphold_It', 'Waiver_Stage__c', 'Upheld'),
          fieldUpdate('Turn_It_Down', 'Waiver_Stage__c', 'Turned_Down'),
        ],
      }),
      [flow('Ask_For_A_Waiver')]: asking(
        {
          recordCreates: step('Lodge_It', 'Submit_It', {
            object: 'Waiver__c',
            inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
          }),
          actionCalls: step('Submit_It', null, {
            actionName: 'submit',
            actionType: 'submit',
            inputParameters: input('objectId', '@Lodge_It'),
          }),
        },
        'Lodge_It',
      ),
    });
    const [process] = report.processes;
    expect(report.processes).toHaveLength(1);
    expect(process && valuesOf(process)).toEqual(['Turned_Down', 'Upheld']);
  });
});

describe('what was not read', () => {
  /** A flow as an org hands out one of a managed package: settings, and nothing of what it does. */
  const hidden = xml('Flow', { apiVersion: '62.0' });
  const calling = (label: string): string =>
    screenFlow(label, 'Say_More', {
      screens: step('Say_More', 'Lodge_It'),
      recordCreates: step('Lodge_It', 'Hand_On', { object: 'Waiver__c', inputAssignments: setTo('Name', 'A name') }),
      subflows: step('Hand_On', null, { flowName: 'Waiver_Handling' }),
    });

  it('counts for each process that calls a flow which hides what it does', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Handling')]: hidden,
      [flow('Ask_For_A_Waiver')]: calling('Ask for a waiver'),
      [flow('Ask_Again')]: calling('Ask again'),
    });
    expect(report.processes.map(({ unknowns }) => unknowns)).toEqual([
      [{ kind: 'managed-package', count: 1 }],
      [{ kind: 'managed-package', count: 1 }],
    ]);
    expect(report.unknowns).toEqual([]);
  });

  it('is listed apart where it belongs to no listed process', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Handling')]: hidden,
      'assignmentRules/Case.assignmentRules-meta.xml': xml('AssignmentRules', {}),
    });
    expect(report.processes).toEqual([]);
    expect(report.unknowns).toEqual([
      { kind: 'managed-package', count: 1 },
      { kind: 'element-not-read', count: 1 },
    ]);
  });

  it('counts for the process that looks up an object whose export could not be read', async () => {
    const report = await madeReport(
      {
        ...WAIVER,
        ...objectFiles('Waiver_Rule__c', {}),
        [flow('Ask_For_A_Waiver')]: asking(
          {
            recordLookups: step('Find_The_Rule', 'Lodge_It', {
              object: 'Waiver_Rule__c',
              filters: { field: 'Name', operator: 'EqualTo', value: { elementReference: 'Say_More' } },
              getFirstRecordOnly: true,
              storeOutputAutomatically: true,
            }),
            recordCreates: step('Lodge_It', null, { object: 'Waiver__c', inputAssignments: setTo('Name', 'A name') }),
          },
          'Find_The_Rule',
        ),
      },
      [{ object: 'Waiver_Rule__c', export: '/there/is/no/such/file.csv', selects: [] }],
    );
    expect(report.processes.map(({ unknowns }) => unknowns)).toEqual([[{ kind: 'element-not-read', count: 1 }]]);
    expect(report.unknowns).toEqual([]);
  });
});

describe('automation that only tidies', () => {
  /** A flow that corrects a field of the record that sets it off. */
  const corrects = (object: string): string =>
    flowOn(
      object,
      { connector: to('Correct_It') },
      {
        recordUpdates: step('Correct_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Name', 'A name'),
        }),
      },
    );
  const look = objectFiles('Waiver_Look__c', {});
  const line = objectFiles('Waiver_Line__c', {});

  it('is no process named after its object, however many objects have some', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...look,
      ...line,
      [flow('Waiver_Tidy')]: corrects('Waiver__c'),
      [flow('Look_Tidy')]: corrects('Waiver_Look__c'),
      [flow('Line_Tidy')]: corrects('Waiver_Line__c'),
    });
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['line_tidy', 'look_tidy', 'waiver_tidy']);
  });

  it('is a process where it creates a record of an object with a state field', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...look,
      [flow('Look_Opens_A_Waiver')]: flowOn(
        'Waiver_Look__c',
        { recordTriggerType: 'Create', connector: to('Lodge_It') },
        {
          recordCreates: step('Lodge_It', null, {
            object: 'Waiver__c',
            inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
          }),
        },
      ),
    });
    expect(report.processes.map(({ key, mainRecord }) => [key, mainRecord])).toEqual([
      ['CustomField:waiver__c.waiver_stage__c', 'Waiver__c'],
    ]);
    expect(report.housekeeping).toEqual([]);
  });

  it('is a process where it submits its record for approval', async () => {
    const report = await madeReport({
      ...look,
      'approvalProcesses/Waiver_Look__c.Waiver_Desk.approvalProcess-meta.xml': approval('Waiver desk', null, {}),
      [flow('Look_Is_Sent')]: flowOn(
        'Waiver_Look__c',
        { recordTriggerType: 'Create', connector: to('Submit_It') },
        {
          actionCalls: step('Submit_It', null, {
            actionName: 'submit',
            actionType: 'submit',
            inputParameters: input('objectId', '@$Record.Id'),
          }),
        },
      ),
    });
    expect(keysOf(report)).toEqual(['CustomObject:waiver_look__c']);
    expect(report.processes[0]?.starts.map(nameOf)).toEqual(['look_is_sent']);
    expect(report.housekeeping).toEqual([]);
  });

  it('is a later step where a listed process sets it off', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Ask_For_A_Waiver')]: asking(
        {
          recordCreates: step('Lodge_It', null, {
            object: 'Waiver__c',
            inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
          }),
        },
        'Lodge_It',
      ),
      [flow('Waiver_Tidy')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Correct_It') },
        {
          recordUpdates: step('Correct_It', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Name', 'A name'),
          }),
        },
      ),
    });
    expect(keysOf(report)).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    expect(report.processes[0] && stepsOf(report.processes[0])).toContain('update waiver_tidy.correct_it');
    expect(report.housekeeping).toEqual([]);
  });
});

describe('the entry points of automation that no person starts', () => {
  const moves = (when: string, then: string): string =>
    flowOn(
      'Waiver__c',
      {
        filters: { field: 'Waiver_Stage__c', operator: 'EqualTo', value: { stringValue: when } },
        connector: to('Go_On'),
      },
      {
        recordUpdates: step('Go_On', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Stage__c', then),
        }),
      },
    );

  it('are those that no other automation of the group sets off', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Opens')]: moves('Lodged', 'Under_Assessment'),
      [flow('Waiver_Follows')]: moves('Under_Assessment', 'Upheld'),
    });
    const [process] = report.processes;
    expect(process?.starts.map(nameOf)).toEqual(['waiver_opens']);
    expect(process && stepsOf(process)).toEqual(['update waiver_opens.go_on', 'update waiver_follows.go_on']);
    expect(process && valuesOf(process)).toEqual(['Upheld']);
  });
});

describe('a schedule beside several processes of people', () => {
  /** A flow that runs each night for the waivers that are lodged, and withdraws them. */
  const nightly = xml('Flow', {
    label: 'Waiver sweep',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: {
      connector: to('Sweep_It'),
      object: 'Waiver__c',
      filters: { field: 'Waiver_Stage__c', operator: 'EqualTo', value: { stringValue: 'Lodged' } },
      schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
      triggerType: 'Scheduled',
    },
    recordUpdates: step('Sweep_It', null, {
      inputReference: '$Record',
      inputAssignments: setTo('Waiver_Stage__c', 'Withdrawn'),
    }),
  });
  const lodging = (label: string, stage: string): string =>
    screenFlow(label, 'Say_More', {
      screens: step('Say_More', 'Lodge_It'),
      recordCreates: step('Lodge_It', null, { object: 'Waiver__c', inputAssignments: setTo('Waiver_Stage__c', stage) }),
    });
  const withSweep = (process: { steps: readonly { key: string }[] }): boolean =>
    process.steps.some(({ key }) => key.startsWith('Flow:waiver_sweep'));

  it('joins the one that leaves the value its filter asks for', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Sweep')]: nightly,
      [flow('Ask_For_A_Waiver')]: lodging('Ask for a waiver', 'Lodged'),
      [flow('Ask_Again')]: lodging('Ask again', 'Under_Assessment'),
    });
    expect(report.processes.map((one) => [one.key, withSweep(one)])).toEqual([
      ['Flow:ask_again>CustomObject:waiver__c', false],
      ['Flow:ask_for_a_waiver>CustomObject:waiver__c', true],
    ]);
    // A schedule has nobody who starts it, and in a process of a person it is no start at all.
    expect(report.processes.flatMap(({ starts }) => starts.map(({ kind }) => kind))).toEqual([
      'screen-flow',
      'screen-flow',
    ]);
  });

  it('is a process of its own where several leave that value, and joins none of them', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Sweep')]: nightly,
      [flow('Ask_For_A_Waiver')]: lodging('Ask for a waiver', 'Lodged'),
      [flow('Ask_Again')]: lodging('Ask again', 'Lodged'),
    });
    expect(report.processes.map((one) => [one.key, withSweep(one)])).toEqual([
      ['CustomField:waiver__c.waiver_stage__c', true],
      ['Flow:ask_again>CustomObject:waiver__c', false],
      ['Flow:ask_for_a_waiver>CustomObject:waiver__c', false],
    ]);
    const [alone] = report.processes;
    expect(alone?.starts).toMatchObject([{ kind: 'schedule', component: 'Flow:waiver_sweep', who: {} }]);
  });
});

describe('variants from decisions', () => {
  const upholds = step('Uphold_It', null, {
    inputReference: '$Record',
    inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
  });
  const turnsDown = step('Turn_It_Down', null, {
    inputReference: '$Record',
    inputAssignments: setTo('Waiver_Stage__c', 'Turned_Down'),
  });
  const waives = step('Waive_It', null, {
    inputReference: '$Record',
    inputAssignments: setTo('Waiver_Stage__c', 'Waived'),
  });
  const onCreate = (parts: Parts, first: string): string =>
    flowOn('Waiver__c', { recordTriggerType: 'Create', connector: to(first) }, parts);

  it('are the rules of every decision of an "if, else if" on one field, and then what is left', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Moves_On')]: onCreate(
        {
          // As Process Builder writes its criteria: each a decision of its own, with the next on the default way.
          decisions: [
            decide('Is_Goodwill', [['$Record.Waiver_Kind__c', 'Goodwill', 'Uphold_It']], 'Is_Hardship'),
            decide('Is_Hardship', [['$Record.Waiver_Kind__c', 'Hardship', 'Turn_It_Down']], 'Waive_It'),
          ],
          recordUpdates: [upholds, turnsDown, waives],
        },
        'Is_Goodwill',
      ),
    });
    expect(report.processes[0]?.variants.map(({ key, selects }) => [key, selects])).toEqual([
      ['waiver_kind__c=goodwill', { Waiver_Kind__c: 'Goodwill' }],
      ['waiver_kind__c=hardship', { Waiver_Kind__c: 'Hardship' }],
      ['waiver_kind__c=courtesy', { Waiver_Kind__c: 'Courtesy' }],
    ]);
  });

  it('are the branches of the first decision on the main record, also where it asks for no one value', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...objectFiles('Waiver__c', {
        Sum_Asked__c: { type: 'Number', precision: 10, scale: 2 },
        Urgent__c: { type: 'Checkbox', defaultValue: false },
      }),
      [flow('Waiver_Moves_On')]: onCreate(
        {
          decisions: [
            {
              ...decide('How_Much', [['$Record.Sum_Asked__c', '100', 'Is_Urgent']], 'Uphold_It'),
              rules: {
                name: 'Is_Large',
                label: 'Large',
                conditionLogic: 'and',
                conditions: {
                  leftValueReference: '$Record.Sum_Asked__c',
                  operator: 'GreaterThan',
                  rightValue: { numberValue: 100 },
                },
                connector: to('Is_Urgent'),
              },
            },
            decide('Is_Urgent', [['$Record.Urgent__c', 'true', 'Waive_It']], 'Turn_It_Down'),
          ],
          recordUpdates: [upholds, turnsDown, waives],
        },
        'How_Much',
      ),
    });
    expect(report.processes[0]?.variants.map(({ key, selects, from }) => [key, selects, from])).toEqual([
      ['Flow:waiver_moves_on#element:how_much>is_large', {}, 'branches of How_Much'],
      ['Flow:waiver_moves_on#element:how_much>otherwise', {}, 'branches of How_Much'],
    ]);
  });
});

describe('a field that is set while a record is created', () => {
  it('is an update, by a workflow rule on create and by a flow before the record is saved', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
        fieldUpdates: fieldUpdate('Look_At_It', 'Waiver_Stage__c', 'Under_Assessment'),
        rules: {
          fullName: 'Waiver_Is_New',
          active: true,
          actions: { name: 'Look_At_It', type: 'FieldUpdate' },
          criteriaItems: { field: 'Waiver__c.Waiver_Kind__c', operation: 'equals', value: 'Hardship' },
          triggerType: 'onCreateOnly',
        },
      }),
      [flow('Waiver_Before_Save')]: flowOn(
        'Waiver__c',
        { triggerType: 'RecordBeforeSave', recordTriggerType: 'Create', connector: to('Lodge_It') },
        {
          assignments: step('Lodge_It', null, {
            assignmentItems: {
              assignToReference: '$Record.Waiver_Stage__c',
              operator: 'Assign',
              value: { stringValue: 'Lodged' },
            },
          }),
        },
      ),
    });
    const kinds = report.processes.flatMap(({ steps }) => steps.map(({ kind, key }) => [kind, key]));
    expect(kinds).toEqual([
      ['update', 'Flow:waiver_before_save#element:lodge_it'],
      ['update', 'WorkflowFieldUpdate:waiver__c.look_at_it'],
    ]);
  });
});

describe('what a chain comes to by the way', () => {
  /** A flow that sends a mail about a waiver with this value in a field. */
  const tells = (field: string, value: string): string =>
    flowOn(
      'Waiver__c',
      { filters: filter(field, value), connector: to('Tell_It') },
      {
        actionCalls: step('Tell_It', null, {
          actionName: 'emailSimple',
          actionType: 'emailSimple',
          inputParameters: input('emailBody', 'Hello'),
        }),
      },
    );
  const names = step('Name_It', null, {
    inputReference: '$Record',
    inputAssignments: setTo('Name', 'A name'),
  });
  /** A screen flow that sets the stage of a waiver, and a flow that writes on every waiver which is changed. */
  const withdraws = (first: Parts): Record<string, string> => ({
    ...WAIVER,
    [flow('Waiver_Drop')]: asking(first, 'Drop_It'),
    [flow('Waiver_Tidy')]: flowOn('Waiver__c', { connector: to('Name_It') }, { recordUpdates: names }),
    [flow('Tell_Lodged')]: tells('Waiver_Stage__c', 'Lodged'),
    [flow('Tell_Goodwill')]: tells('Waiver_Kind__c', 'Goodwill'),
  });
  const setsStage = (next: string | null, value = 'Withdrawn') =>
    step('Drop_It', next, {
      object: 'Waiver__c',
      filters: filter('Id', 'an id'),
      inputAssignments: setTo('Waiver_Stage__c', value),
    });

  const BOTH = ['send tell_goodwill.tell_it', 'send tell_lodged.tell_it'];
  const NAMED = {
    object: 'Waiver__c',
    filters: filter('Id', 'an id'),
    inputAssignments: setTo('Name', 'Another name'),
  };

  it('is a step that does not make the process less sure', async () => {
    const report = await madeReport(withdraws({ recordUpdates: setsStage(null) }));
    const process = startingAt(report, 'waiver_drop');
    expect(stepsOf(process)).toEqual([
      'screen waiver_drop.say_more',
      'update waiver_drop.drop_it',
      'send tell_goodwill.tell_it',
      'update waiver_tidy.name_it',
    ]);
    expect(process.steps.map(({ tier }) => tier)).toEqual(['confirmed', 'confirmed', 'probable', 'confirmed']);
    expect(process.tier).toBe('confirmed');
  });

  it('is none where the chain has just set the field it asks for to something else', async () => {
    const told = async (first: Parts): Promise<string[]> =>
      stepsOf(startingAt(await madeReport(withdraws(first)), 'waiver_drop')).filter((one) => one.startsWith('send'));
    // Set two links before the change that says nothing of the stage.
    expect(await told({ recordUpdates: setsStage(null) })).toEqual(['send tell_goodwill.tell_it']);
    // Nothing says what the stage is where the first link does not set it.
    expect(await told({ recordUpdates: step('Drop_It', null, NAMED) })).toEqual(BOTH);

    // The same where one flow writes to one record twice, but not where only one of two ways sets the stage.
    const found = step('Find_It', 'Look_At_It', {
      object: 'Waiver__c',
      filters: filter('Name', 'A name'),
      getFirstRecordOnly: true,
      storeOutputAutomatically: true,
    });
    const change = (name: string, next: string | null, field: string, value: string) =>
      step(name, next, { inputReference: 'Find_It', inputAssignments: setTo(field, value) });
    const twice = (otherwise: string): Parts => ({
      actionCalls: step('Drop_It', 'Find_It', { actionName: 'refresh', actionType: 'refresh' }),
      recordLookups: found,
      decisions: decide('Look_At_It', [['Say_More', 'Yes', 'Withdraw_It']], otherwise),
      recordUpdates: [
        change('Withdraw_It', 'Note_It', 'Waiver_Stage__c', 'Withdrawn'),
        change('Note_It', null, 'Step_Answer__c', 'A note'),
      ],
    });
    expect(await told(twice('Withdraw_It'))).toEqual(['send tell_goodwill.tell_it']);
    // Nor is it where several ways leave more than four values, though none of them is the one asked for.
    const stages = ['Under_Assessment', 'Upheld', 'Turned_Down', 'Waived', 'Withdrawn'];
    const several = (values: readonly string[]): Parts => ({
      actionCalls: step('Drop_It', 'Look_At_It', { actionName: 'refresh', actionType: 'refresh' }),
      decisions: decide(
        'Look_At_It',
        values.map((value) => ['Say_More', value, `Set_${value}`]),
        null,
      ),
      recordUpdates: values.map((value) => ({ ...setsStage(null, value), name: `Set_${value}` })),
    });
    expect(await told(several(stages.slice(0, 4)))).toEqual(['send tell_goodwill.tell_it']);
    expect(await told(several(stages))).toEqual(BOTH);
    expect(await told(twice('Note_It'))).toEqual(BOTH);
  });
});

describe('a flow that nothing in the snapshot starts', () => {
  const lodges = step('Lodge_It', null, {
    object: 'Waiver__c',
    inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
  });
  /** A flow without a trigger and without screens. */
  const quiet = (parts: Parts, first: string, processType = 'AutoLaunchedFlow'): string =>
    xml('Flow', { label: 'Made for a test', processType, status: 'Active', start: { connector: to(first) }, ...parts });
  /** An orchestration with one stage, whose steps run these flows. */
  const rounds = (kind: string, names: readonly string[]): string =>
    quiet(
      {
        orchestratedStages: step('First_Round', null, {
          stageSteps: names.map((name) => ({ name: `Run_${name}`, label: name, actionName: name, actionType: kind })),
        }),
      },
      'First_Round',
      'Orchestrator',
    );

  it('is listed apart, with the flows that only it calls', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Sweep')]: quiet({ subflows: step('Hand_On', null, { flowName: 'Waiver_Handling' }) }, 'Hand_On'),
      [flow('Waiver_Handling')]: quiet({ recordCreates: lodges }, 'Lodge_It'),
      [flow('Waiver_Note')]: quiet({ recordCreates: lodges }, 'Lodge_It'),
      [flow('Ask_For_A_Waiver')]: asking({ subflows: step('Hand_On', null, { flowName: 'Waiver_Note' }) }, 'Hand_On'),
    });
    expect(report.notStarted?.map(nameOf)).toEqual(['waiver_handling', 'waiver_sweep']);
    expect(report.processes.flatMap(({ starts }) => starts.map(nameOf))).toEqual(['ask_for_a_waiver']);
  });

  it('is the start of the screen flows that its steps show, where it is an orchestration', async () => {
    const files = {
      ...WAIVER,
      [flow('Waiver_Round')]: rounds('stepInteractive', ['Waiver_Details', 'Waiver_Checks']),
      [flow('Waiver_Details')]: asking({ recordCreates: lodges }, 'Lodge_It'),
      [flow('Waiver_Checks')]: asking({ recordCreates: lodges }, 'Lodge_It'),
    };
    const report = await madeReport(files);
    expect(report.processes.map(({ starts }) => starts.map(({ kind, component }) => [kind, component]))).toEqual([
      [['screen-flow', 'Flow:waiver_round']],
    ]);
    expect(report.processes[0]?.steps.filter(({ kind }) => kind === 'screen')).toHaveLength(2);
    expect(report.notStarted).toEqual([]);
    // One of which no step shows a screen is started by nobody.
    const unseen = await madeReport({
      ...WAIVER,
      [flow('Waiver_Round')]: rounds('stepBackground', ['Waiver_Handling']),
      [flow('Waiver_Handling')]: quiet({ recordCreates: lodges }, 'Lodge_It'),
    });
    expect([unseen.processes, unseen.notStarted?.map(nameOf)]).toEqual([[], ['waiver_handling', 'waiver_round']]);
  });
});
