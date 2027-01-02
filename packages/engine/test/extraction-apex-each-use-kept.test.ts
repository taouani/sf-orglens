/**
 * An object that a class keeps for all its uses, in a static map under a key or as its only one (decision record 0263):
 * the object of a key holds what the uses of that key give it, and a field that another use gives is not one that the
 * object of this use lacks.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** Each object has fields of its own, and one that the other has too. */
const OBJECTS = { Swatch__c: ['Red__c', 'Blue__c', 'Hue__c'], Tile__c: ['Brim__c', 'Crest__c', 'Hue__c'] };
const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const EACH = { go: SWATCH, other: TILE };

const spool = (...members: readonly string[]): string[] => [
  'public class Spool {',
  'static Map<String, Spool> kept = new Map<String, Spool>();',
  'String chosen; List<String> fields = new List<String>();',
  'public Spool(String name) { chosen = name; }',
  'public Spool add(String name) { fields.add(name); return this; }',
  "public void run() { Database.query('SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen); }",
  ...members,
  '}',
];

/** What each method names, without those that name nothing. */
const namedBy = (sorter: readonly string[], of: readonly string[]): Record<string, string[]> =>
  Object.fromEntries(
    Object.entries(namedByText(reader, sorter, 'dml', {}, { Spool: of }, OBJECTS)).flatMap(([name, all]) => {
      const names = all.filter((one) => one !== '');
      return names.length === 0 ? [] : [[name, names]];
    }),
  );

const ASKS =
  'public static Spool of(String name) { Spool own = kept.get(name); if (own == null) { own = new Spool(name); kept.put(name, own); } return own; }';
const USES = [
  "static void go() { Spool.of('Swatch__c').add('Red__c').run(); }",
  "static void other() { Spool.of('Tile__c').add('Brim__c').run(); }",
];

describe('an object that a static map keeps under a key', () => {
  it.each([
    ['asks for it first', ASKS],
    [
      'puts one where the map lacks it',
      'public static Spool of(String name) { if (!kept.containsKey(name)) { kept.put(name, new Spool(name)); } return kept.get(name); }',
    ],
    [
      'gives it back at once',
      'public static Spool of(String name) { if (kept.containsKey(name)) return kept.get(name); Spool own = new Spool(name); kept.put(name, own); return own; }',
    ],
  ])('holds what the uses of the key give a list of it, where the method %s', (_, of) => {
    expect(namedBy(USES, spool(of))).toEqual(EACH);
  });

  it('holds what the method gives the objects of all keys, and what it chooses by the key', () => {
    const of =
      "public static Spool of(String name) { if (!kept.containsKey(name)) { Spool own = new Spool(name); own.add('Hue__c'); own.add(name == 'Tile__c' ? 'Crest__c' : 'Blue__c'); kept.put(name, own); } return kept.get(name); }";
    const expected = {
      go: ['swatch', 'swatch.blue', 'swatch.hue', 'swatch.red'],
      other: ['tile', 'tile.brim', 'tile.crest', 'tile.hue'],
    };
    expect(namedBy(USES, spool(of))).toEqual(expected);
  });

  it.each([
    ['keeps', 'if (!kept.containsKey(name)) { kept.put(name, new Spool(name, one)); } return kept.get(name);'],
    ['gives back', 'return new Spool(name, one);'],
  ])('adds to its list what the constructor gives a variable of it, where a method %s it', (_, body) => {
    // The list is that of the use, and the variable that of each object that the one `new` makes (decision record 0264).
    const of = `public static Spool of(String name) { ${body.replace('one', "'Hue__c'")} }`;
    const own = spool(of, 'String rim;', 'public Spool(String name, String one) { chosen = name; rim = one; }');
    const adds = own.map((line) => line.replace('void run() {', 'void run() { fields.add(rim);'));
    expect(namedBy(USES, adds)).toEqual({
      go: ['swatch', 'swatch.hue', 'swatch.red'],
      other: ['tile', 'tile.brim', 'tile.hue'],
    });
  });

  it('holds what another use of the key gives it', () => {
    const fills =
      "static void fills() { Spool.of('Swatch__c').add('Red__c').add('Hue__c'); Spool.of('Tile__c').add('Brim__c'); }";
    const sorter = [
      fills,
      "static void go() { Spool.of('Swatch__c').run(); }",
      "static void other() { Spool.of('Tile__c').run(); }",
    ];
    expect(namedBy(sorter, spool(ASKS))).toEqual({ go: ['swatch', 'swatch.hue', 'swatch.red'], other: TILE });
  });

  it('is the one of its key, where a second method names that', () => {
    const sorter = ["static void go() { Spool.swatches().add('Red__c').run(); }", USES[1] ?? ''];
    expect(namedBy(sorter, spool(ASKS, "public static Spool swatches() { return of('Swatch__c'); }"))).toEqual(EACH);
  });

  it('is one of two, where the code asks for it in two ways', () => {
    const both = { go: [...SWATCH, ...TILE] };
    const given =
      "if (wide) { own = Spool.of('Swatch__c').add('Red__c'); } else { own = Spool.of('Tile__c').add('Brim__c'); }";
    expect(namedBy([`static void go(Boolean wide) { Spool own; ${given} own.run(); }`], spool(ASKS))).toEqual(both);
    const pick =
      "static Spool pick(Boolean wide) { if (wide) return Spool.of('Swatch__c').add('Red__c'); return Spool.of('Tile__c').add('Brim__c'); }";
    expect(namedBy([pick, 'static void go(Boolean wide) { pick(wide).run(); }'], spool(ASKS))).toEqual(both);
  });

  it('is read by its class where a method is handed it, with what the method that keeps it gives', () => {
    const of =
      "public static Spool of(String name) { if (!kept.containsKey(name)) { Spool own = new Spool(name); own.add('Hue__c'); kept.put(name, own); } return kept.get(name); }";
    const sorter = [
      "static void go() { runs(Spool.of('Swatch__c').add('Red__c')); }",
      "static void other() { runs(Spool.of('Tile__c').add('Brim__c')); }",
      'static void runs(Spool own) { own.run(); }',
    ];
    expect(namedBy(sorter, spool(of))).toEqual({
      run: ['swatch', 'swatch.hue', 'swatch.red', 'tile', 'tile.brim', 'tile.hue'],
    });
  });

  it('can be that of a key that the code does not know, and then lacks no field that it is given there', () => {
    const go = "static void go(String some) { Spool.of(some).add('Red__c').run(); }";
    expect(namedBy([go, USES[1] ?? ''], spool(ASKS))).toEqual({ go: ['! red, brim'], other: TILE });
    const hands = [
      "static void go() { hands('Swatch__c'); }",
      "static void hands(String some) { Spool.of(some).add('Red__c').run(); }",
      USES[1] ?? '',
    ];
    expect(namedBy(hands, spool(ASKS))).toEqual(EACH);
  });
});

describe('an object that code asks the map for itself', () => {
  const ROWS = 'SObject one; public Spool(SObject some) { one = some; } public void save() { insert one; }';
  const fills = (method: string, body: string): string => `public static void ${method} { ${body} }`;

  it('holds what the calls of a method give it that only puts objects into the map', () => {
    const load = fills(
      'load(List<String> names)',
      "for (String name : names) kept.put(name, new Spool(name).add('Hue__c'));",
    );
    const sorter = [
      "static void on() { Spool.load(new List<String>{ 'Swatch__c' }); }",
      "static void go() { Spool.kept.get('Swatch__c').run(); }",
    ];
    expect(namedBy(sorter, spool(load))).toEqual({ go: ['swatch', 'swatch.hue'] });
    const puts = fills('puts(String key, SObject some)', 'kept.put(key, new Spool(some));');
    const saves = [
      "static void on() { Spool.puts('warm', new Swatch__c()); }",
      "static void go() { Spool.kept.get('warm').save(); }",
    ];
    expect(namedBy(saves, spool(ROWS, puts))['go']).toEqual(['insert swatch']);
  });

  it.each([
    ['two keys of one map', 'kept.put(name, own); kept.put(second, own);', 'kept'],
    ['a key of each of two maps', 'kept.put(name, own); spare.put(second, own);', 'spare'],
  ])('is one under %s', (_, puts, map) => {
    const spare = 'static Map<String, Spool> spare = new Map<String, Spool>();';
    const load = fills('load(String name, String second)', `Spool own = new Spool(name); ${puts}`);
    const ways = [
      ['kept', 'Swatch__c', map, 'warm'],
      [map, 'warm', 'kept', 'Swatch__c'],
    ] as const;
    for (const [first, key, other, second] of ways) {
      const sorter = [
        `static void on() { Spool.load('Swatch__c', 'warm'); Spool.${first}.get('${key}').add('Red__c'); }`,
        `static void go() { Spool.${other}.get('${second}').run(); }`,
      ];
      expect(namedBy(sorter, spool(spare, load))).toEqual({ go: SWATCH });
    }
  });
});

describe('a field that the object of a key lacks', () => {
  it('is one that it lacks where another use of its key gives it', () => {
    const sorter = [
      "static void on() { Spool.of('Swatch__c').add('Brim__c'); }",
      "static void go() { Spool.of('Swatch__c').run(); }",
    ];
    expect(namedBy(sorter, spool(ASKS))).toEqual({ go: ['none.brim', 'swatch'] });
  });

  it('is one that it lacks where the method that keeps the objects gives it each of them', () => {
    const of = ASKS.replace('new Spool(name)', "new Spool(name).add('Brim__c')");
    const sorter = [
      "static void go() { Spool.of('Swatch__c').run(); }",
      "static void other() { Spool.of('Tile__c').run(); }",
    ];
    expect(namedBy(sorter, spool(of))).toEqual({ go: ['none.brim', 'swatch'], other: TILE });
  });
});

describe('the one object that code keeps for all its uses', () => {
  const on = 'public Spool on(String name) { chosen = name; return this; }';
  const uses = (spools: string, field: string): string[] => [
    `void go() { ${spools}.on('Swatch__c').add('${field}').run(); }`,
    `void other() { ${spools}.on('Tile__c').add('Brim__c').run(); }`,
  ];
  const get =
    'static Spool only; public static Spool get() { if (only == null) { only = new Spool(null); } return only; }';

  it.each([
    ['a method makes the first time', 'Spool.get()', '', get],
    ['a static variable is declared with', 'Spool.only', '', 'public static Spool only = new Spool(null);'],
    ['the class that uses it is declared with', 'own', 'Spool own = new Spool(null);', ''],
  ])('lacks no field that another use gives it, where it is one that %s', (_, spools, held, member) => {
    expect(namedBy([held, ...uses(spools, 'Red__c')], spool(on, member))).toEqual(EACH);
  });

  it('lacks a field that the use itself gives it', () => {
    const expected = { go: ['none.crest', 'swatch'], other: [...TILE, 'tile.crest'] };
    expect(namedBy(uses('Spool.get()', 'Crest__c'), spool(on, get))).toEqual(expected);
  });
});
