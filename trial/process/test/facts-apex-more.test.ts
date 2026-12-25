/**
 * The facts of Apex, what the first tests left out: a value that is a label, the `put` form of a write, an instance that
 * an inner class hands to Salesforce, an interface of Salesforce that a class has through the class it extends, and the
 * time of reading a project of some thousand classes.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { reachFrom, startsOf } from '../src/facts/apex-graph.ts';
import { APEX_READER } from '../src/facts/apex-reader.ts';
import { madeProject, WAIVER, xml, type MadeProject } from './made.ts';

const key = (text: string): ComponentKey => text as ComponentKey;
const short = (one: string): string => one.replace(/^\w+:/, '');
const meta = (type: string): string => xml(type, { apiVersion: '64.0', status: 'Active' });
const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: code,
  [`classes/${name}.cls-meta.xml`]: meta('ApexClass'),
});

const FILES: Record<string, string> = {
  ...WAIVER,
  'labels/CustomLabels.labels-meta.xml': xml('CustomLabels', {
    labels: {
      fullName: 'Waiver_Label',
      language: 'en_US',
      protected: false,
      shortDescription: 'The stage of a waiver that is waived',
      value: 'Waived',
    },
  }),
  ...cls(
    'WaiverStarter',
    `public class WaiverStarter {
    public class Sweep implements Queueable {
        public void execute(QueueableContext context) {
            Waiver__c waiver = [SELECT Id FROM Waiver__c LIMIT 1];
            waiver.put('Waiver_Stage__c', 'Withdrawn');
            update waiver;
        }
    }
    public class Goodwill {
        public void run() {
            System.enqueueJob(new Sweep());
            System.enqueueJob(new WaiverJob());
        }
    }
    @AuraEnabled
    public static void start() {
        Waiver__c waiver = new Waiver__c();
        waiver.Waiver_Stage__c = Label.Waiver_Label;
        waiver.put(Waiver__c.Waiver_Kind__c, 'Hardship');
        insert waiver;
        new Goodwill().run();
    }
}
`,
  ),
  ...cls(
    'WaiverJobBase',
    `public abstract class WaiverJobBase implements Queueable {
    public abstract void execute(QueueableContext context);
    public void finish() {}
}
`,
  ),
  ...cls(
    'WaiverJob',
    `public class WaiverJob extends WaiverJobBase {
    public override void execute(QueueableContext context) {
        update new Waiver__c(Id = null, Waiver_Stage__c = 'Turned_Down');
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
  const effects = (start: string): string[] =>
    reachFrom(made.facts.apex, key(start))
      .effects.map(({ object, events, later, fields }) => {
        const set = fields.map(
          ({ path, values }) => `${path}=${values.map((one) => ('text' in one ? one.text : one.is)).join('|')}`,
        );
        return `${short(object ?? 'no object')} ${events.join('+')}${later ? ' later' : ''}: ${set.sort().join(', ')}`;
      })
      .sort();

  it('reads a value that is a label, and a field that `put` sets by its name or by its token', () => {
    expect(effects('ApexClass:waiverstarter#method:start()')).toContain(
      'waiver__c create: Waiver_Kind__c=Hardship, Waiver_Stage__c=Waived',
    );
    expect(effects('ApexClass:waiverstarter#inner:sweep/method:execute(queueablecontext)')).toEqual([
      'waiver__c update: Waiver_Stage__c=Withdrawn',
    ]);
  });

  it('goes on from an inner class to the jobs it queues: an inner class, and a class of its own', () => {
    const reach = reachFrom(made.facts.apex, key('ApexClass:waiverstarter#method:start()'));
    const later = reach.members
      .filter((one) => one.later)
      .map(({ member, from }) => [short(member), short(from ?? '')]);
    expect(later.sort()).toEqual([
      ['waiverjob#method:execute(queueablecontext)', 'waiverstarter#inner:goodwill/method:run()'],
      ['waiverstarter#inner:sweep/method:execute(queueablecontext)', 'waiverstarter#inner:goodwill/method:run()'],
    ]);
    expect(reach.notFollowed).toBe(0);
    expect(effects('ApexClass:waiverstarter#method:start()')).toEqual([
      'waiver__c create: Waiver_Kind__c=Hardship, Waiver_Stage__c=Waived',
      'waiver__c update later: Waiver_Stage__c=Turned_Down',
      'waiver__c update later: Waiver_Stage__c=Withdrawn',
    ]);
  });

  it('takes a class for what the class it extends is to Salesforce, with the method that runs', () => {
    const { classes } = made.facts.apex;
    const job = classes.get(key('ApexClass:waiverjob'));
    expect([job?.roles, job?.open.map(({ method, as }) => [short(method), as])]).toEqual([
      ['queueable'],
      [['waiverjob#method:execute(queueablecontext)', 'queueable']],
    ]);
    expect(classes.get(key('ApexClass:waiverstarter#inner:sweep'))?.roles).toEqual(['queueable']);
    const open = startsOf(made.facts.apex).filter(({ by }) => by === 'open');
    expect(open.map(({ member }) => short(member))).toContain('waiverjob#method:execute(queueablecontext)');
  });
});

/** How many classes the made project holds. Each calls the next, and every tenth sets a stage and stores a waiver. */
const MANY = 2000;
const many = (): Record<string, string> => {
  const files: Record<string, string> = { ...WAIVER };
  for (let index = 0; index < MANY; index += 1) {
    const name = `WaiverStep${String(index)}`;
    const next = index + 1 < MANY ? `WaiverStep${String(index + 1)}.run(waiver);` : '';
    const write = index % 10 === 0 ? "waiver.Waiver_Stage__c = 'Lodged'; update waiver;" : '';
    Object.assign(
      files,
      cls(
        name,
        `public class ${name} {\n    public static void run(Waiver__c waiver) {\n        ${write}\n        ${next}\n    }\n}\n`,
      ),
    );
  }
  return files;
};

describe('a project of some thousand classes', () => {
  it('parses each class once, and reads the facts and walks the calls in a few minutes at most', async () => {
    const parse = vi.spyOn(APEX_READER, 'parseUnit');
    const before = Date.now();
    const made = await madeProject(many());
    try {
      const taken = Date.now() - before;
      // The snapshot of the engine parses each class once for itself, and the facts parse it once more.
      const parsed = parse.mock.calls.length;
      const walkStarts = Date.now();
      const reach = reachFrom(made.facts.apex, key('ApexClass:waiverstep0#method:run(waiver__c)'));
      const walked = Date.now() - walkStarts;
      expect(reach.members.length).toBe(MANY);
      expect(reach.effects.length).toBe(MANY / 10);
      expect(parsed).toBe(2 * MANY);
      // On the machine it was written on, the snapshot and the facts took 7 seconds, and the walk 0.2 seconds.
      expect(taken).toBeLessThan(180_000);
      expect(walked).toBeLessThan(30_000);
    } finally {
      parse.mockRestore();
      made.close();
    }
  }, 300_000);
});
