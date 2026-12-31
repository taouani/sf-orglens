/**
 * What the second part of the trial added to the finders (docs/plans/process-draft.md), each on the least project that
 * shows it: the main record from the start's own writes, custom settings, classes made by a name, what nobody can open,
 * the name from what opens a start, what only something else sets off, and the fields that a start sets itself.
 */
import { describe, expect, it } from 'vitest';
import { findFromFlows } from '../src/finder/flows.ts';
import { WordList } from '../src/finder/words.ts';
import { readReport, type ProcessReport } from '../src/report.ts';
import {
  flow,
  madeProject,
  objectFiles,
  PATH,
  picklist,
  setTo,
  startingAt,
  step,
  WAIVER,
  xml,
  screenFlow,
} from './made.ts';

const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: `${code}\n`,
  [`classes/${name}.cls-meta.xml`]: xml('ApexClass', { apiVersion: '64.0', status: 'Active' }),
});
const trigger = (name: string, code: string): Record<string, string> => ({
  [`triggers/${name}.trigger`]: `${code}\n`,
  [`triggers/${name}.trigger-meta.xml`]: xml('ApexTrigger', { apiVersion: '64.0', status: 'Active' }),
});
const lwc = (
  name: string,
  { script = '', markup = '', isExposed = true }: { script?: string; markup?: string; isExposed?: boolean },
): Record<string, string> => ({
  [`lwc/${name}/${name}.js`]: `${script}export default class extends Object {}\n`,
  [`lwc/${name}/${name}.html`]: `<template>${markup}</template>\n`,
  [`lwc/${name}/${name}.js-meta.xml`]: xml('LightningComponentBundle', { apiVersion: '64.0', isExposed }),
});

async function reportWith(files: Record<string, string>): Promise<ProcessReport> {
  const { facts, close } = await madeProject({ ...WAIVER, ...PATH, ...files }, [], { apex: true });
  try {
    const report = findFromFlows(facts);
    expect(readReport('made', JSON.stringify(report))).toEqual(report);
    return report;
  } finally {
    close();
  }
}
const componentsOf = (places: ProcessReport['unreachable'] = []): string[] => places.map(({ component }) => component);
const startsOf = ({ processes }: ProcessReport): string[] =>
  processes.flatMap(({ starts }) => starts.map(({ kind, component }) => `${kind} ${component}`));

const LODGE = cls(
  'WaiverService',
  `public class WaiverService {
    @AuraEnabled public static void lodge() { insert new Waiver__c(Waiver_Stage__c = 'Lodged'); }
}`,
);
const CALLS = "import lodge from '@salesforce/apex/WaiverService.lodge';\nlodge();\n";

describe('the main record from what a start writes itself', () => {
  it('is no custom setting, unless the start writes nothing else', async () => {
    const keeps = (more: string): Record<string, string> =>
      cls(
        'WaiverRequest',
        `global class WaiverRequest {
    webservice static void lodge() {
        upsert new Waiver_Setting__c(Name = 'last');
        ${more}
    }
}`,
      );
    const setting = objectFiles('Waiver_Setting__c', {}, { customSettingsType: 'Hierarchy' });
    const others = objectFiles('Waiver_Look__c', {});
    const mainWith = async (files: Record<string, string>): Promise<string | undefined> =>
      (await reportWith({ ...others, ...files })).processes[0]?.mainRecord;
    expect(await mainWith({ ...setting, ...keeps("insert new Waiver_Look__c(Name = 'asked');") })).toBe(
      'Waiver_Look__c',
    );
    expect(await mainWith({ ...setting, ...keeps('') })).toBe('Waiver_Setting__c');
  }, 120_000);

  it('is no type of custom metadata either, and a start that writes only settings and more unknown is still listed', async () => {
    const both = await reportWith({
      ...objectFiles('Waiver_Look__c', {}),
      ...objectFiles('Waiver_Kind__mdt', {}),
      ...objectFiles('Waiver_Setting__c', {}, { customSettingsType: 'Hierarchy' }),
      ...cls(
        'WaiverRequest',
        `global class WaiverRequest {
    webservice static void keep() {
        upsert new Waiver_Setting__c(Name = 'last');
        delete [SELECT Id FROM Waiver_Look__c];
    }
}`,
      ),
      ...cls(
        'WaiverKinds',
        `global class WaiverKinds {
    webservice static void keep() {
        insert new Waiver_Look__c(Name = 'asked');
        insert new Waiver_Kind__mdt(DeveloperName = 'Late');
    }
}`,
      ),
    });
    expect(both.processes.map(({ name, mainRecord }) => [name, mainRecord])).toEqual([
      ['WaiverKinds', 'Waiver_Look__c'],
      ['WaiverRequest', 'Waiver_Setting__c'],
    ]);
  }, 120_000);

  it('is what the code of the start itself writes, and not what a service of many starts keeps beside it', async () => {
    const service = cls(
      'WaiverService',
      "public class WaiverService { public static void keep() { insert new Waiver_Line__c(Name = 'kept'); } }",
    );
    const request = (name: string, own: string): Record<string, string> =>
      cls(name, `global class ${name} { webservice static void lodge() { ${own} WaiverService.keep(); } }`);
    const mainOf = async (own: string): Promise<string | undefined> => {
      const report = await reportWith({
        ...service,
        ...objectFiles('Waiver_Line__c', {}),
        ...objectFiles('Waiver_Look__c', {}),
        ...request('WaiverRequest', own),
        ...request('WaiverGate', ''),
        ...request('WaiverFront', ''),
      });
      return startingAt(report, 'WaiverRequest').mainRecord;
    };
    expect(await mainOf("insert new Waiver_Look__c(Name = 'asked');")).toBe('Waiver_Look__c');
    // What is created says more than what is updated, whoever does it: then the service does the work.
    expect(await mainOf("update new Waiver_Look__c(Id = null, Name = 'seen');")).toBe('Waiver_Line__c');
    // A record with a state that the start moves says more than the line that the service creates beside it.
    expect(await mainOf("update new Waiver__c(Id = null, Waiver_Stage__c = 'Upheld');")).toBe('Waiver__c');
  }, 120_000);

  it('says which steps and results only something else comes to', async () => {
    const report = await reportWith({
      ...objectFiles('Waiver_Look__c', {}),
      ...trigger(
        'WaiverTrigger',
        `trigger WaiverTrigger on Waiver__c (after insert) {
    insert new Waiver_Look__c(Name = 'seen');
    update new Waiver__c(Id = Trigger.new[0].Id, Waiver_Stage__c = 'Upheld');
}`,
      ),
      [flow('Lodge_A_Waiver')]: screenFlow('Lodge a waiver', 'Say_More', {
        screens: step('Say_More', 'Lodge_It'),
        recordCreates: step('Lodge_It', null, {
          object: 'Waiver__c',
          inputAssignments: setTo('Waiver_Stage__c', 'Lodged'),
        }),
      }),
    });
    const { steps, outcomes } = startingAt(report, 'Lodge_A_Waiver');
    expect(steps.map(({ kind, object, setOff }) => [kind, object, setOff])).toEqual([
      ['screen', undefined, undefined],
      ['create', 'Waiver__c', undefined],
      ['create', 'Waiver_Look__c', true],
      ['update', 'Waiver__c', true],
    ]);
    expect(outcomes.map(({ value, setOff }) => [value, setOff])).toEqual([
      ['Lodged', undefined],
      ['Upheld', true],
    ]);
  }, 120_000);
});

describe('a class that a trigger makes by a name', () => {
  const RUNNER = cls(
    'WaiverRunner',
    'public abstract class WaiverRunner { public abstract void run(List<SObject> all); }',
  );
  const handler = (name: string, stage: string): Record<string, string> =>
    cls(
      name,
      `public class ${name} extends WaiverRunner {
    public override void run(List<SObject> all) {
        for (Waiver__c one : (List<Waiver__c>) all) { update new Waiver__c(Id = one.Id, Waiver_Stage__c = '${stage}'); }
    }
}`,
    );
  const dispatching = (make: string): Record<string, string> =>
    trigger(
      'WaiverTrigger',
      `trigger WaiverTrigger on Waiver__c (after insert) {
    for (Waiver_Handler__c row : [SELECT Name FROM Waiver_Handler__c]) {
        WaiverRunner one = (WaiverRunner) ${make};
        one.run(Trigger.new);
    }
}`,
    );
  const files = {
    ...objectFiles('Waiver_Handler__c', {}),
    ...RUNNER,
    ...handler('WaiverTally', 'Lodged'),
    ...handler('WaiverKeeper', 'Upheld'),
  };

  it('starts as the trigger does, and is about the record it writes', async () => {
    const report = await reportWith({ ...files, ...dispatching('Type.forName(row.Name).newInstance()') });
    expect(startsOf(report)).toEqual(['record-change ApexClass:waiverkeeper', 'record-change ApexClass:waivertally']);
    expect(report.processes.map(({ mainRecord }) => mainRecord)).toEqual(['Waiver__c']);
  }, 120_000);

  it('is no start as an abstract class or a test, and says that nothing in the files makes it', async () => {
    const report = await reportWith({
      ...files,
      ...cls(
        'WaiverBase',
        'public abstract class WaiverBase extends WaiverRunner { public override void run(List<SObject> all) { insert new Waiver__c(); } }',
      ),
      ...cls(
        'WaiverOther',
        '@IsTest public class WaiverOther extends WaiverRunner { public override void run(List<SObject> all) { insert new Waiver__c(); } }',
      ),
      ...dispatching('Type.forName(row.Name).newInstance()'),
    });
    const starts = report.processes.flatMap((one) => one.starts);
    expect(starts.map(({ component, byName }) => [component, byName])).toEqual([
      ['ApexClass:waiverkeeper', true],
      ['ApexClass:waivertally', true],
    ]);
  }, 120_000);

  it('is no start where nothing is made by a name, though no instance is seen', async () => {
    const report = await reportWith({ ...files, ...dispatching('WaiverStore.next()') });
    expect(startsOf(report)).toEqual([]);
  }, 120_000);

  it('is listed apart where nothing says to which record it does something', async () => {
    const report = await reportWith({
      ...files,
      ...cls(
        'WaiverKeeper',
        'public class WaiverKeeper extends WaiverRunner { static List<SObject> kept; public override void run(List<SObject> all) { update kept; } }',
      ),
      ...dispatching('Type.forName(row.Name).newInstance()'),
    });
    expect(startsOf(report)).toEqual(['record-change ApexClass:waivertally']);
    expect(componentsOf(report.withoutRecord)).toContain('ApexClass:waiverkeeper');
    // Of the records that the trigger hands on, the trigger says which they are, and does it itself.
    const handed = await reportWith({
      ...files,
      ...cls(
        'WaiverKeeper',
        'public class WaiverKeeper extends WaiverRunner { public override void run(List<SObject> all) { update all; } }',
      ),
      ...dispatching('Type.forName(row.Name).newInstance()'),
    });
    expect(startsOf(handed)).toEqual([
      'record-change ApexClass:waivertally',
      'record-change ApexTrigger:waivertrigger',
    ]);
    expect(componentsOf(handed.withoutRecord)).toContain('ApexClass:waiverkeeper');
    // One that a component makes and that only reads is no part of any entry, so it is listed there as well.
    const reads = await reportWith({
      ...RUNNER,
      ...cls(
        'WaiverKeeper',
        'public class WaiverKeeper extends WaiverRunner { public override void run(List<SObject> all) { all.size(); } }',
      ),
      ...cls(
        'WaiverService',
        `public class WaiverService { public static String name; @AuraEnabled public static void lodge() {
    WaiverRunner one = (WaiverRunner) Type.forName(name).newInstance(); one.run(null);
} }`,
      ),
      ...lwc('waiverDesk', { script: CALLS }),
    });
    expect(componentsOf(reads.withoutRecord)).toContain('ApexClass:waiverkeeper');
  }, 120_000);

  it('starts as its maker does: a component, a time or a caller, and also where two make each other', async () => {
    const make = 'WaiverRunner one = (WaiverRunner) Type.forName(name).newInstance(); one.run(null);';
    const kindWith = async (more: Record<string, string>): Promise<string[]> => {
      const report = await reportWith({ ...RUNNER, ...handler('WaiverTally', 'Lodged'), ...more });
      return startsOf(report).filter((one) => one.endsWith('waivertally'));
    };
    const jobs = cls(
      'WaiverJobs',
      `public class WaiverJobs implements Schedulable {
    public static String name;
    public void execute(SchedulableContext context) { ${make} }
}`,
    );
    expect(await kindWith(jobs)).toEqual(['schedule ApexClass:waivertally']);
    const service = cls(
      'WaiverService',
      `global class WaiverService { public static String name; webservice static void lodge() { ${make} } }`,
    );
    expect(await kindWith({ ...jobs, ...service })).toEqual(['api ApexClass:waivertally']);
    const desk = cls(
      'WaiverService',
      `public class WaiverService { public static String name; @AuraEnabled public static void lodge() { ${make} } }`,
    );
    expect(await kindWith({ ...desk, ...lwc('waiverDesk', { script: CALLS }) })).toEqual([
      'component ApexClass:waivertally',
    ]);
    // Each of the two is made by the code of the other one.
    const circle = {
      ...cls(
        'WaiverKeeper',
        `public class WaiverKeeper extends WaiverRunner {
    public static String name;
    public override void run(List<SObject> all) { insert new Waiver__c(); ${make} }
}`,
      ),
    };
    expect(await kindWith({ ...service, ...circle })).toEqual(['api ApexClass:waivertally']);
  }, 120_000);

  it('is no start where the code writes its name out', async () => {
    const report = await reportWith({ ...files, ...dispatching('new WaiverTally()') });
    expect(startsOf(report)).toEqual(['record-change ApexTrigger:waivertrigger']);
  }, 120_000);
});

describe('a component that its file does not expose', () => {
  const desk = lwc('waiverDesk', { script: CALLS, isExposed: false });

  it('is listed apart where nothing in the snapshot names it', async () => {
    const report = await reportWith({ ...LODGE, ...desk });
    expect(report.processes).toEqual([]);
    expect(componentsOf(report.unreachable)).toEqual(['LightningComponentBundle:waiverdesk']);
    // One that is exposed can be put on a page that no file shows.
    const exposed = await reportWith({ ...LODGE, ...lwc('waiverDesk', { script: CALLS }) });
    expect(startsOf(exposed)).toEqual(['component LightningComponentBundle:waiverdesk']);
    expect(exposed.unreachable).toEqual([]);
  }, 120_000);

  it('is a part of the component whose script opens it by its name', async () => {
    const list = lwc('waiverList', { script: "const dialog = { componentName: 'waiverDesk' };\n" });
    const report = await reportWith({ ...LODGE, ...desk, ...list });
    expect(startsOf(report)).toEqual(['component LightningComponentBundle:waiverlist']);
    expect(report.unreachable).toEqual([]);
  }, 120_000);

  it('is no part of a component that has its name as a text for something else', async () => {
    const list = lwc('waiverList', { script: "this.dispatchEvent(new CustomEvent('waiverDesk'));\n" });
    const report = await reportWith({ ...LODGE, ...desk, ...list });
    expect(startsOf(report)).toEqual(['component LightningComponentBundle:waiverdesk']);
    expect(report.unreachable).toEqual([]);
  }, 120_000);

  it.each([
    'import(name)',
    "import('c/' + name)",
    'import(`c/${name}`)',
    "$A.createComponent('c:' + name, {}, show)",
    "$A.createComponents([['aura:text', {}], [name, {}]], show)",
    "go({ componentName: 'c__' + name })",
    'go({ componentDef: name })',
  ])('stays in the list where a script opens a component that only data names: %s', async (opening) => {
    const host = lwc('waiverHost', { script: `const open = (name) => ${opening};\n` });
    const report = await reportWith({ ...LODGE, ...desk, ...host });
    expect(startsOf(report)).toEqual(['component LightningComponentBundle:waiverdesk']);
  });

  it('is listed apart also where a script opens another one, whose name it writes out', async () => {
    // One with its name written out opens that one and no other.
    for (const opening of [
      "import('c/waiverList')",
      "$A.createComponent('c:waiverList', {}, show)",
      "go({ componentName: 'c__waiverList' })",
    ]) {
      const other = lwc('waiverHost', { script: `const open = () => ${opening};\n` });
      expect(componentsOf((await reportWith({ ...LODGE, ...desk, ...other })).unreachable)).toHaveLength(1);
    }
  }, 120_000);

  it('stays in the list where its name stands in any other code', async () => {
    const report = await reportWith({
      ...LODGE,
      ...desk,
      ...cls('WaiverHandler', "public class WaiverHandler { public String dialog = 'open waiverDesk'; }"),
    });
    expect(startsOf(report)).toEqual(['component LightningComponentBundle:waiverdesk']);
  }, 120_000);
});

describe('the name of a start', () => {
  const action = (name: string, label: string): Record<string, string> => ({
    [`quickActions/${name}.quickAction-meta.xml`]: xml('QuickAction', {
      label,
      lightningWebComponent: 'waiverDesk',
      type: 'LightningWebComponent',
    }),
  });
  const tab = {
    'tabs/Waiver_Desk.tab-meta.xml': xml('CustomTab', { label: 'Waiver desk', lwcComponent: 'waiverDesk' }),
  };
  const named = async (files: Record<string, string>): Promise<unknown> => {
    const { processes } = await reportWith({ ...LODGE, ...lwc('waiverDesk', { script: CALLS }), ...files });
    return processes.map(({ name, nameFrom }) => [name, nameFrom]);
  };

  it('is the label of the action that opens it, or else of its tab, where it has none of its own', async () => {
    expect(await named({ ...tab, ...action('Lodge_A_Waiver', 'Lodge a waiver') })).toEqual([
      ['Lodge a waiver', 'opener'],
    ]);
    expect(await named(tab)).toEqual([['Waiver desk', 'opener']]);
    expect(await named({})).toEqual([['waiverDesk', 'component']]);
  }, 120_000);

  it('is the label that most of its actions have, and all of them where as many have another one', async () => {
    const one = action('Lodge_A_Waiver', 'Lodge a waiver');
    const other = action('Reopen_A_Waiver', 'Back');
    expect(await named({ ...one, ...other })).toEqual([['Back / Lodge a waiver', 'opener']]);
    expect(await named({ ...one, ...other, ...action('Ask_For_A_Waiver', 'Lodge a waiver') })).toEqual([
      ['Lodge a waiver', 'opener'],
    ]);
    const many = ['One', 'Two', 'Three', 'Four'].map((label) => action(label, label));
    expect(await named(Object.assign({}, ...many) as Record<string, string>)).toEqual([['waiverDesk', 'component']]);
  }, 120_000);

  it('is that of a button that opens it by its address or by its name', async () => {
    const page = {
      'classes/WaiverDesk.cls': `public class WaiverDesk {
    public void lodge() { insert new Waiver__c(Waiver_Stage__c = 'Lodged'); }
}
`,
      'classes/WaiverDesk.cls-meta.xml': xml('ApexClass', { apiVersion: '64.0', status: 'Active' }),
      'pages/Waiver_Desk.page':
        '<apex:page controller="WaiverDesk"><apex:form><apex:commandButton action="{!lodge}"/></apex:form></apex:page>\n',
      'pages/Waiver_Desk.page-meta.xml': xml('ApexPage', { apiVersion: '64.0', label: 'Waiver_Desk' }),
    };
    const link = (how: Record<string, string>): Record<string, string> => ({
      'objects/Waiver__c/webLinks/Lodge_A_Waiver.webLink-meta.xml': xml('WebLink', {
        fullName: 'Lodge_A_Waiver',
        masterLabel: 'Lodge a waiver',
        ...how,
      }),
    });
    const nameWith = async (how: Record<string, string>): Promise<unknown> => {
      const { processes } = await reportWith({ ...page, ...link(how) });
      return processes.map(({ name, nameFrom }) => [name, nameFrom]);
    };
    const labelled = [['Lodge a waiver', 'opener']];
    expect(await nameWith({ linkType: 'page', page: 'Waiver_Desk' })).toEqual(labelled);
    for (const url of [
      '/apex/Waiver_Desk?id=1',
      '/apex/{!$Setup.Waiver_Setting__c.Prefix__c}Waiver_Desk',
      '/apex/c__Waiver_Desk',
    ])
      expect(await nameWith({ linkType: 'url', url })).toEqual(labelled);
    expect(await nameWith({ linkType: 'url', url: '/apex/Waiver_Other' })).toEqual([['Waiver_Desk', 'component']]);
  }, 120_000);

  it('is looked for by the addresses of flows and Lightning components as well', async () => {
    const link = (name: string, url: string): Record<string, string> => ({
      [`objects/Waiver__c/webLinks/${name}.webLink-meta.xml`]: xml('WebLink', {
        fullName: name,
        masterLabel: name,
        linkType: 'url',
        url,
      }),
    });
    const { facts, close } = await madeProject({
      ...LODGE,
      ...objectFiles('Waiver__c', {}),
      [flow('Ask_For_A_Waiver')]: screenFlow('Ask for a waiver', 'Ask', { screens: step('Ask', null) }),
      ...lwc('waiverDesk', { script: CALLS }),
      ...link('A', '/flow/Ask_For_A_Waiver?recordId={!Waiver__c.Id}'),
      ...link('B', '/flow/Ask_For_A_Waiver/301000000000001'),
      ...link('C', '/flow/desk/Ask_For_A_Waiver'),
      ...link('D', '/flow/desk__Ask_For_A_Waiver'),
      ...link('E', '/lightning/cmp/c__waiverDesk?c__id=1'),
      ...link('F', '/flow/Ask_For_Another'),
      // The address to go to afterwards is not what the button opens.
      ...link('G', '/flow/Ask_For_Another?finishLocation=/flow/Ask_For_A_Waiver'),
    });
    const found = [...facts.openers].map(([key, all]) => [key, all.map(({ label }) => label).join('')]);
    close();
    expect(found.sort()).toEqual([
      ['Flow:ask_for_a_waiver', 'ABCD'],
      ['LightningComponentBundle:waiverdesk', 'E'],
    ]);
  }, 120_000);

  it('is its own label where it has one', async () => {
    const labelled = {
      'lwc/waiverDesk/waiverDesk.js-meta.xml': xml('LightningComponentBundle', {
        apiVersion: '64.0',
        isExposed: true,
        masterLabel: 'Ask for a waiver',
      }),
    };
    expect(await named({ ...labelled, ...action('Lodge_A_Waiver', 'Lodge a waiver') })).toEqual([
      ['Ask for a waiver', 'label'],
    ]);
  }, 120_000);
});

describe('the fields that a start sets itself', () => {
  const KINDS = objectFiles('Waiver__c', {
    Waiver_Kind__c: picklist(['Late_One', 'Goodwill']),
    Is_Urgent__c: { type: 'Checkbox', defaultValue: 'false' },
    Waiver_Reason__c: { type: 'Text', length: '80' },
    Lodged_By__c: { type: 'Lookup', referenceTo: 'User', relationshipName: 'Waivers' },
  });
  const setsOf = async (inserts: string, more: Record<string, string> = {}): Promise<readonly string[] | undefined> => {
    const code = `public class WaiverService {
    @AuraEnabled public static void lodge(String kind, Id who) { ${inserts} }
}`;
    const report = await reportWith({
      ...KINDS,
      ...more,
      ...cls('WaiverService', code),
      ...lwc('waiverDesk', { script: CALLS }),
    });
    return startingAt(report, 'waiverDesk').sets;
  };

  it('are the picklists and checkboxes, also where the code works the value out, and no other field', async () => {
    const all = "Waiver_Kind__c = kind, Is_Urgent__c = true, Waiver_Reason__c = 'late', Lodged_By__c = who";
    expect(await setsOf(`update new Waiver__c(${all});`)).toEqual(['Waiver_Kind__c', 'Is_Urgent__c']);
    expect(await setsOf("update new Waiver__c(Waiver_Reason__c = 'late');")).toBeUndefined();
  }, 120_000);

  it('take in the state that a new record has by default, and not that of a record that is only changed', async () => {
    const withDefault = objectFiles('Waiver__c', { Waiver_Stage__c: picklist(['Lodged', 'Upheld'], true) });
    expect(await setsOf("insert new Waiver__c(Waiver_Reason__c = 'late');", withDefault)).toEqual(['Waiver_Stage__c']);
    expect(await setsOf("update new Waiver__c(Waiver_Reason__c = 'late');", withDefault)).toBeUndefined();
  }, 120_000);

  it('are none of what only a trigger sets', async () => {
    const urgent = trigger(
      'WaiverUrgent',
      'trigger WaiverUrgent on Waiver__c (before insert) { for (Waiver__c one : Trigger.new) one.Is_Urgent__c = true; }',
    );
    expect(await setsOf("insert new Waiver__c(Waiver_Reason__c = 'late');", urgent)).toBeUndefined();
  }, 120_000);
});

describe('a run without the lists of words', () => {
  const logs = {
    ...objectFiles('Waiver_Log__c', {}),
    ...cls(
      'WaiverTally',
      `public class WaiverTally implements Schedulable {
    public void execute(SchedulableContext context) { insert new Waiver_Log__c(Name = 'counted'); }
}`,
    ),
  };

  it('takes no name for a hint, so that a job that only writes a log is listed as work', async () => {
    const hinted = await reportWith(logs);
    expect([startsOf(hinted), componentsOf(hinted.housekeeping)]).toEqual([[], ['ApexClass:waivertally']]);
    WordList.turnOff(true);
    try {
      expect(startsOf(await reportWith(logs))).toEqual(['schedule ApexClass:waivertally']);
    } finally {
      WordList.turnOff(false);
    }
  }, 120_000);
});
