/**
 * The finder with Apex: what a review of it found, each on the least project that shows it. A job whose method stands in
 * a base class, the main record of a start whose code calls shared code, the class behind a page, a batch class that
 * other code starts, and an approval process that code may submit to.
 */
import { describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { reachFrom, startsOf } from '../src/facts/apex-graph.ts';
import type { ProjectFacts } from '../src/facts/facts.ts';
import { Pieces } from '../src/finder/acts.ts';
import { findFromFlows } from '../src/finder/flows.ts';
import { readReport, type ProcessReport } from '../src/report.ts';
import {
  approval,
  fieldUpdate,
  flow,
  keysOf,
  madeProject,
  nameOf,
  objectFiles,
  PATH,
  screenFlow,
  setTo,
  startingAt,
  step,
  stepsOf,
  valuesOf,
  WAIVER,
  xml,
} from './made.ts';

const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: `${code}\n`,
  [`classes/${name}.cls-meta.xml`]: xml('ApexClass', { apiVersion: '64.0', status: 'Active' }),
});
const trigger = (name: string, code: string, status = 'Active'): Record<string, string> => ({
  [`triggers/${name}.trigger`]: `${code}\n`,
  [`triggers/${name}.trigger-meta.xml`]: xml('ApexTrigger', { apiVersion: '64.0', status }),
});
const page = (name: string, code: string): Record<string, string> => ({
  [`pages/${name}.page`]: `${code}\n`,
  [`pages/${name}.page-meta.xml`]: xml('ApexPage', { apiVersion: '64.0', label: name.replaceAll('_', ' ') }),
});
const lwc = (name: string, script: string, markup = '<template></template>'): Record<string, string> => ({
  [`lwc/${name}/${name}.js`]: `${script}export default class extends Object {}\n`,
  [`lwc/${name}/${name}.html`]: `${markup}\n`,
  [`lwc/${name}/${name}.js-meta.xml`]: xml('LightningComponentBundle', { apiVersion: '64.0', isExposed: true }),
});

/** The report on a project with a waiver whose stage is a state field, and these files. `ask` can look at the facts. */
async function reportWith(
  files: Record<string, string>,
  ask: (facts: ProjectFacts) => void = () => undefined,
): Promise<ProcessReport> {
  const { facts, close } = await madeProject({ ...WAIVER, ...PATH, ...files }, [], { apex: true });
  try {
    ask(facts);
    const report = findFromFlows(facts);
    expect(readReport('made', JSON.stringify(report))).toEqual(report);
    return report;
  } finally {
    close();
  }
}
const kindsOf = ({ processes }: ProcessReport): unknown[] =>
  processes.map(({ key, starts }) => [key, starts.map((one) => `${one.kind} ${nameOf(one)}`)]);
const tiersOf = ({ processes }: ProcessReport): unknown[] =>
  processes.map(({ tier, outcomes }) => [tier, [...new Set(outcomes.map((one) => one.tier))]]);
/** Moves every waiver into a stage. */
const moves = (stage: string): string =>
  `for (Waiver__c one : [SELECT Id FROM Waiver__c]) { one.Waiver_Stage__c = '${stage}'; update one; }`;

describe('a job whose method stands in a base class', () => {
  const job = (name: string, stage: string): Record<string, string> =>
    cls(name, `public class ${name} extends WaiverBase { protected override void work() { ${moves(stage)} } }`);

  it('starts at each class that can be scheduled, with what that class does, and not at the base class', async () => {
    const own: unknown[] = [];
    const report = await reportWith(
      {
        ...cls(
          'WaiverBase',
          `public abstract class WaiverBase implements Schedulable {
    public void execute(SchedulableContext context) { this.work(); }
    protected abstract void work();
}`,
        ),
        ...job('WaiverCloseJob', 'Withdrawn'),
        ...job('WaiverOpenJob', 'Upheld'),
      },
      ({ apex }) => {
        for (const { member, of } of startsOf(apex))
          own.push([
            of,
            reachFrom(apex, member, of).effects.flatMap(({ fields }) => fields.flatMap(({ values }) => values)),
          ]);
      },
    );
    expect(own).toEqual([
      ['ApexClass:waiverclosejob', [{ is: 'literal', text: 'Withdrawn' }]],
      ['ApexClass:waiveropenjob', [{ is: 'literal', text: 'Upheld' }]],
    ]);
    expect(kindsOf(report)).toEqual([
      ['CustomField:waiver__c.waiver_stage__c', ['schedule waiverclosejob', 'schedule waiveropenjob']],
    ]);
    expect(report.processes.flatMap(valuesOf)).toEqual(['Upheld', 'Withdrawn']);
    // Each stands where its class is declared.
    expect(report.processes[0]?.evidence.map(({ path, line }) => [path.split('/').at(-1), line])).toEqual(
      expect.arrayContaining([
        ['WaiverCloseJob.cls', 1],
        ['WaiverOpenJob.cls', 1],
      ]),
    );
  }, 120_000);
});

describe('the main record of a start that writes through shared code', () => {
  const LODGE = cls(
    'WaiverService',
    "public class WaiverService { public static void lodge() { insert new Waiver__c(Waiver_Stage__c = 'Lodged'); } }",
  );
  /** Other starts that call the same service, so that many share it. */
  const others = Object.assign(
    {},
    ...['WaiverStarts', 'WaiverGate'].map((name) =>
      cls(name, `global class ${name} { webservice static void lodge() { WaiverService.lodge(); } }`),
    ),
  ) as Record<string, string>;

  it('is the one with a state, though the class itself only logs its request', async () => {
    const report = await reportWith({
      ...LODGE,
      ...others,
      ...objectFiles('Waiver_Look__c', {}),
      ...cls(
        'WaiverRequest',
        `global class WaiverRequest {
    webservice static void lodge() {
        insert new Waiver_Look__c(Name = 'asked');
        WaiverService.lodge();
    }
}`,
      ),
    });
    expect(startingAt(report, 'WaiverRequest').mainRecord).toBe('Waiver__c');
  }, 120_000);

  it('is not the one that a helper of many starts creates, where nothing else tells two apart', async () => {
    const mainWith = async (more: Record<string, string>): Promise<unknown> => {
      const report = await reportWith({
        ...more,
        ...objectFiles('Waiver_Look__c', {}),
        ...objectFiles('Waiver_Line__c', {}),
        ...cls(
          'WaiverStore',
          "public class WaiverStore { public static void keep() { insert new Waiver_Line__c(Name = 'kept'); } }",
        ),
        ...cls(
          'WaiverRequest',
          `global class WaiverRequest {
    webservice static void lodge() {
        insert new Waiver_Look__c(Name = 'asked');
        WaiverStore.keep();
    }
}`,
        ),
      });
      return startingAt(report, 'WaiverRequest').mainRecord;
    };
    expect(await mainWith({})).toBe('Waiver_Line__c');
    const gate = cls(
      'WaiverGate',
      'global class WaiverGate { webservice static void lodge() { WaiverStore.keep(); } }',
    );
    expect(await mainWith(gate)).toBe('Waiver_Look__c');
  }, 120_000);

  it('is the one that a method creates, though the flow that calls it updates another record', async () => {
    const report = await reportWith({
      ...LODGE,
      ...others,
      ...objectFiles('Waiver_Partner__c', {}),
      ...cls(
        'WaiverWork',
        'public class WaiverWork { @InvocableMethod public static void lodge(List<Id> ids) { WaiverService.lodge(); } }',
      ),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Say_More', {
        screens: step('Say_More', 'Name_It'),
        recordUpdates: step('Name_It', 'Lodge_It', {
          object: 'Waiver_Partner__c',
          filterLogic: 'and',
          filters: { field: 'Name', operator: 'EqualTo', value: { stringValue: 'A name' } },
          inputAssignments: setTo('Name', 'Another name'),
        }),
        actionCalls: step('Lodge_It', null, { actionName: 'WaiverWork', actionType: 'apex' }),
      }),
    });
    expect(startingAt(report, 'Ask_For_A_Waiver').mainRecord).toBe('Waiver__c');
  }, 120_000);
});

describe('the class behind a page', () => {
  it('saves through the standard controller what it sets on the record', async () => {
    const report = await reportWith({
      ...page(
        'Waiver_Page',
        `<apex:page standardController="Waiver__c" extensions="WaiverExtension">
    <apex:form><apex:commandButton action="{!waive}" value="Waive"/></apex:form>
</apex:page>`,
      ),
      ...cls(
        'WaiverExtension',
        `public class WaiverExtension {
    private final ApexPages.StandardController controller;
    private final Waiver__c record;
    public WaiverExtension(ApexPages.StandardController controller) {
        this.controller = controller;
        this.record = (Waiver__c) controller.getRecord();
    }
    public PageReference waive() {
        record.Waiver_Stage__c = 'Waived';
        return controller.save();
    }
}`,
      ),
    });
    const waive = startingAt(report, 'Waiver_Page');
    expect([waive.mainRecord, stepsOf(waive), valuesOf(waive)]).toEqual([
      'Waiver__c',
      ['update waiverextension#method:waive()'],
      ['Waived'],
    ]);
  }, 120_000);

  it('saves in an action what its constructor sets when the page opens', async () => {
    const report = await reportWith({
      ...page(
        'Waiver_Home',
        `<apex:page controller="WaiverPageController">
    <apex:form><apex:commandButton action="{!lodge}" value="Lodge"/></apex:form>
</apex:page>`,
      ),
      ...cls(
        'WaiverPageController',
        `public class WaiverPageController {
    public Waiver__c one { get; set; }
    public WaiverPageController() { one = new Waiver__c(Waiver_Stage__c = 'Lodged'); }
    public WaiverPageController(String other) { one = new Waiver__c(Waiver_Stage__c = 'Withdrawn'); }
    public void lodge() { insert one; }
}`,
      ),
    });
    expect(valuesOf(startingAt(report, 'Waiver_Home'))).toEqual(['Lodged']);
  }, 120_000);

  it('is no start where only a component holds it, and one where a Lightning page or a tab opens it too', async () => {
    const files = {
      ...cls(
        'WaiverService',
        `public class WaiverService {
    @AuraEnabled public static void uphold() { ${moves('Upheld')} }
    @AuraEnabled public static void waive() { ${moves('Waived')} }
}`,
      ),
      ...lwc(
        'waiverHome',
        "import uphold from '@salesforce/apex/WaiverService.uphold';\n",
        '<template><c-waiver-inner></c-waiver-inner></template>',
      ),
      ...lwc('waiverInner', "import waive from '@salesforce/apex/WaiverService.waive';\n"),
    };
    const starts = async (more: Record<string, string>): Promise<unknown[]> =>
      kindsOf(await reportWith({ ...files, ...more })).map((one) => (one as [string, string[]])[1]);
    expect(await starts({})).toEqual([['component waiverhome']]);
    const both = [['component waiverhome'], ['component waiverinner']];
    const opened = xml('FlexiPage', {
      flexiPageRegions: {
        componentInstances: { componentName: 'c:waiverInner' },
        name: 'main',
        type: 'Region',
      },
      masterLabel: 'Waiver page',
      type: 'AppPage',
    });
    expect(await starts({ 'flexipages/Waiver_Page.flexipage-meta.xml': opened })).toEqual(both);
    const tab = xml('CustomTab', { label: 'Waiver tab', lwcComponent: 'waiverInner', motif: 'Custom1: Heart' });
    expect(await starts({ 'tabs/Waiver_Tab.tab-meta.xml': tab })).toEqual(both);
  }, 120_000);
});

describe('a batch class', () => {
  const batch = (name: string, stage: string, finish = ''): Record<string, string> =>
    cls(
      name,
      `public class ${name} implements Database.Batchable<SObject> {
    public Database.QueryLocator start(Database.BatchableContext context) { return Database.getQueryLocator('SELECT Id FROM Waiver__c'); }
    public void execute(Database.BatchableContext context, List<Waiver__c> all) {
        for (Waiver__c one : all) { one.Waiver_Stage__c = '${stage}'; }
        update all;
    }
    public void finish(Database.BatchableContext context) { ${finish} }
}`,
    );

  it('belongs to the code that starts it, also where it writes the state of another object', async () => {
    const report = await reportWith({
      ...objectFiles('Waiver_Look__c', {}),
      ...batch('WaiverBatch', 'Withdrawn'),
      ...cls(
        'WaiverGate',
        `global class WaiverGate {
    webservice static void sweep() {
        insert new Waiver_Look__c(Name = 'asked');
        Database.executeBatch(new WaiverBatch());
    }
}`,
      ),
    });
    expect(kindsOf(report)).toEqual([['ApexClass:waivergate>CustomObject:waiver_look__c', ['api waivergate']]]);
    expect(stepsOf(startingAt(report, 'WaiverGate'))).toContain(
      'update waiverbatch#method:execute(database.batchablecontext,list<waiver__c>)',
    );
    expect(report.housekeeping).toEqual([]);
  }, 120_000);

  it('is a start where nothing starts it, and the one that starts the next where they start each other', async () => {
    const report = await reportWith({
      ...batch('WaiverBatch', 'Withdrawn', 'Database.executeBatch(new WaiverNextBatch());'),
      ...batch('WaiverNextBatch', 'Upheld', 'Database.executeBatch(new WaiverBatch());'),
    });
    expect(kindsOf(report)).toEqual([['CustomField:waiver__c.waiver_stage__c', ['schedule waiverbatch']]]);
    expect(report.processes.flatMap(valuesOf)).toEqual(['Upheld', 'Withdrawn']);
  }, 120_000);
});

describe('an approval process that nothing is known to submit to', () => {
  const DESK = {
    'approvalProcesses/Waiver__c.Waiver_Desk.approvalProcess-meta.xml': approval('Waiver desk', null, {
      approve: 'Mark_Upheld',
      reject: 'Mark_Turned_Down',
    }),
    'workflows/Waiver__c.workflow-meta.xml': xml('Workflow', {
      fieldUpdates: [
        fieldUpdate('Mark_Upheld', 'Waiver_Stage__c', 'Upheld'),
        fieldUpdate('Mark_Turned_Down', 'Waiver_Stage__c', 'Turned_Down'),
      ],
    }),
  };
  /** A class that submits a record it only has the id of. */
  const submits = (process: string): Record<string, string> =>
    cls(
      'WaiverStarts',
      `global class WaiverStarts {
    webservice static void send(Id one) {
        Approval.ProcessSubmitRequest request = new Approval.ProcessSubmitRequest();
        request.setObjectId(one);
        ${process}
        Approval.process(request);
    }
}`,
    );
  const names = (process: string): string => `request.setProcessDefinitionNameOrId('${process}');`;

  it('surely starts with the button only where no code can be what submits to it', async () => {
    expect(tiersOf(await reportWith(DESK))).toEqual([['confirmed', ['confirmed']]]);
    expect(tiersOf(await reportWith({ ...DESK, ...submits(names('Another_Desk')) }))).toEqual([
      ['confirmed', ['confirmed']],
    ]);
    for (const process of ['', names('Waiver_Desk')]) {
      const report = await reportWith({ ...DESK, ...submits(process) });
      expect(kindsOf(report)).toEqual([
        ['ApprovalProcess:waiver__c.waiver_desk>CustomObject:waiver__c', ['button waiver__c.waiver_desk']],
      ]);
      expect(tiersOf(report)).toEqual([['probable', ['probable']]]);
    }
  }, 240_000);

  it('goes on with the record of a trigger that submits it, and not where the trigger submits another one', async () => {
    const watches = (record: string): Record<string, string> => ({
      ...DESK,
      ...cls(
        'WaiverGate',
        "global class WaiverGate { webservice static void lodge() { insert new Waiver__c(Waiver_Stage__c = 'Lodged'); } }",
      ),
      ...trigger(
        'WaiverSelfTrigger',
        `trigger WaiverSelfTrigger on Waiver__c (after insert) {
    for (Waiver__c one : ${record}) {
        Approval.ProcessSubmitRequest request = new Approval.ProcessSubmitRequest();
        request.setObjectId(one.Id);
        Approval.process(request);
    }
}`,
      ),
    });
    const valuesWith = async (record: string): Promise<unknown> =>
      valuesOf(startingAt(await reportWith(watches(record)), 'WaiverGate'));
    // The stage it is lodged with is no end where the desk answers about the same waiver.
    expect(await valuesWith('Trigger.new')).toEqual(['Turned_Down', 'Upheld']);
    expect(await valuesWith('[SELECT Id FROM Waiver__c]')).toEqual(['Lodged', 'Turned_Down', 'Upheld']);
  }, 240_000);
});

describe('a trigger', () => {
  const queues = (name: string, status: string): Record<string, string> =>
    trigger(
      name,
      `trigger ${name} on Waiver__c (after insert) {
    insert new Waiver_Look__c(Name = 'asked');
    System.enqueueJob(new WaiverLater());
}`,
      status,
    );
  const FILES = {
    ...objectFiles('Waiver_Look__c', {}),
    ...cls(
      'WaiverLater',
      `public class WaiverLater implements Queueable { public void execute(QueueableContext context) { ${moves('Upheld')} } }`,
    ),
  };

  it('does what it queues later, and nothing where it is turned off', async () => {
    const later = (facts: ProjectFacts): unknown =>
      new Pieces(facts)
        .of('ApexTrigger:waiverselftrigger' as ComponentKey)
        ?.acts.map(({ kind, later: isLater }) => [kind, isLater]);
    const seen: unknown[] = [];
    const keep = (facts: ProjectFacts): void => void seen.push(later(facts));
    const on = await reportWith({ ...FILES, ...queues('WaiverSelfTrigger', 'Active') }, keep);
    const off = await reportWith({ ...FILES, ...queues('WaiverSelfTrigger', 'Inactive') }, keep);
    // The acts stand by their places, and the class of the job comes before the trigger.
    expect(seen).toEqual([
      [
        ['update', true],
        ['create', false],
      ],
      undefined,
    ]);
    expect([keysOf(on), keysOf(off)]).toEqual([['CustomField:waiver__c.waiver_stage__c'], []]);
  }, 120_000);
});
