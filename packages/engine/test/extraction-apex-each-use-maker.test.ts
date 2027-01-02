/**
 * A method that makes an object, uses it and gives it back, and what the code gives such an object: a text that it knows
 * in part, one that its caller gives, and a text of `null` (decision record 0263). Beside it the records of a batch job,
 * which its constructor chooses with its query.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** Both objects have each of the fields: nothing but the use says which goes with which. */
const FIELDS = ['Red__c', 'Blue__c', 'Brim__c', 'Crest__c'];
const ALIKE = { Swatch__c: FIELDS, Tile__c: FIELDS };
const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const EACH = { go: SWATCH, other: TILE };

const classOf = (name: string, ...members: readonly string[]): string[] => [`public class ${name} {`, ...members, '}'];

type Records = Readonly<Record<string, Readonly<Record<string, string | null>>>>;

/** What each method names, without those that name nothing and what DML writes of records of no known object. */
const namedBy = (
  sorter: readonly string[],
  classes: Readonly<Record<string, readonly string[]>> = {},
  records: Records = {},
  objects: Readonly<Record<string, readonly string[]>> = ALIKE,
): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(namedByText(reader, sorter, 'dml', records, classes, objects)).flatMap(([name, all]) => {
      const names = all.filter((one) => one !== '');
      return names.length === 0 ? [] : [[name, names]];
    }),
  );

describe('a method that makes an object and uses it before it gives it back', () => {
  const PARTS = [
    'String chosen; List<String> fields = new List<String>(); String rim;',
    'public Spool(String name) { chosen = name; }',
    'public Spool add(String name) { fields.add(name); return this; }',
    "public Spool run() { Database.query('SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen); return this; }",
  ];
  const USES = [
    "static void go() { Spool.of('Swatch__c', new List<String>{ 'Red__c' }); }",
    "static void other() { Spool.of('Tile__c', new List<String>{ 'Brim__c' }); }",
  ];

  it.each([
    ['runs the query itself', 'Spool own = new Spool(name); for (String one : some) own.add(one); return own.run();'],
    [
      'runs it in a statement of its own',
      'Spool own = new Spool(name); for (String one : some) { own.add(one); } own.run(); return own;',
    ],
    [
      'gives back nothing',
      'Spool own = new Spool(name); for (String one : some) own.add(one); own.run(); return null;',
    ],
  ])('is read at each of its calls, where it %s', (_, body) => {
    const of = `public static Spool of(String name, List<String> some) { ${body} }`;
    expect(namedBy(USES, { Spool: classOf('Spool', ...PARTS, of) })).toEqual(EACH);
  });

  it('is read with what each of its calls gives, and with what the use gives the object then', () => {
    const of =
      'public static Spool of(String name, String one) { Spool own = new Spool(name).add(one); own.run(); return own; }';
    const sorter = [
      "static void go() { Spool.of('Swatch__c', 'Red__c').add('Blue__c').run(); }",
      "static void other() { Spool.of('Tile__c', 'Brim__c'); Spool.of('Tile__c', 'Crest__c'); }",
    ];
    expect(namedBy(sorter, { Spool: classOf('Spool', ...PARTS, of) })).toEqual({
      go: ['swatch', 'swatch.blue', 'swatch.red'],
      other: ['tile', 'tile.brim', 'tile.crest'],
    });
  });

  it('is read at each of its calls where a class could override it and none of the snapshot does', () => {
    const reel = [
      'public virtual class Reel {',
      'public virtual Spool begin(String name) { return new Spool(name); }',
      '}',
    ];
    const sorter = [
      "static void go() { new Reel().begin('Swatch__c').add('Red__c').run(); }",
      "static void other() { new Reel().begin('Tile__c').add('Brim__c').run(); }",
    ];
    expect(namedBy(sorter, { Spool: classOf('Spool', ...PARTS), Reel: reel })).toEqual(EACH);
  });

  it('writes the record that each of its calls gives the object, and sets fields on it', () => {
    const hue = classOf(
      'Hue',
      'SObject held;',
      'public Hue(SObject one) { held = one; }',
      'public Hue tone(String field) { held.put(field, null); return this; }',
      'public Hue keeps() { insert held; return this; }',
      'public static Hue of(SObject one, String field) { return new Hue(one).tone(field).keeps(); }',
    );
    const sorter = [
      "static void go() { Hue.of(new Swatch__c(), 'Red__c'); }",
      "static void other() { Hue.of(new Tile__c(), 'Brim__c'); }",
    ];
    expect(namedBy(sorter, { Hue: hue })).toEqual({
      go: ['insert swatch', 'swatch.red'],
      other: ['insert tile', 'tile.brim'],
    });
  });

  it('is read at each call where the constructor runs what it was given', () => {
    const hue = classOf(
      'Hue',
      'String chosen; String rim;',
      "public Hue(String name, String field) { chosen = name; rim = field; Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
      'public static Hue of(String name, String field) { return new Hue(name, field); }',
    );
    const sorter = [
      "static void go() { Hue.of('Swatch__c', 'Red__c'); }",
      "static void other() { Hue.of('Tile__c', 'Brim__c'); }",
    ];
    expect(namedBy(sorter, { Hue: hue })).toEqual(EACH);
  });

  it('is read at each `new` where the constructor gives the object its names itself and runs the query', () => {
    const hue = classOf(
      'Hue',
      'String chosen; String rim;',
      "public Hue() { chosen = 'Swatch__c'; rim = 'Red__c'; run(); }",
      "public Hue(String name) { chosen = name; rim = 'Brim__c'; run(); }",
      "void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
      'public static Hue of(String name) { return new Hue(name); }',
    );
    const sorter = ['static void go() { new Hue(); }', "static void other() { Hue.of('Tile__c'); }"];
    expect(namedBy(sorter, { Hue: hue })).toEqual(EACH);
  });

  it('says that the object lacks a field that the use writes, in the one way that gives it', () => {
    const hue = classOf(
      'Hue',
      'public String chosen; public String rim;',
      "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
    );
    const way = (name: string, field: string): string => `{ hue.chosen = '${name}'; hue.rim = '${field}'; }`;
    const go = `static void go(Boolean wide, Boolean high) { Hue hue = new Hue(); if (wide) ${way('Swatch__c', 'Red__c')} else if (high) ${way('Swatch__c', 'Stray__c')} else ${way('Tile__c', 'Brim__c')} hue.run(); }`;
    const objects = { Swatch__c: ['Red__c'], Tile__c: ['Brim__c'], Hem__c: ['Stray__c'] };
    expect(namedBy([go], { Hue: hue }, {}, objects)).toEqual({ go: ['none.stray', ...SWATCH, ...TILE] });
  });

  it('says that the object has fields that are not known, where the method is one of an object that it is handed', () => {
    const hue = classOf(
      'Hue',
      'String chosen; public Hue(String name) { chosen = name; } public Spool begin() { return new Spool(chosen); }',
    );
    const sorter = [
      "static void go() { tones(new Hue('Swatch__c'), 'Red__c'); }",
      "static void other() { tones(new Hue('Tile__c'), 'Brim__c'); }",
      'static void tones(Hue of, String field) { of.begin().add(field).run(); }',
    ];
    // Nothing says at `tones` which field goes with which object: no pair of the two is made up.
    expect(namedBy(sorter, { Spool: classOf('Spool', ...PARTS), Hue: hue })).toEqual({
      tones: ['swatch', 'swatch.?', 'tile', 'tile.?'],
    });
  });
});

describe('a text that a caller hands on to the object', () => {
  const spool = (also: string): string[] =>
    classOf(
      'Spool',
      'String chosen; String rim; String where1;',
      'public Spool(String name, String field) { chosen = name; rim = field; }',
      also,
      "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen + (where1 == null ? '' : ' WHERE ' + where1)); }",
    );
  const sorter = [
    "static void go() { tones('Blue__c = null'); }",
    "static void tones(String some) { new Spool('Swatch__c', 'Red__c').also(some).run(); }",
    "static void other() { new Spool('Tile__c', 'Brim__c').run(); }",
  ];

  it.each([
    ['is all that it holds', 'where1 = some;'],
    ['stands behind what it held', "where1 = where1 == null ? some : where1 + ' AND ' + some;"],
    [
      'stands behind what it held, by an `if`',
      "if (where1 == null) { where1 = some; } else { where1 = where1 + ' AND ' + some; }",
    ],
  ])('is the caller’s to say, where it %s', (_, body) => {
    const also = `public Spool also(String some) { ${body} return this; }`;
    expect(namedBy(sorter, { Spool: spool(also) })).toEqual({
      go: ['swatch.blue'],
      tones: SWATCH,
      other: TILE,
    });
  });

  it('stands behind what the member itself gave the object before', () => {
    const also =
      "public Spool also(String some) { where1 = where1 == null ? some : where1 + ' AND ' + some; return this; }";
    const both = [
      "static void go() { tones('Blue__c = null'); }",
      "static void tones(String some) { new Spool('Swatch__c', 'Red__c').also('Crest__c = null').also(some).run(); }",
    ];
    expect(namedBy(both, { Spool: spool(also) })).toEqual({
      go: ['swatch.blue'],
      tones: ['swatch', 'swatch.crest', 'swatch.red'],
    });
  });
});

describe('a list that a method with a parameter of the name of the variable adds to', () => {
  it('holds what the calls give', () => {
    const spool = classOf(
      'Spool',
      'String chosen; List<String> fields = new List<String>();',
      'public Spool(String name) { chosen = name; }',
      'public Spool addAll(List<String> fields) { this.fields.addAll(fields); return this; }',
      "public void run() { Database.query('SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen); }",
    );
    const sorter = [
      "static void go() { new Spool('Swatch__c').addAll(new List<String>{ 'Red__c' }).run(); }",
      "static void other() { new Spool('Tile__c').addAll(new List<String>{ 'Brim__c' }).run(); }",
    ];
    expect(namedBy(sorter, { Spool: spool })).toEqual(EACH);
  });
});

describe('the name of a record that the code gives the object', () => {
  const hue = classOf(
    'Hue',
    'String chosen; String rim;',
    'public Hue of(String name) { Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance(name); chosen = rule.Of__c; rim = rule.Aim__c; return this; }',
    "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
  );
  const records = {
    Mild_1: { Of__c: 'Swatch__c', Aim__c: 'Blue__c' },
    Mild_2: { Of__c: 'Swatch__c', Aim__c: 'Crest__c' },
  };
  const WARM_OR_EDGE = { go: [...SWATCH, ...TILE] };

  it('is one of two that a condition chooses, in a constant or in the variable itself', () => {
    const fixed = "static final String WARM = 'Warm'; static final String EDGE = 'Edge';";
    const go = (given: string): string =>
      `static void go(Boolean wide) { String name = wide ? ${given}; new Hue().of(name).run(); }`;
    expect(namedBy([fixed, go('WARM : EDGE')], { Hue: hue }, records)).toEqual(WARM_OR_EDGE);
    expect(namedBy([go("'Warm' : 'Edge'")], { Hue: hue }, records)).toEqual(WARM_OR_EDGE);
  });

  it('begins as the code writes it, where a method is handed it', () => {
    const sorter = [
      "static void go(String some) { begins('Mild_' + some); }",
      'static void begins(String name) { new Hue().of(name).run(); }',
    ];
    expect(namedBy(sorter, { Hue: hue }, records)).toEqual({
      begins: ['swatch', 'swatch.blue', 'swatch.crest'],
    });
  });

  it('begins as the code writes it, in a local variable, and names no record where none begins so', () => {
    const go = (begin: string): string[] => [
      `static void go(String some) { String name = '${begin}' + some; new Hue().of(name).run(); }`,
    ];
    expect(namedBy(go('Mild_'), { Hue: hue }, records)).toEqual({ go: ['swatch', 'swatch.blue', 'swatch.crest'] });
    expect(namedBy(go('Hem_'), { Hue: hue }, records)).toEqual({ go: ['! ?'] });
  });

  it('is each that the rounds of a loop give a local variable', () => {
    const go =
      "static void go() { String name = 'Warm'; for (Integer at = 0; at < 2; at++) { new Hue().of(name).run(); name = 'Edge'; } }";
    expect(namedBy([go], { Hue: hue }, records)).toEqual(WARM_OR_EDGE);
  });

  it('leaves out a part of a query that no name which begins so adds, also where many parts can stand in it', () => {
    const more = [1, 2, 3, 4, 5].map((index) => `Hem_${String(index)}__c`);
    const parts = more.map((field, index) => ` + (at == ${String(index)} ? ', ${field}' : '')`);
    const columns = `static String columns(String name, Integer at) { return 'SELECT Red__c' + (name == 'Edge' ? ', Crest__c' : '')${parts.join('')} + ' FROM Swatch__c'; }`;
    const named = (begin: string): string[] | undefined => {
      const go = `static void go(String some, Integer at) { Database.query(columns('${begin}' + some, at)); }`;
      return namedBy([columns, go], {}, {}, { Swatch__c: ['Red__c', 'Crest__c', ...more] })['go'];
    };
    const all = ['swatch', ...more.map((field) => `swatch.${field.slice(0, -3).toLowerCase()}`), 'swatch.red'];
    expect(named('Mild_')).toEqual(all);
    expect(named('Ed')).toEqual(['swatch', 'swatch.crest', ...all.slice(1)]);
  });

  it('is one of several whose objects differ: a field that the use writes is of those that have it', () => {
    const objects = { Swatch__c: ['Red__c'], Tile__c: ['Brim__c'] };
    const ofEach = { Mild_1: { Of__c: 'Swatch__c' }, Mild_2: { Of__c: 'Tile__c' } };
    const runs =
      "static void runs(String name, String field) { Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance(name); Database.query('SELECT ' + field + ' FROM ' + rule.Of__c); }";
    const go = "static void go(String some) { runs('Mild_' + some, 'Red__c'); }";
    expect(namedBy([runs, go], {}, ofEach, objects)).toEqual({ go: ['swatch.red'], runs: ['swatch', 'tile'] });
    const held = classOf(
      'Hue',
      'Tint_Rule__mdt rule; public Hue(String name) { rule = Tint_Rule__mdt.getInstance(name); }',
      "public void run(String field) { Database.query('SELECT ' + field + ' FROM ' + rule.Of__c); }",
    );
    const other = "static void go(String some) { new Hue('Mild_' + some).run('Red__c'); }";
    expect(namedBy([other], { Hue: held }, ofEach, objects)).toEqual({ go: ['swatch', 'swatch.red', 'tile'] });
  });

  describe('in a variable of the class', () => {
    const named = (...members: readonly string[]): Record<string, string[]> =>
      namedBy(["String name = 'Warm';", ...members, 'void go() { new Hue().of(name).run(); }'], { Hue: hue }, records);

    it('is each that the class gives the variable', () => {
      expect(named()).toEqual({ go: SWATCH });
      expect(named("public Sorter(Boolean wide) { if (wide) { name = 'Edge'; } }")).toEqual(WARM_OR_EDGE);
    });

    it('is none that a method gives which gives back nothing but `null`', () => {
      const other = 'public Sorter(Boolean wide) { if (wide) { name = spare(); } }';
      expect(named(other, 'String spare() { return null; }')).toEqual({ go: SWATCH });
      expect(named(other, "String spare() { return 'Edge'; }")).toEqual(WARM_OR_EDGE);
    });
  });
});

describe('a variable of the class that a method is handed', () => {
  const uses = (gives: string, more: string): string[] => [
    `String rim${gives}`,
    more,
    "void go() { Database.query('SELECT ' + chosen(rim) + ' FROM Swatch__c'); }",
  ];
  const BOTH = { go: ['swatch', 'swatch.blue', 'swatch.red'] };

  it.each([
    ['`? :`', "static String chosen(String one) { return one == null ? 'Red__c' : one; }"],
    ['`if`', "static String chosen(String one) { if (one != null) return one; return 'Red__c'; }"],
    [
      '`switch`',
      "static String chosen(String one) { switch on one { when null { return 'Red__c'; } when else { return one; } } }",
    ],
  ])('can be `null`, for which the method has a name, with %s', (_, chosen) => {
    expect(namedBy([...uses(';', "void on() { rim = 'Blue__c'; }"), chosen])).toEqual(BOTH);
    expect(namedBy([...uses(" = 'Blue__c';", 'void on() { rim = null; }'), chosen])).toEqual(BOTH);
  });

  it('is more than the texts that the class gives it, where the code adds to it', () => {
    const chosen = "static String chosen(String one) { return one == 'Warm' ? 'Red__c' : 'Blue__c'; }";
    expect(namedBy([...uses(" = 'Wa';", "void on() { rim += 'rm'; }"), chosen])).toEqual(BOTH);
    expect(namedBy([...uses(" = 'Wa';", "void on() { rim = 'Cold'; }"), chosen])).toEqual({
      go: ['swatch', 'swatch.blue'],
    });
  });
});

describe('a text with `null` in it', () => {
  it.each([
    ['the code writes', 'null'],
    ['a cast gives a type', '(String) null'],
  ])('holds the word where %s', (_, none) => {
    const go = `static void go() { Database.query('SELECT Red__c FROM Swatch__c WHERE Blue__c = ' + ${none} + ' AND Brim__c = 1'); }`;
    expect(namedBy([go])).toEqual({ go: ['swatch', 'swatch.blue', 'swatch.brim', 'swatch.red'] });
  });

  it('is not known where a method gives it that gives back nothing else, and its other names stay', () => {
    const go =
      "static String spare() { return null; } static void go() { Database.query('SELECT Red__c FROM Swatch__c WHERE ' + spare()); }";
    expect(namedBy([go])).toEqual({ go: ['swatch', 'swatch.?', 'swatch.red'] });
  });
});

describe('the records that the constructor of a batch job chooses', () => {
  const records = {
    Mild: { Of__c: 'Swatch__c', Aim__c: 'Crest__c' },
    Bare: { Of__c: 'Hem__c', Aim__c: 'Stray__c' },
  };
  /** `masks` says which records the job holds, and `execute` what it does with the records that it is given. */
  const job = (masks: string, execute: string, ...members: readonly string[]): string[] => [
    'public class Spool implements Database.Batchable<SObject> {',
    'List<Tint_Rule__mdt> held; String text;',
    `public Spool(String name) { held = ${masks}; switch on name { when 'Swatch__c' { text = 'SELECT Id FROM Swatch__c'; } when 'Tile__c' { text = 'SELECT Id FROM Tile__c'; } } }`,
    'public Database.QueryLocator start(Database.BatchableContext context) { return Database.getQueryLocator(text); }',
    `public void execute(Database.BatchableContext context, List<SObject> scope) { ${execute} }`,
    ...members,
    'public void finish(Database.BatchableContext context) { }',
    '}',
  ];
  const CHOSEN = '[SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :name]';
  const EVERY = '[SELECT Aim__c FROM Tint_Rule__mdt]';
  const clears = (record: string): string => `for (Tint_Rule__mdt one : held) ${record}.put(one.Aim__c, null);`;
  const IN_PLACE = `for (SObject record : scope) { ${clears('record')} }`;
  const HANDED = ['for (SObject record : scope) { clears(record); }', `void clears(SObject it) { ${clears('it')} }`];
  const START = { start: ['swatch', 'tile'] };

  it('name fields of the object that the query of that job reads, also in a method that is handed a record', () => {
    // `Bare` is of an object for which the job has no query, and none of its names is one of the others.
    const execute = ['swatch.crest', 'swatch.red', 'tile.brim'];
    expect(namedBy([], { Spool: job(CHOSEN, IN_PLACE) }, records)).toEqual({ ...START, execute });
    expect(namedBy([], { Spool: job(CHOSEN, ...(HANDED as [string, string])) }, records)).toEqual({
      ...START,
      execute,
    });
    const names = job(
      CHOSEN,
      'for (SObject record : scope) { clears(record); }',
      'void clears(SObject it) { for (String field : fields()) it.put(field, null); }',
      'List<String> fields() { List<String> all = new List<String>(); for (Tint_Rule__mdt one : held) all.add(one.Aim__c); return all; }',
    );
    expect(namedBy([], { Spool: names }, records)).toEqual({ ...START, execute });
  });

  it('are told apart by what the objects have, where nothing ties them to the query, and the rest is a warning', () => {
    const objects = { Swatch__c: ['Red__c', 'Crest__c'], Tile__c: ['Brim__c'] };
    const execute = ['! stray', 'swatch.crest', 'swatch.red', 'tile.brim'];
    expect(namedBy([], { Spool: job(EVERY, IN_PLACE) }, records, objects)).toEqual({ ...START, execute });
    expect(namedBy([], { Spool: job(EVERY, ...(HANDED as [string, string])) }, records, objects)).toEqual({
      ...START,
      execute,
    });
  });
});
