/**
 * Where processes start and which record each is about, in the forms in which projects of Salesforce hold them, each on
 * the least project that shows it. The first measured run said which kinds of start were missed or listed as
 * housekeeping. These forms were made for it.
 */
import { describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import type { ProcessReport } from '../src/report.ts';
import {
  PATH,
  WAIVER,
  approval,
  decide,
  filter,
  flow,
  flowOn,
  input,
  keysOf,
  madeProject,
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
  xml,
  type Made,
} from './made.ts';

type Parts = Readonly<Record<string, Made>>;

const SITE = objectFiles('Waiver_Site__c', { Next_Look__c: { type: 'Date' } });
const VISIT = objectFiles('Waiver_Visit__c', {
  Waiver_Site__c: { type: 'Lookup', referenceTo: 'Waiver_Site__c', relationshipName: 'Visits' },
});
const LOG = objectFiles('Waiver_Log__c', { Log_Text__c: { type: 'Text', length: 80 } });

const apexReport = async (files: Readonly<Record<string, string>>): Promise<ProcessReport> => {
  const { facts, close } = await madeProject(files, [], { apex: true });
  try {
    return findFromFlows(facts);
  } finally {
    close();
  }
};
const meta = (type: string, more: Parts = {}): string => xml(type, { apiVersion: '64.0', ...more });
const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: code,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass', { status: 'Active' }),
});

describe('a schedule that writes no state field', () => {
  /** A flow that goes through the sites every night. */
  const nightly = (first: string, parts: Parts, object: string | null = 'Waiver_Site__c'): string =>
    xml('Flow', {
      label: 'Every night',
      processType: 'AutoLaunchedFlow',
      status: 'Active',
      start: {
        ...(object === null ? {} : { object }),
        schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
        triggerType: 'Scheduled',
        connector: to(first),
      },
      ...parts,
    });
  const startsOf = ({ processes }: ProcessReport): [string, string, string[]][] =>
    processes.map(({ key, mainRecord, starts }) => [key, mainRecord, starts.map(({ kind }) => kind)]);

  it('is a process where it creates records that people work on, about those records', async () => {
    const report = await madeReport({
      ...SITE,
      ...VISIT,
      [flow('Waiver_Rounds')]: nightly('Plan_It', {
        recordCreates: step('Plan_It', null, {
          object: 'Waiver_Visit__c',
          inputAssignments: setTo('Waiver_Site__c', '@$Record.Id'),
        }),
      }),
    });
    expect(startsOf(report)).toEqual([
      ['Flow:waiver_rounds>CustomObject:waiver_visit__c', 'Waiver_Visit__c', ['schedule']],
    ]);
    expect(report.housekeeping).toEqual([]);
  });

  it('is about the record it goes through where it only leaves a task', async () => {
    const report = await madeReport({
      ...SITE,
      [flow('Waiver_Reminder')]: nightly('Remind', {
        recordCreates: step('Remind', null, {
          object: 'Task',
          inputAssignments: [setTo('Subject', 'Look at it'), setTo('WhatId', '@$Record.Id')],
        }),
      }),
    });
    expect(startsOf(report)).toEqual([
      ['Flow:waiver_reminder>CustomObject:waiver_site__c', 'Waiver_Site__c', ['schedule']],
    ]);
  });

  it('is no process for a picklist that nothing else shows to be a state, and one of its state otherwise', async () => {
    const files = (more: Parts): Record<string, string> => ({
      ...objectFiles('Waiver__c', { Waiver_Stage__c: { ...picklist(['Lodged', 'Withdrawn']), ...more } }),
      [flow('Waiver_Sweep')]: nightly(
        'Sweep_It',
        {
          recordUpdates: step('Sweep_It', null, {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: onStage('Lodged'),
            inputAssignments: setTo('Waiver_Stage__c', 'Withdrawn'),
          }),
        },
        null,
      ),
    });
    const plain = await madeReport(files({}));
    expect(plain.processes).toEqual([]);
    expect(plain.housekeeping.map(nameOf)).toEqual(['waiver_sweep']);
    // It takes the stage from one value to another, and the history is a second sign.
    const tracked = await madeReport(files({ trackHistory: true }));
    expect(startsOf(tracked)).toEqual([['CustomField:waiver__c.waiver_stage__c', 'Waiver__c', ['schedule']]]);
  });

  it('stays housekeeping where it only keeps a log, corrects a field or deletes', async () => {
    const report = await madeReport({
      ...SITE,
      ...LOG,
      [flow('Waiver_Tally')]: nightly('Log_It', {
        recordCreates: step('Log_It', null, {
          object: 'Waiver_Log__c',
          inputAssignments: setTo('Log_Text__c', 'counted'),
        }),
      }),
      [flow('Waiver_Rounds')]: nightly('Correct_It', {
        recordUpdates: step('Correct_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Name', 'A name'),
        }),
      }),
      [flow('Waiver_Sweep')]: nightly('Sweep_It', {
        recordDeletes: step('Sweep_It', null, { inputReference: '$Record' }),
      }),
    });
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_rounds', 'waiver_sweep', 'waiver_tally']);
  });

  it('is a process of a class as well, about the one object it reads where it only leaves tasks', async () => {
    const job = (name: string, body: string): Record<string, string> =>
      cls(
        name,
        `public class ${name} implements Schedulable {
    public void execute(SchedulableContext context) {
${body}
    }
}
`,
      );
    const report = await apexReport({
      ...SITE,
      ...VISIT,
      ...LOG,
      ...job(
        'WaiverRounds',
        `        List<Waiver_Visit__c> visits = new List<Waiver_Visit__c>();
        for (Waiver_Site__c one : [SELECT Id FROM Waiver_Site__c]) {
            visits.add(new Waiver_Visit__c(Waiver_Site__c = one.Id));
        }
        insert visits;`,
      ),
      ...job(
        'WaiverReminder',
        `        List<Task> tasks = new List<Task>();
        for (Waiver_Site__c one : [SELECT Id, Next_Look__c FROM Waiver_Site__c]) {
            tasks.add(new Task(Subject = 'Look at it', WhatId = one.Id));
        }
        insert tasks;`,
      ),
      ...job('WaiverTally', `        insert new Waiver_Log__c(Log_Text__c = 'counted');`),
    });
    expect(startsOf(report)).toEqual([
      ['ApexClass:waiverreminder>CustomObject:waiver_site__c', 'Waiver_Site__c', ['schedule']],
      ['ApexClass:waiverrounds>CustomObject:waiver_visit__c', 'Waiver_Visit__c', ['schedule']],
    ]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waivertally']);
  });
});

describe('what a record without a state sets off', () => {
  const onSite = (first: string, parts: Parts): string =>
    flowOn('Waiver_Site__c', { recordTriggerType: 'Create', connector: to(first) }, parts);

  it('is a process where it leaves work to somebody: a record to work on, or a new owner', async () => {
    const creates = await madeReport({
      ...SITE,
      ...VISIT,
      [flow('Waiver_Follow_Up')]: onSite('Plan_It', {
        recordCreates: step('Plan_It', null, {
          object: 'Waiver_Visit__c',
          inputAssignments: setTo('Waiver_Site__c', '@$Record.Id'),
        }),
      }),
    });
    const hands = await madeReport({
      ...SITE,
      [flow('Waiver_Handover')]: onSite('Hand_It_On', {
        recordUpdates: step('Hand_It_On', null, {
          inputReference: '$Record',
          inputAssignments: setTo('OwnerId', '@Next_Owner'),
        }),
        variables: { name: 'Next_Owner', dataType: 'String', isCollection: false, isInput: false, isOutput: false },
      }),
    });
    for (const report of [creates, hands]) {
      expect(report.processes.map(({ key, mainRecord }) => [key, mainRecord])).toEqual([
        ['CustomObject:waiver_site__c', 'Waiver_Site__c'],
      ]);
      expect(report.housekeeping).toEqual([]);
    }
  });

  it('only tidies where it makes the parts of its own record', async () => {
    const report = await madeReport({
      ...SITE,
      ...objectFiles('Waiver_Visit__c', {
        Waiver_Site__c: { type: 'MasterDetail', referenceTo: 'Waiver_Site__c', relationshipName: 'Visits' },
      }),
      [flow('Waiver_Follow_Up')]: onSite('Plan_It', {
        recordCreates: step('Plan_It', null, {
          object: 'Waiver_Visit__c',
          inputAssignments: setTo('Waiver_Site__c', '@$Record.Id'),
        }),
      }),
    });
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_follow_up']);
  });

  it('only tidies where it keeps a log', async () => {
    const report = await madeReport({
      ...SITE,
      ...LOG,
      [flow('Waiver_Tally')]: onSite('Log_It', {
        recordCreates: step('Log_It', null, {
          object: 'Waiver_Log__c',
          inputAssignments: setTo('Log_Text__c', 'counted'),
        }),
      }),
    });
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_tally']);
  });

  it('belongs to the process of the state that it moves in another record', async () => {
    const report = await madeReport({
      ...WAIVER,
      ...PATH,
      ...objectFiles('Waiver_Visit__c', {
        Waiver__c: { type: 'Lookup', referenceTo: 'Waiver__c', relationshipName: 'Visits' },
      }),
      [flow('Waiver_Follow_Up')]: flowOn(
        'Waiver_Visit__c',
        { recordTriggerType: 'Create', connector: to('Uphold_It') },
        {
          recordUpdates: step('Uphold_It', null, {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: '$Record.Waiver__c' } },
            inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
          }),
        },
      ),
    });
    expect(report.processes.map(({ key, mainRecord }) => [key, mainRecord])).toEqual([
      ['CustomField:waiver__c.waiver_stage__c', 'Waiver__c'],
    ]);
  });
});

describe('a picklist that automation takes from one value to another', () => {
  /** One value is written, and there is no path. The flow asks for the value before it. */
  const files = (more: Parts): Record<string, string> => ({
    ...objectFiles('Waiver__c', { Waiver_Stage__c: { ...picklist(['Lodged', 'Upheld']), ...more } }),
    [flow('Waiver_Moves_On')]: flowOn(
      'Waiver__c',
      { filterLogic: 'and', filters: onStage('Lodged'), connector: to('Uphold_It') },
      {
        recordUpdates: step('Uphold_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
        }),
      },
    ),
  });
  /** A rule for everybody who enters a waiver, which asks for the stage as well. */
  const RULE = {
    'objects/Waiver__c/validationRules/Keep_A_Copy.validationRule-meta.xml': xml('ValidationRule', {
      fullName: 'Keep_A_Copy',
      active: true,
      errorConditionFormula: 'ISPICKVAL(Waiver_Stage__c, "Upheld")',
      errorMessage: 'No.',
    }),
  };

  it('is a state where one more sign says so: its history, or something else that asks for it', async () => {
    for (const made of [files({ trackHistory: true }), { ...files({}), ...RULE }])
      expect(keysOf(await madeReport(made))).toEqual(['CustomField:waiver__c.waiver_stage__c']);
  });

  it('is only corrected where nothing but the same automation asks for it', async () => {
    const report = await madeReport(files({}));
    expect(report.processes).toEqual([]);
    expect(report.housekeeping.map(nameOf)).toEqual(['waiver_moves_on']);
  });
});

describe('a screen flow about several records', () => {
  const chooses = (names: readonly string[]): Parts => ({
    choices: names.map((one) => ({
      name: `${one}_Choice`,
      choiceText: one,
      dataType: 'String',
      value: { stringValue: one },
    })),
    screens: step('What_To_Lodge', 'Which_Way', {
      fields: {
        name: 'Work_Asked',
        choiceReferences: names.map((one) => `${one}_Choice`),
        dataType: 'String',
        fieldText: 'What do you want to do?',
        fieldType: 'RadioButtons',
        isRequired: true,
      },
    }),
  });
  const creates = (name: string, object: string): Parts =>
    step(name, null, { object, inputAssignments: setTo('Name', 'A name') });

  it('is one process for each record that a user can choose to work on', async () => {
    const report = await madeReport({
      ...SITE,
      ...VISIT,
      ...WAIVER,
      [flow('Lodge_Something')]: screenFlow('Lodge something', 'What_To_Lodge', {
        ...chooses(['Waiver', 'Visit', 'Site']),
        decisions: decide(
          'Which_Way',
          [
            ['Work_Asked', 'Waiver', 'Create_A_Waiver'],
            ['Work_Asked', 'Visit', 'Create_A_Visit'],
          ],
          'Create_A_Site',
        ),
        recordCreates: [
          creates('Create_A_Waiver', 'Waiver__c'),
          creates('Create_A_Visit', 'Waiver_Visit__c'),
          creates('Create_A_Site', 'Waiver_Site__c'),
        ],
      }),
    });
    expect(report.processes.map((one) => [one.key, one.mainRecord, stepsOf(one)])).toEqual([
      [
        'Flow:lodge_something>CustomObject:waiver__c',
        'Waiver__c',
        ['screen lodge_something.what_to_lodge', 'create lodge_something.create_a_waiver'],
      ],
      [
        'Flow:lodge_something>CustomObject:waiver_site__c',
        'Waiver_Site__c',
        ['screen lodge_something.what_to_lodge', 'create lodge_something.create_a_site'],
      ],
      [
        'Flow:lodge_something>CustomObject:waiver_visit__c',
        'Waiver_Visit__c',
        ['screen lodge_something.what_to_lodge', 'create lodge_something.create_a_visit'],
      ],
    ]);
  });

  it('stays one process where every way works on a record that all of them share', async () => {
    const report = await madeReport({
      ...SITE,
      ...VISIT,
      ...WAIVER,
      [flow('Lodge_Something')]: screenFlow('Lodge something', 'Create_It', {
        ...chooses(['Visit', 'Site']),
        decisions: decide('Which_Way', [['Work_Asked', 'Visit', 'Create_A_Visit']], 'Create_A_Site'),
        recordCreates: [
          step('Create_It', 'What_To_Lodge', { object: 'Waiver__c', inputAssignments: setTo('Name', 'A name') }),
          creates('Create_A_Visit', 'Waiver_Visit__c'),
          creates('Create_A_Site', 'Waiver_Site__c'),
        ],
      }),
    });
    expect(report.processes).toHaveLength(1);
  });

  it('is about the record that its name says, where it creates several that nothing else tells apart', async () => {
    const files = (label: string): Record<string, string> => ({
      ...SITE,
      ...objectFiles('Waiver_Errand__c', {}),
      [flow('Lodge_Something')]: screenFlow(label, 'Say_More', {
        screens: step('Say_More', 'Create_One'),
        recordCreates: [
          step('Create_One', 'Create_Two', { object: 'Waiver_Errand__c', inputAssignments: setTo('Name', 'A name') }),
          creates('Create_Two', 'Waiver_Site__c'),
        ],
      }),
    });
    // The last one that is created counts otherwise, as before.
    const plain = await madeReport(files('Lodge something'));
    expect(plain.processes.map(({ mainRecord }) => mainRecord)).toEqual(['Waiver_Site__c']);
    const named = await madeReport(files('Lodge waiver errands'));
    expect(named.processes.map(({ mainRecord }) => mainRecord)).toEqual(['Waiver_Errand__c']);
  });
});

describe('a screen flow that another one calls', () => {
  /** A flow in which a user plans a visit, and one that lodges a waiver and goes on with it. */
  const PLAN = screenFlow('Plan a visit', 'Visit_Details', {
    screens: step('Visit_Details', 'Plan_It'),
    recordCreates: step('Plan_It', null, { object: 'Waiver_Visit__c', inputAssignments: setTo('Name', 'A name') }),
  });
  const lodges = (label: string): string =>
    screenFlow(label, 'Say_More', {
      screens: step('Say_More', 'Create_It'),
      recordCreates: step('Create_It', 'Go_On', { object: 'Waiver__c', inputAssignments: setTo('Name', 'A name') }),
      subflows: step('Go_On', null, { flowName: 'Plan_A_Visit' }),
    });
  const FLOWS = { ...SITE, ...VISIT, ...WAIVER, [flow('Plan_A_Visit')]: PLAN };

  it('is a process of its own where it is about a record of its own, and starts where the user comes from too', async () => {
    const report = await madeReport({ ...FLOWS, [flow('Lodge_The_Waiver')]: lodges('Lodge the waiver') });
    expect(report.processes.map((one) => [one.key, one.starts.map(nameOf), stepsOf(one)])).toEqual([
      [
        'Flow:lodge_the_waiver>CustomObject:waiver__c',
        ['lodge_the_waiver'],
        [
          'screen lodge_the_waiver.say_more',
          'create lodge_the_waiver.create_it',
          'call lodge_the_waiver.go_on',
          'screen plan_a_visit.visit_details',
          'create plan_a_visit.plan_it',
        ],
      ],
      [
        'Flow:plan_a_visit>CustomObject:waiver_visit__c',
        ['plan_a_visit', 'lodge_the_waiver'],
        ['screen plan_a_visit.visit_details', 'create plan_a_visit.plan_it'],
      ],
    ]);
  });

  it('is a part of its callers where several call it, or where it works on a part of their record', async () => {
    const several = await madeReport({
      ...FLOWS,
      [flow('Lodge_The_Waiver')]: lodges('Lodge the waiver'),
      [flow('Ask_For_A_Waiver')]: lodges('Ask for a waiver'),
    });
    expect(keysOf(several)).toEqual([
      'Flow:ask_for_a_waiver>CustomObject:waiver__c',
      'Flow:lodge_the_waiver>CustomObject:waiver__c',
    ]);
    const part = await madeReport({
      ...FLOWS,
      ...objectFiles('Waiver_Visit__c', {
        Waiver__c: { type: 'MasterDetail', referenceTo: 'Waiver__c', relationshipName: 'Visits' },
      }),
      [flow('Lodge_The_Waiver')]: lodges('Lodge the waiver'),
    });
    expect(keysOf(part)).toEqual(['Flow:lodge_the_waiver>CustomObject:waiver__c']);
  });
});

it('an approval process of another record than the start is about is a process of its own', async () => {
  const report = await madeReport({
    ...objectFiles('Dispute__c', {}),
    ...objectFiles('Waiver_Look__c', {}),
    'approvalProcesses/Waiver_Look__c.Waiver_Desk.approvalProcess-meta.xml': approval('Waiver desk', null, {}),
    [flow('Lodge_A_Dispute')]: screenFlow('Lodge a dispute', 'Say_More', {
      screens: step('Say_More', 'Create_It'),
      recordCreates: [
        step('Create_It', 'Create_The_Look', { object: 'Dispute__c', inputAssignments: setTo('Name', 'A name') }),
        step('Create_The_Look', 'Submit_It', {
          object: 'Waiver_Look__c',
          inputAssignments: setTo('Name', 'A name'),
          assignRecordIdToReference: 'Look_Id',
        }),
      ],
      actionCalls: step('Submit_It', null, {
        actionName: 'submit',
        actionType: 'submit',
        inputParameters: input('objectId', '@Look_Id'),
      }),
      variables: { name: 'Look_Id', dataType: 'String', isCollection: false, isInput: false, isOutput: false },
    }),
  });
  expect(report.processes.map(({ mainRecord, starts, tier }) => [mainRecord, starts.map(nameOf), tier])).toEqual([
    ['Waiver_Look__c', ['waiver_look__c.waiver_desk'], 'probable'],
    ['Dispute__c', ['lodge_a_dispute'], 'confirmed'],
  ]);
});

it('automation with a state of its own is a process beside the start of a person about another record', async () => {
  const report = await madeReport({
    ...WAIVER,
    ...PATH,
    // Both records have a state, so the name of the flow says which of them it is about.
    ...objectFiles('Dispute__c', { Dispute_Status__c: picklist(['Lodged', 'Settled']) }),
    'pathAssistants/Dispute_Path.pathAssistant-meta.xml': xml('PathAssistant', {
      active: true,
      entityName: 'Dispute__c',
      fieldName: 'Dispute_Status__c',
      masterLabel: 'Dispute path',
      recordTypeName: '__MASTER__',
    }),
    [flow('Lodge_A_Dispute')]: screenFlow('Lodge a dispute', 'Say_More', {
      screens: step('Say_More', 'Create_It'),
      recordCreates: [
        step('Create_It', 'Create_The_Waiver', { object: 'Dispute__c', inputAssignments: setTo('Name', 'A name') }),
        step('Create_The_Waiver', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
      ],
    }),
    [flow('Waiver_Moves_On')]: flowOn(
      'Waiver__c',
      { filterLogic: 'and', filters: onStage('Lodged'), connector: to('Uphold_It') },
      {
        recordUpdates: step('Uphold_It', null, {
          inputReference: '$Record',
          inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
        }),
      },
    ),
  });
  expect(report.processes.map(({ key, mainRecord }) => [key, mainRecord])).toEqual([
    ['CustomField:waiver__c.waiver_stage__c', 'Waiver__c'],
    ['Flow:lodge_a_dispute>CustomObject:dispute__c', 'Dispute__c'],
  ]);
});

it('a page is a start with the methods of Apex that its script calls', async () => {
  const report = await apexReport({
    ...WAIVER,
    ...PATH,
    ...cls(
      'WaiverPageController',
      `public with sharing class WaiverPageController {
    @RemoteAction
    public static void lodge(String kind) {
        insert new Waiver__c(Waiver_Stage__c = 'Lodged');
    }
    @RemoteAction
    public static void withdraw(Id id) {
        update new Waiver__c(Id = id, Waiver_Stage__c = 'Withdrawn');
    }
    @RemoteAction
    public static void waive(Id id) {
        update new Waiver__c(Id = id, Waiver_Stage__c = 'Waived');
    }
}
`,
    ),
    'pages/WaiverBoardPage.page': `<apex:page controller="WaiverPageController">
    <script>
        Visualforce.remoting.Manager.invokeAction('{!$RemoteAction.WaiverPageController.lodge}', 'Goodwill', done);
        WaiverPageController.withdraw(id, function (result, event) {});
        // WaiverPageController.waive(id, done);
    </script>
</apex:page>
`,
    'pages/WaiverBoardPage.page-meta.xml': meta('ApexPage', { label: 'Waiver board' }),
  });
  const board = startingAt(report, 'WaiverBoardPage');
  expect(board.mainRecord).toBe('Waiver__c');
  expect(stepsOf(board)).toEqual([
    'create waiverpagecontroller#method:lodge(string)',
    'update waiverpagecontroller#method:withdraw(id)',
  ]);
});

describe('a component that writes with no Apex', () => {
  const lwc = (name: string, js: string, html = '<template></template>'): Record<string, string> => ({
    [`lwc/${name}/${name}.js`]: js,
    [`lwc/${name}/${name}.html`]: html,
    [`lwc/${name}/${name}.js-meta.xml`]: meta('LightningComponentBundle', { isExposed: 'true' }),
  });

  it('is a start about the object its form or its script names', async () => {
    const report = await apexReport({
      ...WAIVER,
      ...PATH,
      ...SITE,
      ...lwc(
        'waiverForm',
        'export default class WaiverForm {}\n',
        '<template><lightning-record-edit-form object-api-name="Waiver__c"></lightning-record-edit-form></template>',
      ),
      ...lwc(
        'waiverChange',
        'export default class WaiverChange {}\n',
        '<template><lightning-record-form object-api-name="Waiver__c" record-id={recordId}></lightning-record-form></template>',
      ),
      ...lwc(
        'siteLook',
        `import { updateRecord } from 'lightning/uiRecordApi';
import NEXT_LOOK from '@salesforce/schema/Waiver_Site__c.Next_Look__c';
import WAIVER_ID_FIELD from '@salesforce/schema/Waiver_Site__c.Id';
`,
      ),
      // Two objects are named, so nothing says which of them it writes.
      ...lwc(
        'waiverPair',
        `import { createRecord } from 'lightning/uiRecordApi';
import WAIVER from '@salesforce/schema/Waiver__c';
import SITE from '@salesforce/schema/Waiver_Site__c';
`,
      ),
      [flow('Waiver_Has_Arrived')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', filters: filter('Waiver_Stage__c', 'Lodged'), connector: to('Take_It') },
        {
          recordUpdates: step('Take_It', null, {
            inputReference: '$Record',
            inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
          }),
        },
      ),
    });
    expect(startingAt(report, 'waiverForm').mainRecord).toBe('Waiver__c');
    // A form without a record makes a new one, which sets off what waits for a new waiver.
    expect(stepsOf(startingAt(report, 'waiverForm'))).toEqual([
      'create waiverform',
      'update waiver_has_arrived.take_it',
    ]);
    expect(stepsOf(startingAt(report, 'waiverChange'))).toEqual(['update waiverchange']);
    expect(startingAt(report, 'siteLook').mainRecord).toBe('Waiver_Site__c');
    expect(stepsOf(startingAt(report, 'siteLook'))).toEqual(['update sitelook']);
    expect(report.withoutRecord?.map(nameOf)).toEqual(['waiverpair']);
  });
});
