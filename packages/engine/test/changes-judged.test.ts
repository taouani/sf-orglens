/**
 * What a change between two commits is judged on, and what the second commit does besides it (decision records 0123
 * and 0153).
 *
 * A removed component is judged on its delete, and a field whose file gives it another type in each commit on that
 * change. A type the rules do not know, or a file that gives no type, is not judged, and fails nothing.
 *
 * A pull request that removes a field often removes or changes its last uses in the same commit. Salesforce deletes
 * the field and what goes with it in one deploy, and takes the new versions of the others first. So a result that the
 * second commit removes as well, or changes so that nothing of it names the field any more, is no refusal. One that
 * the second commit leaves as it was, or changes and still names the field, is judged by the rules as before. Only a
 * name of a field or an object is known to stay a reference where the second commit no longer defines it, so a result
 * of the delete of anything else that the second commit changes is taken to name it still. A member that the second
 * commit takes away from a class it keeps is the exception: a call of it leaves a reference there (record 0152), and a
 * member of the same name can take its place (record 0153), which the last part of this file holds.
 *
 * For that, the first commit holds an object with two fields, a formula field that reads one of them, classes that read
 * it, two classes that call one of them, a class with two methods and a class that calls one, and an Aura component
 * that holds a Lightning web component. The second removes the field, the Lightning web component, one class and one
 * method, changes one class away from the field and another so that it still reads it, changes the two callers of the
 * removed class, one away from it, and the caller of the removed method, which still calls it, and adds a text to the
 * Aura component, which still holds the removed one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChangesReport } from '../src/api/changes.ts';
import { openWorkspace } from '../src/api/workspace.ts';
import { createRepo, PROJECT_JSON, projectFiles } from './helpers/git-repo.ts';
import { tempDirs } from './helpers/store.ts';

const temp = tempDirs();
afterAll(temp.cleanUp);

const DIR = 'force-app/main/default';
const meta = (type: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${type} xmlns="http://soap.sforce.com/2006/04/metadata">\n${body}</${type}>\n`;
const CLASS_META = meta('ApexClass', '    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n');

/** A class with one method `weigh()` whose body is given. */
const weighing = (name: string, body: string): Record<string, string> => ({
  [`${DIR}/classes/${name}.cls`]: `public class ${name} {\n    public static Decimal weigh() {\n${body}    }\n}\n`,
  [`${DIR}/classes/${name}.cls-meta.xml`]: CLASS_META,
});
const READS_WEIGHT = '        return [SELECT Weight__c FROM Parcel__c LIMIT 1].Weight__c;\n';
const READS_VOLUME = '        return [SELECT Volume__c FROM Parcel__c LIMIT 1].Volume__c;\n';

const FIRST: Record<string, string> = {
  ...projectFiles(),
  'sfdx-project.json': PROJECT_JSON,
  'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n',
  [`${DIR}/objects/Parcel__c/fields/Volume__c.field-meta.xml`]: meta(
    'CustomField',
    '    <fullName>Volume__c</fullName>\n    <label>Volume</label>\n    <precision>8</precision>\n    <scale>2</scale>\n    <type>Number</type>\n',
  ),
  [`${DIR}/objects/Parcel__c/fields/Heavy__c.field-meta.xml`]: meta(
    'CustomField',
    '    <fullName>Heavy__c</fullName>\n    <formula>Weight__c &gt; 10</formula>\n    <label>Heavy</label>\n    <type>Checkbox</type>\n',
  ),
  // Changed away from the field.
  ...weighing('Scale', READS_WEIGHT),
  // Left as it is.
  ...weighing('Kept', READS_WEIGHT),
  // Changed, and still reads the field.
  ...weighing('Touched', READS_WEIGHT),
  // Removed with the field.
  ...weighing('Gone', READS_WEIGHT),
  // Left as it is, and calls the class that is removed.
  [`${DIR}/classes/Caller.cls`]:
    'public class Caller {\n    public static Decimal run() {\n        return Gone.weigh();\n    }\n}\n',
  [`${DIR}/classes/Caller.cls-meta.xml`]: CLASS_META,
  // Calls the class that is removed, and is changed away from it.
  [`${DIR}/classes/Quitter.cls`]:
    'public class Quitter {\n    public static Decimal run() {\n        return Gone.weigh();\n    }\n}\n',
  [`${DIR}/classes/Quitter.cls-meta.xml`]: CLASS_META,
  // A class one of whose methods is removed, and a class that calls it and is changed.
  [`${DIR}/classes/Tool.cls`]:
    'public class Tool {\n    public static Integer one() {\n        return 1;\n    }\n    public static Integer two() {\n        return 2;\n    }\n}\n',
  [`${DIR}/classes/Tool.cls-meta.xml`]: CLASS_META,
  [`${DIR}/classes/ToolUser.cls`]:
    'public class ToolUser {\n    public static Integer use() {\n        Integer x = 1;\n        return x + Tool.two();\n    }\n}\n',
  [`${DIR}/classes/ToolUser.cls-meta.xml`]: CLASS_META,
  [`${DIR}/lwc/badge/badge.js`]:
    "import { LightningElement } from 'lwc';\n\nexport default class Badge extends LightningElement {}\n",
  [`${DIR}/lwc/badge/badge.html`]: '<template>\n    <span>Heavy</span>\n</template>\n',
  [`${DIR}/lwc/badge/badge.js-meta.xml`]: meta(
    'LightningComponentBundle',
    '    <apiVersion>65.0</apiVersion>\n    <isExposed>false</isExposed>\n',
  ),
  [`${DIR}/aura/panel/panel.cmp`]: '<aura:component>\n    <c:badge />\n</aura:component>\n',
  [`${DIR}/aura/panel/panel.cmp-meta.xml`]: meta('AuraDefinitionBundle', '    <apiVersion>65.0</apiVersion>\n'),
};

describe('the second commit, besides the change a result is judged on', () => {
  let report: ChangesReport;

  beforeAll(async () => {
    const repo = createRepo(temp.next());
    for (const [path, content] of Object.entries(FIRST)) repo.write(path, content);
    const base = repo.commit('first');
    repo.git('rm', '-q', '-r', `${DIR}/objects/Parcel__c/fields/Weight__c.field-meta.xml`, `${DIR}/lwc/badge`);
    repo.git('rm', '-q', `${DIR}/classes/Gone.cls`, `${DIR}/classes/Gone.cls-meta.xml`);
    for (const [path, content] of Object.entries({
      ...weighing('Scale', READS_VOLUME),
      ...weighing('Touched', `        Decimal weight = 0;\n${READS_WEIGHT}`),
      [`${DIR}/aura/panel/panel.cmp`]: '<aura:component>\n    <p>Parcel</p>\n    <c:badge />\n</aura:component>\n',
      // Changed, and still calls the removed class.
      [`${DIR}/classes/Caller.cls`]:
        'public class Caller {\n    public static Decimal run() {\n        Decimal kept = Gone.weigh();\n        return kept;\n    }\n}\n',
      [`${DIR}/classes/Quitter.cls`]:
        'public class Quitter {\n    public static Decimal run() {\n        return 0;\n    }\n}\n',
      [`${DIR}/classes/Tool.cls`]:
        'public class Tool {\n    public static Integer one() {\n        return 1;\n    }\n}\n',
      [`${DIR}/classes/ToolUser.cls`]:
        'public class ToolUser {\n    public static Integer use() {\n        Integer x = 2;\n        return x + Tool.two();\n    }\n}\n',
    })) {
      repo.write(path, content);
    }
    const head = repo.commit('second');
    const workspace = await openWorkspace({ root: repo.dir, env: {} });
    report = await workspace.impactOfChanges('work', { base, head });
  }, 60_000);

  /** The verdict and the reason of each result of the answer about a change, by key. */
  const judged = (key: string): Record<string, string> => {
    const answer = report.changes.find((one) => one.key === key)?.answer;
    expect(answer?.change).toEqual({ kind: 'delete' });
    return Object.fromEntries(
      (answer?.results ?? []).map((result) => [result.key, `${String(result.verdict)}: ${String(result.why)}`]),
    );
  };
  const REMOVED = 'reached: The second commit removes it as well.';
  const NO_LONGER = 'reached: The second commit changes it so that it no longer names what the change takes away.';
  const BEHIND =
    'reached: The second commit removes what it refers to as well, and the answer about that removal judges it.';

  it('names the changes of the second commit', () => {
    expect(report.changes.filter((one) => one.partOf === null).map((one) => [one.key, one.change, one.itself])).toEqual(
      [
        ['ApexClass:caller', 'changed', false],
        ['ApexClass:gone', 'removed', true],
        ['ApexClass:quitter', 'changed', false],
        ['ApexClass:scale', 'changed', false],
        ['ApexClass:tool', 'changed', false],
        ['ApexClass:tooluser', 'changed', false],
        ['ApexClass:touched', 'changed', false],
        ['AuraDefinitionBundle:panel', 'changed', true],
        ['CustomField:parcel__c.weight__c', 'removed', true],
        ['LightningComponentBundle:badge', 'removed', true],
      ],
    );
  });

  it('does not refuse the delete of a field for what the second commit removes or changes away from it', () => {
    const verdicts = judged('CustomField:parcel__c.weight__c');
    expect(verdicts).toMatchObject({
      'ApexClass:gone': REMOVED,
      'ApexClass:gone#method:weigh()': REMOVED,
      'ApexClass:scale#method:weigh()': NO_LONGER,
      // A class takes the verdict of the member it is listed with.
      'ApexClass:scale': NO_LONGER,
      // Found through a class the second commit removes: the answer about that class judges it.
      'ApexClass:caller#method:run()': BEHIND,
    });
    // What still names the field is refused: a class and a formula field the second commit leaves as they were, and a
    // class it changes that still reads the field.
    for (const key of [
      'ApexClass:kept#method:weigh()',
      'ApexClass:touched#method:weigh()',
      'CustomField:parcel__c.heavy__c',
    ]) {
      expect({ key, verdict: verdicts[key]?.split(':')[0] }).toEqual({ key, verdict: 'refused' });
    }
  });

  it('judges what calls a removed class or method in the answer about it, also where the second commit changes it', () => {
    const gone = judged('ApexClass:gone');
    // A call of a class the second snapshot does not hold leaves no reference there, so whether a changed caller still
    // calls it cannot be told: it is taken to call it still, also where it no longer does.
    for (const key of ['ApexClass:caller#method:run()', 'ApexClass:quitter#method:run()']) {
      expect({ key, verdict: gone[key]?.split(':')[0] }).toEqual({ key, verdict: 'refused' });
    }
    expect(judged('ApexClass:tool#method:two()')['ApexClass:tooluser#method:use()']?.split(':')[0]).toBe('refused');
  });

  it('refuses the delete of a component that a component the second commit changes still holds', () => {
    // Whether the tag still names it in the second commit, which no longer defines it, is not told.
    expect(judged('LightningComponentBundle:badge')['AuraDefinitionBundle:panel']?.split(':')[0]).toBe('refused');
  });
});

describe('what a change of a field between two commits is judged on', () => {
  /** A field of `Parcel__c` whose file gives the type, or none. */
  const field = (name: string, type: string | null): Record<string, string> => ({
    [`${DIR}/objects/Parcel__c/fields/${name}.field-meta.xml`]: meta(
      'CustomField',
      `    <fullName>${name}</fullName>\n    <label>${name}</label>\n${type === null ? '' : `    <type>${type}</type>\n`}`,
    ),
  });
  const READS_ALL =
    '        Parcel__c p = [SELECT Size__c, Note__c, Grade__c FROM Parcel__c LIMIT 1];\n        return 0;\n';

  it('judges a field that has a type of the rules in each commit, and no other', async () => {
    const repo = createRepo(temp.next());
    for (const [path, content] of Object.entries({
      ...FIRST,
      ...weighing('Reader', READS_ALL),
      ...field('Size__c', 'Text'),
      ...field('Note__c', null),
      ...field('Grade__c', 'Text'),
    })) {
      repo.write(path, content);
    }
    const base = repo.commit('first');
    for (const [path, content] of Object.entries({
      ...field('Size__c', 'Number'),
      // A file that gives a type where the first gave none.
      ...field('Note__c', 'Text'),
      // A type the rules do not know.
      ...field('Grade__c', 'Rating'),
    })) {
      repo.write(path, content);
    }
    const head = repo.commit('second');
    const workspace = await openWorkspace({ root: repo.dir, env: {} });
    const changes = (await workspace.impactOfChanges('work', { base, head })).changes;
    expect(changes.map((one) => [one.key, one.change, one.answer?.change ?? null])).toEqual([
      ['CustomField:parcel__c.grade__c', 'changed', null],
      ['CustomField:parcel__c.note__c', 'changed', null],
      ['CustomField:parcel__c.size__c', 'changed', { kind: 'type', to: 'Number', from: 'Text' }],
    ]);
    const size = changes.find((one) => one.key === 'CustomField:parcel__c.size__c')?.answer;
    expect(size?.results.find((one) => one.key === 'ApexClass:reader#method:weigh()')?.verdict).toBe('refused');
    // The other two are asked about, and not judged.
    for (const one of changes.slice(0, 2)) {
      expect({ key: one.key, verdicts: one.answer?.verdicts }).toEqual({ key: one.key, verdicts: null });
      expect(one.answer?.results.map((result) => result.key)).toContain('ApexClass:reader#method:weigh()');
    }
  }, 60_000);
});

describe('a member that the second commit takes away from a class it keeps (decision record 0153)', () => {
  /** A class whose code is given, with its file of metadata. */
  const apex = (name: string, code: string): Record<string, string> => ({
    [`${DIR}/classes/${name}.cls`]: code,
    [`${DIR}/classes/${name}.cls-meta.xml`]: CLASS_META,
  });
  const lamp = (members: string): Record<string, string> => apex('Lamp', `public virtual class Lamp {\n${members}}\n`);
  /** An inner class of `Lamp`, whose method calls `shine()` of its outer class with nothing in front. */
  const globe = (body: string): string =>
    `    public class Globe {\n        public Object spins() {\n            ${body}\n        }\n    }\n`;
  const LAMP_FIRST =
    '    public static Integer level = 1;\n    public static Integer kindle = 2;\n    public static Integer wax = 3;\n' +
    '    public static Integer café = 5;\n' +
    '    public static Integer dimmer {\n        get {\n            return 1;\n        }\n    }\n' +
    '    public Lamp() {}\n    public Lamp(Integer level) {}\n' +
    '    public static Integer shine() {\n        return 2;\n    }\n' +
    '    public static Integer glare(Integer times) {\n        return times;\n    }\n' +
    '    public Integer flicker() {\n        return 3;\n    }\n' +
    globe('return shine();');
  const LAMP_SECOND =
    '    public static Integer level {\n        get {\n            return 1;\n        }\n    }\n' +
    '    public static Integer dimmer = 1;\n' +
    '    public Lamp() {}\n    public Lamp(Integer level, Integer more) {}\n' +
    '    public static Integer shine(Integer more) {\n        return 2 + more;\n    }\n' +
    '    public static Integer glare(String times) {\n        return 0;\n    }\n' +
    globe('Object kept = shine();\n            return kept;');
  const beacon = (members: string): Record<string, string> =>
    apex(
      'Beacon',
      `public class Beacon implements Schedulable {\n    public void execute(SchedulableContext context) {}\n${members}}\n`,
    );
  /** A class that declares one constructor, which the second commit takes away, and one that calls it as `super`. */
  const spark = (members: string): Record<string, string> =>
    apex('Spark', `public virtual class Spark {\n${members}}\n`);
  const tinder = (heat: number): Record<string, string> =>
    apex(
      'Tinder',
      `public class Tinder extends Spark {\n    public Tinder() {\n        super(${String(heat)});\n    }\n}\n`,
    );
  /** An interface that loses its method, and an abstract class that implements it without declaring it. */
  const glow = (members: string): Record<string, string> => apex('Glow', `public interface Glow {\n${members}}\n`);
  /** An abstract class that implements an interface of Salesforce, and a class that extends a class of no snapshot. */
  const shade = (members: string): Record<string, string> =>
    apex('Shade', `public abstract class Shade implements Schedulable {\n${members}}\n`);
  const glimmer = (members: string): Record<string, string> =>
    apex('Glimmer', `public class Glimmer extends Sconce {\n${members}}\n`);
  /** A class with an `@AuraEnabled` method, and an Aura component whose JavaScript calls it. */
  const lantern = (members: string): Record<string, string> => apex('Lantern', `public class Lantern {\n${members}}\n`);
  const lanternBox = (text: string): Record<string, string> => ({
    [`${DIR}/aura/lanternBox/lanternBox.cmp`]: `<aura:component controller="Lantern">\n    <div>${text}</div>\n</aura:component>\n`,
    [`${DIR}/aura/lanternBox/lanternBox.cmp-meta.xml`]: meta(
      'AuraDefinitionBundle',
      '    <apiVersion>65.0</apiVersion>\n',
    ),
    [`${DIR}/aura/lanternBox/lanternBoxController.js`]:
      "({\n    go: function (component) {\n        $A.enqueueAction(component.get('c.shimmer'));\n    }\n})\n",
  });
  /** A trigger that calls `shine()` by the name of its class. */
  const lighter = (body: string): Record<string, string> => ({
    [`${DIR}/triggers/Lighter.trigger`]: `trigger Lighter on Account (before insert) {\n    ${body}\n}\n`,
    [`${DIR}/triggers/Lighter.trigger-meta.xml`]: meta(
      'ApexTrigger',
      '    <apiVersion>65.0</apiVersion>\n    <status>Active</status>\n',
    ),
  });
  /** A class that extends a class that extends `Lamp`, and calls `flicker()` with nothing in front. */
  const taper = (body: string): Record<string, string> =>
    apex('Taper', `public class Taper extends Wick {\n    public Object flares() {\n        ${body}\n    }\n}\n`);
  const method = (name: string, body: string, params = ''): string =>
    `    public static Object ${name}(${params}) {\n        ${body}\n    }\n`;
  // Left as it is: it calls and reads what the second commit takes away, or replaces by a member of the same name.
  const KEEPER = apex(
    'Keeper',
    'public class Keeper {\n' +
      method('shines', 'return Lamp.shine();') +
      method('builds', 'return new Lamp(5);') +
      method('levels', 'return Lamp.level;') +
      method('dims', 'return Lamp.dimmer;') +
      method('glares', 'return Lamp.glare(1);') +
      method('snuffs', 'return new Beacon().snuff();') +
      method('fades', 'return one.fade();', 'Shade one') +
      method('glints', 'return new Glimmer().glint();') +
      '}\n',
  );
  /** A class the second commit changes, one method for each way of the change. */
  const tender = (methods: readonly (readonly [string, string, string?])[]): Record<string, string> =>
    apex(
      'Tender',
      `public class Tender {\n${methods.map(([name, body, params]) => method(name, body, params)).join('')}}\n`,
    );
  const TENDER_FIRST = tender([
    ['flicks', 'return new Wick().flicker();'],
    ['keeps', 'return new Wick().flicker();'],
    ['shines', 'return Lamp.shine();'],
    ['builds', 'return new Lamp(1);'],
    ['kindles', 'return Lamp.kindle;'],
    ['waxes', 'return Lamp.wax;'],
    ['sips', 'return Lamp.café;'],
    ['sparks', 'return new Spark(1);'],
    ['glows', 'return one.glow();', 'Candle one'],
  ]);
  const TENDER_SECOND = tender([
    // Away from the method.
    ['flicks', 'return 0;'],
    // Changed, and still calls it, on a value of a class that extends the class.
    ['keeps', 'Object kept = new Wick().flicker();\n        return kept;'],
    // To the method of the same name with a parameter more.
    ['shines', 'return Lamp.shine(2);'],
    // To the constructor with an argument more.
    ['builds', 'return new Lamp(1, 2);'],
    // Away from the variable, whose name the file no longer holds.
    ['kindles', 'return 0;'],
    // Away from the variable, to a local of its name.
    ['waxes', 'Integer wax = 0;\n        return wax;'],
    // Away from a variable whose name is not of ASCII.
    ['sips', 'return 0;'],
    // Changed, and still makes the class with an argument, which it no longer has a constructor for.
    ['sparks', 'Object kept = new Spark(2);\n        return kept;'],
    // Changed, and still calls the method on a value of an abstract class that implements the interface.
    ['glows', 'Object kept = one.glow();\n        return kept;', 'Candle one'],
  ]);

  let report: ChangesReport;

  beforeAll(async () => {
    const repo = createRepo(temp.next());
    for (const [path, content] of Object.entries({
      ...projectFiles(),
      'sfdx-project.json': PROJECT_JSON,
      'orglens.toml': 'schema_version = 1\n[sources.work]\nkind = "git"\n',
      ...lamp(LAMP_FIRST),
      ...apex('Wick', 'public virtual class Wick extends Lamp {}\n'),
      ...taper('return flicker();'),
      ...beacon('    public Integer snuff() {\n        return 4;\n    }\n'),
      ...spark('    public Spark(Integer heat) {}\n'),
      ...tinder(1),
      ...glow('    Integer glow();\n'),
      ...apex('Candle', 'public abstract class Candle implements Glow {}\n'),
      ...shade('    public Integer fade() {\n        return 1;\n    }\n'),
      ...glimmer('    public Integer glint() {\n        return 1;\n    }\n'),
      ...lantern('    @AuraEnabled\n    public static Integer shimmer() {\n        return 1;\n    }\n'),
      ...lanternBox('first'),
      ...lighter('Lamp.shine();'),
      ...KEEPER,
      ...TENDER_FIRST,
    })) {
      repo.write(path, content);
    }
    const base = repo.commit('first');
    for (const [path, content] of Object.entries({
      ...lamp(LAMP_SECOND),
      ...taper('Object kept = flicker();\n        return kept;'),
      ...beacon(''),
      ...spark(''),
      ...tinder(2),
      ...glow(''),
      ...shade(''),
      ...glimmer(''),
      ...lantern(''),
      ...lanternBox('second'),
      ...lighter('Object kept = Lamp.shine();'),
      ...TENDER_SECOND,
    })) {
      repo.write(path, content);
    }
    const head = repo.commit('second');
    const workspace = await openWorkspace({ root: repo.dir, env: {} });
    report = await workspace.impactOfChanges('work', { base, head });
  }, 60_000);

  /**
   * The verdict and the reason of each result that the answer about a lost member finds, but the classes its members
   * bring, which take the strongest verdict of what they hold.
   */
  const judged = (key: string): Record<string, string> => {
    const answer = report.changes.find((one) => one.key === key)?.answer;
    expect(answer?.change, key).toEqual({ kind: 'delete' });
    return Object.fromEntries(
      (answer?.results ?? [])
        .filter((result) => !/^ApexClass:[^#]*$/u.test(result.key))
        .map((result) => [result.key, `${String(result.verdict)}: ${String(result.why)}`]),
    );
  };
  const NO_LONGER = 'reached: The second commit changes it so that it no longer names what the change takes away.';
  const BY_NAME =
    'reached: The second commit names a member of the same name in the place of what the change takes away.';
  const CANNOT_TELL = 'unknown: Whether the second commit still names what the change takes away cannot be told.';
  const REFUSED = 'refused: Apex names it in code, and Salesforce does not delete what a class or a trigger names.';

  it('lists the members the classes lose', () => {
    expect(
      report.changes.filter((one) => one.partOf !== null && one.change === 'removed').map((one) => one.key),
    ).toEqual([
      'ApexClass:beacon#method:snuff()',
      'ApexClass:glimmer#method:glint()',
      'ApexClass:glow#method:glow()',
      'ApexClass:lamp#ctor:(integer)',
      'ApexClass:lamp#method:flicker()',
      'ApexClass:lamp#method:glare(integer)',
      'ApexClass:lamp#method:shine()',
      'ApexClass:lamp#prop:dimmer',
      'ApexClass:lamp#var:café',
      'ApexClass:lamp#var:kindle',
      'ApexClass:lamp#var:level',
      'ApexClass:lamp#var:wax',
      'ApexClass:lantern#method:shimmer()',
      'ApexClass:shade#method:fade()',
      'ApexClass:spark#ctor:(integer)',
    ]);
  });

  it('is reached where the second commit changes a caller away from a method, and refused where it still calls it', () => {
    expect(judged('ApexClass:lamp#method:flicker()')).toEqual({
      'ApexClass:tender#method:flicks()': NO_LONGER,
      // On a value of a class that extends the class, which declares no such method either.
      'ApexClass:tender#method:keeps()': REFUSED,
      // With nothing in front, in a class that extends a class that extends the class.
      'ApexClass:taper#method:flares()': REFUSED,
    });
    // On a value of an abstract class that implements the interface that loses the method, without declaring it.
    expect(judged('ApexClass:glow#method:glow()')).toEqual({ 'ApexClass:tender#method:glows(candle)': REFUSED });
  });

  it('is reached where the second commit names a member of the same name, and refused where the call fits none', () => {
    expect(judged('ApexClass:lamp#method:shine()')).toEqual({
      'ApexClass:tender#method:shines()': BY_NAME,
      'ApexClass:keeper#method:shines()': REFUSED,
      // With nothing in front, in a class inside the class, which the second commit changes.
      'ApexClass:lamp#inner:globe': REFUSED,
      'ApexClass:lamp#inner:globe/method:spins()': REFUSED,
      // By the name of the class, in a trigger the second commit changes.
      'ApexTrigger:lighter': REFUSED,
    });
    expect(judged('ApexClass:lamp#ctor:(integer)')).toEqual({
      'ApexClass:tender#method:builds()': BY_NAME,
      'ApexClass:keeper#method:builds()': REFUSED,
    });
    // A property of the name takes the place of the variable, and a variable that of the property: their readers
    // compile as before.
    expect(judged('ApexClass:lamp#var:level')).toEqual({ 'ApexClass:keeper#method:levels()': BY_NAME });
    expect(judged('ApexClass:lamp#prop:dimmer')).toEqual({ 'ApexClass:keeper#method:dims()': BY_NAME });
    // Only the number of arguments is held against the method of the name (point 8): an `Integer` given to a
    // `String` is taken as a call of it.
    expect(judged('ApexClass:lamp#method:glare(integer)')).toEqual({ 'ApexClass:keeper#method:glares()': BY_NAME });
  });

  it('is refused where a caller still makes a class with arguments for a constructor it lost', () => {
    // A class that declares no constructor has none with arguments: a `new` and a `super(...)` with one are kept.
    expect(judged('ApexClass:spark#ctor:(integer)')).toEqual({
      'ApexClass:tender#method:sparks()': REFUSED,
      'ApexClass:tinder#ctor:()': REFUSED,
    });
  });

  it('reads the text for a variable read no more, and cannot tell where the text or the class leaves it open', () => {
    // A name of a variable a class does not declare leaves at most a reference to the class (decision record 0200),
    // which the verdict does not read. Where no file of the result holds the name as a word, nothing reads it. Where
    // one does, as a local of the name, a read that remains cannot be told from none.
    expect(judged('ApexClass:lamp#var:kindle')).toEqual({ 'ApexClass:tender#method:kindles()': NO_LONGER });
    expect(judged('ApexClass:lamp#var:wax')).toEqual({ 'ApexClass:tender#method:waxes()': CANNOT_TELL });
    // A name that is not of ASCII is read as any other.
    expect(judged('ApexClass:lamp#var:café')).toEqual({ 'ApexClass:tender#method:sips()': NO_LONGER });
  });

  it('cannot tell where what the class extends, or an abstract class implements, outside the snapshot can give it', () => {
    // A class that extends a class the snapshot does not hold.
    expect(judged('ApexClass:glimmer#method:glint()')).toEqual({ 'ApexClass:keeper#method:glints()': CANNOT_TELL });
    // An abstract class that implements an interface of Salesforce need not declare its methods.
    expect(judged('ApexClass:shade#method:fade()')).toEqual({ 'ApexClass:keeper#method:fades(shade)': CANNOT_TELL });
    // A class that is not abstract declares every method of an interface it implements: one it no longer declares is
    // gone.
    expect(judged('ApexClass:beacon#method:snuff()')).toEqual({ 'ApexClass:keeper#method:snuffs()': REFUSED });
  });

  it('judges a component of another type than Apex by the rules where the second commit changes it', () => {
    // The JavaScript of an Aura component names the method in a text, which leaves nothing where the class no longer
    // declares it: a change of its markup does not show that it calls the method no more.
    expect(judged('ApexClass:lantern#method:shimmer()')).toEqual({
      'AuraDefinitionBundle:lanternbox':
        'breaks: The JavaScript names it in a text, which nothing checks before the component runs.',
    });
  });
});
