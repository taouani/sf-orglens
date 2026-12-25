/**
 * The facts of Apex: the way from a trigger or a called method to what it writes, the values the code writes out, the
 * records it submits, and what a class is to Salesforce. On both projects for development and on one made for the test.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { reachFrom, startsOf, type ApexReach } from '../src/facts/apex-graph.ts';
import { readFacts, type ProjectFacts } from '../src/facts/facts.ts';
import { openSnapshot } from '../src/snapshot.ts';
import { developmentWorkspace, remove } from './helpers.ts';
import { madeProject, WAIVER, xml, type MadeProject } from './made.ts';

const key = (text: string): ComponentKey => text as ComponentKey;
const short = (one: string): string => one.replace(/^\w+:/, '');
/** The effects of a walk, as `object events save: field=value`. */
const effectsOf = ({ effects }: ApexReach): string[] =>
  effects
    .map(({ object, events, save, later, fields }) => {
      const set = fields.map(
        ({ path, values }) => `${path}=${values.map((one) => ('text' in one ? one.text : one.is)).join('|')}`,
      );
      return `${short(object ?? 'no object')} ${events.join('+')} ${save}${later ? ' later' : ''}: ${set.sort().join(', ')}`;
    })
    .sort();
const counted = ({ unknowns }: ProjectFacts, prefix: string): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const { kind, what, place } of unknowns) {
    if (place.component.startsWith(prefix)) counts[`${kind} ${what}`] = (counts[`${kind} ${what}`] ?? 0) + 1;
  }
  return counts;
};

describe('the projects for development', () => {
  let root = '';
  let waiver: ProjectFacts;
  let billing: ProjectFacts;
  beforeAll(async () => {
    ({ root } = await developmentWorkspace());
    const read = (source: string): ProjectFacts => {
      const snapshot = openSnapshot(root, source);
      try {
        return readFacts(snapshot);
      } finally {
        snapshot.close();
      }
    };
    waiver = read('waiver-sfdx');
    billing = read('billing-sfdx');
  }, 120_000);
  afterAll(() => {
    remove(root);
  });

  it('leads from the trigger on a waiver to the stage its class gives a new one, before the save', () => {
    const reach = reachFrom(waiver.apex, key('ApexTrigger:waiver_has_arrived'));
    expect(reach.members.map(({ member, tier }) => [short(member), tier])).toEqual([
      ['waiver_has_arrived', 'probable'],
      ['waivermoves#method:arrive(list<waiver__c>)', 'probable'],
    ]);
    expect(effectsOf(reach)).toEqual(['waiver__c create before: Waiver_Stage__c=Lodged']);
    const [effect] = reach.effects;
    // The class is handed the records, and nothing in it says that they are those of the trigger.
    expect([effect?.ofTrigger, effect?.tier, effect?.fields.map((one) => 'record' in one && one.record)]).toEqual([
      true,
      'possible',
      ['given'],
    ]);
    expect(reach.unstored).toEqual([]);
  });

  it('reads the status a dispute is lodged with, and starts at the trigger and at the page', () => {
    const lodge = reachFrom(waiver.apex, key('ApexClass:lodgeadisputecontroller#method:lodge()'));
    expect(effectsOf(lodge)).toEqual(['dispute__c create own: Dispute_Status__c=Lodged']);
    // The controller of the page is no start of its own: the page is, with the method its button names.
    expect(startsOf(waiver.apex).map(({ member, by }) => [short(member), by])).toEqual([
      ['waiver_has_arrived', 'trigger'],
      ['lodge_a_dispute', 'page'],
    ]);
    expect(counted(waiver, 'Apex')).toEqual({ 'apex-condition-not-read ApexTrigger': 1 });
  });

  it('follows a constant of another class to the status of the billing project', () => {
    const pay = reachFrom(billing.apex, key('ApexClass:invoicecontroller#method:pay(id)'));
    expect(pay.members.map(({ member }) => short(member))).toContain('invoiceservice#method:markpaid(id)');
    const [update] = pay.effects.filter(({ object }) => object === 'CustomObject:invoice__c');
    expect(update?.fields.find(({ path }) => path === 'Status__c')?.values).toEqual([{ is: 'literal', text: 'Paid' }]);
  });

  it('goes on from a scheduled class to the job it queues, which runs later', () => {
    const schedule = key('ApexClass:invoicereminderschedule#method:execute(schedulablecontext)');
    const reach = reachFrom(billing.apex, schedule);
    const job = reach.members.find(({ member }) =>
      member.endsWith('invoicereminderjob#method:execute(queueablecontext)'),
    );
    expect([job?.later, job?.from === schedule, reach.notFollowed]).toEqual([true, true, 0]);
    const roles = (name: string): unknown => billing.apex.classes.get(key(`ApexClass:${name}`))?.roles;
    expect([roles('invoicereminderschedule'), roles('invoicereminderjob'), roles('invoicebatch')]).toEqual([
      ['schedulable'],
      ['queueable'],
      ['batch'],
    ]);
    expect(billing.apex.classes.get(key('ApexClass:invoicebatch'))?.open.map(({ method }) => short(method))).toEqual([
      'invoicebatch#method:start(database.batchablecontext)',
      'invoicebatch#method:execute(database.batchablecontext,list<invoice__c>)',
      'invoicebatch#method:finish(database.batchablecontext)',
    ]);
  });

  it('starts at every trigger, at each method a component or a flow calls, and at what Salesforce runs', () => {
    const starts = startsOf(billing.apex);
    const by = (wanted: string): string[] =>
      starts.filter((one) => one.by === wanted).map(({ member }) => short(member));
    expect(by('trigger')).toEqual(['invoicelinelimit', 'invoicelinetrigger', 'invoicetrigger']);
    expect(by('caller')).toContain('invoicecontroller#method:pay(id)');
    const pay = starts.find(({ member }) => member.endsWith('invoicecontroller#method:pay(id)'));
    expect(pay?.callers.map(({ from }) => short(from)).sort()).toEqual(['invoicepanel', 'invoicesummary']);
    expect(pay?.as).toEqual(['aura-enabled']);
    // The walk from each start ends, whatever calls what.
    for (const { member } of starts) expect(reachFrom(billing.apex, member).members.length).toBeGreaterThan(0);
  });
});

const meta = (type: string): string => xml(type, { apiVersion: '64.0', status: 'Active' });
const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: code,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass'),
});
const FILES: Record<string, string> = {
  ...WAIVER,
  'triggers/Waiver_Is_Lodged.trigger': `trigger Waiver_Is_Lodged on Waiver__c (before insert, before update, after update) {
    for (Waiver__c waiver : Trigger.new) {
        waiver.Waiver_Kind__c = WaiverStages.Kind.Goodwill.name();
    }
    new WaiverDesk().run(Trigger.new);
}
`,
  'triggers/Waiver_Is_Lodged.trigger-meta.xml': meta('ApexTrigger'),
  // The project holds no file of the object of this trigger.
  'triggers/Dispute_Watch.trigger': `trigger Dispute_Watch on Dispute__c (after insert) {
    Approval.ProcessSubmitRequest request = new Approval.ProcessSubmitRequest();
    request.setObjectId(Trigger.new[0].Id);
    request.setProcessDefinitionNameOrId('Dispute_Desk');
    Approval.process(request);
}
`,
  'triggers/Dispute_Watch.trigger-meta.xml': meta('ApexTrigger'),
  ...cls(
    'WaiverStages',
    `public class WaiverStages {
    public enum Kind { Goodwill, Hardship }
    public static final String UPHELD = 'Upheld';
    public static final String DECIDED = UPHELD;
    public static String open = 'Lodged';
}
`,
  ),
  ...cls(
    'WaiverDesk',
    `public virtual class WaiverDesk {
    public void run(List<Waiver__c> waivers) {
        this.assess(waivers, true);
        again(waivers);
    }
    protected virtual void assess(List<Waiver__c> waivers, Boolean first) {
        for (Waiver__c waiver : waivers) {
            waiver.Waiver_Stage__c = first ? 'Under_Assessment' : WaiverStages.DECIDED;
            waiver.Step_Answer__c = waiver.Step_Answer__c + '!';
        }
    }
    private void again(List<Waiver__c> waivers) {
        run(waivers);
        Waiver__c copy = new Waiver__c(Waiver_Stage__c = 'Withdrawn', Waiver_Kind__c = WaiverStages.open);
        insert copy;
        Waiver__c old = [SELECT Id FROM Waiver__c LIMIT 1];
        old.Waiver_Stage__c = 'Waived';
        update old;
        System.enqueueJob(new WaiverSweepJob());
        System.enqueueJob((Queueable) Type.forName('WaiverInbox').newInstance());
    }
}
`,
  ),
  ...cls(
    'WaiverSweepJob',
    `public class WaiverSweepJob implements Queueable {
    public void execute(QueueableContext context) {
        Waiver__c late = new Waiver__c(Id = null);
        late.Waiver_Stage__c = 'Turned_Down';
        WaiverUnitOfWork.save(new List<SObject>{ late });
        Approval.ProcessSubmitRequest request = new Approval.ProcessSubmitRequest();
        request.setObjectId(late.Id);
        Approval.process(request);
    }
}
`,
  ),
  ...cls(
    'WaiverUnitOfWork',
    `public class WaiverUnitOfWork {
    public static void save(List<SObject> records) {
        update records;
    }
}
`,
  ),
  ...cls(
    'WaiverInbox',
    `@RestResource(urlMapping='/waivers/*')
global class WaiverInbox {
    @HttpPost
    global static void lodge() {
        insert new Waiver__c(Waiver_Stage__c = 'Lodged');
    }
    @HttpDelete
    global static void withdraw() {
        Waiver__c gone = new Waiver__c();
        gone.Waiver_Stage__c = 'Withdrawn';
    }
    webservice static void sweep() {
        Database.executeBatch(null);
    }
}
`,
  ),
};

describe('a project made for the test', () => {
  let made: MadeProject;
  beforeAll(async () => {
    made = await madeProject(FILES);
  }, 120_000);
  afterAll(() => {
    made.close();
  });

  it('walks a handler that calls itself to its end, and tells the saves apart', () => {
    const reach = reachFrom(made.facts.apex, key('ApexTrigger:waiver_is_lodged'));
    expect(effectsOf(reach)).toEqual(
      [
        // What the job stores through the unit of work, of no known object in that class.
        'waiver__c update own later: Waiver_Stage__c=Turned_Down',
        // The new record takes no field of a record that was read, and the other way round.
        'waiver__c create own: Waiver_Kind__c=open, Waiver_Stage__c=Withdrawn',
        'waiver__c create+update before: Step_Answer__c=binary, Waiver_Kind__c=Goodwill, Waiver_Stage__c=Under_Assessment|Upheld',
        'waiver__c update own: Waiver_Stage__c=Waived',
      ].sort(),
    );
    expect(reach.unstored).toEqual([]);
    // One instance is of a class that only a text names.
    expect(reach.notFollowed).toBe(1);
    expect(reach.submits.map(({ object, later, ofTrigger }) => [object, later, ofTrigger])).toEqual([
      ['CustomObject:waiver__c', true, false],
    ]);
  });

  it('takes the object of a trigger from its first line where the project holds no file of it', () => {
    const watch = made.facts.apex.triggers.find(({ name }) => name === 'Dispute_Watch');
    expect([watch?.object, watch?.events, watch?.runs, watch?.tier]).toEqual([
      'CustomObject:dispute__c',
      ['create'],
      ['after'],
      'probable',
    ]);
    const { submits } = reachFrom(made.facts.apex, key('ApexTrigger:dispute_watch'));
    expect(submits.map(({ object, ofTrigger, process }) => [object, ofTrigger, process])).toEqual([
      ['CustomObject:dispute__c', true, 'Dispute_Desk'],
    ]);
  });

  it('knows what a class is to a caller outside, with a method for each verb', () => {
    const inbox = made.facts.apex.classes.get(key('ApexClass:waiverinbox'));
    expect(inbox?.roles).toEqual(['rest', 'webservice']);
    expect(inbox?.open.map(({ method, as, verb }) => [short(method), as, verb])).toEqual([
      ['waiverinbox#method:lodge()', 'rest', 'post'],
      ['waiverinbox#method:withdraw()', 'rest', 'delete'],
      ['waiverinbox#method:sweep()', 'webservice', undefined],
    ]);
    // A field set on a record that nothing stores is told, and is no effect.
    const withdraw = reachFrom(made.facts.apex, key('ApexClass:waiverinbox#method:withdraw()'));
    expect([withdraw.effects, withdraw.unstored.map(({ path, record }) => [path, record])]).toEqual([
      [],
      [['Waiver_Stage__c', 'made']],
    ]);
  });

  it('counts what it does not read', () => {
    expect(counted(made.facts, 'Apex')).toEqual({
      'apex-condition-not-read ApexTrigger': 2,
      // A value the code computes, and one of a variable that is no constant.
      'apex-value-no-literal Apex.writes': 2,
      'element-not-read Apex.Type.forName': 1,
      'element-not-read Apex.batch of no known class': 1,
      'element-not-read Apex.queue of no known class': 1,
      // The unit of work stores records of no known object.
      'element-not-read analysis:PATH_NOT_FOLLOWED': 1,
    });
  });
});
