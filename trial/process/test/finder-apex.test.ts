/**
 * The finder from flows with Apex: a chain that passes a trigger and the classes behind it, a class as a start, and the
 * values Apex writes. On one project made for the test, in the forms that real projects use: a trigger that hands over to
 * a handler with a base class, a service, a unit of work and a log that everything shares, two triggers that set each
 * other off, a method that a flow calls, classes that Salesforce runs at their time, and a test class.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { readReport, type ListedProcess, type ProcessReport } from '../src/report.ts';
import {
  approval,
  flow,
  flowOf,
  flowOn,
  input,
  madeProject,
  nameOf,
  objectFiles,
  onStage,
  picklist,
  screenFlow,
  setTo,
  startingAt,
  step,
  to,
  valuesOf,
  WAIVER,
  xml,
  type MadeProject,
} from './made.ts';

const meta = (type: string): string => xml(type, { apiVersion: '64.0', status: 'Active' });
const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: code,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass'),
});
const trigger = (name: string, code: string): Record<string, string> => ({
  [`triggers/${name}.trigger`]: code,
  [`triggers/${name}.trigger-meta.xml`]: meta('ApexTrigger'),
});

const FILES: Record<string, string> = {
  ...WAIVER,
  ...objectFiles(
    'Dispute__c',
    {
      Dispute_Status__c: { ...picklist(['Lodged', 'Settled', 'Dismissed']), trackHistory: true },
      Waiver__c: { type: 'Lookup', referenceTo: 'Waiver__c', relationshipName: 'Disputes' },
    },
    { enableHistory: true },
  ),
  ...objectFiles('Waiver_Log__c', { Step_Answer__c: { type: 'Text', length: 80 } }),
  ...objectFiles('Waiver_Note__c', { Step_Answer__c: { type: 'Text', length: 80 } }),
  // One trigger for the object, which hands over to a handler. The base class of the handler chooses what runs.
  ...trigger(
    'WaiverTrigger',
    `trigger WaiverTrigger on Waiver__c (before insert, after insert, after update) {
    new WaiverHandler().run();
}
`,
  ),
  ...cls(
    'WaiverBase',
    `public virtual class WaiverBase {
    public void run() {
        if (Trigger.isBefore) {
            this.before(Trigger.new);
        } else {
            this.after(Trigger.new);
        }
    }
    protected virtual void before(List<SObject> records) {}
    protected virtual void after(List<SObject> records) {}
}
`,
  ),
  ...cls(
    'WaiverHandler',
    `public class WaiverHandler extends WaiverBase {
    protected override void before(List<SObject> records) {
        WaiverLog.keep('before');
    }
    protected override void after(List<SObject> records) {
        WaiverService.assess((List<Waiver__c>) records);
        DisputeService.settle(records);
        WaiverLog.keep('after');
    }
}
`,
  ),
  ...cls(
    'WaiverService',
    `public class WaiverService {
    public static void assess(List<Waiver__c> waivers) {
        List<Waiver__c> changed = new List<Waiver__c>();
        for (Waiver__c one : [SELECT Id FROM Waiver__c WHERE Id IN :waivers]) {
            one.Waiver_Stage__c = 'Under_Assessment';
            changed.add(one);
        }
        WorkUnit.save(changed);
        WaiverLog.keep('assessed');
    }
}
`,
  ),
  ...cls(
    'WorkUnit',
    `public class WorkUnit {
    public static void save(List<SObject> records) {
        update records;
    }
}
`,
  ),
  ...cls(
    'WaiverLog',
    `public class WaiverLog {
    public static void keep(String text) {
        insert new Waiver_Log__c(Step_Answer__c = text);
    }
}
`,
  ),
  // The second trigger: a dispute that changes moves its waiver, and a waiver that changes settles its disputes.
  ...trigger(
    'DisputeTrigger',
    `trigger DisputeTrigger on Dispute__c (after update) {
    WaiverService.assess([SELECT Id FROM Waiver__c LIMIT 1]);
    WaiverLog.keep('dispute');
}
`,
  ),
  ...cls(
    'DisputeService',
    `public class DisputeService {
    public static void settle(List<SObject> waivers) {
        List<Dispute__c> open = [SELECT Id FROM Dispute__c WHERE Waiver__c IN :waivers];
        for (Dispute__c one : open) {
            one.Dispute_Status__c = statusOf(one);
        }
        update open;
        for (Dispute__c one : open) {
            Approval.ProcessSubmitRequest request = new Approval.ProcessSubmitRequest();
            request.setObjectId(one.Id);
            Approval.process(request);
        }
        Flow.Interview.createInterview('Tell_Desk', new Map<String, Object>()).start();
    }
    private static String statusOf(Dispute__c one) {
        return one.Id == null ? 'Lodged' : 'Settled';
    }
}
`,
  ),
  'approvalProcesses/Dispute__c.Dispute_Desk.approvalProcess-meta.xml': approval('Dispute Desk', null, {}),
  [flow('Tell_Desk')]: flowOf('Tell desk', 'Note_It', {
    recordCreates: step('Note_It', null, {
      object: 'Waiver_Note__c',
      inputAssignments: setTo('Step_Answer__c', 'told'),
    }),
  }),
  // What the trigger leaves goes on in a flow.
  [flow('Waiver_Is_Assessed')]: flowOn(
    'Waiver__c',
    { filters: onStage('Under_Assessment'), connector: to('Uphold_It') },
    {
      recordUpdates: step('Uphold_It', null, {
        inputReference: '$Record',
        inputAssignments: setTo('Waiver_Stage__c', 'Upheld'),
      }),
    },
  ),
  // A person starts on a screen, and a method does the writing.
  [flow('Waiver_Intake')]: screenFlow('Waiver intake', 'Waiver_Details', {
    screens: step('Waiver_Details', 'Assess_It', {
      fields: { name: 'Why', fieldType: 'InputField', dataType: 'String' },
    }),
    actionCalls: step('Assess_It', null, {
      actionName: 'WaiverAssess',
      actionType: 'apex',
      inputParameters: [input('ids', '@recordId')],
    }),
  }),
  ...cls(
    'WaiverAssess',
    `public class WaiverAssess {
    @InvocableMethod(label='Assess waivers')
    public static void run(List<Id> ids) {
        List<Waiver__c> found = [SELECT Id FROM Waiver__c WHERE Id IN :ids];
        for (Waiver__c one : found) {
            one.Waiver_Stage__c = 'Waived';
        }
        update found;
        WaiverLog.keep('waived');
    }
}
`,
  ),
  // Open to a caller outside the org.
  ...cls(
    'WaiverInbox',
    `@RestResource(urlMapping='/waivers/*')
global class WaiverInbox {
    @HttpPost
    global static void lodge() {
        WaiverLog.keep('lodged');
        insert new Waiver__c(Waiver_Stage__c = 'Lodged');
    }
    @HttpGet
    global static List<Waiver__c> all() {
        return [SELECT Id FROM Waiver__c];
    }
}
`,
  ),
  ...cls(
    'WaiverRoute',
    `global class WaiverRoute {
    webservice static void note(String text) {
        insert new Waiver_Note__c(Step_Answer__c = text);
        WaiverLog.keep('noted');
    }
}
`,
  ),
  ...cls(
    'WaiverMail',
    `global class WaiverMail {
    webservice static void move(Id id, String stage) {
        Waiver__c one = new Waiver__c(Id = id);
        one.Waiver_Stage__c = stage;
        update one;
    }
}
`,
  ),
  // What Salesforce runs at its time.
  ...cls(
    'WaiverSweepJob',
    `public class WaiverSweepJob implements Schedulable {
    public void execute(SchedulableContext context) {
        List<Waiver__c> late = [SELECT Id FROM Waiver__c WHERE Waiver_Stage__c = 'Lodged'];
        for (Waiver__c one : late) {
            one.Waiver_Stage__c = 'Withdrawn';
        }
        update late;
    }
}
`,
  ),
  ...cls(
    'WaiverTidyJob',
    `public class WaiverTidyJob implements Schedulable {
    public void execute(SchedulableContext context) {
        delete [SELECT Id FROM Waiver_Log__c];
    }
}
`,
  ),
  ...cls(
    'WaiverServiceTest',
    `@IsTest
private class WaiverServiceTest {
    @IsTest
    static void assesses() {
        insert new Waiver__c(Waiver_Stage__c = 'Turned_Down');
    }
}
`,
  ),
};

const reportOf = (made: MadeProject): ProcessReport => {
  const report = findFromFlows(made.facts);
  const read = readReport('made', JSON.stringify(report));
  expect(read).toEqual(report);
  return read;
};
const stepsOf = ({ steps }: ListedProcess): string[] =>
  steps.map(({ kind, key, tier }) => `${kind} ${key.slice(key.indexOf(':') + 1)} ${tier}`);

describe('a project with Apex in the forms that projects use', () => {
  let made: MadeProject;
  let without: MadeProject;
  let report: ProcessReport;
  beforeAll(async () => {
    made = await madeProject(FILES, [], { apex: true });
    without = await madeProject(FILES, [], { apex: false });
    report = reportOf(made);
  }, 120_000);
  afterAll(() => {
    made.close();
    without.close();
  });

  const apexSteps = (one: ListedProcess): ListedProcess['steps'] =>
    one.steps.filter(({ key }) => /^Apex(Class|Trigger):/.test(key));

  it('lists a process for each start, and none for a trigger, a handler, a service or a helper', () => {
    expect(report.apex).toBe(true);
    expect(report.processes.map(({ key, starts }) => [key, starts.map(({ kind }) => kind)])).toEqual([
      ['ApexClass:waiverinbox>CustomObject:waiver__c', ['api']],
      ['ApexClass:waivermail>CustomObject:waiver__c', ['api']],
      ['ApexClass:waiverroute>CustomObject:waiver_note__c', ['api']],
      // The others come to it, and none of them is about a dispute.
      ['ApprovalProcess:dispute__c.dispute_desk>CustomObject:dispute__c', ['button']],
      ['CustomField:waiver__c.waiver_stage__c', ['schedule']],
      ['Flow:waiver_intake>CustomObject:waiver__c', ['screen-flow']],
    ]);
    // Both triggers and the flow that goes on behind them are later steps of what a person starts.
    expect(report.coverage).toMatchObject({ triggers: { listed: 2, of: 2 }, activeFlows: { listed: 3, of: 3 } });
    expect(report.withoutRecord).toEqual([]);
    // A flow that only Apex starts has nothing that starts it where Apex is not read.
    expect(report.notStarted).toEqual([]);
    expect(reportOf(without).notStarted?.map(nameOf)).toEqual(['tell_desk']);
  });

  it('leads a chain from a flow into a method, through a trigger with its handler, and on to a flow', () => {
    const intake = startingAt(report, 'Waiver_Intake');
    expect(stepsOf(intake)).toEqual([
      'screen waiver_intake#element:waiver_details confirmed',
      'call waiver_intake#element:assess_it confirmed',
      // The method that the action calls, and the log that everything keeps.
      'update waiverassess#method:run(list<id>) probable',
      'create waiverlog#method:keep(string) probable',
      // The trigger on the waiver: its handler settles the disputes, and its service saves through a unit of work,
      // whose object the call names.
      'update disputeservice#method:settle(list<sobject>) probable',
      'update waiverservice#method:assess(list<waiver__c>) probable',
      'submit disputeservice#method:settle(list<sobject>) probable',
      'call disputeservice#method:settle(list<sobject>) probable',
      // What the service leaves sets off a flow, the code submits a dispute, and it starts a flow by itself.
      'update waiver_is_assessed#element:uphold_it probable',
      'approve dispute__c.dispute_desk#element:desk_answers probable',
      'create tell_desk#element:note_it probable',
    ]);
    expect(intake.links?.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(['flow-to-apex', 'trigger-to-apex', 'apex-to-record', 'flow-to-approval-process']),
    );
    expect(intake.branches).toEqual([]);
    expect(intake.unknowns).toEqual(expect.arrayContaining([{ kind: 'apex-condition-not-read', count: 2 }]));
  });

  it('takes every step and every link through Apex as probable at most, and a step of a method once', () => {
    for (const one of report.processes) {
      expect(apexSteps(one).filter(({ tier }) => tier === 'confirmed')).toEqual([]);
      if (apexSteps(one).length > 0) expect(one.tier).not.toBe('confirmed');
      const names = one.steps.map(({ key, kind }) => `${kind} ${key}`);
      expect(new Set(names).size).toBe(names.length);
      // A step of Apex names the method and what it writes.
      for (const step of apexSteps(one)) expect(step.label).toBeUndefined();
    }
    const writes = startingAt(report, 'Waiver_Intake').steps.find(({ key }) => key.includes('waiverassess'))?.writes;
    expect(writes).toEqual([{ field: 'Waiver__c.Waiver_Stage__c', value: 'Waived' }]);
  });

  it('ends where two triggers set each other off, and reaches the approval process that the code submits to', () => {
    // The chain submits the dispute, so it is not sure that a user presses the button of the approval process.
    expect(startingAt(report, 'Dispute__c.Dispute_Desk').tier).toBe('probable');
    const inbox = startingAt(report, 'WaiverInbox');
    expect(inbox.links?.filter(({ kind }) => kind === 'flow-to-approval-process')).toEqual([
      { kind: 'flow-to-approval-process', tier: 'probable', count: 1 },
    ]);
  });

  it('takes the main record from what a start creates, and from shared code only where nothing else decides', () => {
    // The method updates waivers, and the only record it creates is one of the log, on which nobody works.
    expect(startingAt(report, 'Waiver_Intake').mainRecord).toBe('Waiver__c');
    // This one creates both, and the waiver has a state.
    expect(startingAt(report, 'WaiverInbox').mainRecord).toBe('Waiver__c');
    // Neither object has a state field, and the log is written last. Every start shares its code.
    expect(startingAt(report, 'WaiverRoute').mainRecord).toBe('Waiver_Note__c');
  });

  it('starts a process at a class that a caller outside the org can call, with the name of the class', () => {
    const inbox = startingAt(report, 'WaiverInbox');
    expect([inbox.name, inbox.mainRecord, inbox.starts.map(({ kind }) => kind)]).toEqual([
      'WaiverInbox',
      'Waiver__c',
      ['api'],
    ]);
    // The value the class writes is no end where a flow goes on from what the trigger leaves. What only Apex could set
    // after it does not take it away.
    expect(valuesOf(inbox)).toEqual(['Lodged', 'Upheld']);
  });

  it('gives an outcome without a value where Apex writes none out, and counts it', () => {
    const mail = startingAt(report, 'WaiverMail');
    expect(mail.outcomes.map(({ field, value, checkable }) => [field, value, checkable])).toContainEqual([
      'Waiver_Stage__c',
      null,
      false,
    ]);
    // Its own, and two in the classes that its chain passes: the text of the log, and a status that a method works out.
    expect(mail.unknowns).toContainEqual({ kind: 'apex-value-no-literal', count: 3 });
  });

  it('puts a scheduled class to the process of the state field it writes, and lists one that writes none apart', () => {
    const sweep = startingAt(report, 'WaiverSweepJob');
    expect([sweep.key, sweep.starts.map(({ kind }) => kind)]).toEqual([
      'CustomField:waiver__c.waiver_stage__c',
      ['schedule'],
    ]);
    expect(valuesOf(sweep)).toContain('Withdrawn');
    expect(report.housekeeping.map(nameOf)).toEqual(['waivertidyjob']);
  });

  it('leaves a test class out', () => {
    const text = JSON.stringify(report);
    expect(text).not.toContain('waiverservicetest');
    expect(text).not.toContain('Turned_Down');
  });

  it('gives the same report again, and leaves all of Apex out where it is told to', () => {
    expect(JSON.stringify(reportOf(made))).toBe(JSON.stringify(report));
    const off = reportOf(without);
    expect(off.apex).toBe(false);
    const { coverage, ...rest } = off;
    expect(JSON.stringify(rest)).not.toMatch(/Apex(Class|Trigger):/);
    expect(coverage?.triggers).toEqual({ listed: 0, of: 2 });
    expect(off.processes.map(({ key }) => key)).toEqual([
      'ApprovalProcess:dispute__c.dispute_desk>CustomObject:dispute__c',
      'CustomField:waiver__c.waiver_stage__c',
    ]);
    // The screen flow only calls a method, so without Apex it writes no record.
    expect(off.withoutRecord?.map(nameOf)).toEqual(['waiver_intake']);
  });
});

describe('a class that a caller outside can call and that only answers', () => {
  it('is no process, and leaves a report that can be read back', async () => {
    const answers = `@RestResource(urlMapping='/waivers/*')
global class WaiverRoute {
    @HttpGet
    global static String ask() {
        return 'open';
    }
}
`;
    const made = await madeProject({ ...WAIVER, ...cls('WaiverRoute', answers) }, [], { apex: true });
    try {
      const report = reportOf(made);
      expect([report.processes, report.withoutRecord?.map(nameOf)]).toEqual([[], ['waiverroute']]);
    } finally {
      made.close();
    }
  }, 120_000);
});

describe('two handlers with one base class', () => {
  const handler = (name: string, object: string, field: string, value: string): Record<string, string> =>
    cls(
      name,
      `public class ${name} extends WaiverBase {
    protected override void after(List<SObject> records) {
        List<${object}> found = [SELECT Id FROM ${object} WHERE Id IN :records];
        for (${object} one : found) {
            one.${field} = '${value}';
        }
        update found;
    }
}
`,
    );
  const path = (object: string, field: string): string =>
    xml('PathAssistant', {
      active: true,
      entityName: object,
      fieldName: field,
      masterLabel: `${object} path`,
      recordTypeName: '__MASTER__',
    });

  it('follows the call of the base class into the handler that the trigger made, and into no other', async () => {
    const made = await madeProject(
      {
        ...WAIVER,
        ...objectFiles('Dispute__c', { Dispute_Status__c: picklist(['Lodged', 'Settled', 'Dismissed']) }),
        'pathAssistants/Waiver_Path.pathAssistant-meta.xml': path('Waiver__c', 'Waiver_Stage__c'),
        'pathAssistants/Dispute_Path.pathAssistant-meta.xml': path('Dispute__c', 'Dispute_Status__c'),
        ...trigger(
          'WaiverTrigger',
          'trigger WaiverTrigger on Waiver__c (after insert) {\n    new WaiverHandler().run();\n}\n',
        ),
        ...trigger(
          'DisputeTrigger',
          'trigger DisputeTrigger on Dispute__c (after insert) {\n    new DisputeHandler().run();\n}\n',
        ),
        ...cls(
          'WaiverBase',
          `public virtual class WaiverBase {
    public void run() {
        this.after(Trigger.new);
    }
    protected virtual void after(List<SObject> records) {}
}
`,
        ),
        ...handler('WaiverHandler', 'Waiver__c', 'Waiver_Stage__c', 'Under_Assessment'),
        ...handler('DisputeHandler', 'Dispute__c', 'Dispute_Status__c', 'Settled'),
      },
      [],
      { apex: true },
    );
    try {
      const report = reportOf(made);
      // The stored calls lead from the base class to the method of both handlers. Each trigger made one of them.
      expect(report.processes.map((one) => [one.key, stepsOf(one), valuesOf(one)])).toEqual([
        [
          'CustomField:dispute__c.dispute_status__c',
          ['update disputehandler#method:after(list<sobject>) probable'],
          ['Settled'],
        ],
        [
          'CustomField:waiver__c.waiver_stage__c',
          ['update waiverhandler#method:after(list<sobject>) probable'],
          ['Under_Assessment'],
        ],
      ]);
    } finally {
      made.close();
    }
  }, 120_000);
});
