/**
 * Pages and components as starts of the finder from flows: which of them are a process, which record each is about, what
 * belongs to the flow or the page that shows it, and what is counted since nobody can see what it writes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { readReport, type ProcessReport } from '../src/report.ts';
import {
  flow,
  flowOn,
  keysOf,
  madeProject,
  nameOf,
  objectFiles,
  onStage,
  PATH,
  screenFlow,
  setTo,
  startingAt,
  step,
  stepsOf,
  to,
  valuesOf,
  WAIVER,
  xml,
} from './made.ts';

const meta = (type: string, more: Record<string, string> = {}): string => xml(type, { apiVersion: '64.0', ...more });
const cls = (name: string, methods: string): Record<string, string> => ({
  [`classes/${name}.cls`]: `public class ${name} {\n${methods}}\n`,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass', { status: 'Active' }),
});
const page = (name: string, label: string, markup: string): Record<string, string> => ({
  [`pages/${name}.page`]: markup,
  [`pages/${name}.page-meta.xml`]: meta('ApexPage', { label }),
});
const lwc = (name: string, js: string, html = '<template></template>', label = ''): Record<string, string> => ({
  [`lwc/${name}/${name}.js`]: js,
  [`lwc/${name}/${name}.html`]: html,
  [`lwc/${name}/${name}.js-meta.xml`]: meta('LightningComponentBundle', {
    isExposed: 'true',
    ...(label === '' ? {} : { masterLabel: label }),
  }),
});
const calls = (...methods: string[]): string =>
  methods.map((one) => `import ${one.replace('.', '')} from '@salesforce/apex/${one}';\n`).join('');
/** A method that moves a waiver to a stage, one that writes a note, and one that only reads. */
const moves = (name: string, stage: string): string => `    @AuraEnabled
    public static void ${name}(Id id) {
        Waiver__c one = new Waiver__c(Id = id);
        one.Waiver_Stage__c = '${stage}';
        update one;
    }
`;
const NOTES = `    @AuraEnabled
    public static void note(String text) {
        insert new Waiver_Note__c(Step_Answer__c = text);
    }
`;
const READS = `    @AuraEnabled(cacheable=true)
    public static List<Waiver__c> all() {
        return [SELECT Id FROM Waiver__c];
    }
`;

const FILES: Record<string, string> = {
  ...WAIVER,
  ...PATH,
  ...objectFiles('Waiver_Note__c', {
    Step_Answer__c: { type: 'Text', length: 80 },
    Waiver__c: { type: 'MasterDetail', referenceTo: 'Waiver__c', relationshipName: 'Notes' },
  }),
  ...objectFiles('Dispute_Note__c', { Step_Answer__c: { type: 'Text', length: 80 } }),
  ...cls('WaiverDeskController', moves('uphold', 'Upheld') + moves('turnDown', 'Turned_Down') + NOTES + READS),
  ...cls('WaiverPicks', moves('waive', 'Waived') + moves('withdraw', 'Withdrawn')),
  // Three buttons on one component, two of which move the waiver and one of which writes a note.
  ...lwc(
    'waiverDesk',
    calls(
      'WaiverDeskController.uphold',
      'WaiverDeskController.turnDown',
      'WaiverDeskController.note',
      'WaiverDeskController.all',
    ),
    '<template><c-waiver-row></c-waiver-row></template>',
    'Waiver desk',
  ),
  // What it holds runs with it, and a form of Salesforce in it shows nobody what it writes.
  ...lwc(
    'waiverRow',
    calls('WaiverPicks.withdraw'),
    '<template><lightning-record-edit-form object-api-name="Waiver__c"></lightning-record-edit-form></template>',
  ),
  // It creates a record that has nothing to do with the waivers it moves.
  ...cls('WaiverCardController', moves('uphold', 'Upheld') + NOTES.replace('Waiver_Note__c', 'Dispute_Note__c')),
  ...lwc('waiverBoard', calls('WaiverCardController.uphold', 'WaiverCardController.note')),
  ...lwc('waiverList', calls('WaiverDeskController.all')),
  ...lwc('waiverForm', "import { createRecord } from 'lightning/uiRecordApi';\n"),
  // Only a screen flow shows this one, and a flow that is no more active names the other.
  ...lwc('waiverPick', calls('WaiverPicks.waive')),
  ...lwc('waiverCard', calls('WaiverPicks.withdraw')),
  [flow('Ask_With_Pick')]: screenFlow('Ask with pick', 'Waiver_Details', {
    screens: step('Waiver_Details', null, {
      fields: { name: 'Pick', extensionName: 'c:waiverPick', fieldType: 'ComponentInstance' },
    }),
  }),
  [flow('Waiver_Unused')]: screenFlow('Waiver unused', 'Waiver_Details', {
    screens: step('Waiver_Details', null, {
      fields: { name: 'Card', extensionName: 'c:waiverCard', fieldType: 'ComponentInstance' },
    }),
  }).replace('Active', 'Obsolete'),
  ...page(
    'Waiver_Edit',
    'Edit a waiver',
    `<apex:page standardController="Waiver__c">
    <apex:form>
        <apex:commandButton action="{!save}" value="Save"/>
        <apex:commandButton action="{!cancel}" value="Cancel"/>
    </apex:form>
</apex:page>
`,
  ),
  ...page(
    'Waiver_Drop',
    'Drop a waiver',
    '<apex:page standardController="Waiver__c"><apex:form><apex:commandLink action="{!delete}"/></apex:form></apex:page>\n',
  ),
  // It opens other starts and does nothing itself.
  ...page(
    'Waiver_Menu',
    'Waiver menu',
    '<apex:page><apex:outputLink value="{!$Page.Waiver_Edit}">Edit</apex:outputLink></apex:page>\n',
  ),
  // What a saved waiver sets off is a later step of whatever saves it.
  [flow('Waiver_Is_Assessed')]: flowOn(
    'Waiver__c',
    { recordTriggerType: 'Create', filters: onStage('Lodged'), connector: to('Take_It') },
    {
      recordUpdates: step('Take_It', null, {
        inputReference: '$Record',
        inputAssignments: setTo('Waiver_Stage__c', 'Under_Assessment'),
      }),
    },
  ),
};

const reportWith = async (apex: boolean): Promise<ProcessReport> => {
  const { facts, close } = await madeProject(FILES, [], { apex });
  try {
    const report = findFromFlows(facts);
    expect(readReport('made', JSON.stringify(report))).toEqual(report);
    return report;
  } finally {
    close();
  }
};

describe('pages and components as starts', () => {
  let report: ProcessReport;
  beforeAll(async () => {
    report = await reportWith(true);
  }, 120_000);

  it('lists each page and component that writes a record, and no method, no page that opens and none that reads', () => {
    expect(report.processes.map(({ key, starts }) => [key, starts.map(({ kind }) => kind)])).toEqual([
      ['ApexPage:waiver_edit>CustomObject:waiver__c', ['page']],
      ['Flow:ask_with_pick>CustomObject:waiver__c', ['screen-flow']],
      // What it creates decides before what it updates, also where the two belong to different buttons.
      ['LightningComponentBundle:waiverboard>CustomObject:dispute_note__c', ['component']],
      // The flow that shows it is not active, so nothing holds it.
      ['LightningComponentBundle:waivercard>CustomObject:waiver__c', ['component']],
      ['LightningComponentBundle:waiverdesk>CustomObject:waiver__c', ['component']],
    ]);
  });

  it('makes one process of a component with several buttons, about the record with a state', () => {
    const desk = startingAt(report, 'waiverDesk');
    expect([desk.name, desk.mainRecord, desk.tier]).toEqual(['Waiver desk', 'Waiver__c', 'probable']);
    // Each button gives its outcome, also the one on what the component holds.
    expect(valuesOf(desk)).toEqual(['Turned_Down', 'Upheld', 'Withdrawn']);
    expect(stepsOf(desk)).toEqual([
      'create waiverdeskcontroller#method:note(string)',
      'update waiverdeskcontroller#method:turndown(id)',
      'update waiverdeskcontroller#method:uphold(id)',
      'update waiverpicks#method:withdraw(id)',
    ]);
    // The form of Salesforce in what it holds is not seen, and is counted.
    expect(desk.unknowns).toContainEqual({ kind: 'page-script-not-read', count: 1 });
    expect(report.labels?.['LightningComponentBundle:waiverdesk']).toBe('Waiver desk');
  });

  it('takes a page that saves through its standard controller, with what the save sets off', () => {
    const edit = startingAt(report, 'Waiver_Edit');
    expect([edit.name, edit.mainRecord, edit.tier]).toEqual(['Edit a waiver', 'Waiver__c', 'probable']);
    expect(edit.steps.map(({ kind, key, tier }) => [kind, nameOf({ component: key }), tier])).toEqual([
      ['create', 'waiver_edit', 'probable'],
      ['update', 'waiver_is_assessed#element:take_it', 'probable'],
    ]);
    expect(valuesOf(edit)).toEqual(['Under_Assessment']);
  });

  it('puts a component that only a screen flow shows into the flow, with what it writes', () => {
    const asked = startingAt(report, 'Ask_With_Pick');
    expect(stepsOf(asked)).toEqual(['screen ask_with_pick.waiver_details', 'update waiverpicks#method:waive(id)']);
    expect(valuesOf(asked)).toEqual(['Waived']);
    expect(asked.links).toContainEqual({ kind: 'flow-to-apex', tier: 'probable', count: 1 });
  });

  it('lists apart a start whose writing gives no record, and counts what nobody sees', () => {
    expect(report.withoutRecord?.map(nameOf)).toEqual(['waiver_drop', 'waiverform']);
    expect(report.unknowns).toContainEqual({ kind: 'page-script-not-read', count: 1 });
    // The list only reads. It calls Apex, so the coverage has it. The pages of a standard controller call none.
    expect(JSON.stringify([report.processes, report.withoutRecord])).not.toContain('waiverlist');
    expect(report.coverage?.callersOfApex).toEqual({ listed: 5, of: 6 });
  });

  it('gives none of them in a run without Apex', async () => {
    const off = await reportWith(false);
    expect(keysOf(off)).toEqual(['CustomField:waiver__c.waiver_stage__c']);
    expect(JSON.stringify(off.processes)).not.toMatch(/ApexPage|LightningComponent/);
  }, 120_000);
});
