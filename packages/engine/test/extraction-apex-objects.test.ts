/**
 * What an object of a class holds for the code that runs on it (decision record 0259): what the constructors of the
 * class, a class that extends it and the code that makes the object give it, and the object of which a method that is
 * used for several is read.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** What each method of the class `Sorter` names, and of the classes `classes`, each in a file of its own. */
const namedBy = (
  sorter: readonly string[],
  classes: Readonly<Record<string, readonly string[]>> = {},
  records: Readonly<Record<string, Readonly<Record<string, string | null>>>> = {},
): Record<string, string[]> => namedByText(reader, sorter, undefined, records, classes);

const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const BOTH = [...SWATCH, ...TILE];
const OF_RULE = "Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c);";
const RUN_RULES = `void run() { for (Tint_Rule__mdt rule : rules) ${OF_RULE} }`;
const EVERY_RULE = '[SELECT Of__c, Aim__c FROM Tint_Rule__mdt]';
const NO_RULES = 'private List<Tint_Rule__mdt> rules = new List<Tint_Rule__mdt>();';

describe('a list of records that a class declares and that other code fills', () => {
  it('is that of the code that fills it through an object, its list by another name or what a method gives back', () => {
    const run = (...members: readonly string[]): string[] | undefined => namedBy([...members, RUN_RULES])['run'];
    const make = (give: string): string => `static Sorter make() { Sorter one = new Sorter(); ${give} return one; }`;
    expect(run('private List<Tint_Rule__mdt> rules;', make(`one.rules = ${EVERY_RULE};`))).toEqual(BOTH);
    expect(run(NO_RULES, make(`one.rules.addAll(${EVERY_RULE});`))).toEqual(BOTH);
    expect(run(NO_RULES, `void load() { List<Tint_Rule__mdt> own = rules; own.addAll(${EVERY_RULE}); }`)).toEqual(BOTH);
    const give = `List<Tint_Rule__mdt> all() { return rules; } void load() { all().addAll(${EVERY_RULE}); }`;
    expect(run(NO_RULES, give)).toEqual(BOTH);
    const keeps = `void load() { Map<String, List<Tint_Rule__mdt>> by = new Map<String, List<Tint_Rule__mdt>>{ 'a' => rules }; by.get('a').addAll(${EVERY_RULE}); }`;
    expect(run(NO_RULES, keeps)).toEqual(BOTH);
  });

  it('is empty where only a test can fill it, so that the records are those of the query beside it', () => {
    const query = "[SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']";
    const run = `void run() { for (Tint_Rule__mdt rule : rules.isEmpty() ? ${query} : rules) ${OF_RULE} }`;
    expect(namedBy([`@TestVisible private static${NO_RULES.replace('private', '')}`, run])).toEqual({ run: SWATCH });
  });
});

const JOINED = "Database.query('SELECT ' + String.join(fields, ',') + ' FROM ' + object);";
const HELD = 'String object; List<String> fields = new List<String>();';
const BLUE = "protected List<String> fields = new List<String>{ 'Blue__c' };";
const OF_SWATCH = "public void run() { Database.query('SELECT ' + String.join(fields, ',') + ' FROM Swatch__c'); }";

describe('a list of a class that a class that extends it fills', () => {
  const EACH = ['swatch', 'swatch.blue', 'swatch.red'];
  const add = 'protected void add(String name) { fields.add(name); }';

  it('holds what the constructor of the other class gives it, by a method, super or through a class between them', () => {
    const reel = ['public virtual class Reel {', BLUE, add, OF_SWATCH, '}'];
    const spool = (of: string): string[] => [
      `public class Spool extends ${of} {`,
      "public Spool() { add('Red__c'); }",
      '}',
    ];
    expect(namedBy([], { Reel: reel, Spool: spool('Reel') })).toEqual({ run: EACH });
    const watch = ['public virtual class Watch extends Reel {', '}'];
    expect(namedBy([], { Reel: reel, Watch: watch, Spool: spool('Watch') })).toEqual({ run: EACH });
    const taking = [
      'public virtual class Reel {',
      BLUE,
      'public Reel(String name) { fields.add(name); }',
      OF_SWATCH,
      '}',
    ];
    const giving = ['public class Spool extends Reel {', "public Spool() { super('Red__c'); }", '}'];
    expect(namedBy([], { Reel: taking, Spool: giving })).toEqual({ run: EACH });
  });

  it('goes with the object that the same class gives', () => {
    const reel = [
      'public virtual class Reel {',
      'protected String object; protected List<String> fields = new List<String>();',
      'public void of(String name) { object = name; }',
      'public void add(String name) { fields.add(name); }',
      `public void run() { ${JOINED} }`,
      '}',
    ];
    const spool = ['public class Spool extends Reel {', "public Spool() { of('Swatch__c'); add('Red__c'); }", '}'];
    const go =
      "void go() { Reel one = new Reel(); one.of('Tile__c'); one.add('Brim__c'); one.run(); new Spool().run(); }";
    expect(namedBy([go], { Reel: reel, Spool: spool })).toEqual({ run: BOTH });
  });
});

describe('a name that an object is given beside its object', () => {
  it('stays with the object where a method of the class or of another object chooses it', () => {
    const kept = (...members: readonly string[]): string =>
      `class Kept { String object; String field; Kept other; ${members.join(' ')} }`;
    const query = "Database.query('SELECT ' + field + ' FROM ' + object);";
    const chooses = "field = object == 'Swatch__c' ? 'Red__c' : 'Blue__c';";
    // The method runs before the constructor gives the object.
    const early = kept(
      'Kept(String name) { turn(); object = name; }',
      `void turn() { ${chooses} }`,
      `void run() { ${query} }`,
    );
    expect(namedBy([early, "void go() { new Kept('Swatch__c').run(); }"])['inner']).toContain('swatch.blue');
    // The method runs on an object that is not the one whose name stands in the text.
    const key = "String key() { return object == 'Swatch__c' ? 'Red__c' : 'Blue__c'; }";
    const handed = kept(
      'Kept(String name) { object = name; }',
      key,
      `void run(Kept other) { field = other.key(); ${query} }`,
    );
    const go = "void go() { new Kept('Swatch__c').run(new Kept('Tile__c')); }";
    expect(namedBy([handed, go])['inner']).toContain('swatch.blue');
  });

  it('is none that only a test gives the class', () => {
    const reel = [
      'public class Reel {',
      HELD,
      'public Reel of(String name) { object = name; return this; }',
      'public Reel add(String name) { fields.add(name); return this; }',
      `public void run() { ${JOINED} }`,
      '}',
    ];
    const go = "void go(Reel one) { one.of('Swatch__c').add('Red__c'); one.run(); }";
    const test = "@IsTest static void check() { new Reel().of('Tile__c').add('Brim__c').run(); }";
    expect(namedBy([go, test], { Reel: reel })).toEqual({ run: SWATCH });
  });
});

describe('an object that a constructor is given, beside a list that it fills with what metadata holds of it', () => {
  // `Coat__c` says which records name fields. `Tint` names a field for an object that no code asks for.
  const RULES = {
    Tint: { Of__c: 'Spot__c', Aim__c: 'Crest__c', Coat__c: 'Floor' },
  };
  const DESCRIBED = 'Schema.getGlobalDescribe().get(object).getDescribe().fields.getMap().get(name).getDescribe();';
  const QUERIED = "Database.query('SELECT ' + name + ' FROM ' + object);";
  const OF_NAMES = [
    'String object; List<String> names = new List<String>();',
    'public Reel(String of) { object = of; for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :of]) names.add(rule.Aim__c); }',
  ];
  const OF_RECORDS = [
    'String object; List<Tint_Rule__mdt> rules;',
    'public Reel(String of) { object = of; rules = [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :of]; }',
  ];
  const EACH_RECORD =
    "for (Tint_Rule__mdt one : [SELECT Of__c FROM Tint_Rule__mdt WHERE Of__c != 'Spot__c']) new Reel(one.Of__c).run();";
  const EACH_ITEM = "for (String one : new List<String>{ 'Swatch__c', 'Tile__c' }) new Reel(one).run();";
  const EACH_CALL = "new Reel('Swatch__c').run(); new Reel('Tile__c').run();";

  it.each([
    ['a call for each record', EACH_RECORD],
    ['a call for each item of a list', EACH_ITEM],
    ['a call for each object', EACH_CALL],
  ])('goes with the fields of its records, by %s', (_, go) => {
    for (const does of [DESCRIBED, QUERIED]) {
      const ofNames = [...OF_NAMES, `public void run() { for (String name : names) ${does} }`];
      const ofRecords = [
        ...OF_RECORDS,
        `public void run() { for (Tint_Rule__mdt rule : rules) ${does.replace(/\bname\b/, 'rule.Aim__c')} }`,
      ];
      for (const reel of [ofNames, ofRecords])
        expect(namedBy([`void go() { ${go} }`], { Reel: ['public class Reel {', ...reel, '}'] }, RULES)).toEqual({
          run: BOTH,
        });
    }
  });
});

describe('a method that several members run on objects of their own', () => {
  const REEL = [
    'public virtual class Reel {',
    'String object;',
    'public Reel of(String name) { object = name; return this; }',
    'public virtual void show() { Schema.getGlobalDescribe().get(object).getDescribe(); }',
    "public void run() { Database.query('SELECT Id FROM ' + object); }",
    '}',
  ];
  const named = (...sorter: readonly string[]): Record<string, string[]> => namedBy(sorter, { Reel: REEL });
  const TILES = "void tiles() { new Reel().of('Tile__c').run(); }";

  it('names what the objects hold that it runs on', () => {
    const each = { show: ['swatch'], run: ['tile'] };
    expect(named("void one() { new Reel().of('Swatch__c').show(); }", TILES)).toEqual(each);
    expect(named("void one() { Reel own = new Reel(); own.of('Swatch__c'); own.show(); }", TILES)).toEqual(each);
    expect(named("Reel own = new Reel().of('Swatch__c');", 'void one() { own.show(); }', TILES)).toEqual(each);
    const make = "static Reel make() { return new Reel().of('Swatch__c'); }";
    expect(named(make, 'void one() { make().show(); }', TILES)).toEqual(each);
  });

  it('names what the objects hold that a method of the class runs on, which calls it', () => {
    const reel = [...REEL.slice(0, -1), 'public void go() { show(); }', '}'];
    const go = "void one() { new Reel().of('Swatch__c').go(); }";
    expect(namedBy([go, TILES], { Reel: reel })).toEqual({ show: ['swatch'], run: ['tile'] });
    // Nothing says on which objects a page or other code runs a public method that no code of the snapshot calls.
    const direct = "void one() { new Reel().of('Swatch__c').show(); }";
    expect(namedBy([direct, TILES], { Reel: reel })).toEqual({ show: ['swatch', 'tile'], run: ['tile'] });
  });

  it('names what any object holds where the code runs it on one that is not known', () => {
    const any = { show: ['swatch', 'tile'], run: ['tile'] };
    const use = 'static void use(Reel other) { other.show(); }';
    expect(named("void one() { use(new Reel().of('Swatch__c')); }", use, TILES)).toEqual(any);
    const either =
      "void one(Boolean flag) { Reel own = new Reel(); if (flag) own = new Reel().of('Swatch__c'); own.show(); }";
    expect(named(either, TILES)).toEqual(any);
    const copy = "void one() { Reel own = new Reel().of('Swatch__c'); ((Reel) own.clone()).show(); }";
    expect(named(copy, TILES)).toEqual(any);
    const loop = "void one() { for (Reel own : new List<Reel>{ new Reel().of('Swatch__c') }) own.show(); }";
    expect(named(loop, TILES)).toEqual(any);
  });

  it('names nothing that an object of another class holds, where only a class that extends its class runs it', () => {
    const watch = [
      'public abstract class Watch {',
      'protected SObject held;',
      'public Object start(SObject record) { held = record; return give(); }',
      'protected abstract Object give();',
      "protected Object read() { return held.get('Red__c'); }",
      '}',
    ];
    const reds = ['public class Reds extends Watch {', 'protected override Object give() { return read(); }', '}'];
    const none = ['public class Filler extends Watch {', 'protected override Object give() { return null; }', '}'];
    const go = 'void go() { new Reds().start(new Swatch__c()); new Filler().start(new Tile__c()); }';
    expect(namedBy([go], { Watch: watch, Reds: reds, Filler: none })).toEqual({ read: ['swatch.red'] });
  });
});

describe('the objects that many records name', () => {
  it('are each followed, however many there are', () => {
    const records = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [
        `Mild_${String(index)}`,
        { Of__c: `Tint_${String(index)}__c`, Aim__c: null },
      ]),
    );
    const go =
      "void go() { for (Tint_Rule__mdt rule : [SELECT Of__c FROM Tint_Rule__mdt]) delete Database.query('SELECT Id FROM ' + rule.Of__c); }";
    const { go: named = [] } = namedByText(reader, [go], 'dml', records);
    expect(named.filter((one) => one.startsWith('delete '))).toHaveLength(42);
    expect(named.filter((one) => one.startsWith('!'))).toEqual([]);
  });
});

describe('a list that a loop reads by a number', () => {
  it('gives each of its items, whichever way the loop counts', () => {
    const names = "List<String> names = new List<String>{ 'Red__c', 'Blue__c' };";
    const parts = "String[] names = new String[]{ 'Red', 'Blue' };";
    expect(
      namedBy([
        `void up(Swatch__c s) { ${parts} for (Integer i = 0; i < names.size(); i++) s.put(names[i] + '__c', 'a'); }`,
        `void down(Swatch__c s) { ${names} for (Integer i = names.size() - 1; i >= 0; i--) s.put(names.get(i), 'a'); }`,
        `void turns(Swatch__c s) { ${names} Integer i = 0; while (i < names.size()) { s.put(names[i], 'a'); i++; } }`,
        `void handed(Swatch__c s, Integer i) { ${names} s.put(names[i], 'a'); }`,
      ]),
    ).toEqual({
      up: ['swatch.blue', 'swatch.red'],
      down: ['swatch.blue', 'swatch.red'],
      turns: ['swatch.blue', 'swatch.red'],
      handed: ['swatch.blue', 'swatch.red'],
    });
  });

  it('gives of two lists the items of one place', () => {
    const both =
      "List<String> objects = new List<String>{ 'Swatch__c', 'Tile__c' }; List<String> names = new List<String>{ 'Red__c', 'Brim__c' };";
    const go = `void go() { ${both} for (Integer i = 0; i < objects.size(); i++) Database.query('SELECT ' + names[i] + ' FROM ' + objects[i]); }`;
    expect(namedBy([go])).toEqual({ go: BOTH });
  });
});

describe('a text that a class keeps and hands to a method', () => {
  it('stays what it is, whatever the method does with it', () => {
    const uses = [
      "static String object = 'Swatch__c';",
      'static String path(String name) { name = name.toLowerCase(); return name; }',
      "void run() { path(object); Database.query('SELECT Id FROM ' + object); }",
    ];
    expect(namedBy(uses)).toEqual({ run: ['swatch'] });
    expect(namedBy(["private String object = 'Tile__c';", ...uses.slice(1)])).toEqual({ run: ['tile'] });
  });
});

describe('a text of which a call gives null', () => {
  it('takes the way where the condition does not hold, with ?. before the method', () => {
    const go = "void go() { use(null, 'Swatch__c'); use('Tile__c.Brim__c', 'Tile__c'); }";
    const use = (object: string): Record<string, string[]> =>
      namedBy([`void use(String path, String name) { ${object} Database.query('SELECT Id FROM ' + object); }`, go]);
    const each = { go: ['swatch', 'tile'] };
    expect(use("String object = path?.indexOf('.') > 0 ? path.substringBefore('.') : name;")).toEqual(each);
    expect(use("String object = path?.split('\\\\.').size() > 1 ? path.substringBefore('.') : name;")).toEqual(each);
    expect(
      use("List<String> parts = path?.split('\\\\.'); String object = parts?.size() > 1 ? parts[0] : name;"),
    ).toEqual(each);
  });

  it('is asked as the org writes a name, whose letters the code can write in another case', () => {
    const use =
      "void use(String name) { if (name.startsWith('Red')) Database.query('SELECT ' + name + ' FROM Swatch__c'); }";
    const go = 'void go() { use(Swatch__c.red__c.getDescribe().getName()); }';
    expect(namedBy([use, go])).toEqual({ use: ['swatch'], go: ['swatch.red'] });
  });
});
