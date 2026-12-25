/**
 * What the last review before the last measured run found, in both finders, each finding on a small project of the form
 * it describes: a report that nobody could read, processes and lifecycles that were lost, and kinds of case that were
 * hidden by something that says less.
 */
import { describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import { cls, trigger } from './lives.ts';
import {
  PATH,
  WAIVER,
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
import { FIELDS, creates } from './ways.ts';

type Parts = Readonly<Record<string, Made>>;
type Files = Readonly<Record<string, string>>;

const selected = ({ variants }: ListedProcess): unknown[] => variants.map(({ selects }) => selects);
/** The process that starts with the flow `Ask_For_A_Waiver`, on the waiver with its fields. */
const askedFor = async (files: Files): Promise<ListedProcess> =>
  startingAt(await madeReport({ ...WAIVER, ...FIELDS, ...files }), 'Ask_For_A_Waiver');
/** A decision on whether a resource is ticked. */
const decideOn = (name: string, resource: string, yes: string, no: string | null): Parts => ({
  ...step(name, null, { defaultConnectorLabel: 'No' }),
  ...(no === null ? {} : { defaultConnector: to(no) }),
  rules: {
    name: `${name}_Yes`,
    label: 'Yes',
    conditionLogic: 'and',
    conditions: { leftValueReference: resource, operator: 'EqualTo', rightValue: { booleanValue: true } },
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

  it('are what the tick says where nothing else names them', async () => {
    expect(selected(await askedFor(urgent))).toEqual([{ Waiver_Urgent__c: 'true' }, { Waiver_Urgent__c: 'false' }]);
  });
});

