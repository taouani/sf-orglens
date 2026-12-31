/**
 * The walk through Apex: which override a call reaches, which save a field goes with, and what is counted because nobody
 * follows it. Every start is a method of its own on one small project, in the forms that real projects use.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ComponentKey } from '../../../packages/engine/src/core/keys.ts';
import { reachFrom, startsOf, type ApexReach } from '../src/facts/apex-graph.ts';
import { readFacts, type ProjectFacts } from '../src/facts/facts.ts';
import { madeProject, objectFiles, picklist, WAIVER, xml, type MadeProject } from './made.ts';

const key = (text: string): ComponentKey => text as ComponentKey;
const short = (one: string): string => one.replace(/^\w+:/, '');
const cls = (name: string, code: string): Record<string, string> => ({
  [`classes/${name}.cls`]: `${code}\n`,
  [`classes/${name}.cls-meta.xml`]: xml('ApexClass', { apiVersion: '64.0', status: 'Active' }),
});
const trigger = (name: string, code: string, status = 'Active'): Record<string, string> => ({
  [`triggers/${name}.trigger`]: `${code}\n`,
  [`triggers/${name}.trigger-meta.xml`]: xml('ApexTrigger', { apiVersion: '64.0', status }),
});
/** A class with one method that something outside Apex can call. */
const start = (name: string, code: string, more = '', above = ''): Record<string, string> =>
  cls(
    name,
    `public class ${name} ${above} {\n    ${more}\n    @AuraEnabled\n    public static void go(Id recordId, String note) {\n${code}\n    }\n}`,
  );

/** The saves of a walk with the fields each holds: `waiver__c update: Waiver_Stage__c=Waived`. */
const savesOf = ({ effects }: ApexReach): string[] =>
  effects
    .map(({ object, events, later, fields, tier }) => {
      const set = fields.map(({ path, values, tier: of }) => {
        const said = values.map((one) => ('text' in one ? one.text : one.is)).join('|');
        return `${path}=${said}${of === 'possible' ? '?' : ''}`;
      });
      const how = `${events.join('+')}${later ? ' later' : ''}${tier === 'possible' ? '?' : ''}`;
      return `${short(object ?? 'no object')} ${how}: ${set.sort().join(', ')}`;
    })
    .sort();
const goOf = (facts: ProjectFacts, name: string): ApexReach =>
  reachFrom(facts.apex, key(`ApexClass:${name.toLowerCase()}#method:go(id,string)`));
const countOf = ({ unknowns }: ProjectFacts, what: string, component?: string): number =>
  unknowns.filter((one) => one.what === what && (component === undefined || short(one.place.component) === component))
    .length;

const DISPUTE = objectFiles('Dispute__c', {
  Dispute_Status__c: picklist(['Lodged', 'Settled', 'Dismissed']),
  Waiver__c: { type: 'Lookup', referenceTo: 'Waiver__c', relationshipName: 'Disputes' },
});

const OVERRIDES: Record<string, string> = {
  ...WAIVER,
  ...DISPUTE,
  // Three classes in a line: the one in the middle has the method that runs.
  ...cls(
    'WaiverRoot',
    `public virtual class WaiverRoot {
    public void run() { this.after(); }
    protected virtual void after() {}
}`,
  ),
  ...cls(
    'WaiverMiddle',
    `public virtual class WaiverMiddle extends WaiverRoot {
    protected override void after() { update new Waiver__c(Id = null, Waiver_Stage__c = 'Waived'); }
}`,
  ),
  ...cls('WaiverEnd', 'public class WaiverEnd extends WaiverMiddle {}'),
  ...cls(
    'DisputeEnd',
    `public class DisputeEnd extends WaiverRoot {
    protected override void after() { update new Dispute__c(Id = null, Dispute_Status__c = 'Settled'); }
}`,
  ),
  ...start('WaiverRunner', 'new WaiverEnd().run();'),
  // Two handlers that fill one list of their base class, which saves it.
  ...cls(
    'WaiverField',
    `public abstract class WaiverField {
    protected List<Waiver__c> all = [SELECT Id FROM Waiver__c];
    public void run() { this.fill(); update all; }
    protected abstract void fill();
}`,
  ),
  ...cls(
    'WaiverEither',
    `public class WaiverEither extends WaiverField {
    protected override void fill() { for (Waiver__c one : all) { one.Waiver_Stage__c = 'Waived'; } }
}`,
  ),
  ...cls(
    'WaiverLocal',
    `public class WaiverLocal extends WaiverField {
    protected override void fill() { for (Waiver__c one : all) { one.Step_Answer__c = 'none'; } }
}`,
  ),
  ...start('WaiverTwice', 'new WaiverEither().run();'),
  ...start('WaiverPairs', 'new WaiverLocal().run();'),
  // An interface, and the ways an instance of it is kept.
  ...cls('IWaiverMove', 'public interface IWaiverMove { void move(Id recordId); }'),
  ...cls(
    'WaiverMove',
    `public class WaiverMove implements IWaiverMove {
    public void move(Id recordId) { update new Waiver__c(Id = recordId, Waiver_Stage__c = 'Upheld'); }
}`,
  ),
  ...cls(
    'DisputeMove',
    `public class DisputeMove implements IWaiverMove {
    public void move(Id recordId) { update new Dispute__c(Id = recordId, Dispute_Status__c = 'Dismissed'); }
}`,
  ),
  ...start('WaiverStatic', '        service.move(recordId);', 'private static IWaiverMove service = new WaiverMove();'),
  ...start(
    'WaiverHeld',
    '        getInstance().move(recordId);',
    `private static IWaiverMove instance;
    private static IWaiverMove getInstance() {
        if (instance == null) { instance = new WaiverMove(); }
        return instance;
    }`,
  ),
  ...start(
    'WaiverMoveMap',
    "        MOVES.get('waiver').move(recordId);",
    "private static final Map<String, IWaiverMove> MOVES = new Map<String, IWaiverMove>{ 'waiver' => new WaiverMove() };",
  ),
  ...start(
    'WaiverTypeMap',
    '        ((IWaiverMove) TYPES.get(Waiver__c.class).newInstance()).move(recordId);',
    'private static final Map<Type, Type> TYPES = new Map<Type, Type>{ Waiver__c.class => WaiverMove.class };',
  ),
  ...cls(
    'WaiverTable',
    `public class WaiverTable {
    public static void send(Type one, Id recordId) { ((IWaiverMove) one.newInstance()).move(recordId); }
}`,
  ),
  ...start('WaiverAgain', '        WaiverTable.send(WaiverMove.class, recordId);'),
  ...start('WaiverLater', "        ((IWaiverMove) Type.forName('WaiverMove').newInstance()).move(recordId);"),
  // Nothing says which class runs.
  ...start(
    'WaiverQuiet',
    '        ((IWaiverMove) JSON.deserialize(note, Object.class)).move(recordId);\n        ((IWaiverMove) JSON.deserialize(note, Object.class)).move(null);',
  ),
  // A domain layer: the base class makes the domain of a trigger by the name of an inner class.
  ...cls(
    'DomainBase',
    `public virtual class DomainBase {
    public interface IConstructable { DomainBase construct(List<SObject> records); }
    protected virtual void onAfter() {}
    public static void handle(Type one) {
        IConstructable maker = (IConstructable) Type.forName(one.getName() + '.Constructor').newInstance();
        maker.construct(Trigger.new).onAfter();
    }
}`,
  ),
  ...cls(
    'WaiverDomain',
    `public class WaiverDomain extends DomainBase {
    protected override void onAfter() { update new Waiver__c(Id = null, Waiver_Stage__c = 'Withdrawn'); }
    public class Constructor implements DomainBase.IConstructable {
        public DomainBase construct(List<SObject> records) { return new WaiverDomain(); }
    }
}`,
  ),
  ...cls(
    'DisputeDomain',
    `public class DisputeDomain extends DomainBase {
    protected override void onAfter() { update new Dispute__c(Id = null, Dispute_Status__c = 'Lodged'); }
    public class Constructor implements DomainBase.IConstructable {
        public DomainBase construct(List<SObject> records) { return new DisputeDomain(); }
    }
}`,
  ),
  ...trigger('Waiver_End', 'trigger Waiver_End on Waiver__c (after update) { DomainBase.handle(WaiverDomain.class); }'),
  ...trigger(
    'Dispute_End',
    'trigger Dispute_End on Dispute__c (after update) { DomainBase.handle(DisputeDomain.class); }',
  ),
  // The base class is of a package.
  ...cls(
    'WaiverPackaged',
    `public class WaiverPackaged extends pkg.TriggerBase {
    public override void after() { update new Waiver__c(Id = null, Waiver_Stage__c = 'Lodged'); }
}`,
  ),
  ...start('WaiverThenMore', '        new WaiverPackaged().run();'),
};

describe('the override that a call reaches', () => {
  let made: MadeProject;
  beforeAll(async () => {
    made = await madeProject(OVERRIDES);
  }, 120_000);
  afterAll(() => {
    made.close();
  });

  it('is that of the class that was made, or of the nearest one above it', () => {
    expect(savesOf(goOf(made.facts, 'WaiverRunner'))).toEqual(['waiver__c update: Waiver_Stage__c=Waived']);
  });

  it('sets no field that only another handler sets, whichever class comes first', () => {
    expect(savesOf(goOf(made.facts, 'WaiverTwice'))).toEqual(['waiver__c update: Waiver_Stage__c=Waived']);
    expect(savesOf(goOf(made.facts, 'WaiverPairs'))).toEqual(['waiver__c update: Step_Answer__c=none']);
  });

  it('is found where the instance stands in a variable of the class, in a map, or is made of a type or a name', () => {
    for (const name of ['WaiverStatic', 'WaiverHeld', 'WaiverMoveMap', 'WaiverTypeMap', 'WaiverAgain', 'WaiverLater'])
      expect([name, savesOf(goOf(made.facts, name))]).toEqual([name, ['waiver__c update: Waiver_Stage__c=Upheld']]);
  });

  it('is none where nothing says which class runs, and each such place is counted once', () => {
    expect(savesOf(goOf(made.facts, 'WaiverQuiet'))).toEqual([]);
    expect(goOf(made.facts, 'WaiverQuiet').noOverride).toHaveLength(2);
    expect(countOf(made.facts, 'Apex.call of no known override')).toBe(2);
  });

  it('is that of the domain whose class the trigger names, where the base class makes it by a name it builds', () => {
    const savesFrom = (name: string): string[] => savesOf(reachFrom(made.facts.apex, key(`ApexTrigger:${name}`)));
    expect(savesFrom('waiver_end')).toEqual(['waiver__c update: Waiver_Stage__c=Withdrawn']);
    expect(savesFrom('dispute_end')).toEqual(['dispute__c update: Dispute_Status__c=Lodged']);
  });

  it('is not known where the class above is of a package, which is counted', () => {
    expect(savesOf(goOf(made.facts, 'WaiverThenMore'))).toEqual([]);
    const [only, ...more] = made.facts.unknowns.filter(({ what }) => what === 'Apex.calls of no known method');
    expect([only?.kind, more]).toEqual(['managed-package', []]);
  });
});

const FIELDS: Record<string, string> = {
  ...WAIVER,
  ...DISPUTE,
  ...start(
    'WaiverAgain',
    `        Waiver__c one = new Waiver__c();
        one.Id = recordId;
        one.Waiver_Stage__c = 'Waived';
        update one;`,
  ),
  ...start(
    'WaiverCopy',
    `        List<Waiver__c> all = new List<Waiver__c>([SELECT Id FROM Waiver__c]);
        for (Waiver__c one : all) { one.Waiver_Stage__c = 'Withdrawn'; }
        update all;`,
  ),
  // A helper sets the stage, and the caller a note.
  ...cls(
    'WaiverRules',
    `public class WaiverRules {
    public static void waive(Waiver__c one) { one.Waiver_Stage__c = 'Waived'; }
}`,
  ),
  ...start(
    'WaiverHelped',
    `        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        one.Step_Answer__c = note;
        WaiverRules.waive(one);
        update one;`,
  ),
  // A method makes the record, a second one hands it on, and the caller saves it.
  ...cls(
    'WaiverField',
    `public class WaiverField {
    public static Waiver__c make() { Waiver__c one = new Waiver__c(); one.Waiver_Stage__c = 'Lodged'; return one; }
    public static Waiver__c again() { return make(); }
}`,
  ),
  ...start('WaiverOpenJob', '        Waiver__c other = WaiverField.again();\n        insert other;'),
  ...start('WaiverCloseJob', '        insert WaiverField.make();'),
  ...start(
    'WaiverPairs',
    `        Map<Id, Waiver__c> known = new Map<Id, Waiver__c>([SELECT Id FROM Waiver__c]);
        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        one.Step_Answer__c = note;
        Waiver__c other = known.get(recordId);
        other.Waiver_Stage__c = 'Upheld';
        update new List<Waiver__c>{ one, other };`,
  ),
  // Two saves of one record: each field goes with the next one, and one that no save follows with none.
  ...start(
    'WaiverTwice',
    `        Waiver__c one = new Waiver__c(Waiver_Stage__c = 'Lodged');
        insert one;
        one.Waiver_Stage__c = 'Under_Assessment';
        update one;
        one.Waiver_Stage__c = 'Turned_Down';`,
  ),
  ...start(
    'WaiverEither',
    `        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        one.Waiver_Stage__c = note == null ? 'Waived' : note;
        if (note == null) { update one; } else { one.Step_Answer__c = 'other'; update one; }`,
  ),
  ...start(
    'WaiverLocal',
    `        String stage = 'Upheld';
        String kind = 'Goodwill';
        if (note != null) { kind = 'Courtesy'; }
        update new Waiver__c(Id = recordId, Waiver_Stage__c = stage, Waiver_Kind__c = kind);`,
  ),
  ...start(
    'WaiverCaught',
    `        Waiver__c one = new Waiver__c(Id = recordId);
        try { one.Waiver_Stage__c = 'Waived'; } catch (Exception e) { one.Step_Answer__c = 'failed'; }
        update one;`,
  ),
  // A unit of work: one class saves what others leave in it, and says no object.
  ...cls(
    'WaiverUnit',
    `public class WaiverUnit {
    private List<SObject> made = new List<SObject>();
    private List<SObject> stored = new List<SObject>();
    public void registerNew(SObject one) { made.add(one); }
    public void registerDirty(SObject one) { stored.add(one); }
    public void commitWork() {
        insert made;
        update stored;
    }
}`,
  ),
  ...cls(
    'WaiverJobUnit',
    `public class WaiverJobUnit implements Queueable {
    public void execute(QueueableContext context) {
        WaiverUnit unit = new WaiverUnit();
        Dispute__c other = [SELECT Id FROM Dispute__c LIMIT 1];
        other.Dispute_Status__c = 'Settled';
        unit.registerDirty(other);
        unit.commitWork();
    }
}`,
  ),
  ...start(
    'WaiverUnitStart',
    `        WaiverUnit unit = new WaiverUnit();
        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        one.Waiver_Stage__c = 'Waived';
        unit.registerDirty(one);
        Dispute__c other = new Dispute__c(Dispute_Status__c = 'Lodged');
        unit.registerNew(other);
        unit.commitWork();
        System.enqueueJob(new WaiverJobUnit());`,
  ),
  // One statement for what is new and what is stored.
  ...cls('WaiverStore', 'public class WaiverStore { public static void keep(List<SObject> all) { upsert all; } }'),
  ...start(
    'WaiverStored',
    `        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        one.Waiver_Stage__c = 'Waived';
        Dispute__c other = new Dispute__c(Dispute_Status__c = 'Lodged');
        WaiverStore.keep(new List<SObject>{ one, other });`,
  ),
  // Only one side of the `if` runs.
  ...start(
    'WaiverSides',
    `        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        if (note == null) { one.Waiver_Stage__c = 'Waived'; } else { one.Step_Answer__c = 'other'; update one; }
        update one;`,
  ),
  // Nothing that is read shows that the record saved is a copy of the one that was set.
  ...start(
    'WaiverJson',
    `        Waiver__c one = [SELECT Id FROM Waiver__c WHERE Id = :recordId];
        one.Waiver_Stage__c = 'Waived';
        Waiver__c other = new Waiver__c(Id = recordId);
        other.Step_Answer__c = JSON.serialize(one);
        update other;`,
  ),
  ...start(
    'WaiverMerge',
    `        Waiver__c one = new Waiver__c(Id = recordId);
        merge one recordId;`,
  ),
  // Records that the caller hands over, of which nobody says the object or a field.
  ...cls(
    'WaiverQuiet',
    'public class WaiverQuiet { @AuraEnabled public static void keep(List<SObject> all) { update all; } }',
  ),
  // What runs once the class is used, and once an instance is made.
  ...start(
    'WaiverStatic',
    '        WaiverHeld held = new WaiverHeld();',
    "static { insert new Waiver__c(Waiver_Stage__c = 'Lodged'); }",
  ),
  ...cls(
    'WaiverHeld',
    `public class WaiverHeld extends WaiverMiddle {
    private Integer count = keep();
    private Integer keep() { insert new Dispute__c(Dispute_Status__c = 'Lodged'); return 1; }
}`,
  ),
  ...cls(
    'WaiverMiddle',
    `public virtual class WaiverMiddle {
    { insert new Dispute__c(Dispute_Status__c = 'Settled'); }
}`,
  ),
  // A job that comes from somewhere else, whose class has its method from the class above it.
  ...cls(
    'WaiverRoot',
    `public abstract class WaiverRoot implements Queueable {
    public void execute(QueueableContext context) { this.work(); }
    protected abstract void work();
}`,
  ),
  ...cls(
    'WaiverEnd',
    `public class WaiverEnd extends WaiverRoot {
    protected override void work() { insert new Waiver__c(Waiver_Stage__c = 'Withdrawn'); }
}`,
  ),
  ...start(
    'WaiverTable',
    '        WaiverEnd job = jobs.get(note);\n        System.enqueueJob(job);',
    'private static Map<String, WaiverEnd> jobs;',
  ),
  // A trigger that runs after the save sets a field too late, and one that is turned off does nothing.
  ...trigger(
    'Waiver_Root',
    `trigger Waiver_Root on Waiver__c (after insert) {
    for (Waiver__c one : Trigger.new) { one.Waiver_Stage__c = 'Upheld'; }
}`,
  ),
  ...trigger(
    'Waiver_End',
    'trigger Waiver_End on Waiver__c (before insert) { Trigger.new[0].Step_Answer__c = null; }',
    'Inactive',
  ),
  ...cls(
    'WaiverSkips',
    `public class WaiverSkips {
    @AuraEnabled
    public static void go(Id recordId, String note) {
        Waiver__c one = new Waiver__c(Id = recordId);
        Approval.ProcessSubmitRequest request = new Approval.ProcessSubmitRequest();
        request.setObjectId(one.Id);
        request.setProcessDefinitionNameOrId('Waiver_Desk');
        request.setSkipEntryCriteria(true);
        Approval.process(request);
    }
}`,
  ),
  ...start('WaiverUpsert', "        upsert new Waiver__c(Waiver_Stage__c = 'Lodged');"),
  ...start(
    'WaiverSubmits',
    `        Approval.ProcessWorkitemRequest answer = new Approval.ProcessWorkitemRequest();
        answer.setAction('Approve');
        Approval.process(answer);
        Queueable job = new WaiverJobUnit();
        System.enqueueJob(job);`,
  ),
  // A batch that starts itself again.
  ...cls(
    'WaiverRunner',
    `public class WaiverRunner implements Database.Batchable<SObject> {
    public Database.QueryLocator start(Database.BatchableContext context) { return Database.getQueryLocator('SELECT Id FROM Waiver__c'); }
    public void execute(Database.BatchableContext context, List<Waiver__c> all) {
        for (Waiver__c one : all) { one.Waiver_Stage__c = 'Withdrawn'; }
        update all;
    }
    public void finish(Database.BatchableContext context) { Database.executeBatch(this); }
}`,
  ),
};

describe('the save that a field goes with', () => {
  let made: MadeProject;
  beforeAll(async () => {
    made = await madeProject(FIELDS);
  }, 120_000);
  afterAll(() => {
    made.close();
  });
  const saves = (name: string): string[] => savesOf(goOf(made.facts, name));

  it('updates a record that is given an id, and one in a list made of a query', () => {
    expect(saves('WaiverAgain')).toEqual(['waiver__c update: Waiver_Stage__c=Waived']);
    expect(saves('WaiverCopy')).toEqual(['waiver__c update: Waiver_Stage__c=Withdrawn']);
  });

  it('holds what a helper sets on the record beside what the member sets itself, and both of two records', () => {
    expect(saves('WaiverHelped')).toEqual(['waiver__c update: Step_Answer__c=note, Waiver_Stage__c=Waived']);
    expect(saves('WaiverPairs')).toEqual(['waiver__c update: Step_Answer__c=note, Waiver_Stage__c=Upheld']);
  });

  it('holds what the method that makes the record sets on it', () => {
    for (const name of ['WaiverOpenJob', 'WaiverCloseJob'])
      expect([name, saves(name)]).toEqual([name, ['waiver__c create: Waiver_Stage__c=Lodged']]);
  });

  it('is the next one of the record in the member, and none after the last one', () => {
    expect(saves('WaiverTwice')).toEqual([
      'waiver__c create: Waiver_Stage__c=Lodged',
      'waiver__c update: Waiver_Stage__c=Under_Assessment',
    ]);
    expect(goOf(made.facts, 'WaiverTwice').unstored.map(({ values }) => values)).toEqual([
      [{ is: 'literal', text: 'Turned_Down' }],
    ]);
    expect(saves('WaiverEither')).toEqual([
      'waiver__c update: Step_Answer__c=other, Waiver_Stage__c=Waived|note',
      'waiver__c update: Waiver_Stage__c=Waived|note',
    ]);
  });

  it('is none on the other side of an `if`', () => {
    expect(saves('WaiverSides')).toEqual([
      'waiver__c update: Step_Answer__c=other',
      'waiver__c update: Waiver_Stage__c=Waived',
    ]);
  });

  it('is any of its object where nothing shows the one it goes with, and then only possible', () => {
    expect(saves('WaiverJson')).toEqual(['waiver__c update: Step_Answer__c=serialize, Waiver_Stage__c=Waived?']);
  });

  it('creates and updates each object that a call hands to one statement that does both', () => {
    // The analysis names both objects at the call (decision record 0257).
    expect(saves('WaiverStored')).toEqual([
      'dispute__c create+update: Dispute_Status__c=Lodged',
      'waiver__c create+update: Waiver_Stage__c=Waived',
    ]);
  });

  it('takes the value of a local variable that is never set again, and counts any other', () => {
    expect(saves('WaiverLocal')).toEqual(['waiver__c update: Waiver_Kind__c=kind, Waiver_Stage__c=Upheld']);
    const counted = (name: string): number => countOf(made.facts, 'Apex.writes', `${name}#method:go(id,string)`);
    expect([counted('waiverlocal'), counted('waivereither')]).toEqual([1, 1]);
  });

  it('is told apart in a unit of work: new records are created, stored ones updated, those of a job later', () => {
    // The analysis names the objects of the lists that the unit keeps, of every unit of the snapshot (decision record
    // 0259). The unit of the job stores a dispute, so the start is told with an update of disputes at once as well, which
    // sets no field: the statement is one, whichever unit runs it.
    expect(saves('WaiverUnitStart')).toEqual([
      'dispute__c create: Dispute_Status__c=Lodged?',
      'dispute__c update later: Dispute_Status__c=Settled?',
      'dispute__c update: ',
      'waiver__c update: Waiver_Stage__c=Waived?',
    ]);
  });

  it('marks what a `catch` sets', () => {
    const [save] = goOf(made.facts, 'WaiverCaught').effects;
    expect(save?.fields.map(({ path, caught }) => [path, caught]).sort()).toEqual([
      ['Step_Answer__c', true],
      ['Waiver_Stage__c', false],
    ]);
  });

  it('is an update and a delete for a `merge`, and a create or an update for an `upsert`', () => {
    expect(goOf(made.facts, 'WaiverMerge').effects.map(({ events }) => events)).toEqual([['update', 'delete']]);
    expect(saves('WaiverUpsert')).toEqual(['waiver__c create+update: Waiver_Stage__c=Lodged']);
  });

  it('follows a job that a variable holds and a batch that starts itself again, and counts an answer in Apex', () => {
    const { members, notFollowed } = goOf(made.facts, 'WaiverSubmits');
    expect(notFollowed).toBe(0);
    expect(members.flatMap(({ member, later }) => (later ? [short(member)] : []))).toContain(
      'waiverjobunit#method:execute(queueablecontext)',
    );
    expect(countOf(made.facts, 'Apex.ProcessWorkitemRequest')).toBe(1);
    const finish = key('ApexClass:waiverrunner#method:finish(database.batchablecontext)');
    expect(savesOf(reachFrom(made.facts.apex, finish))).toEqual(['waiver__c update later: Waiver_Stage__c=Withdrawn']);
  });

  it('is kept without a field where it says no object and nothing is set', () => {
    const reach = reachFrom(made.facts.apex, key('ApexClass:waiverquiet#method:keep(list<sobject>)'));
    expect(savesOf(reach)).toEqual(['no object update: ']);
  });

  it('is also one that an initialiser makes, of the class itself, of one that is made and of one above that', () => {
    expect(saves('WaiverStatic')).toEqual([
      'dispute__c create: Dispute_Status__c=Lodged',
      'dispute__c create: Dispute_Status__c=Settled',
      'waiver__c create: Waiver_Stage__c=Lodged',
    ]);
  });

  it('is that of the class of a job that is handed on, though nothing on the way makes it', () => {
    expect(saves('WaiverTable')).toEqual(['waiver__c create later: Waiver_Stage__c=Withdrawn']);
  });

  it('is the one that is going on only where the trigger runs before it', () => {
    const reach = reachFrom(made.facts.apex, key('ApexTrigger:waiver_root'));
    expect([reach.effects, reach.unstored.map(({ path }) => path)]).toEqual([[], ['Waiver_Stage__c']]);
    // One that is turned off is no start.
    expect(startsOf(made.facts.apex).flatMap(({ member, by }) => (by === 'trigger' ? [member] : []))).toEqual([
      'ApexTrigger:waiver_root',
    ]);
  });

  it('knows which approval process the code submits to, and whether it skips the entry criteria', () => {
    expect(goOf(made.facts, 'WaiverSkips').submits).toMatchObject([
      { object: 'CustomObject:waiver__c', process: 'Waiver_Desk', skipsCriteria: true, ofTrigger: false },
    ]);
  });

  it('does not rest on the order of the stored calls', () => {
    const { snapshot } = made;
    const turned = { ...snapshot, references: [...snapshot.references].reverse() };
    const again = readFacts(turned);
    for (const { member, of } of startsOf(made.facts.apex))
      expect(savesOf(reachFrom(again.apex, member, of))).toEqual(savesOf(reachFrom(made.facts.apex, member, of)));
    for (const name of ['WaiverUnitStart', 'WaiverTwice'])
      expect(goOf(again, name).effects).toEqual(goOf(made.facts, name).effects);
  });
});
