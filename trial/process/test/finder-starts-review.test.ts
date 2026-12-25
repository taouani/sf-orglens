/**
 * What the review of the rules after the first measured run found about starts and main records, each on a project made
 * for it: where a screen flow is several starts, which record the name of a start speaks of, what is a log, which
 * automation only keeps fields in step, and which components write.
 */
import { describe, expect, it, vi } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { findFromLifecycles } from '../src/lifecycles/lifecycles.ts';
import type { ProcessReport } from '../src/report.ts';
import {
  PATH,
  WAIVER,
  approval,
  decide,
  filter,
  flow,
  flowOn,
  given,
  keysOf,
  madeProject,
  madeReport,
  nameOf,
  objectFiles,
  picklist,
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
type FilesMade = Readonly<Record<string, string>>;

const SITE = objectFiles('Waiver_Site__c', { Next_Look__c: { type: 'Date' } });
const lookupTo = (object: string): Parts => ({ type: 'Lookup', referenceTo: object, relationshipName: 'Held_By' });
const VISIT = objectFiles('Waiver_Visit__c', { Waiver_Site__c: lookupTo('Waiver_Site__c') });
const ERRAND = objectFiles('Waiver_Errand__c', {});
const pathOf = (object: string, field: string): FilesMade => ({
  [`pathAssistants/${object.replace('__c', '')}_Path.pathAssistant-meta.xml`]: xml('PathAssistant', {
    active: true,
    entityName: object,
    fieldName: field,
    masterLabel: 'A path',
    recordTypeName: '__MASTER__',
  }),
});

const apexReport = async (files: FilesMade): Promise<ProcessReport> => {
  const { facts, close } = await madeProject(files, [], { apex: true });
  try {
    return findFromFlows(facts);
  } finally {
    close();
  }
};
const meta = (type: string, more: Parts = {}): string => xml(type, { apiVersion: '64.0', ...more });
const cls = (name: string, code: string): FilesMade => ({
  [`classes/${name}.cls`]: code,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass', { status: 'Active' }),
});
const trigger = (name: string, code: string): FilesMade => ({
  [`triggers/${name}.trigger`]: code,
  [`triggers/${name}.trigger-meta.xml`]: meta('ApexTrigger', { status: 'Active' }),
});
const lwc = (name: string, js: string, html = '<template></template>'): FilesMade => ({
  [`lwc/${name}/${name}.js`]: js,
  [`lwc/${name}/${name}.html`]: html,
  [`lwc/${name}/${name}.js-meta.xml`]: meta('LightningComponentBundle', { isExposed: 'true' }),
});

const nightly = (object: string, first: string, parts: Parts): string =>
  xml('Flow', {
    label: 'Every night',
    processType: 'AutoLaunchedFlow',
    status: 'Active',
    start: {
      object,
      schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
      triggerType: 'Scheduled',
      connector: to(first),
    },
    ...parts,
  });
/** An update of the record that set the flow off, or that a schedule goes through. */
const updates = (name: string, next: string | null, ...sets: readonly Parts[]): Parts =>
  step(name, next, { inputReference: '$Record', inputAssignments: sets });
/** An update of the record whose id the flow is handed. */
const updatesGiven = (name: string, next: string | null, object: string, ...sets: readonly Parts[]): Parts =>
  step(name, next, {
    object,
    filterLogic: 'and',
    filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
    inputAssignments: sets,
  });
const creates = (name: string, next: string | null, object: string, ...sets: readonly Parts[]): Parts =>
  step(name, next, { object, inputAssignments: sets.length === 0 ? setTo('Name', 'A name') : sets });

const mainsOf = ({ processes }: ProcessReport): string[] => processes.map(({ mainRecord }) => mainRecord);
/** What is listed, and what is listed apart. */
const listed = (report: ProcessReport): { processes: string[]; apart: string[] } => ({
  processes: keysOf(report),
  apart: report.housekeeping.map(nameOf),
});

describe('a screen flow whose ways write records of different objects', () => {
  const FILES = { ...SITE, ...VISIT, ...ERRAND, ...WAIVER, ...PATH };
  const asksFor = (fields: Parts, choices: readonly string[] = []): Parts => ({
    choices: choices.map((one) => ({
      name: `${one}_Choice`,
      choiceText: one,
      dataType: 'String',
      value: { stringValue: one },
    })),
    screens: step('Say_More', 'Which_Way', {
      fields: { name: 'Work_Asked', fieldText: 'What is it?', isRequired: true, ...fields },
    }),
  });
  const chooses = (...names: readonly string[]): Parts =>
    asksFor(
      { choiceReferences: names.map((one) => `${one}_Choice`), dataType: 'String', fieldType: 'RadioButtons' },
      names,
    );
  /** One rule for the answer on the screen, whatever it asks. */
  const when = (operator: string, rightValue: Parts): Parts => ({
    name: 'Which_Way',
    label: 'Which way',
    defaultConnector: to('Create_Two'),
    defaultConnectorLabel: 'Otherwise',
    rules: {
      name: 'So_It_Is',
      label: 'So it is',
      conditionLogic: 'and',
      conditions: { leftValueReference: 'Work_Asked', operator, rightValue },
      connector: to('Create_One'),
    },
  });
  const TWO = [creates('Create_One', null, 'Waiver_Site__c'), creates('Create_Two', null, 'Waiver_Errand__c')];
  const both = ['create lodge_more.create_one', 'create lodge_more.create_two'];
  const madeWith = (parts: Parts, label = 'Lodge more', first = 'Say_More'): Promise<ProcessReport> =>
    madeReport({ ...FILES, [flow('Lodge_More')]: screenFlow(label, first, parts) });

  it.each([
    ['a text that is left blank', { dataType: 'String', fieldType: 'InputField' }, 'IsNull', { booleanValue: true }],
    ['a number', { dataType: 'Number', fieldType: 'InputField' }, 'GreaterThan', { numberValue: 5 }],
    ['a box to tick', { dataType: 'Boolean', fieldType: 'InputField' }, 'EqualTo', { booleanValue: true }],
    ['a text that is typed', { dataType: 'String', fieldType: 'InputField' }, 'EqualTo', { stringValue: 'Site' }],
  ])('is one process where they hang on %s and on no choice', async (_, field, operator, value) => {
    const report = await madeWith({ ...asksFor(field), decisions: when(operator, value), recordCreates: TWO });
    expect(report.processes.map(stepsOf)).toEqual([['screen lodge_more.say_more', ...both]]);
  });

  it('is one process where the choice is yes or no, and two where it names the work', async () => {
    const asked = async (first: string, second: string): Promise<number> => {
      const decisions = decide('Which_Way', [['Work_Asked', first, 'Create_One']], 'Create_Two');
      return (await madeWith({ ...chooses(first, second), decisions, recordCreates: TWO })).processes.length;
    };
    expect(await asked('Yes', 'No')).toBe(1);
    expect(await asked('Site', 'Errand')).toBe(2);
  });

  it('is one process where one way only leaves a task, or only keeps a log of what went wrong', async () => {
    for (const object of ['Task', 'Waiver_Log__c']) {
      const report = await madeReport({
        ...FILES,
        ...objectFiles('Waiver_Log__c', {}),
        [flow('Lodge_More')]: screenFlow('Lodge more', 'Say_More', {
          ...chooses('Met', 'Not_At_Home'),
          decisions: decide('Which_Way', [['Work_Asked', 'Met', 'Create_One']], 'Create_Two'),
          recordCreates: [creates('Create_One', null, 'Waiver_Visit__c'), creates('Create_Two', null, object)],
        }),
      });
      expect(report.processes.map((one) => [one.mainRecord, stepsOf(one).slice(1)])).toEqual([
        ['Waiver_Visit__c', both],
      ]);
    }
    // The screen stands on the way of the fault, and "Retry" leads back to what the flow began with.
    for (const object of ['Waiver_Log__c', 'Waiver_Errand__c']) {
      const fault = await madeReport({
        ...FILES,
        ...objectFiles('Waiver_Log__c', {}),
        [flow('Lodge_More')]: screenFlow('Plan a waiver visit', 'Create_One', {
          ...chooses('Retry', 'Report'),
          decisions: decide('Which_Way', [['Work_Asked', 'Retry', 'Create_One']], 'Create_Two'),
          recordCreates: [
            { ...creates('Create_One', null, 'Waiver_Visit__c'), faultConnector: to('Say_More') },
            creates('Create_Two', null, object),
          ],
        }),
      });
      expect(mainsOf(fault)).toEqual(['Waiver_Visit__c']);
    }
  });

  it('is one process about the record that the ways answer, with the outcome of each', async () => {
    const report = await madeWith({
      ...chooses('Uphold', 'Turn_Down'),
      variables: given('recordId'),
      decisions: decide('Which_Way', [['Work_Asked', 'Uphold', 'Uphold_It']], 'Turn_It_Down'),
      recordUpdates: [
        updatesGiven('Uphold_It', 'Create_Two', 'Waiver__c', setTo('Waiver_Stage__c', 'Upheld')),
        updatesGiven('Turn_It_Down', null, 'Waiver__c', setTo('Waiver_Stage__c', 'Turned_Down')),
      ],
      recordCreates: creates('Create_Two', null, 'Waiver_Errand__c'),
    });
    expect(mainsOf(report)).toEqual(['Waiver__c']);
    expect(report.processes.flatMap(valuesOf)).toEqual(['Turned_Down', 'Upheld']);
    expect(report.processes.flatMap(stepsOf)).toContain('create lodge_more.create_two');
  });

  it('is about what it creates where more than one way does, or where the ways say the same of the other record', async () => {
    const answers = (second: string, stage: string, more: readonly Parts[] = []): Parts => ({
      ...chooses('Uphold', 'Turn_Down'),
      variables: given('recordId'),
      decisions: decide('Which_Way', [['Work_Asked', 'Uphold', 'Uphold_It']], 'Turn_It_Down'),
      recordUpdates: [
        updatesGiven('Uphold_It', 'Create_One', 'Waiver__c', setTo('Waiver_Stage__c', 'Upheld')),
        updatesGiven('Turn_It_Down', 'Create_Two', 'Waiver__c', setTo('Waiver_Stage__c', stage)),
      ],
      recordCreates: [creates('Create_One', null, 'Waiver_Errand__c'), creates('Create_Two', null, second), ...more],
    });
    expect(mainsOf(await madeWith(answers('Waiver_Errand__c', 'Turned_Down')))).toEqual(['Waiver_Errand__c']);
    expect(mainsOf(await madeWith(answers('Task', 'Upheld')))).toEqual(['Waiver_Errand__c']);
    const before = creates('Create_First', 'Say_More', 'Waiver_Errand__c');
    const report = await madeWith(answers('Task', 'Turned_Down', [before]), 'Lodge more', 'Create_First');
    expect(mainsOf(report)).toEqual(['Waiver_Errand__c']);
  });

  it('is one process where one way writes the parts of what the other one writes', async () => {
    const report = await madeReport({
      ...SITE,
      ...objectFiles('Waiver_Line__c', { Waiver_Site__c: { ...lookupTo('Waiver_Site__c'), type: 'MasterDetail' } }),
      [flow('Lodge_More')]: screenFlow('Lodge more', 'Say_More', {
        ...chooses('Site', 'Line'),
        decisions: decide('Which_Way', [['Work_Asked', 'Site', 'Create_One']], 'Create_Two'),
        recordCreates: [creates('Create_One', null, 'Waiver_Site__c'), creates('Create_Two', null, 'Waiver_Line__c')],
      }),
    });
    expect(report.processes).toHaveLength(1);
  });

  it('is a menu all the same where two of its ways work on one record', async () => {
    const report = await madeWith({
      ...chooses('Site', 'Close', 'Errand'),
      variables: given('recordId'),
      decisions: decide(
        'Which_Way',
        [
          ['Work_Asked', 'Site', 'Create_One'],
          ['Work_Asked', 'Close', 'Close_It'],
        ],
        'Create_Two',
      ),
      recordUpdates: updatesGiven('Close_It', null, 'Waiver_Site__c', setTo('Name', 'Closed')),
      recordCreates: TWO,
    });
    expect(report.processes.map((one) => [one.mainRecord, stepsOf(one).slice(1)])).toEqual([
      ['Waiver_Errand__c', ['create lodge_more.create_two']],
      ['Waiver_Site__c', ['create lodge_more.create_one', 'update lodge_more.close_it']],
    ]);
  });
});

describe('the name of a start', () => {
  /** A screen flow that creates one record after the other. */
  const lodges = (label: string, first: Parts, second: Parts): FilesMade => ({
    [flow('Lodge_More')]: screenFlow(label, 'Say_More', {
      screens: step('Say_More', 'Create_One'),
      recordCreates: [first, second],
    }),
  });

  it('does not make a part the main record', async () => {
    const own = await madeReport({
      ...SITE,
      ...objectFiles('Waiver_Site_Line__c', {
        Waiver_Site__c: { ...lookupTo('Waiver_Site__c'), type: 'MasterDetail' },
      }),
      ...lodges(
        'Lodge a waiver site with waiver site lines',
        creates('Create_One', 'Create_Two', 'Waiver_Site__c'),
        creates('Create_Two', null, 'Waiver_Site_Line__c', setTo('Waiver_Site__c', '@Create_One')),
      ),
    });
    expect(mainsOf(own)).toEqual(['Waiver_Site__c']);
    const standard = await madeReport(
      lodges(
        'New order with order items',
        creates('Create_One', 'Create_Two', 'Order', setTo('Name', 'An order')),
        creates('Create_Two', null, 'OrderItem', setTo('OrderId', '@Create_One')),
      ),
    );
    expect(mainsOf(standard)).toEqual(['Order']);
  });

  it('does not make a record the main one beside one with a state', async () => {
    const contact = await madeReport({
      ...pathOf('Case', 'Status'),
      ...lodges(
        'Contact support',
        creates('Create_One', 'Create_Two', 'Contact', setTo('LastName', '@Say_More')),
        creates('Create_Two', null, 'Case', setTo('ContactId', '@Create_One')),
      ),
    });
    expect(mainsOf(contact)).toEqual(['Case']);
    const waiver = await madeReport({
      ...WAIVER,
      ...PATH,
      ...lodges(
        'Lodge a waiver errand',
        creates('Create_One', 'Create_Two', 'Waiver__c', setTo('Waiver_Stage__c', 'Lodged')),
        creates('Create_Two', null, 'Waiver_Errand__c'),
      ),
      ...ERRAND,
    });
    expect(mainsOf(waiver)).toEqual(['Waiver__c']);
  });

  it('says what is done with its first word, where an article or "us" stands behind that', async () => {
    const mainOf = async (label: string): Promise<string[]> =>
      mainsOf(
        await madeReport(
          lodges(
            label,
            creates('Create_One', 'Create_Two', 'Contact', setTo('LastName', '@Say_More')),
            creates('Create_Two', null, 'Case', setTo('Subject', '@Say_More')),
          ),
        ),
      );
    expect(await mainOf('Contact us')).toEqual(['Case']);
    expect(await mainOf('Contact details')).toEqual(['Contact']);
  });

  it('speaks of the object with the most of its words, also in the plural', async () => {
    const files = {
      ...SITE,
      ...objectFiles('Waiver_Site_Inquiry__c', {}),
      ...lodges(
        'Lodge waiver site inquiries',
        creates('Create_One', 'Create_Two', 'Waiver_Site_Inquiry__c'),
        creates('Create_Two', null, 'Waiver_Site__c'),
      ),
    };
    expect(mainsOf(await madeReport(files))).toEqual(['Waiver_Site_Inquiry__c']);
  });
});

describe('an object that is named like a log', () => {
  /** A screen flow that creates one record and changes a site. */
  const lodges = (object: string, label = 'Lodge more'): FilesMade => ({
    ...SITE,
    [flow('Lodge_More')]: screenFlow(label, 'Say_More', {
      variables: given('recordId'),
      screens: step('Say_More', 'Create_One'),
      recordCreates: creates('Create_One', 'Close_It', object),
      recordUpdates: updatesGiven('Close_It', null, 'Waiver_Site__c', setTo('Name', 'Closed')),
    }),
  });

  it.each(['Waiver_Debug__c', 'Waiver_Error__c', 'Waiver_Log__c', 'Waiver_Logger__c', 'Waiver_Logging__c'])(
    'goes with the other record: %s',
    async (object) => {
      expect(mainsOf(await madeReport({ ...objectFiles(object, {}), ...lodges(object) }))).toEqual(['Waiver_Site__c']);
    },
  );

  it.each(['Waiver_Audit__c', 'Waiver_Exception__c'])('is work where the name only sounds so: %s', async (object) => {
    expect(mainsOf(await madeReport({ ...objectFiles(object, {}), ...lodges(object) }))).toEqual([object]);
  });

  it('is work where it has a state, record types or an approval process', async () => {
    const LOG = 'Waiver_Log__c';
    const signs: readonly FilesMade[] = [
      {
        ...objectFiles(LOG, { Waiver_Stage__c: picklist(['Lodged', 'Settled']) }),
        ...pathOf(LOG, 'Waiver_Stage__c'),
      },
      {
        ...objectFiles(LOG, {}),
        [`objects/${LOG}/recordTypes/Goodwill.recordType-meta.xml`]: xml('RecordType', {
          fullName: 'Goodwill',
          active: true,
          label: 'Goodwill',
        }),
      },
      {
        ...objectFiles(LOG, {}),
        [`approvalProcesses/${LOG}.Waiver_Desk.approvalProcess-meta.xml`]: approval('Waiver desk', null, {}),
      },
    ];
    for (const one of signs)
      expect(startingAt(await madeReport({ ...one, ...lodges(LOG) }), 'lodge_more').mainRecord).toBe(LOG);
  });

  it('is work where the name of a start of a person has all its words, and not where that of automation has', async () => {
    const LOG = objectFiles('Waiver_Call_Log__c', {});
    const report = await madeReport({ ...LOG, ...lodges('Waiver_Call_Log__c', 'Log a waiver call') });
    expect(mainsOf(report)).toEqual(['Waiver_Call_Log__c']);
    const automation = await madeReport({
      ...LOG,
      ...SITE,
      [flow('Waiver_Call_Log')]: flowOn(
        'Waiver_Site__c',
        { connector: to('Log_It') },
        { recordCreates: creates('Log_It', null, 'Waiver_Call_Log__c') },
      ),
    });
    expect(listed(automation)).toEqual({ processes: [], apart: ['waiver_call_log'] });
  });

  it('does not keep a schedule that plans audits out of the list', async () => {
    const report = await madeReport({
      ...SITE,
      ...objectFiles('Waiver_Audit__c', { Waiver_Site__c: lookupTo('Waiver_Site__c') }),
      [flow('Waiver_Nightly')]: nightly('Waiver_Site__c', 'Plan_It', {
        recordCreates: creates('Plan_It', null, 'Waiver_Audit__c', setTo('Waiver_Site__c', '@$Record.Id')),
      }),
    });
    expect(listed(report)).toEqual({
      processes: ['Flow:waiver_nightly>CustomObject:waiver_audit__c'],
      apart: [],
    });
  });
});

describe('automation that keeps fields in step', () => {
  const OF_ACCOUNT = {
    object: 'Contact',
    filterLogic: 'and',
    filters: { field: 'AccountId', operator: 'EqualTo', value: { elementReference: '$Record.Id' } },
  };
  const owner = (from: string): Parts => setTo('OwnerId', `@${from}`);

  it.each<[string, FilesMade]>([
    [
      'after a save of the account',
      {
        [flow('Owner_Follows')]: flowOn(
          'Account',
          { connector: to('Follow_It') },
          {
            recordUpdates: step('Follow_It', null, { ...OF_ACCOUNT, inputAssignments: owner('$Record.OwnerId') }),
          },
        ),
      },
    ],
    [
      'before the contact is saved',
      {
        [flow('Owner_Follows')]: flowOn(
          'Contact',
          { triggerType: 'RecordBeforeSave', connector: to('Follow_It') },
          {
            assignments: step('Follow_It', null, {
              assignmentItems: {
                assignToReference: '$Record.OwnerId',
                operator: 'Assign',
                value: { elementReference: '$Record.Account.OwnerId' },
              },
            }),
          },
        ),
      },
    ],
    [
      'from a row that was looked up',
      {
        [flow('Owner_Follows')]: flowOn(
          'Contact',
          { connector: to('Get_It') },
          {
            recordLookups: step('Get_It', 'Follow_It', {
              object: 'Account',
              filterLogic: 'and',
              filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: '$Record.AccountId' } },
              getFirstRecordOnly: true,
              storeOutputAutomatically: true,
            }),
            recordUpdates: updates('Follow_It', null, owner('Get_It.OwnerId')),
          },
        ),
      },
    ],
    [
      'on a schedule',
      {
        [flow('Owner_Follows')]: nightly('Contact', 'Follow_It', {
          recordUpdates: updates('Follow_It', null, owner('$Record.Account.OwnerId')),
        }),
      },
    ],
    [
      'in a trigger',
      trigger(
        'Owner_Follows',
        `trigger Owner_Follows on Account (after update) {
    List<Contact> all = [SELECT Id, AccountId FROM Contact WHERE AccountId IN :Trigger.new];
    for (Contact one : all) {
        one.OwnerId = Trigger.newMap.get(one.AccountId).OwnerId;
    }
    update all;
}
`,
      ),
    ],
  ])('is no process where an owner follows another one: %s', async (_, files) => {
    expect(listed(await apexReport(files))).toEqual({ processes: [], apart: ['owner_follows'] });
  });

  it('is one where the record gets an owner of its own', async () => {
    const report = await madeReport({
      ...objectFiles('Contact', { Waiver_Owner__c: lookupTo('User') }),
      [flow('Owner_Follows')]: flowOn(
        'Contact',
        { connector: to('Follow_It') },
        { recordUpdates: updates('Follow_It', null, owner('$Record.Waiver_Owner__c')) },
      ),
    });
    expect(keysOf(report)).toEqual(['CustomObject:contact']);
  });

  it('is no process where a job works out a level every night, in a flow or in a batch class', async () => {
    const report = await apexReport({
      ...objectFiles('Account', {
        Waiver_Tier__c: picklist(['High', 'Low']),
        Waiver_Health__c: picklist(['Good', 'Poor']),
        Waiver_Total__c: { type: 'Number', precision: 8, scale: 0 },
      }),
      [flow('Waiver_Nightly')]: nightly('Account', 'How_Much', {
        decisions: {
          name: 'How_Much',
          label: 'How much',
          defaultConnector: to('Is_Low'),
          defaultConnectorLabel: 'Otherwise',
          rules: {
            name: 'Much',
            label: 'Much',
            conditionLogic: 'and',
            conditions: {
              leftValueReference: '$Record.Waiver_Total__c',
              operator: 'GreaterThan',
              rightValue: { numberValue: 100 },
            },
            connector: to('Is_High'),
          },
        },
        recordUpdates: [
          updates('Is_High', null, setTo('Waiver_Tier__c', 'High')),
          updates('Is_Low', null, setTo('Waiver_Tier__c', 'Low')),
        ],
      }),
      ...cls(
        'WaiverHealthJob',
        `public class WaiverHealthJob implements Database.Batchable<sObject> {
    public Database.QueryLocator start(Database.BatchableContext context) {
        return Database.getQueryLocator([SELECT Id, Waiver_Total__c FROM Account]);
    }
    public void execute(Database.BatchableContext context, List<Account> all) {
        for (Account one : all) {
            one.Waiver_Health__c = one.Waiver_Total__c > 5 ? 'Good' : 'Poor';
        }
        update all;
    }
    public void finish(Database.BatchableContext context) {}
}
`,
      ),
    });
    expect(listed(report)).toEqual({ processes: [], apart: ['waiverhealthjob', 'waiver_nightly'] });
  });

  it('is no process where it corrects one value of a picklist, for either finder', async () => {
    const { facts, close } = await madeProject({
      ...objectFiles('Waiver_Office__c', { Waiver_Country__c: picklist(['UK', 'GB']) }),
      ...objectFiles('Waiver_Site__c', { Waiver_Priority__c: picklist(['Low', 'High']) }),
      [flow('Waiver_Correction')]: flowOn(
        'Waiver_Office__c',
        { filterLogic: 'and', filters: filter('Waiver_Country__c', 'UK'), connector: to('Correct_It') },
        { recordUpdates: updates('Correct_It', null, setTo('Waiver_Country__c', 'GB')) },
      ),
      [flow('Waiver_Nightly')]: nightly('Waiver_Site__c', 'Raise_It', {
        decisions: decide('Raise_It', [['$Record.Waiver_Priority__c', 'Low', 'Make_High']], null),
        recordUpdates: updates('Make_High', null, setTo('Waiver_Priority__c', 'High')),
      }),
    });
    try {
      expect(listed(findFromFlows(facts))).toEqual({
        processes: [],
        apart: ['waiver_correction', 'waiver_nightly'],
      });
      expect(keysOf(findFromLifecycles(facts))).toEqual([]);
    } finally {
      close();
    }
  });

  const COPY = objectFiles('Waiver_Snapshot__c', {
    Waiver_Holder__c: lookupTo('Contact'),
    Waiver_Owner__c: { ...lookupTo('Contact'), relationshipName: 'Led_By' },
    Waiver_Title__c: { type: 'Text', length: 80 },
    Waiver_Kind__c: picklist(['Goodwill', 'Hardship']),
  });
  it('is no process where it keeps a copy of a record beside it, in a flow or in a trigger', async () => {
    const report = await apexReport({
      ...COPY,
      [flow('Keep_A_Copy')]: flowOn(
        'Contact',
        { connector: to('Copy_It') },
        {
          recordCreates: creates(
            'Copy_It',
            null,
            'Waiver_Snapshot__c',
            setTo('Waiver_Holder__c', '@$Record.Id'),
            setTo('Waiver_Title__c', '@$Record.Title'),
          ),
        },
      ),
      ...trigger(
        'WaiverKeepsCopy',
        `trigger WaiverKeepsCopy on Contact (after insert) {
    List<Waiver_Snapshot__c> all = new List<Waiver_Snapshot__c>();
    for (Contact one : Trigger.new) {
        all.add(new Waiver_Snapshot__c(Waiver_Holder__c = one.Id, Waiver_Title__c = one.Title));
    }
    insert all;
}
`,
      ),
    });
    expect(listed(report)).toEqual({ processes: [], apart: ['waiverkeepscopy', 'keep_a_copy'] });
  });

  it.each<[string, readonly Parts[]]>([
    [
      'only links and the name are copied',
      [setTo('Name', '@$Record.Name'), setTo('Waiver_Owner__c', '@$Record.ReportsToId')],
    ],
    ['it gets an owner', [setTo('Waiver_Title__c', '@$Record.Title'), setTo('OwnerId', '@$User.Id')]],
    ['it gets a kind', [setTo('Waiver_Title__c', '@$Record.Title'), setTo('Waiver_Kind__c', 'Goodwill')]],
  ])('leaves work where %s', async (_, sets) => {
    const report = await madeReport({
      ...COPY,
      [flow('Keep_A_Copy')]: flowOn(
        'Contact',
        { connector: to('Copy_It') },
        {
          recordCreates: creates(
            'Copy_It',
            null,
            'Waiver_Snapshot__c',
            setTo('Waiver_Holder__c', '@$Record.Id'),
            ...sets,
          ),
        },
      ),
    });
    expect(keysOf(report)).toEqual(['CustomObject:contact']);
  });

  it.each(['Task', 'Case'])('leaves work where the new record is one of Salesforce for work: %s', async (object) => {
    const report = await madeReport({
      ...COPY,
      [flow('Keep_A_Copy')]: flowOn(
        'Waiver_Snapshot__c',
        { connector: to('Copy_It') },
        { recordCreates: creates('Copy_It', null, object, setTo('Description', '@$Record.Waiver_Title__c')) },
      ),
    });
    expect(keysOf(report)).toEqual(['CustomObject:waiver_snapshot__c']);
  });

  it('leaves work where the new record has a state or kinds, whatever is copied', async () => {
    const copies = creates(
      'Copy_It',
      null,
      'Waiver_Snapshot__c',
      setTo('Waiver_Holder__c', '@$Record.Id'),
      setTo('Waiver_Title__c', '@$Record.Title'),
    );
    const nights = async (more: FilesMade): Promise<string[]> =>
      keysOf(
        await madeReport({
          ...COPY,
          ...more,
          [flow('Waiver_Nightly')]: nightly('Contact', 'Copy_It', { recordCreates: copies }),
        }),
      );
    const kinds = {
      'objects/Waiver_Snapshot__c/recordTypes/Goodwill.recordType-meta.xml': xml('RecordType', {
        fullName: 'Goodwill',
        active: true,
        label: 'Goodwill',
      }),
    };
    expect(await nights({})).toEqual([]);
    for (const more of [pathOf('Waiver_Snapshot__c', 'Waiver_Kind__c'), kinds])
      expect(await nights(more)).toEqual(['Flow:waiver_nightly>CustomObject:waiver_snapshot__c']);
  });

  it('leaves no work of its own where several starts share the code that does', async () => {
    const helper = cls(
      'WaiverVisitPlanner',
      `public class WaiverVisitPlanner {
    public static void plan() {
        insert new Waiver_Visit__c();
    }
}
`,
    );
    const on = (name: string, object: string): FilesMade =>
      trigger(name, `trigger ${name} on ${object} (after insert) {\n    WaiverVisitPlanner.plan();\n}\n`);
    const FILES = { ...SITE, ...VISIT, ...ERRAND, ...helper, ...on('Waiver_Site_Planned', 'Waiver_Site__c') };
    expect(listed(await apexReport(FILES))).toEqual({ processes: ['CustomObject:waiver_site__c'], apart: [] });
    const shared = await apexReport({ ...FILES, ...on('Waiver_Errand_Planned', 'Waiver_Errand__c') });
    expect(listed(shared)).toEqual({ processes: [], apart: ['waiver_errand_planned', 'waiver_site_planned'] });
  });
});

describe('a component that writes with no Apex', () => {
  const form = (tag: string, more: string, object = 'Waiver__c'): string =>
    `<template><${tag} object-api-name="${object}" record-id={recordId}${more}></${tag}></template>`;

  it('is no start where its form only shows a record', async () => {
    const report = await apexReport({
      ...WAIVER,
      ...lwc('waiverLook', 'export default class WaiverLook {}\n', form('lightning-record-form', ' mode="readonly"')),
      ...lwc('waiverForm', 'export default class WaiverForm {}\n', form('lightning-record-form', ' mode="view"')),
      'aura/waiverPane/waiverPane.cmp': `<aura:component>
    <lightning:recordForm objectApiName="Waiver__c" recordId="{!v.recordId}" mode="ReadOnly"/>
</aura:component>
`,
      'aura/waiverPane/waiverPane.cmp-meta.xml': meta('AuraDefinitionBundle', { description: 'A pane' }),
    });
    // A user can go from the mode "view" to a change of the record.
    expect(keysOf(report)).toEqual(['LightningComponentBundle:waiverform>CustomObject:waiver__c']);
    expect(report.withoutRecord ?? []).toEqual([]);
  });

  const SETUP = [
    'EmailTemplate',
    'Group',
    'GroupMember',
    'Holiday',
    'Organization',
    'OrgWideEmailAddress',
    'PermissionSetAssignment',
    'Profile',
    'RecordType',
    'User',
    'UserRole',
  ];
  it('is about no object of the setup, which its script names to show something', async () => {
    const script = (...names: readonly string[]): string =>
      ["import { updateRecord } from 'lightning/uiRecordApi';"]
        .concat(names.map((one, index) => `import FIELD_${String(index)} from '@salesforce/schema/${one}.Id';`))
        .concat('')
        .join('\n');
    const report = await apexReport({
      ...WAIVER,
      ...Object.fromEntries(SETUP.flatMap((one) => Object.entries(lwc(`waiver${one}`, script(one))))),
      ...lwc('waiverLook', script('User', 'Waiver__c')),
      ...lwc('waiverForm', 'export default class WaiverForm {}\n', form('lightning-record-form', '', 'User')),
    });
    expect(keysOf(report)).toEqual(['LightningComponentBundle:waiverlook>CustomObject:waiver__c']);
    expect(report.withoutRecord).toHaveLength(SETUP.length + 1);
  });
});

it('a job that only leaves tasks is about the record it reads, and not about the users it reads more of', async () => {
  const report = await apexReport({
    ...SITE,
    ...cls(
      'WaiverHealthJob',
      `public class WaiverHealthJob implements Schedulable {
    public void execute(SchedulableContext context) {
        User lead = [SELECT Id, Name, Email, Title FROM User LIMIT 1];
        List<Task> tasks = new List<Task>();
        for (Waiver_Site__c one : [SELECT Id, Next_Look__c FROM Waiver_Site__c]) {
            tasks.add(new Task(Subject = lead.Name + lead.Email + lead.Title, WhatId = one.Id));
        }
        insert tasks;
    }
}
`,
    ),
  });
  expect(mainsOf(report)).toEqual(['Waiver_Site__c']);
});

it('a way to reach a person goes with the record that is created beside it', async () => {
  const objects = ['ContactPointAddress', 'ContactPointConsent', 'ContactPointEmail', 'ContactPointPhone'];
  const report = await madeReport({
    ...SITE,
    ...Object.fromEntries(
      objects.map((object) => [
        flow(`Lodge_${object}`),
        screenFlow('Lodge more', 'Say_More', {
          screens: step('Say_More', 'Create_One'),
          recordCreates: [
            creates('Create_One', 'Create_Two', 'Waiver_Site__c'),
            creates('Create_Two', null, object, setTo('Name', 'A name')),
          ],
        }),
      ]),
    ),
  });
  expect(mainsOf(report)).toEqual(objects.map(() => 'Waiver_Site__c'));
});

describe('a decision that tells no kinds of a record apart', () => {
  it('sends some records on and only shows the others a screen', async () => {
    const files = (otherwise: string): FilesMade => ({
      ...WAIVER,
      ...PATH,
      [flow('Lodge_More')]: screenFlow('Lodge more', 'Get_It', {
        variables: given('recordId'),
        recordLookups: step('Get_It', 'Which_Way', {
          object: 'Waiver__c',
          filterLogic: 'and',
          filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
          getFirstRecordOnly: true,
          storeOutputAutomatically: true,
        }),
        decisions: decide('Which_Way', [['Get_It.Waiver_Kind__c', 'Goodwill', 'Uphold_It']], otherwise),
        screens: step('Not_Now', null),
        assignments: step('Note_It', null, {
          assignmentItems: { assignToReference: 'recordId', operator: 'Assign', value: { stringValue: '' } },
        }),
        recordUpdates: updatesGiven('Uphold_It', null, 'Waiver__c', setTo('Waiver_Stage__c', 'Upheld')),
      }),
    });
    const variants = async (otherwise: string): Promise<number | undefined> =>
      (await madeReport(files(otherwise))).processes[0]?.variants.length;
    expect(await variants('Not_Now')).toBe(0);
    // A way that shows nothing is the other kind of record, for which there is nothing to do.
    expect(await variants('Note_It')).toBe(2);
  });

  it('asks for a state that automation gives new records, with one value of it', async () => {
    const files = (field: string, values: readonly string[]): FilesMade => ({
      ...WAIVER,
      ...objectFiles('Waiver__c', { [field]: { ...picklist(['Lodged', 'Upheld', 'Withdrawn']), trackHistory: true } }),
      ...SITE,
      ...ERRAND,
      ...Object.fromEntries(
        values.map((value) => [
          flow(`Lodge_${value}`),
          screenFlow('Lodge more', 'Say_More', {
            screens: step('Say_More', 'Create_One'),
            recordCreates: creates('Create_One', null, 'Waiver__c', setTo(field, value)),
          }),
        ]),
      ),
      [flow('Waiver_Answer')]: flowOn(
        'Waiver__c',
        { recordTriggerType: 'Create', connector: to('Which_Way') },
        {
          decisions: decide(
            'Which_Way',
            [
              [`$Record.${field}`, 'Lodged', 'Create_One'],
              [`$Record.${field}`, 'Upheld', 'Create_Two'],
            ],
            null,
          ),
          recordCreates: [
            creates('Create_One', null, 'Waiver_Site__c'),
            creates('Create_Two', null, 'Waiver_Errand__c'),
          ],
        },
      ),
    });
    const variants = async (field: string, values: readonly string[], more: FilesMade = {}): Promise<number> =>
      startingAt(await madeReport({ ...files(field, values), ...more }), 'lodge_lodged').variants.length;
    // The finder knows nothing of this name.
    const field = 'Waiver_Progress__c';
    expect(await variants(field, ['Lodged'])).toBe(0);
    // Two values that new records get and that nothing changes say what a record is.
    expect(await variants(field, ['Lodged', 'Upheld'])).toBe(2);
    // Something changes them where a flow waits for one of them, and where the name says how far a record has come.
    const waits = {
      [flow('Waiver_Is_Withdrawn')]: flowOn(
        'Waiver__c',
        {
          recordTriggerType: 'Update',
          doesRequireRecordChangedToMeetCriteria: true,
          filterLogic: 'and',
          filters: filter(field, 'Withdrawn'),
          connector: to('Create_One'),
        },
        { recordCreates: creates('Create_One', null, 'Waiver_Site__c') },
      ),
    };
    expect(await variants(field, ['Lodged', 'Upheld'], waits)).toBe(0);
    expect(await variants('Waiver_Stage__c', ['Lodged', 'Upheld'])).toBe(0);
  });
});

it('the fields of a project are gone through once, however many starts and objects there are', async () => {
  const names = ['Waiver_Site__c', 'Waiver_Visit__c', 'Waiver_Errand__c'];
  const { facts, close } = await madeProject({
    ...SITE,
    ...VISIT,
    ...ERRAND,
    ...objectFiles('Waiver_Line__c', {}),
    ...Object.fromEntries(
      names.map((object, index) => [
        flow(`Lodge_More_${String(index)}`),
        screenFlow('Lodge more', 'Say_More', {
          screens: step('Say_More', 'Create_One'),
          recordCreates: [creates('Create_One', 'Create_Two', object), creates('Create_Two', null, 'Waiver_Line__c')],
        }),
      ]),
    ),
  });
  try {
    const read = vi.spyOn(facts.objects, 'fieldsWithFiles');
    expect(findFromFlows(facts).processes).toHaveLength(names.length);
    expect(read.mock.calls.length).toBeLessThanOrEqual(1);
  } finally {
    close();
  }
});

it('two components that hand a state to one method stay two processes', async () => {
  // Nothing that is read says that one component upholds and the other one turns down: the script does.
  const calls = (name: string, stage: string): FilesMade =>
    lwc(
      name,
      `import move from '@salesforce/apex/WaiverVisitPlanner.move';
export default class Made {
    go() {
        move({ id: this.recordId, stage: '${stage}' });
    }
}
`,
    );
  const report = await apexReport({
    ...WAIVER,
    ...PATH,
    ...cls(
      'WaiverVisitPlanner',
      `public class WaiverVisitPlanner {
    @AuraEnabled
    public static void move(Id id, String stage) {
        update new Waiver__c(Id = id, Waiver_Stage__c = stage);
    }
}
`,
    ),
    ...calls('waiverForm', 'Upheld'),
    ...calls('waiverLook', 'Turned_Down'),
  });
  expect(keysOf(report)).toEqual([
    'LightningComponentBundle:waiverform>CustomObject:waiver__c',
    'LightningComponentBundle:waiverlook>CustomObject:waiver__c',
  ]);
});
