/**
 * What the last review before the last measured run found, in both finders, each finding on a small project of the form
 * it describes: a report that nobody could read, processes and lifecycles that were lost, and kinds of case that were
 * hidden by something that says less.
 */
import { describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { ASKED, ASSESSED, LODGED, STAGE, cls, creating, lifecyclesOf, pressing, startsOf, trigger } from './lives.ts';
import {
  PATH,
  WAIVER,
  decide,
  filter,
  flow,
  flowOn,
  given,
  keysOf,
  madeProject,
  madeReport,
  objectFiles,
  picklist,
  screenFlow,
  setTo,
  startingAt,
  step,
  to,
  xml,
  type Made,
} from './made.ts';
import { FIELDS, UPDATES, answers, approvals, asked, creates, process } from './ways.ts';

type Parts = Readonly<Record<string, Made>>;
type Files = Readonly<Record<string, string>>;

const selected = ({ variants }: ListedProcess): unknown[] => variants.map(({ selects }) => selects);
/** The process that starts with the flow `Ask_For_A_Waiver`, on the waiver with its fields. */
const askedFor = async (files: Files): Promise<ListedProcess> =>
  startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...files }), 'Ask_For_A_Waiver');
const pathOn = (object: string, field: string): Files => ({
  [`pathAssistants/${object.replace('__c', '')}_Path.pathAssistant-meta.xml`]: xml('PathAssistant', {
    active: true,
    entityName: object,
    fieldName: field,
    masterLabel: 'A path',
    recordTypeName: '__MASTER__',
  }),
});
/** A decision on whether a resource is ticked, or holds another value. */
const decideOn = (
  name: string,
  resource: string,
  yes: string,
  no: string | null,
  rightValue: Parts = { booleanValue: true },
): Parts => ({
  ...step(name, null, { defaultConnectorLabel: 'No' }),
  ...(no === null ? {} : { defaultConnector: to(no) }),
  rules: {
    name: `${name}_Yes`,
    label: 'Yes',
    conditionLogic: 'and',
    conditions: { leftValueReference: resource, operator: 'EqualTo', rightValue },
    connector: to(yes),
  },
});
const tells = (name: string, next: string | null = null): Parts =>
  step(name, next, { actionName: 'emailSimple', actionType: 'emailSimple' });
/** The report of the finder from flows with Apex, as its reader gives it back. */
const apexReport = async (files: Files): Promise<ProcessReport> => {
  const { facts, close } = await madeProject(files, [], { apex: true });
  try {
    return readReport('made', JSON.stringify(findFromFlows(facts)));
  } finally {
    close();
  }
};

describe('a report', () => {
  /** A rule of a decision that asks for an amount from a border on. */
  const from = (name: string, border: number, next: string): Parts => ({
    name,
    label: name,
    conditionLogic: 'and',
    conditions: {
      leftValueReference: 'The_Amount',
      operator: 'GreaterThanOrEqualTo',
      rightValue: { numberValue: border },
    },
    connector: to(next),
  });
  /** Rules by their names, each with a mail of its own, and a mail where none holds. */
  const byAmount = (...names: readonly string[]): Files => ({
    [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
      screens: step('Say_More', 'Lodge_It', {
        fields: { name: 'The_Amount', dataType: 'Number', fieldType: 'InputField', isRequired: true },
      }),
      recordCreates: {
        ...creates('Lodge_It', [setTo('Waiver_Amount__c', '@The_Amount')]),
        connector: to('How_Much'),
      },
      decisions: step('How_Much', null, {
        defaultConnector: to('Tell_The_Rest'),
        defaultConnectorLabel: 'Anything else',
        rules: names.map((name, at) => from(name, 1000 - at, `Tell_${String(at)}`)),
      }),
      actionCalls: [tells('Tell_The_Rest'), ...names.map((_, at) => tells(`Tell_${String(at)}`))],
    }),
  });

  it('can be read where a rule has the name of the way that is left over', async () => {
    const { variants } = await askedFor(byAmount('Otherwise'));
    const decision = 'Flow:ask_for_a_waiver#element:how_much';
    expect(variants.map(({ key }) => key)).toEqual([`${decision}>otherwise`, `${decision}>otherwise 2`]);
    // No name that a rule can have stands in the way.
    const more = await askedFor(byAmount('otherwise', 'Otherwise_2', 'Upheld'));
    expect(new Set(more.variants.map(({ key }) => key)).size).toBe(4);
  });

  it('has a class that is open to a caller and scheduled as two processes', async () => {
    const files = {
      ...WAIVER,
      ...cls(
        'WaiverDoor',
        `@RestResource(urlMapping='/waivers/*')
global class WaiverDoor implements Schedulable {
  @HttpPost
  global static void lodge() { insert new Waiver__c(Name = 'By a caller'); }
  global void execute(SchedulableContext context) { insert new Waiver__c(Name = 'By the clock'); }
}`,
      ),
    };
    const report = await apexReport(files);
    expect(report.processes.map(({ starts }) => starts.map(({ kind }) => kind))).toEqual([['api'], ['schedule']]);
    expect(new Set(keysOf(report)).size).toBe(2);
  });
});

describe('a new record that takes over a field', () => {
  const SITE = objectFiles('Waiver_Site__c', { Next_Look__c: { type: 'Date' } });
  const site = setTo('Waiver_Site__c', '@$Record.Id');
  const copied = setTo('Next_Look__c', '@$Record.Next_Look__c');
  /** A record that keeps the site and the day of the next look, with one more picklist that has a default. */
  const welcome = (field: string): Files => ({
    ...SITE,
    ...objectFiles('Waiver_Welcome__c', {
      Waiver_Site__c: { type: 'Lookup', referenceTo: 'Waiver_Site__c', relationshipName: 'Held_By' },
      Next_Look__c: { type: 'Date' },
      [field]: picklist(['Lodged', 'Settled'], true),
    }),
  });
  const makes = step('Make_It', null, { object: 'Waiver_Welcome__c', inputAssignments: [site, copied] });
  const byFlow = {
    [flow('Site_Is_Welcomed')]: flowOn('Waiver_Site__c', { connector: to('Make_It') }, { recordCreates: makes }),
  };
  const byTrigger = trigger(
    'WaiverSiteWelcome',
    `trigger WaiverSiteWelcome on Waiver_Site__c (after insert) {
  List<Waiver_Welcome__c> all = new List<Waiver_Welcome__c>();
  for (Waiver_Site__c one : Trigger.new) {
    all.add(new Waiver_Welcome__c(Waiver_Site__c = one.Id, Next_Look__c = one.Next_Look__c));
  }
  insert all;
}`,
  );
  const bySchedule = {
    [flow('Welcome_Again')]: xml('Flow', {
      label: 'Welcome again',
      processType: 'AutoLaunchedFlow',
      status: 'Active',
      start: {
        object: 'Waiver_Site__c',
        schedule: { frequency: 'Daily', startDate: '2026-01-01', startTime: '02:00:00.000Z' },
        triggerType: 'Scheduled',
        connector: to('Make_It'),
      },
      recordCreates: makes,
    }),
  };
  /** Somebody settles it, and a flow waits for that. */
  const awaited = (field: string): Files => ({
    [flow('Welcome_Is_Settled')]: flowOn(
      'Waiver_Welcome__c',
      {
        recordTriggerType: 'Update',
        doesRequireRecordChangedToMeetCriteria: true,
        filterLogic: 'and',
        filters: filter(field, 'Settled'),
        connector: to('Tell_Them'),
      },
      { actionCalls: tells('Tell_Them') },
    ),
  });

  it('is a copy where nothing says that somebody works on it', async () => {
    for (const more of [byFlow, byTrigger, bySchedule])
      expect(keysOf(await apexReport({ ...welcome('Welcome_Look__c'), ...more }))).toEqual([]);
  });

  it('is work where a picklist has the name of a state', async () => {
    const files = welcome('Welcome_Status__c');
    for (const more of [byFlow, byTrigger])
      expect(keysOf(await apexReport({ ...files, ...more }))).toEqual(['CustomObject:waiver_site__c']);
    expect(keysOf(await apexReport({ ...files, ...bySchedule }))).toEqual([
      'Flow:welcome_again>CustomObject:waiver_welcome__c',
    ]);
  });

  it('is work where automation waits for a value of a picklist', async () => {
    const files = { ...welcome('Welcome_Look__c'), ...awaited('Welcome_Look__c') };
    expect(keysOf(await apexReport({ ...files, ...byFlow }))).toContain('CustomObject:waiver_site__c');
  });
});

describe('a screen on which a user goes on with a record', () => {
  const WAIVERS = { ...WAIVER, ...PATH };
  const recordId = { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } };
  const sets = (name: string, next: string | null, stage: string): Parts =>
    step(name, next, {
      object: 'Waiver__c',
      filterLogic: 'and',
      filters: recordId,
      inputAssignments: setTo('Waiver_Stage__c', stage),
    });
  const beside = (object: string, ofWaiver: boolean, more: Parts = {}): Files =>
    objectFiles(object, {
      Next_Look__c: { type: 'Date' },
      ...(ofWaiver ? { Waiver__c: { type: 'Lookup', referenceTo: 'Waiver__c', relationshipName: 'Held_By' } } : {}),
      ...more,
    });
  const about = async (files: Files, name: string): Promise<unknown> => {
    const { mainRecord, outcomes } = startingAt(await madeReport({ ...WAIVERS, ...files }), name);
    return [mainRecord, outcomes.map(({ value }) => value).sort()];
  };

  it.each([
    ['ticks', { dataType: 'Boolean', fieldType: 'InputField' }, { booleanValue: true }],
    ['types', { dataType: 'String', fieldType: 'InputField' }, { stringValue: 'Uphold' }],
  ])('is about the record that is answered where he %s the answer', async (_, field, rightValue) => {
    const answers = {
      ...beside('Waiver_Order__c', false),
      [flow('Answer_The_Waiver')]: screenFlow('Answer the waiver', 'Say_More', {
        variables: given('recordId'),
        screens: step('Say_More', 'Which_Way', { fields: { name: 'Is_Right', isRequired: true, ...field } }),
        decisions: decideOn('Which_Way', 'Is_Right', 'Uphold_It', 'Turn_It_Down', rightValue),
        recordUpdates: [sets('Uphold_It', 'Leave_An_Order', 'Upheld'), sets('Turn_It_Down', null, 'Turned_Down')],
        recordCreates: creates('Leave_An_Order', [], 'Waiver_Order__c'),
      }),
    };
    expect(await about(answers, 'Answer_The_Waiver')).toEqual(['Waiver__c', ['Turned_Down', 'Upheld']]);
  });

  /** A flow that settles a waiver and leaves a card beside it. */
  const settles = (label: string, card: readonly Parts[]): Files => ({
    [flow('Lodge_More')]: screenFlow(label, 'Say_More', {
      variables: given('recordId'),
      screens: step('Say_More', 'Settle_It'),
      recordUpdates: sets('Settle_It', 'Leave_A_Card', 'Withdrawn'),
      recordCreates: creates('Leave_A_Card', card, 'Waiver_Card__c'),
    }),
  });
  const ofWaiver = [setTo('Waiver__c', '@recordId')];

  it('is about the record whose state it sets, and not about what it leaves beside it', async () => {
    const card = beside('Waiver_Card__c', true);
    expect(await about({ ...card, ...settles('Close it', ofWaiver) }, 'Lodge_More')).toEqual([
      'Waiver__c',
      ['Withdrawn'],
    ]);
  });

  it('is about what it creates where that has a state, names no such record or is what the start is called', async () => {
    const card = beside('Waiver_Card__c', true);
    const stateful = {
      ...beside('Waiver_Card__c', true, { Card_Stage__c: { ...picklist(['Lodged', 'Settled'], true) } }),
      ...pathOn('Waiver_Card__c', 'Card_Stage__c'),
    };
    for (const files of [
      { ...stateful, ...settles('Close it', ofWaiver) },
      { ...card, ...settles('Close it', []) },
      { ...card, ...settles('Write a waiver card', ofWaiver) },
    ])
      expect((await about(files, 'Lodge_More')) as unknown[]).toContain('Waiver_Card__c');
  });
});

describe('an object that is named like a log', () => {
  const text = { type: 'Text', length: 80 };
  const PERSON = objectFiles('Waiver_Visitor__c', { Last_Hours__c: text, Town__c: text });
  const LOG = objectFiles('Waiver_Hours_Log__c', { Hours_Kept__c: text, Day_Kept__c: text });
  const ask = (name: string): Parts => ({
    name,
    dataType: 'String',
    fieldType: 'InputField',
    fieldText: name,
    isRequired: true,
  });
  /** A screen with two questions, whose answers go into a log and into the visitor. */
  const enters = async (log: readonly Parts[], visitor: readonly Parts[]): Promise<string> => {
    const report = await madeReport({
      ...PERSON,
      ...LOG,
      [flow('Lodge_More')]: screenFlow('Enter what you did', 'Say_More', {
        variables: given('recordId'),
        screens: step('Say_More', 'Keep_It', { fields: [ask('Hours_Spent'), ask('Day_Spent')] }),
        recordCreates: { ...creates('Keep_It', log, 'Waiver_Hours_Log__c'), connector: to('Tell_The_Visitor') },
        recordUpdates: step('Tell_The_Visitor', null, {
          object: 'Waiver_Visitor__c',
          filterLogic: 'and',
          filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'recordId' } },
          inputAssignments: visitor,
        }),
      }),
    });
    return startingAt(report, 'Lodge_More').mainRecord;
  };
  const [hours, day] = [setTo('Hours_Kept__c', '@Hours_Spent'), setTo('Day_Kept__c', '@Day_Spent')];

  it('is what a start is about where a user fills it in', async () => {
    expect(await enters([hours, day], [setTo('Last_Hours__c', 'x')])).toBe('Waiver_Hours_Log__c');
    expect(await enters([hours, day], [setTo('Last_Hours__c', '@Hours_Spent')])).toBe('Waiver_Hours_Log__c');
  });

  it('is none where it only keeps what a user wrote somewhere else, or what a program did', async () => {
    const both = [setTo('Last_Hours__c', '@Hours_Spent'), setTo('Town__c', '@Day_Spent')];
    expect(await enters([hours, day], both)).toBe('Waiver_Visitor__c');
    expect(await enters([setTo('Hours_Kept__c', 'x')], both)).toBe('Waiver_Visitor__c');
    expect(await enters([setTo('Hours_Kept__c', 'x')], [setTo('Last_Hours__c', 'x')])).toBe('Waiver_Visitor__c');
  });
});

describe('a lifecycle', () => {
  it('is that of a detail with a screen of its own, also where its own automation then moves its master', async () => {
    const payment = {
      ...objectFiles(
        'Waiver_Payment__c',
        {
          Waiver__c: { type: 'MasterDetail', referenceTo: 'Waiver__c', relationshipName: 'Held_By' },
          Payment_Stage__c: { ...picklist(['Lodged', 'Settled'], true), trackHistory: true },
        },
        { enableHistory: true },
      ),
      [flow('Payment_Is_Settled')]: flowOn(
        'Waiver_Payment__c',
        { filterLogic: 'and', filters: filter('Payment_Stage__c', 'Settled'), connector: to('Close_It') },
        {
          recordUpdates: step('Close_It', null, {
            object: 'Waiver__c',
            filterLogic: 'and',
            filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: '$Record.Waiver__c' } },
            inputAssignments: setTo('Waiver_Stage__c', 'Withdrawn'),
          }),
        },
      ),
    };
    const own = pressing(setTo('Payment_Stage__c', 'Settled'), [], 'Waiver_Payment__c');
    const report = await lifecyclesOf({ ...LODGED, ...ASSESSED, ...payment, [flow('Settle_A_Payment')]: own });
    expect(keysOf(report)).toEqual([STAGE, 'CustomField:waiver_payment__c.payment_stage__c']);
    expect(report.leftApart).toEqual([]);
  });

  it('of a record type that no screen creates starts with the button of the approval process they share', async () => {
    const type = (name: string): Files => ({
      [`objects/Waiver__c/recordTypes/${name}.recordType-meta.xml`]: xml('RecordType', {
        fullName: name,
        active: true,
        label: `Of ${name}`,
      }),
    });
    const lodged = [setTo('Waiver_Stage__c', 'Lodged')];
    const report = await lifecyclesOf({
      ...WAIVER,
      ...UPDATES,
      ...type('Goodwill'),
      ...type('Hardship'),
      ...type('Courtesy'),
      [flow('Ask_For_A_Waiver')]: creating(lodged, 'Goodwill'),
      [flow('Ask_For_A_Courtesy')]: creating(lodged, 'Courtesy'),
      [approvals('Waiver_Desk')]: process(1, [answers('Waiver_Desk', null)]),
    });
    expect(report.processes.map((one) => [one.key.slice(STAGE.length), startsOf(one)])).toEqual([
      ['', ['button waiver__c.waiver_desk']],
      ['>RecordType:waiver__c.courtesy', ['screen-flow ask_for_a_courtesy']],
      ['>RecordType:waiver__c.goodwill', ['screen-flow ask_for_a_waiver']],
    ]);
  });
});

describe('the kinds of a case', () => {
  const TYPES = ['By_Letter', 'By_Telephone', 'By_Word_Of_Mouth'];
  const KINDS = ['Goodwill', 'Hardship', 'Courtesy'];
  const recordTypes = Object.fromEntries(
    TYPES.map((one) => [
      `objects/Waiver__c/recordTypes/${one}.recordType-meta.xml`,
      xml('RecordType', { fullName: one, active: true, label: one.replaceAll('_', ' ') }),
    ]),
  );
  const URGENT = objectFiles('Waiver__c', { Waiver_Urgent__c: { type: 'Checkbox', defaultValue: 'false' } });
  /** A waiver that is told of at once where it is urgent, and moved on in any case. `kind` is what the flow is handed. */
  const urgent: Files = {
    ...URGENT,
    ...PATH,
    [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
      variables: given('kind'),
      screens: step('Say_More', 'Lodge_It', {
        fields: { name: 'Is_Urgent', dataType: 'Boolean', fieldType: 'InputField', isRequired: true },
      }),
      recordCreates: {
        ...creates('Lodge_It', [setTo('Waiver_Urgent__c', '@Is_Urgent'), setTo('Waiver_Kind__c', '@kind')]),
        connector: to('Which_Way'),
      },
      decisions: decideOn('Which_Way', 'Is_Urgent', 'Tell_The_Desk', 'Take_It_On'),
      actionCalls: tells('Tell_The_Desk', 'Take_It_On'),
      recordUpdates: step('Take_It_On', null, {
        object: 'Waiver__c',
        filterLogic: 'and',
        filters: { field: 'Id', operator: 'EqualTo', value: { elementReference: 'Lodge_It' } },
        inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
      }),
    }),
  };

  it('are not hidden by a tick that a user sets', async () => {
    const ofTypes = TYPES.map((one) => ({ 'RecordType.DeveloperName': one }));
    expect(selected(await askedFor({ ...urgent, ...recordTypes }))).toEqual(ofTypes);
    const byKind = Object.fromEntries(
      KINDS.map((one) => [
        flow(`Waiver_For_${one}`),
        flowOn(
          'Waiver__c',
          {
            recordTriggerType: 'Create',
            filterLogic: 'and',
            filters: filter('Waiver_Kind__c', one),
            connector: to('Tell_Them'),
          },
          { actionCalls: tells('Tell_Them') },
        ),
      ]),
    );
    const found = selected(await askedFor({ ...urgent, ...byKind }));
    expect(found).toHaveLength(3);
    expect(found).toEqual(expect.arrayContaining(KINDS.map((one) => ({ Waiver_Kind__c: one }))));
  });

  it('are what differs in the choices of a screen, whatever word they share', async () => {
    /** A screen that asks which one it is, and leaves something else behind for each. */
    const asks = (choices: readonly string[]): Files => ({
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        choices: choices.map((one, at) => ({
          name: `Choice_${String(at)}`,
          choiceText: one,
          dataType: 'String',
          value: { stringValue: one },
        })),
        screens: step('Say_More', 'Lodge_It', {
          fields: { ...asked('Who_Asks', []), choiceReferences: choices.map((_, at) => `Choice_${String(at)}`) },
        }),
        recordCreates: { ...creates('Lodge_It', []), connector: to('Which_Way') },
        decisions: decide(
          'Which_Way',
          choices.slice(1).map((one, at) => ['Who_Asks', one, `Do_${String(at + 1)}`] as const),
          'Do_0',
        ),
        actionCalls: choices.map((_, at) =>
          step(`Do_${String(at)}`, null, { actionName: `WaiverDoor${String(at)}`, actionType: 'apex' }),
        ),
      }),
    });
    const found = async (...choices: readonly string[]): Promise<number> =>
      (await askedFor(asks(choices))).variants.length;
    expect(await found('New employee', 'New contractor', 'New vendor')).toBe(3);
    // Of two choices one is mostly the way that is left over, and no rule names it.
    expect(await found('New employee', 'New contractor')).toBe(2);
    expect(await found('New customer', 'Existing customer')).toBe(0);
    expect(await found('Approve', 'Reject with a word')).toBe(0);
    expect(await found('Now', 'Later')).toBe(0);
  });

  it('are the record types that a start can give, and none where it looks one of them up by its name', async () => {
    const typed = { ...recordTypes, ...ASKED };
    expect(selected(await askedFor(typed))).toHaveLength(3);
    const only = { ...typed, [flow('Ask_For_A_Waiver')]: creating([], 'By_Letter') };
    expect(selected(await askedFor(only))).toEqual([]);
  });

  it('are what the tick says where nothing else names them', async () => {
    expect(selected(await askedFor(urgent))).toEqual([{ Waiver_Urgent__c: 'true' }, { Waiver_Urgent__c: 'false' }]);
  });
});
