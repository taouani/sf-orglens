/**
 * Who makes the object of a class that runs its query itself, and what gives it its parts (decision record 0263): a
 * method that makes one for each of its calls, a constructor that runs the query, a test, and a method that is handed
 * records or an object.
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
/** Each object has fields of its own. */
const APART = { Swatch__c: ['Red__c', 'Blue__c'], Tile__c: ['Brim__c', 'Crest__c'] };
const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const EACH = { go: SWATCH, other: TILE };

const classOf = (name: string, ...members: readonly string[]): string[] => [`public class ${name} {`, ...members, '}'];

const namedBy = (
  sorter: readonly string[],
  classes: Readonly<Record<string, readonly string[]>>,
  objects: Readonly<Record<string, readonly string[]>> = ALIKE,
): Record<string, string[]> => namedByText(reader, sorter, 'dml', {}, classes, objects);

const PARTS = [
  'String chosen; List<String> fields = new List<String>(); String rim;',
  'public Spool(String name) { chosen = name; }',
  'public Spool add(String name) { fields.add(name); return this; }',
  'public Spool addAll(List<String> some) { fields.addAll(some); return this; }',
  "String text() { return 'SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen; }",
  'public void run() { Database.query(text()); }',
];
const spoolWith = (...members: readonly string[]): string[] => classOf('Spool', ...PARTS, ...members);

describe('an object that a method makes for each of its calls', () => {
  const OF = 'public static Spool of(String name) { return new Spool(name); }';
  const uses = (make: (name: string) => string): string[] => [
    `static void go() { ${make('Swatch__c')}.add('Red__c').run(); }`,
    `static void other() { ${make('Tile__c')}.add('Brim__c').run(); }`,
  ];

  it.each([
    ['gives back a `new`', OF],
    [
      'keeps it in a variable first',
      'public static Spool of(String name) { Spool own = new Spool(name); return own; }',
    ],
    [
      'gives back nothing for no name',
      'public static Spool of(String name) { if (name == null) return null; return new Spool(name); }',
    ],
    [
      'asks another one for it',
      'public static Spool of(String name) { return make(name); } static Spool make(String name) { return new Spool(name); }',
    ],
  ])('is another one for each call, where the method %s', (_, of) => {
    expect(
      namedBy(
        uses((name) => `Spool.of('${name}')`),
        { Spool: spoolWith(of) },
      ),
    ).toEqual(EACH);
  });

  it('is another one for each call of one member', () => {
    const go = `static void go() { Spool.of('Swatch__c').add('Red__c').run(); Spool.of('Tile__c').add('Brim__c').run(); }`;
    expect(namedBy([go], { Spool: spoolWith(OF) })).toEqual({ go: [...SWATCH, ...TILE] });
  });

  it('holds what the method gives each of them, beside what the use gives its own', () => {
    const of = "public static Spool of(String name) { Spool own = new Spool(name); own.add('Crest__c'); return own; }";
    expect(
      namedBy(
        uses((name) => `Spool.of('${name}')`),
        { Spool: spoolWith(of) },
      ),
    ).toEqual({
      go: ['swatch', 'swatch.crest', 'swatch.red'],
      other: [...TILE, 'tile.crest'],
    });
  });

  it('is another one for each call, where the method is one of another object, whose parts it gives', () => {
    const hue = classOf(
      'Hue',
      'String chosen; List<String> names = new List<String>();',
      'public Hue(String name, String field) { chosen = name; names.add(field); }',
      'public Spool make() { return new Spool(chosen).addAll(names); }',
    );
    const sorter = [
      "static void go() { new Hue('Swatch__c', 'Red__c').make().run(); }",
      "static void other() { Hue own = new Hue('Tile__c', 'Brim__c'); Spool made = own.make(); made.run(); }",
    ];
    expect(namedBy(sorter, { Spool: spoolWith(), Hue: hue })).toEqual(EACH);
    const ofOwn = [
      'Spool make(String name) { return new Spool(name); }',
      "void go() { make('Swatch__c').add('Red__c').run(); }",
      "void other() { make('Tile__c').add('Brim__c').run(); }",
    ];
    expect(namedBy(ofOwn, { Spool: spoolWith() })).toEqual(EACH);
  });

  it('is one that others can give something, where the method keeps it: then each use names what any gives', () => {
    const of =
      'static List<Spool> kept = new List<Spool>(); public static Spool of(String name) { Spool own = new Spool(name); kept.add(own); return own; }';
    const both = ['swatch', 'swatch.brim', 'swatch.red'];
    const named = namedBy(
      uses((name) => `Spool.of('${name}')`),
      { Spool: spoolWith(of) },
    );
    expect(named['go']).toEqual(both);
  });
});

describe('an object whose constructor runs the query', () => {
  const hue = (...members: readonly string[]): string[] =>
    classOf(
      'Hue',
      'String chosen; String rim;',
      ...members,
      "void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
    );
  const uses = [
    "static void go() { new Hue('Swatch__c', 'Red__c'); }",
    "static void other() { new Hue('Tile__c', 'Brim__c'); }",
  ];

  it('is read at each `new`, also where the constructor asks another method to', () => {
    const direct = hue('public Hue(String name, String field) { chosen = name; rim = field; run(); }');
    expect(namedBy(uses, { Hue: direct })).toEqual(EACH);
    const deep = hue(
      'public Hue(String name, String field) { chosen = name; rim = field; begin(); }',
      'void begin() { run(); }',
    );
    expect(namedBy(uses, { Hue: deep })).toEqual(EACH);
  });

  it('says at the `new` that the object is not known', () => {
    const direct = hue('public Hue(String name, String field) { chosen = name; rim = field; run(); }');
    const go = "static void go() { new Hue(UserInfo.getName(), 'Red__c'); }";
    expect(namedBy([go], { Hue: direct })).toEqual({ go: ['! red'] });
  });
});

describe('an object of a class that is a test itself', () => {
  it('is read at the tests that use it', () => {
    const spool = spoolWith();
    spool[0] = `@IsTest ${spool[0] ?? ''}`;
    const reel = [
      '@IsTest private class Reel {',
      "@IsTest static void go() { new Spool('Swatch__c').add('Red__c').run(); }",
      "@IsTest static void other() { new Spool('Tile__c').add('Brim__c').run(); }",
      '}',
    ];
    expect(namedBy([], { Spool: spool, Reel: reel })).toEqual(EACH);
  });
});

describe('records that uses hand an object, which writes them later', () => {
  const held = 'List<SObject> heads = new List<SObject>();';
  const add = 'public void add(SObject one) { heads.add(one); }';
  const hue = (list: string, ...members: readonly string[]): string[] => classOf('Hue', list, ...members);
  const use = (method: string, name: string): string =>
    `static void ${method}() { Hue own = new Hue(); own.add(new ${name}()); own.run(); }`;
  const INSERTS = { go: ['insert swatch'], other: ['insert tile'] };

  it.each([
    ['as a list', hue(held, add, 'public void run() { insert heads; }')],
    ['one after another', hue(held, add, 'public void run() { for (SObject one : heads) insert one; }')],
    [
      'by the name of their object',
      hue(
        'Map<String, List<SObject>> heads = new Map<String, List<SObject>>();',
        'public void add(SObject one) { String name = String.valueOf(one.getSObjectType()); if (!heads.containsKey(name)) heads.put(name, new List<SObject>()); heads.get(name).add(one); }',
        'public void run() { for (List<SObject> some : heads.values()) insert some; }',
      ),
    ],
  ])('are written at the use that handed them, %s', (_, made) => {
    expect(namedBy([use('go', 'Swatch__c'), use('other', 'Tile__c')], { Hue: made })).toEqual(INSERTS);
  });

  it('are not known at a use that fills the list in a way that is not followed', () => {
    const open = hue('public List<SObject> heads = new List<SObject>();', 'public void run() { insert heads; }');
    const go = 'static void go() { Hue own = new Hue(); own.heads[0] = new Swatch__c(); own.run(); }';
    expect(namedBy([go], { Hue: open })).toEqual({ go: ['! ?'] });
    // So they are where a class that extends it fills the list.
    const base = [
      'public virtual class Hue {',
      'protected List<SObject> heads = new List<SObject>();',
      'public void run() { insert heads; }',
      '}',
    ];
    const tone = ['public class Tone extends Hue {', 'public void begin() { heads.add(new Swatch__c()); }', '}'];
    const begins = 'static void go() { Tone own = new Tone(); own.begin(); own.run(); }';
    expect(namedBy([begins], { Hue: base, Tone: tone })).toEqual({ go: ['! ?'] });
  });
});

describe('a field that the object of a use lacks', () => {
  const of = (object: string, field: string): string =>
    `static void go(Boolean wide) { new Spool(${object}).add(${field}).run(); }`;

  it('is named as one, where the use names one object', () => {
    const go = of("'Swatch__c'", "wide ? 'Red__c' : 'Brim__c'");
    expect(namedBy([go], { Spool: spoolWith() }, APART)).toEqual({ go: ['none.brim', ...SWATCH] });
  });

  it('is of the one of two objects that has it', () => {
    const go = of("wide ? 'Swatch__c' : 'Tile__c'", "'Red__c'");
    expect(namedBy([go], { Spool: spoolWith() }, APART)).toEqual({ go: [...SWATCH, 'tile'] });
  });
});

describe('a part of the text that stands there only for some uses', () => {
  const hue = classOf(
    'Hue',
    'String chosen; String rim; String crest; Integer stop;',
    'public Hue of(String name) { chosen = name; return this; }',
    'public Hue pick(String text) { rim = text; return this; }',
    'public Hue begin(String text) { crest = text; return this; }',
    "public void run() { String query = 'SELECT Id FROM ' + chosen; if (rim != null) { query += ' WHERE ' + rim; } if (crest != null) { query += ' ORDER BY ' + crest; } if (stop != null) { query += ' LIMIT ' + stop; } Database.query(query); }",
  );
  const OTHER = "static void other() { new Hue().of('Tile__c').begin('Brim__c').run(); }";

  it('is left out whole, with the word it begins with', () => {
    const go = "static void go() { new Hue().of('Swatch__c').pick('Red__c = null').run(); }";
    expect(namedBy([go, OTHER], { Hue: hue })).toEqual(EACH);
  });

  it('is left out whole too where the use has its own part from its caller', () => {
    // No word of the query, such as `LIMIT`, is read as the name of a field.
    const go = [
      "static void go() { make('Red__c = null'); }",
      "static void make(String text) { new Hue().of('Swatch__c').pick(text).run(); }",
    ];
    expect(namedBy([...go, OTHER], { Hue: hue })).toEqual({ go: ['swatch.red'], make: ['swatch'], other: TILE });
  });
});

describe('a field that the class chooses by what its object holds', () => {
  const RUN = "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }";
  const uses = (run: string): string[] => [
    `static void go() { new Hue('Swatch__c')${run}.run(); }`,
    `static void other() { new Hue('Tile__c')${run}.run(); }`,
  ];

  it.each([
    [
      'in its constructor',
      '',
      "public Hue(String name) { chosen = name; rim = name.startsWith('S') ? 'Red__c' : 'Brim__c'; }",
    ],
    [
      'in a method',
      '.pick()',
      "public Hue(String name) { chosen = name; } public Hue pick() { Boolean wide = chosen.startsWith('S'); rim = wide ? 'Red__c' : 'Brim__c'; return this; }",
    ],
  ])('is of the object that has it, %s', (_, run, members) => {
    // `startsWith` is not read, so that both ways stand. The object of a use lacks one of them, and nobody wrote that.
    expect(namedBy(uses(run), { Hue: classOf('Hue', 'String chosen; String rim;', members, RUN) }, APART)).toEqual(
      EACH,
    );
  });
});

describe('a record of custom metadata whose name a use knows in part', () => {
  const hue = classOf(
    'Hue',
    'String chosen; String rim;',
    'public Hue of(String name) { Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance(name); chosen = rule.Of__c; rim = rule.Aim__c; return this; }',
    "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
  );
  const records = {
    Mild_1: { Of__c: 'Swatch__c', Aim__c: 'Red__c' },
    Mild_2: { Of__c: 'Swatch__c', Aim__c: 'Blue__c' },
  };
  const named = (go: string): string[] | undefined =>
    namedByText(reader, [go], 'dml', records, { Hue: hue }, APART)['go']?.filter((one) => one !== '');

  it('is one of those whose names begin so', () => {
    const go = "static void go(String some) { new Hue().of('Mild_' + some).run(); }";
    expect(named(go)).toEqual(['swatch', 'swatch.blue', 'swatch.red']);
  });

  it('is one of those that the code gives a variable', () => {
    const go =
      "static void go(Boolean wide) { String name = 'Mild_1'; if (wide) { name = 'Edge'; } new Hue().of(name).run(); }";
    expect(named(go)).toEqual(EACH.go.concat(EACH.other));
  });
});

describe('an object that its class hands on through a method that gives it back', () => {
  it('is not one that the use keeps to itself', () => {
    const spool = spoolWith('Spool oneself() { return this; }', 'public void handsOn() { Reel.kept.add(oneself()); }');
    const reel = classOf(
      'Reel',
      'static List<Spool> kept = new List<Spool>();',
      'public static void runs() { for (Spool one : kept) one.run(); }',
    );
    const go = "static void go() { new Spool('Swatch__c').add('Red__c').handsOn(); Reel.runs(); }";
    expect(namedBy([go], { Spool: spool, Reel: reel })['run']).toEqual(expect.arrayContaining(SWATCH));
  });
});

describe('objects that many static maps keep', () => {
  it('are found without reading each map again for each of the others', () => {
    // Each map is filled by a member that asks every other one.
    const count = 12;
    const all = Array.from({ length: count }, (_, index) => index);
    const spool = spoolWith(
      ...all.map((index) => `static Map<String, Spool> kept${String(index)} = new Map<String, Spool>();`),
      ...all.map((index) => {
        const others = all
          .filter((one) => one !== index)
          .map((one) => `Spool spool${String(one)} = kept${String(one)}.get(name);`)
          .join(' ');
        return `public static Spool get${String(index)}(String name) { ${others} if (!kept${String(index)}.containsKey(name)) { kept${String(index)}.put(name, new Spool(name)); } return kept${String(index)}.get(name); }`;
      }),
    );
    const go = "static void go() { Spool.get0('Swatch__c').add('Red__c').run(); }";
    expect(namedBy([go], { Spool: spool })['go']).toEqual(expect.arrayContaining(['swatch']));
  });
});
