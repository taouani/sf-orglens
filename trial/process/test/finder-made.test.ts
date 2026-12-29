/**
 * The finder from flows on projects made for a test: ways to build a process that neither project for development has.
 * Each project is the least that shows one of them.
 */
import { describe, expect, it } from 'vitest';
import type { ProcessReport } from '../src/report.ts';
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
  onStage,
  picklist,
  screenFlow,
  setTo,
  startingAt,
  step,
  stepsOf,
  to,
  valuesOf,
  valueOf,
  xml,
} from './made.ts';

const DISPUTE = objectFiles(
  'Dispute__c',
  { Dispute_Status__c: { ...picklist(['Lodged', 'Upheld', 'Settled']), trackHistory: true } },
  { enableHistory: true },
);

describe('flows that call flows', () => {
  /** A flow without screens that creates a waiver in the stage it is given, and submits nothing. */
  const lodges = flowOf('Lodges it', 'Lodge_It', {
    recordCreates: step('Lodge_It', null, {
      object: 'Waiver__c',
      inputAssignments: [setTo('Waiver_Stage__c', '@stage'), setTo('Waiver_Kind__c', 'Goodwill')],
    }),
    variables: given('stage'),
  });
  const asksFor = (label: string, stage: string): string =>
    screenFlow(label, 'Say_More', {
      screens: step('Say_More', 'Lodge_It'),
      subflows: step('Lodge_It', null, { flowName: 'Waiver_Opens', inputAssignments: input('stage', stage) }),
    });

  it('gives each start its own process, with what it hands to the flow that writes', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Opens')]: lodges,
      [flow('Ask_For_A_Waiver')]: asksFor('Ask for a waiver', 'Lodged'),
      [flow('Ask_By_Letter')]: asksFor('Ask by letter', 'Waived'),
    });
    expect(keysOf(report)).toEqual([
      'Flow:ask_by_letter>CustomObject:waiver__c',
      'Flow:ask_for_a_waiver>CustomObject:waiver__c',
    ]);
    expect(valuesOf(startingAt(report, 'Ask_By_Letter'))).toEqual(['Waived']);
    expect(valuesOf(startingAt(report, 'Ask_For_A_Waiver'))).toEqual(['Lodged']);
    expect(report.coverage?.activeFlows).toEqual({ listed: 3, of: 3 });
    expect(startingAt(report, 'Ask_By_Letter').links).toEqual([{ kind: 'flow-to-flow', tier: 'confirmed', count: 1 }]);
  });

  it('counts a screen flow that only another one calls to that one, and one of two that call each other', async () => {
    const calls = (label: string, called: string): string =>
      screenFlow(label, 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', 'Go_On', {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
        subflows: step('Go_On', null, { flowName: called }),
      });
    const called = await madeReport({
      ...WAIVER,
      [flow('Ask_For_A_Waiver')]: calls('Ask for a waiver', 'Ask_By_Letter'),
      [flow('Ask_By_Letter')]: asksFor('Ask by letter', 'Waived'),
    });
    expect(keysOf(called)).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    const round = await madeReport({
      ...WAIVER,
      [flow('Ask_For_A_Waiver')]: calls('Ask for a waiver', 'Ask_By_Letter'),
      [flow('Ask_By_Letter')]: calls('Ask by letter', 'Ask_For_A_Waiver'),
    });
    expect(keysOf(round)).toEqual(['Flow:ask_by_letter>CustomObject:waiver__c']);
  });

  it('takes a flow that is handed the record of its caller for one that works on that record', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Set_The_Stage')]: flowOf('Set the stage', 'Is_New', {
        decisions: decide('Is_New', [['waiver.Waiver_Stage__c', 'Lodged', 'Take_It_On']], 'End_It'),
        recordUpdates: [
          step('Take_It_On', null, {
            object: 'Waiver__c',
            filters: {
              field: 'Id',
              operator: 'EqualTo',
              value: valueOf('@waiver.Id'),
            },
            inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
          }),
          step('End_It', null, { inputReference: 'waiver', inputAssignments: setTo('Waiver_Stage__c', 'Upheld') }),
        ],
        variables: given('waiver', { dataType: 'SObject', objectType: 'Waiver__c' }),
      }),
      [flow('Waiver_Moves_On')]: flowOn(
        'Waiver__c',
        { connector: to('Set_It') },
        {
          subflows: step('Set_It', null, { flowName: 'Set_The_Stage', inputAssignments: input('waiver', '@$Record') }),
        },
      ),
    });
    // The first update sets the flow off again, which then comes to the second one.
    const process = startingAt(report, 'Waiver_Moves_On');
    expect(process.key).toBe('CustomField:waiver__c.waiver_stage__c');
    expect(valuesOf(process)).toEqual(['Upheld']);
  });
});

describe('the main record', () => {
  /** A screen flow with these elements after its first screen. */
  const writes = (parts: Parameters<typeof screenFlow>[2], next: string): string =>
    screenFlow('Ask for a waiver', 'Say_More', { screens: step('Say_More', next), ...parts });

  it('is the object of the records a flow found, went through and changed', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Round')]: writes(
        {
          recordLookups: step('Open_Waivers', 'Each_One', {
            object: 'Waiver__c',
            filters: onStage('Lodged'),
            getFirstRecordOnly: false,
            storeOutputAutomatically: true,
          }),
          loops: {
            name: 'Each_One',
            label: 'Each one',
            collectionReference: 'Open_Waivers',
            iterationOrder: 'Asc',
            nextValueConnector: to('Mark_It'),
            noMoreValuesConnector: to('Save_All'),
          },
          assignments: step('Mark_It', 'Each_One', {
            assignmentItems: [
              { assignToReference: 'Each_One.Waiver_Stage__c', operator: 'Assign', value: valueOf('Withdrawn') },
              { assignToReference: 'marked', operator: 'Add', value: valueOf('@Each_One') },
            ],
          }),
          recordUpdates: step('Save_All', null, { inputReference: 'marked' }),
          variables: given('marked', {
            dataType: 'SObject',
            objectType: 'Waiver__c',
            isCollection: true,
            isInput: false,
          }),
        },
        'Open_Waivers',
      ),
    });
    expect(startingAt(report, 'Waiver_Round').mainRecord).toBe('Waiver__c');
    expect(valuesOf(startingAt(report, 'Waiver_Round'))).toEqual(['Withdrawn']);
  });

  it('is the one of several new records that has a state, or that the others are details of', async () => {
    const line = objectFiles('Waiver_Line__c', {
      Waiver__c: { type: 'MasterDetail', referenceTo: 'Waiver__c', relationshipName: 'Lines' },
    });
    const creates = (objects: readonly string[]): string =>
      writes(
        {
          recordCreates: objects.map((object, index) =>
            step(`Create_${String(index)}`, objects[index + 1] === undefined ? null : `Create_${String(index + 1)}`, {
              object,
              inputAssignments: setTo('Name', 'A name'),
            }),
          ),
        },
        'Create_0',
      );
    const mainOf = async (files: Record<string, string>, objects: readonly string[]): Promise<string | undefined> => {
      // The name of the flow says nothing of a waiver, which would decide before all of this.
      const flows = { [flow('Lodge_Something')]: creates(objects).replace('Ask for a waiver', 'Lodge something') };
      const report = await madeReport({ ...files, ...flows });
      return report.processes[0]?.mainRecord;
    };
    const look = objectFiles('Waiver_Look__c', {});
    expect(await mainOf({ ...WAIVER, ...look, ...PATH }, ['Waiver__c', 'Waiver_Look__c'])).toBe('Waiver__c');
    expect(await mainOf({ ...WAIVER, ...line }, ['Waiver__c', 'Waiver_Line__c'])).toBe('Waiver__c');
    expect(await mainOf({ ...WAIVER, ...look }, ['Waiver__c', 'Waiver_Look__c'])).toBe('Waiver_Look__c');
  });

  it('is the record that is changed where what is created goes with it', async () => {
    const both = (object: string, more: Record<string, string> = {}): Promise<ProcessReport> =>
      madeReport({
        ...WAIVER,
        ...more,
        [flow('Waiver_Closes')]: writes(
          {
            recordCreates: step('Leave_A_Trace', 'Close_It', { object, inputAssignments: setTo('Subject', 'Closed') }),
            recordUpdates: step('Close_It', null, {
              object: 'Waiver__c',
              filters: filter('Name', 'A name'),
              inputAssignments: setTo('Waiver_Stage__c', 'Withdrawn'),
            }),
          },
          'Leave_A_Trace',
        ),
      });
    expect((await both('Task')).processes[0]?.mainRecord).toBe('Waiver__c');
    expect((await both('Waiver_Look__c', objectFiles('Waiver_Look__c', {}))).processes[0]?.mainRecord).toBe(
      'Waiver_Look__c',
    );
  });

  it('is a standard object that no file of the project holds', async () => {
    const report = await madeReport({
      [flow('Lodge_A_Dispute')]: writes(
        {
          recordCreates: step('Open_A_Case', null, {
            object: 'Case',
            inputAssignments: [setTo('Status', 'New'), setTo('Origin', 'Phone')],
          }),
        },
        'Open_A_Case',
      ),
      [flow('Dispute_Moves_On')]: flowOn(
        'Case',
        { filters: filter('Status', 'New'), connector: to('Take_It') },
        {
          recordUpdates: step('Take_It', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Status', 'Working'),
          }),
        },
      ),
    });
    const process = startingAt(report, 'Lodge_A_Dispute');
    expect(process.mainRecord).toBe('Case');
    expect(process.key).toBe('Flow:lodge_a_dispute>CustomObject:case');
    expect(valuesOf(process)).toEqual(['Working']);
  });

  it('is not known where a start writes no record, and the start is counted', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Tell_The_Requester')]: writes(
        {
          actionCalls: step('Send_It', null, {
            actionName: 'emailSimple',
            actionType: 'emailSimple',
            inputParameters: [input('emailSubject', 'Hello')],
          }),
        },
        'Send_It',
      ),
      [flow('Waiver_Notice')]: flowOn(
        'Waiver__c',
        { connector: to('Look_It_Up') },
        { recordLookups: step('Look_It_Up', null, { object: 'Waiver__c', filters: onStage('Lodged') }) },
      ),
    });
    expect(report.processes).toEqual([]);
    expect(report.withoutRecord?.map(nameOf)).toEqual(['tell_the_requester', 'waiver_notice']);
  });
});

describe('automation that no person starts', () => {
  const setsStage = (when: string, then: string): string =>
    flowOn(
      'Waiver__c',
      { filters: onStage(when), connector: to('Go_On') },
      {
        recordUpdates: step('Go_On', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Stage__c', then),
        }),
      },
    );

  it('is put together by object and state field, and stops where a chain comes back', async () => {
    const report = await madeReport({
      ...WAIVER,
      [flow('Waiver_Opens')]: setsStage('Lodged', 'Under_Assessment'),
      [flow('Waiver_Follows')]: setsStage('Under_Assessment', 'Lodged'),
      [flow('Waiver_Closes')]: setsStage('Upheld', 'Waived'),
    });
    expect(keysOf(report)).toEqual(['CustomField:waiver__c.waiver_stage__c']);
    const [process] = report.processes;
    expect(process?.name).toBe('Waiver__c: Waiver_Stage__c');
    // Of two that set each other off the first by its key is where the process starts, and the other a later step.
    expect(process?.starts.map(nameOf)).toEqual(['waiver_closes', 'waiver_follows']);
    expect(process && stepsOf(process)).toContain('update waiver_opens.go_on');
    // The two hand the record to each other for ever, so neither of their values is the last one.
    expect(process && valuesOf(process)).toEqual(['Waived']);
  });

  it('is listed apart, and is no process, where it neither writes nor asks for a state', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...DISPUTE,
      [flow('Waiver_Notice')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Tell_Them') },
        {
          actionCalls: step('Tell_Them', null, {
            actionName: 'Waiver_Arrived',
            actionType: 'customNotificationAction',
            inputParameters: [input('title', 'A waiver')],
          }),
        },
      ),
    });
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_notice']);
  });

  it('has its own object for its main record, whatever else it changes', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...DISPUTE,
      [flow('Dispute_Comes_In')]: flowOn(
        'Dispute__c',
        { filters: filter('Dispute_Status__c', 'Lodged'), connector: to('Hold_The_Waiver') },
        {
          recordUpdates: step('Hold_The_Waiver', null, {
            object: 'Waiver__c',
            filters: onStage('Lodged'),
            inputAssignments: setTo('Waiver_Stage__c', 'Withdrawn'),
          }),
        },
      ),
    });
    const process = startingAt(report, 'Dispute_Comes_In');
    expect(process.mainRecord).toBe('Dispute__c');
    expect(process.key).toBe('CustomField:dispute__c.dispute_status__c');
    expect(process.outcomes).toEqual([]);
  });

  it('is about what it writes where an event sets it off', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...objectFiles('Waiver_Arrives__e', { Asked_By__c: { type: 'Text', length: 80 } }, { eventType: 'HighVolume' }),
      [flow('Waiver_Comes_In')]: flowOn(
        'Waiver_Arrives__e',
        { triggerType: 'PlatformEvent', connector: to('Lodge_It') },
        {
          recordCreates: step('Lodge_It', null, {
            object: 'Waiver__c',
            inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
          }),
        },
      ),
    });
    expect(startingAt(report, 'Waiver_Comes_In').mainRecord).toBe('Waiver__c');
  });

  it('is a part of the process that a person starts where a chain brings it about, and stays on its own where not', async () => {
    const files = {
      ...WAIVER,
      [flow('Waiver_Moves_On')]: setsStage('Lodged', 'Upheld'),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
      }),
    };
    expect(keysOf(await madeReport(files))).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    // A flow that corrects the answer says nothing of the stage, so it does not bring the waiver to anything.
    const report = await madeReport({
      ...files,
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Correct_It'),
        recordUpdates: step('Correct_It', null, {
          object: 'Waiver__c',
          filters: filter('Name', 'A name'),
          inputAssignments: setTo('Step_Answer__c', 'For'),
        }),
      }),
    });
    expect(keysOf(report)).toEqual([
      'CustomField:waiver__c.waiver_stage__c',
      'Flow:ask_for_a_waiver>CustomObject:waiver__c',
    ]);
    const asked = startingAt(report, 'Ask_For_A_Waiver');
    expect(asked.outcomes).toEqual([]);
    expect(asked.steps.at(-1)).toMatchObject({ key: 'Flow:waiver_moves_on#element:go_on', tier: 'probable' });
  });

  it('goes no further than six links', async () => {
    const many = Array.from({ length: 9 }, (_, index) => `Stage_${String(index)}`);
    const report = await madeReport({
      ...objectFiles('Waiver__c', { Waiver_Stage__c: { ...picklist(many), trackHistory: true } }),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Stage_0'),
        }),
      }),
      ...Object.fromEntries(
        many
          .slice(1)
          .map((stage, index) => [flow(`Waiver_Follows_${String(index)}`), setsStage(`Stage_${String(index)}`, stage)]),
      ),
    });
    const process = startingAt(report, 'Ask_For_A_Waiver');
    expect(process.steps.filter(({ kind }) => kind === 'update')).toHaveLength(6);
  });
});

describe('an object with several state fields', () => {
  const twice = {
    ...WAIVER,
    ...PATH,
    ...objectFiles(
      'Waiver__c',
      {
        Waiver_Stage__c: { ...picklist(['Lodged', 'Upheld', 'Withdrawn']), trackHistory: true },
        Waiver_Phase__c: { ...picklist(['Looked_At', 'Looked_Into']), trackHistory: true },
        Waiver_Kind__c: picklist(['Goodwill', 'Hardship']),
      },
      { enableHistory: true },
    ),
  };
  const sets = (field: string, when: string, value: string): string =>
    flowOn(
      'Waiver__c',
      { filters: filter(field, when), connector: to('Go_On') },
      { recordUpdates: step('Go_On', null, { inputReference: '$Record', inputAssignments: setTo(field, value) }) },
    );

  it('has a process for each where no person starts them, and one with the outcomes of both where one does', async () => {
    const files = {
      ...twice,
      [flow('Waiver_Moves_On')]: sets('Waiver_Stage__c', 'Lodged', 'Upheld'),
      [flow('Waiver_Follows')]: sets('Waiver_Phase__c', 'Looked_At', 'Looked_Into'),
    };
    const alone = await madeReport(files);
    expect(alone.processes.map((one) => [one.key, valuesOf(one)])).toEqual([
      ['CustomField:waiver__c.waiver_phase__c', ['Looked_Into']],
      ['CustomField:waiver__c.waiver_stage__c', ['Upheld']],
    ]);
    const asked = await madeReport({
      ...files,
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', null, {
          object: 'Waiver__c',
          inputAssignments: [setTo('Waiver_Stage__c', 'Lodged'), setTo('Waiver_Phase__c', 'Looked_At')],
        }),
      }),
    });
    expect(asked.processes.map((one) => [one.key, one.outcomes.map(({ field, value }) => [field, value])])).toEqual([
      [
        'Flow:ask_for_a_waiver>CustomObject:waiver__c',
        [
          ['Waiver_Phase__c', 'Looked_Into'],
          ['Waiver_Stage__c', 'Upheld'],
        ],
      ],
    ]);
  });
});

it('gives no value for an outcome that the chain goes on from through another field', async () => {
  const sets = (when: Parameters<typeof flowOn>[1], field: string, value: string): string =>
    flowOn(
      'Waiver__c',
      { ...when, connector: to('Go_On') },
      { recordUpdates: step('Go_On', null, { inputReference: '$Record', inputAssignments: setTo(field, value) }) },
    );
  const report = await madeReport({
    ...WAIVER,
    ...PATH,
    [flow('Waiver_Look_Twice')]: screenFlow('Look twice', 'Say_More', {
      screens: step('Say_More', 'Take_It_On'),
      recordUpdates: step('Take_It_On', null, {
        object: 'Waiver__c',
        filters: { field: 'Id', operator: 'EqualTo', value: valueOf('@recordId') },
        inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
      }),
      variables: given('recordId'),
    }),
    [flow('Waiver_Follows')]: sets({ filters: onStage('Under_Assessment') }, 'Step_Answer__c', 'For'),
    [flow('Waiver_Closes')]: sets({ filters: filter('Step_Answer__c', 'For') }, 'Waiver_Stage__c', 'Upheld'),
  });
  const process = startingAt(report, 'Waiver_Look_Twice');
  expect(stepsOf(process)).toEqual([
    'screen waiver_look_twice.say_more',
    'update waiver_look_twice.take_it_on',
    'update waiver_follows.go_on',
    'update waiver_closes.go_on',
  ]);
  expect(valuesOf(process)).toEqual(['Upheld']);
});

it('gives each value that a flow chooses between, though its own change sets the flow off again', async () => {
  const chooses = (asked: string, value: string): string =>
    flowOn(
      'Waiver__c',
      { connector: to('Which_Kind') },
      {
        decisions: decide('Which_Kind', [[asked, value, 'Take_It']], 'End_It'),
        assignments: [
          step('Take_It', 'Set_It', {
            assignmentItems: { assignToReference: 'then', operator: 'Assign', value: valueOf('Upheld') },
          }),
          step('End_It', 'Set_It', {
            assignmentItems: { assignToReference: 'then', operator: 'Assign', value: valueOf('Waived') },
          }),
        ],
        recordUpdates: step('Set_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Stage__c', '@then'),
        }),
        variables: { name: 'then', dataType: 'String', isCollection: false, isInput: false, isOutput: false },
      },
    );
  const outcomes = async (asked: string, value: string): Promise<unknown> => {
    const report = await madeReport({ ...WAIVER, ...PATH, [flow('Waiver_Moves_On')]: chooses(asked, value) });
    return valuesOf(startingAt(report, 'Waiver_Moves_On'));
  };
  expect(await outcomes('$Record.Waiver_Kind__c', 'Goodwill')).toEqual(['Upheld', 'Waived']);
  // Where the choice is about the stage itself, one value leads to the other.
  expect(await outcomes('$Record.Waiver_Stage__c', 'Waived')).toEqual([]);
});

describe('approval processes', () => {
  const desk = (submit?: string): Record<string, string> => ({
    'approvalProcesses/Waiver__c.Waiver_Desk.approvalProcess-meta.xml': approval(
      'Waiver desk',
      ['Waiver__c.Waiver_Stage__c', 'Lodged'],
      { ...(submit === undefined ? {} : { submit }), approve: 'Uphold_It', reject: 'Turn_It_Down' },
    ),
    'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
      fieldUpdates: [
        fieldUpdate('Uphold_It', 'Waiver_Stage__c', 'Upheld'),
        fieldUpdate('Turn_It_Down', 'Waiver_Stage__c', 'Turned_Down'),
        fieldUpdate('Look_At_It', 'Waiver_Stage__c', 'Under_Assessment'),
      ],
    }),
  });
  const asks = (stage: string, submits: boolean): string =>
    screenFlow('Ask for a waiver', 'Say_More', {
      screens: step('Say_More', 'Lodge_It'),
      recordCreates: step('Lodge_It', submits ? 'Submit_It' : null, {
        object: 'Waiver__c',
        inputAssignments: setTo('Waiver_Stage__c', stage),
      }),
      ...(submits
        ? {
            actionCalls: step('Submit_It', null, {
              actionName: 'submit',
              actionType: 'submit',
              inputParameters: [input('objectId', '@Lodge_It'), input('processDefinitionNameOrId', 'Waiver_Desk')],
            }),
          }
        : {}),
    });

  it('start with the button where no chain reaches them', async () => {
    const report = await madeReport({ ...WAIVER, ...desk('Look_At_It') });
    const process = startingAt(report, 'Waiver__c.Waiver_Desk');
    expect(process.key).toBe('ApprovalProcess:waiver__c.waiver_desk>CustomObject:waiver__c');
    expect(process.name).toBe('Waiver desk');
    expect(process.starts.map(({ kind }) => kind)).toEqual(['button']);
    expect(valuesOf(process)).toEqual(['Turned_Down', 'Upheld']);
    expect(process.steps.find(({ kind }) => kind === 'approve')?.approvers).toEqual(['Waiver_Desk']);
  });

  it('are the later steps of a flow that submits the record', async () => {
    const report = await madeReport({ ...WAIVER, ...desk(), [flow('Ask_For_A_Waiver')]: asks('Lodged', true) });
    expect(keysOf(report)).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    const [process] = report.processes;
    expect(process && valuesOf(process)).toEqual(['Turned_Down', 'Upheld']);
    expect(process?.links).toContainEqual({ kind: 'flow-to-approval-process', tier: 'confirmed', count: 1 });
  });

  it('are reached where another flow submits the record by the id it is handed', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...desk(),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', 'Send_It', {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
        subflows: step('Send_It', null, { flowName: 'Waiver_Handling', inputAssignments: input('id', '@Lodge_It') }),
      }),
      [flow('Waiver_Handling')]: flowOf('Waiver handling', 'Submit_It', {
        actionCalls: step('Submit_It', null, {
          actionName: 'submit',
          actionType: 'submit',
          inputParameters: input('objectId', '@id'),
        }),
        variables: given('id'),
      }),
    });
    expect(keysOf(report)).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    const [process] = report.processes;
    expect(process && valuesOf(process)).toEqual(['Turned_Down', 'Upheld']);
    expect(process?.links?.map(({ kind }) => kind)).toEqual(['flow-to-approval-process', 'flow-to-flow']);
  });

  it('are a step left to a user where a flow leaves a record that can enter', async () => {
    const report = await madeReport({ ...WAIVER, ...desk(), [flow('Ask_For_A_Waiver')]: asks('Lodged', false) });
    expect(keysOf(report)).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    const [process] = report.processes;
    expect(process && valuesOf(process)).toEqual(['Turned_Down', 'Upheld']);
    expect(process?.tier).toBe('probable');
    expect(process?.outcomes.every(({ tier }) => tier === 'probable')).toBe(true);
    // One that leaves it in another stage has nothing to do with the process.
    const other = await madeReport({ ...WAIVER, ...desk(), [flow('Ask_For_A_Waiver')]: asks('Withdrawn', false) });
    expect(keysOf(other)).toEqual([
      'ApprovalProcess:waiver__c.waiver_desk>CustomObject:waiver__c',
      'Flow:ask_for_a_waiver>CustomObject:waiver__c',
    ]);
  });
});

describe('older automation and orchestrations', () => {
  it('follows a process of Process Builder into the one it calls, with the record it hands over', async () => {
    const builder = (name: string, value: string): Record<string, unknown> => ({ name, value: { stringValue: value } });
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Follows')]: xml('Flow', {
        label: 'Waiver follows',
        processType: 'InvocableProcess',
        processMetadataValues: builder('ObjectVariable', 'myVariable_current') as never,
        status: 'Active',
        startElementReference: 'myDecision',
        decisions: decide('myDecision', [['myVariable_current.Waiver_Kind__c', 'Goodwill', 'Uphold_It']], null),
        recordUpdates: step('Uphold_It', null, {
          object: 'Waiver__c',
          filters: { field: 'Id', operator: 'EqualTo', value: valueOf('@myVariable_current.Id') },
          inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
        }),
        variables: given('myVariable_current', { dataType: 'SObject', objectType: 'Waiver__c' }),
      }),
      [flow('Waiver_Opens')]: xml('Flow', {
        label: 'Waiver opens',
        processType: 'Workflow',
        processMetadataValues: [
          builder('ObjectType', 'Waiver__c'),
          builder('ObjectVariable', 'myVariable_current'),
          builder('TriggerType', 'onCreateOnly'),
        ] as never,
        status: 'Active',
        startElementReference: 'myRule_1_A1',
        actionCalls: step('myRule_1_A1', null, {
          actionName: 'Waiver_Follows',
          actionType: 'flow',
          inputParameters: input('myVariable_current', '@myVariable_current'),
        }),
        variables: given('myVariable_current', { dataType: 'SObject', objectType: 'Waiver__c' }),
      }),
    });
    expect(keysOf(report)).toEqual(['CustomField:waiver__c.waiver_stage__c']);
    const process = startingAt(report, 'Waiver_Opens');
    expect(valuesOf(process)).toEqual(['Upheld']);
    // The decision of the called process is about the record of the caller.
    expect(process.variants).toEqual([]);
  });

  it('counts the flows of an orchestration to it, screens too, with who works on each step', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      'queues/Waiver_Desk.queue-meta.xml': xml('Queue', { doesSendEmailToMembers: false, name: 'The waiver desk' }),
      [flow('Waiver_Look_Twice')]: screenFlow('Look twice', 'Say_More', {
        screens: step('Say_More', 'Close_It'),
        recordUpdates: step('Close_It', null, {
          object: 'Waiver__c',
          filters: { field: 'Id', operator: 'EqualTo', value: valueOf('@recordId') },
          inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
        }),
        variables: given('recordId'),
      }),
      [flow('Waiver_Team')]: xml('Flow', {
        label: 'Waiver team',
        processType: 'Orchestrator',
        status: 'Active',
        start: {
          connector: to('Look_At_It'),
          object: 'Waiver__c',
          recordTriggerType: 'Create',
          triggerType: 'RecordAfterSave',
        },
        orchestratedStages: {
          name: 'Look_At_It',
          label: 'Look at it',
          stageSteps: {
            name: 'Look_Twice',
            label: 'Look twice',
            actionName: 'Waiver_Look_Twice',
            actionType: 'stepInteractive',
            assignees: { assignee: { stringValue: 'Waiver_Desk' }, assigneeType: 'Queue' },
            inputParameters: input('recordId', '@$Record.Id'),
          },
        },
      }),
    });
    expect(keysOf(report)).toEqual(['CustomField:waiver__c.waiver_stage__c']);
    const process = startingAt(report, 'Waiver_Team');
    expect(valuesOf(process)).toEqual(['Upheld']);
    expect(process.steps.find(({ kind }) => kind === 'call')?.approvers).toEqual(['Waiver_Desk']);
    expect(stepsOf(process)).toEqual([
      'call waiver_team.look_at_it',
      'screen waiver_look_twice.say_more',
      'update waiver_look_twice.close_it',
    ]);
    expect(report.labels).toMatchObject({ 'Queue:waiver_desk': 'The waiver desk' });
  });

  it('takes workflow rules like flows, also what they do later', async () => {
    const report = await madeReport({
      ...WAIVER,
      'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
        fieldUpdates: fieldUpdate('Give_It_Up', 'Waiver_Stage__c', 'Withdrawn'),
        rules: {
          fullName: 'Waiver_Goes_Quiet',
          active: true,
          criteriaItems: { field: 'Waiver__c.Waiver_Stage__c', operation: 'equals', value: 'Lodged' },
          triggerType: 'onCreateOrTriggeringUpdate',
          workflowTimeTriggers: {
            actions: { name: 'Give_It_Up', type: 'FieldUpdate' },
            timeLength: 30,
            workflowTimeTriggerUnit: 'Days',
          },
        },
      }),
    });
    const process = startingAt(report, 'Waiver__c.Waiver_Goes_Quiet');
    expect(process.key).toBe('CustomField:waiver__c.waiver_stage__c');
    expect(valuesOf(process)).toEqual(['Withdrawn']);
  });
});

describe('scheduled flows', () => {
  const nightly = (stage: string | null): string =>
    xml('Flow', {
      label: 'Waiver sweep',
      processType: 'AutoLaunchedFlow',
      status: 'Active',
      start: {
        connector: to('Sweep_It'),
        object: 'Waiver__c',
        filters: onStage('Lodged'),
        schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
        triggerType: 'Scheduled',
      },
      ...(stage === null
        ? { recordDeletes: step('Sweep_It', null, { inputReference: '$Record' }) }
        : {
            recordUpdates: step('Sweep_It', null, {
              inputReference: '$Record',
              inputAssignments: setTo('Waiver_Stage__c', stage),
            }),
          }),
    });

  it('join the process whose state field they write', async () => {
    const files = {
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Sweep')]: nightly('Withdrawn'),
    };
    const alone = await madeReport(files);
    expect(alone.processes.map(({ key, starts }) => [key, starts.map(({ kind }) => kind)])).toEqual([
      ['CustomField:waiver__c.waiver_stage__c', ['schedule']],
    ]);
    const report = await madeReport({
      ...files,
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
      }),
    });
    expect(keysOf(report)).toEqual(['Flow:ask_for_a_waiver>CustomObject:waiver__c']);
    const [process] = report.processes;
    // The schedule goes on with what a person started: it is a later step of that process, after the others.
    expect(process?.starts.map(({ kind }) => kind)).toEqual(['screen-flow']);
    expect(process && stepsOf(process)).toEqual([
      'screen ask_for_a_waiver.say_more',
      'create ask_for_a_waiver.lodge_it',
      'update waiver_sweep.sweep_it',
    ]);
    expect(process?.name).toBe('Ask for a waiver');
    expect(process && valuesOf(process)).toEqual(['Withdrawn']);
  });

  it('are housekeeping where they write none', async () => {
    const report = await madeReport({ ...WAIVER, [flow('Waiver_Sweep')]: nightly(null) });
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_sweep']);
  });
});

describe('a chain that is too long to be read', () => {
  /** A flow that a new waiver sets off and that creates so many notes, one after another. */
  const notes = (count: number): string =>
    flowOn(
      'Waiver__c',
      { recordTriggerType: 'Create', connector: to('Note_1') },
      {
        recordCreates: Array.from({ length: count }, (_, index) =>
          step(`Note_${String(index + 1)}`, index + 1 === count ? null : `Note_${String(index + 2)}`, {
            object: 'Waiver_Note__c',
            inputAssignments: setTo('Step_Answer__c', 'noted'),
          }),
        ),
      },
    );
  it('lists the nearest hundred steps, counts the others, and still comes to every outcome', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...objectFiles('Waiver_Note__c', { Step_Answer__c: { type: 'Text', length: 80 } }),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Lodge_The_Waiver', {
        screens: step('Waiver_Details', null, {}),
        recordCreates: step('Lodge_The_Waiver', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
      }),
      [flow('Waiver_Has_Arrived')]: notes(60),
      [flow('Waiver_Moves_On')]: notes(60),
      [flow('Waiver_Round')]: flowOn(
        'Waiver__c',
        { filters: onStage('Lodged'), connector: to('Uphold_It') },
        {
          recordUpdates: step('Uphold_It', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
          }),
        },
      ),
    });
    const asked = startingAt(report, 'Ask_For_A_Waiver');
    // The start and the first flow behind it. From the first that does not fit on, everything is counted.
    expect(new Set(stepsOf(asked).map((one) => one.replace(/_\d+$/, '')))).toEqual(
      new Set(['create ask_for_a_waiver.lodge_the_waiver', 'create waiver_has_arrived.note']),
    );
    expect([asked.steps.length, asked.stepsLeftOut]).toEqual([61, 61]);
    expect(valuesOf(asked)).toEqual(['Upheld']);
    expect(report.coverage?.activeFlows).toEqual({ listed: 4, of: 4 });
  }, 120_000);
});

describe('a text of white space alone', () => {
  it('empties the field it is written to', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Waiver_Opens')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Go_On') },
        {
          formulas: { name: 'Nothing_Yet', dataType: 'String', expression: '" "' },
          recordUpdates: step('Go_On', null, {
            inputReference: '$Record',
            inputAssignments: [setTo('Waiver_Stage__c', 'Upheld'), setTo('Step_Answer__c', '@Nothing_Yet')],
          }),
        },
      ),
    });
    expect(startingAt(report, 'Waiver_Opens').steps.map(({ writes }) => writes)).toEqual([
      [
        { field: 'Waiver__c.Waiver_Stage__c', value: 'Upheld' },
        { field: 'Waiver__c.Step_Answer__c', value: '' },
      ],
    ]);
  });

  it('is no label of a flow, also where the space is one that XML does not take for white space', async () => {
    const parts = {
      recordCreates: step('Lodge_It', null, {
        object: 'Waiver__c',
        inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
      }),
      screens: step('Say_More', 'Lodge_It'),
    };
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      [flow('Ask_For_A_Waiver')]: screenFlow('\u00a0', 'Say_More', parts),
    });
    expect(startingAt(report, 'Ask_For_A_Waiver').name).toBe('ask_for_a_waiver');
  });
});
