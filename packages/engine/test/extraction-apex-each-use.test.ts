/**
 * A class that puts a text together in its variables and uses it itself, as one that builds a query and runs it: the text
 * is read at each call on an object that the code makes at a known place, with what that object holds (decision record
 * 0263).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** Both objects have each of the fields: nothing but the use says which goes with which. */
const FIELDS = ['Red__c', 'Blue__c', 'Brim__c', 'Crest__c'];
const ALIKE = { Swatch__c: FIELDS, Tile__c: FIELDS };

/** What each method names, of the class `Sorter` and of the classes `classes`, each in a file of its own. */
const namedBy = (
  sorter: readonly string[],
  classes: Readonly<Record<string, readonly string[]>> = {},
  records: Readonly<Record<string, Readonly<Record<string, string | null>>>> = {},
): Record<string, string[]> => namedByText(reader, sorter, 'dml', records, classes, ALIKE);

const classOf = (name: string, ...members: readonly string[]): string[] => [`public class ${name} {`, ...members, '}'];

/** A class that keeps the object, the fields and a condition of a query, and runs the query or counts its records. */
const PARTS = [
  'String chosen; List<String> fields = new List<String>(); String rim;',
  'public Spool(String name) { chosen = name; }',
  'public Spool add(String name) { fields.add(name); return this; }',
  "public Spool andAlso(String one) { rim = rim == null ? one : rim + ' AND ' + one; return this; }",
  "String fromRim() { return ' FROM ' + chosen + (rim == null ? '' : ' WHERE ' + rim); }",
];
const RUN = "public List<SObject> run() { return Database.query('SELECT ' + String.join(fields, ', ') + fromRim()); }";
const TALLY = "public Integer tally() { return Database.countQuery('SELECT COUNT()' + fromRim()); }";
const SPOOL = classOf('Spool', ...PARTS, RUN, TALLY);

const SWATCH = ['swatch', 'swatch.blue', 'swatch.red'];
const TILE = ['tile', 'tile.brim', 'tile.crest'];
/** A use of its own, in another class: the object and the fields that no other use may name. */
const REEL = classOf(
  'Reel',
  "static void other() { new Spool('Tile__c').add('Brim__c').andAlso('Crest__c = 1').run(); }",
);

describe('a query that a class puts together and runs itself', () => {
  const named = (...sorter: readonly string[]): Record<string, string[]> =>
    namedBy(sorter, { Spool: SPOOL, Reel: REEL });

  it('is read at each use, with what the object of that use holds', () => {
    const uses = {
      'in one chain': "new Spool('Swatch__c').add('Red__c').andAlso('Blue__c = 1').run();",
      'one statement after another':
        "Spool own = new Spool('Swatch__c'); own.add('Red__c'); own.andAlso('Blue__c = 1'); own.run();",
      'for a name of a constant': "new Spool(NAME).add('Red__c').andAlso('Blue__c = 1').run();",
    };
    for (const [way, use] of Object.entries(uses)) {
      const go = `static void go() { ${use} }`;
      expect(named("static final String NAME = 'Swatch__c';", go), way).toEqual({ go: SWATCH, other: TILE });
    }
  });

  it('is read with what the object holds at the call: a count before a field is added reads no field', () => {
    const go =
      "static void go() { Spool own = new Spool('Swatch__c'); own.andAlso('Blue__c = 1').tally(); own.add('Red__c'); }";
    expect(named(go)).toEqual({ go: ['swatch', 'swatch.blue'], other: TILE });
  });

  it('is read with each way in which the member gives the object a part', () => {
    const go =
      "static void go(Boolean wide) { Spool own = new Spool('Swatch__c').add('Red__c'); if (wide) { own.andAlso('Blue__c = 1'); } own.run(); }";
    expect(named(go)).toEqual({ go: SWATCH, other: TILE });
    // Two objects of two places, of which a condition chooses one.
    const either = "static String nameOf(Boolean wide) { return wide ? 'Swatch__c' : 'Tile__c'; }";
    const both = "static void go(Boolean wide) { new Spool(nameOf(wide)).add('Red__c').run(); }";
    expect(named(either, both)).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.red'], other: TILE });
  });

  it('is read where a method gives the object back, or a variable of a class keeps it', () => {
    const give = "static Spool give() { return new Spool('Swatch__c').add('Red__c'); }";
    const after = "static void go() { give().andAlso('Blue__c = 1').run(); }";
    expect(named(give, after)).toEqual({ go: SWATCH, other: TILE });
    const kept = "final Spool own = new Spool('Swatch__c').add('Red__c');";
    expect(named(kept, "void go() { own.andAlso('Blue__c = 1').run(); }")).toEqual({ go: SWATCH, other: TILE });
    const once =
      "static Spool own { get { if (own == null) { own = new Spool('Swatch__c').add('Red__c'); } return own; } set; }";
    expect(named(once, "static void go() { own.andAlso('Blue__c = 1').run(); }")).toEqual({ go: SWATCH, other: TILE });
  });

  it('is read for the caller of a method that hands the object its parts', () => {
    const go = [
      "static void go() { use('Swatch__c', 'Red__c', 'Blue__c = 1'); }",
      'static void use(String name, String field, String one) { new Spool(name).add(field).andAlso(one).run(); }',
    ];
    expect(named(...go)).toEqual({ go: SWATCH, other: TILE });
    // What the method writes itself it says, and a field that it adds for some callers alone is that of those.
    const some = [
      "static void go() { use('Swatch__c', new List<String>{ 'Red__c', 'Blue__c' }, false); }",
      "static void stop() { use('Tile__c', new List<String>(), true); }",
      "static void use(String name, List<String> all, Boolean wide) { Spool own = new Spool(name).addAll(all); if (wide) { own.add('Crest__c'); } own.run(); }",
    ];
    const addAll = 'public Spool addAll(List<String> all) { fields.addAll(all); return this; }';
    expect(namedBy(some, { Spool: [...SPOOL.slice(0, -1), addAll, '}'] })).toEqual({
      go: SWATCH,
      stop: ['tile', 'tile.crest'],
    });
  });

  it('is said by the class of an object that the member hands to a method, which runs the query', () => {
    // A limit that the record names: the method does not know which object it is handed. The use of `Reel`, which keeps
    // its object to itself, is not among what the class says.
    const go = [
      "static void go() { use(new Spool('Swatch__c').andAlso('Blue__c = 1').add('Red__c')); }",
      'static void use(Spool some) { some.run(); }',
    ];
    expect(named(...go)).toEqual({ run: SWATCH, other: TILE });
    // A field that the member has from its own caller is not known there, and the class says so.
    const ofCaller = [
      "static void go() { make('Red__c'); }",
      "static void make(String field) { use(new Spool('Swatch__c').andAlso('Blue__c = 1').add(field)); }",
      'static void use(Spool some) { some.run(); }',
    ];
    expect(named(...ofCaller)).toEqual({ run: ['swatch', 'swatch.?', 'swatch.blue'], other: TILE });
  });

  it('names the object alone, and says that a field is not known, where the use gives a part that is not known', () => {
    const go = "static void go(String field) { new Spool('Swatch__c').add(field).run(); }";
    expect(named(go)).toEqual({ go: ['swatch', 'swatch.?'], other: TILE });
    const unknown = "static void go(String name) { new Spool(name).add('Red__c').run(); }";
    expect(named(unknown)).toEqual({ go: ['! red'], other: TILE });
  });
});

describe('an object that hands what it holds to another one that it makes, and uses its text', () => {
  const ADD_ALL = 'public Spool addAll(List<String> some) { fields.addAll(some); return this; }';
  const TEXT = "public String text() { return 'SELECT ' + String.join(fields, ', ') + fromRim(); }";
  const spool = classOf('Spool', ...PARTS, ADD_ALL, TEXT);
  const hue = (...members: readonly string[]): string[] =>
    classOf(
      'Hue',
      'String chosen; List<String> names = new List<String>();',
      'public Hue(String name) { chosen = name; }',
      'public Hue pick(String name) { names.add(name); return this; }',
      ...members,
    );
  const named = (sorter: readonly string[], ...members: readonly string[]): Record<string, string[]> =>
    namedBy(sorter, { Spool: spool, Hue: hue(...members) });
  const SWATCH_HUE = "new Hue('Swatch__c').pick('Red__c').pick('Blue__c')";
  const TILE_HUE = "new Hue('Tile__c').pick('Brim__c').pick('Crest__c')";
  const MAKE = 'Spool make() { return new Spool(chosen).addAll(names); }';

  it.each([
    ['in one chain', ['public void run() { Database.query(new Spool(chosen).addAll(names).text()); }']],
    [
      'in a local variable',
      ['public void run() { Spool own = new Spool(chosen); own.addAll(names); Database.query(own.text()); }'],
    ],
    ['in a method that gives it back', [MAKE, 'public void run() { Database.query(make().text()); }']],
    [
      'in a method that gives it back, and goes on with it',
      [
        'Spool make() { return new Spool(chosen); }',
        'public void run() { Spool own = make(); own.addAll(names); Database.query(own.text()); }',
      ],
    ],
    [
      'in a method that another one calls',
      [MAKE, 'Spool after() { return make(); }', 'public void run() { Database.query(after().text()); }'],
    ],
    [
      'and keeps the text in a variable of its own',
      [`String text; ${MAKE}`, 'public void run() { text = make().text(); Database.query(text); }'],
    ],
  ])('names what the object of each use holds, where it makes the other one %s', (_, members) => {
    const uses = [`static void go() { ${SWATCH_HUE}.run(); }`, `static void other() { ${TILE_HUE}.run(); }`];
    expect(named(uses, ...members)).toEqual({ go: SWATCH, other: TILE });
  });

  it('names what goes together where a method is handed the object', () => {
    const uses = [`static void go() { Hue.run(${SWATCH_HUE}); }`, `static void other() { Hue.run(${TILE_HUE}); }`];
    const run = 'public static void run(Hue some) { Database.query(some.make().text()); }';
    // The method does not know which object it is handed: it says both, each with its own fields.
    expect(named(uses, MAKE, run)).toEqual({ run: [...SWATCH, ...TILE] });
    const there = 'static void run(Hue some) { Database.query(some.make().text()); }';
    const here = [...uses.map((use) => use.replace('Hue.run', 'run')), there];
    expect(named(here, MAKE)).toEqual({ run: [...SWATCH, ...TILE] });
  });

  it('is said by the class where nothing that a use gives stands in the text', () => {
    const fixed = [
      "static final List<String> FIXED = new List<String>{ 'Red__c', 'Blue__c' };",
      "Spool make() { return new Spool('Swatch__c').addAll(FIXED); }",
      'public void run() { Database.query(make().text()); }',
    ];
    const uses = ["static void go() { new Hue('Tile__c').run(); }"];
    expect(named(uses, ...fixed)).toEqual({ run: SWATCH });
    // So it is where nobody uses the class.
    expect(named([], ...fixed)).toEqual({ run: SWATCH });
  });

  it('names a field that a parameter gives for the caller, or says at the call that it is not known', () => {
    const run = 'public void run(String name) { names.add(name); Database.query(make().text()); }';
    const go = "static void go() { new Hue('Swatch__c').pick('Blue__c').run('Red__c'); }";
    expect(named([go], MAKE, run)).toEqual({ go: SWATCH });
    // A list that becomes that of the object as it is, is not followed: the call says so.
    const taken = 'public void run(List<String> some) { names = some; Database.query(make().text()); }';
    const some = "static void go() { new Hue('Swatch__c').run(new List<String>{ 'Red__c' }); }";
    expect(named([some], MAKE, taken)).toEqual({ go: ['swatch', 'swatch.?'] });
  });
});

describe('what many uses give a variable of their objects', () => {
  const uses = (count: number): string[] => [
    `static void go() { ${"new Spool('Swatch__c').add('Red__c').andAlso('Blue__c = 1').run(); ".repeat(count)} }`,
    "static void other() { new Spool('Tile__c').add('Brim__c').andAlso('Crest__c = 1').run(); }",
  ];

  it.each([2, 20, 300])('is of each of them, where %i give the same', (count) => {
    expect(namedBy(uses(count), { Spool: SPOOL })).toEqual({ go: SWATCH, other: TILE });
  });

  it('is of each of them, where two give another object the same field', () => {
    const both = [
      "static void go() { new Spool('Swatch__c').add('Red__c').run(); }",
      "static void other() { new Spool('Tile__c').add('Red__c').run(); }",
    ];
    expect(namedBy(both, { Spool: SPOOL })).toEqual({ go: ['swatch', 'swatch.red'], other: ['tile', 'tile.red'] });
  });

  it('is of the object that has it, where a use gives one of several and nothing ties the two', () => {
    const pick = (first: string, second: string): string =>
      `if (Limits.getQueries() > 1) { ${first} } else { ${second} }`;
    const go = `static void go() { Spool own = new Spool(null); ${pick("own.chosen = 'Swatch__c';", "own.chosen = 'Tile__c';")} ${pick("own.add('Red__c');", "own.add('Brim__c');")} own.run(); }`;
    const own = ['swatch', 'swatch.red', 'tile', 'tile.brim'];
    // Each object has one of the two fields.
    expect(namedByText(reader, [go], 'dml', {}, { Spool: SPOOL })).toEqual({ go: own });
    // So has each of two share objects: that of a standard object names the record it shares by the name of the object.
    const shares = go
      .replace('Swatch__c', 'AccountShare')
      .replace('Tile__c', 'Swatch__Share')
      .replace('Red__c', 'AccountId')
      .replace('Brim__c', 'ParentId');
    // A name of Salesforce is written here as nothing, and one of an object that no file defines as of none.
    const ofShares = { go: ['', 'none.parentid', 'none.swatch__share'] };
    expect(namedByText(reader, [shares], 'dml', {}, { Spool: SPOOL })).toEqual(ofShares);
    // Both have both: each pair can be.
    const all = ['swatch', 'swatch.brim', 'swatch.red', 'tile', 'tile.brim', 'tile.red'];
    expect(namedBy([go], { Spool: SPOOL })).toEqual({ go: all });
  });

  it('is of the object that one record of custom metadata names beside it, where no file says that it has it', () => {
    const source = new ApexSource();
    source.object('Swatch__c', '<label>Label</label>');
    source.field('Swatch__c', 'Red__c', '<type>Text</type>');
    source.field('Case', 'Blue__c', '<type>Text</type>');
    source.object('Tint_Rule__mdt', '<label>Label</label>');
    for (const field of ['Of__c', 'Aim__c']) source.field('Tint_Rule__mdt', field, '<type>Text</type>');
    source.metadataRecord('Tint_Rule', 'Warm', { Of__c: 'Swatch__c', Aim__c: 'Red__c' });
    source.metadataRecord('Tint_Rule', 'Mild', { Of__c: 'Case', Aim__c: 'Blue__c' });
    // No file of a repository names this field on a standard object, and every custom object has it.
    source.metadataRecord('Tint_Rule', 'Bare', { Of__c: 'Case', Aim__c: 'RecordTypeId' });
    const each = 'for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt])';
    const go = `static void go() { ${each} { new Hue().of(rule).run(); } }`;
    const hue = classOf(
      'Hue',
      'String chosen; String rim;',
      'public Hue of(Tint_Rule__mdt rule) { chosen = rule.Of__c; rim = rule.Aim__c; return this; }',
      "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
    );
    source.apexClass('Hue', [...hue, ''].join('\n'));
    source.apexClass('Sorter', [...classOf('Sorter', go), ''].join('\n'));
    const { components } = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
    const named = components
      .flatMap(({ references }) => references)
      .filter(({ attrs }) => attrs?.['via'] === 'text')
      .map(({ to, toNameRaw }) => to ?? toNameRaw);
    expect([...new Set(named)].sort()).toEqual([
      'CustomField:case.blue__c',
      'CustomField:case.recordtypeid',
      'CustomField:swatch__c.red__c',
      'CustomObject:case',
      'CustomObject:swatch__c',
    ]);
  });
});

describe('a part of such a query that a use can leave out', () => {
  const spool = classOf(
    'Spool',
    'String chosen; List<String> fields = new List<String>(); List<String> sorted = new List<String>();',
    'public Spool(String name) { chosen = name; }',
    'public Spool add(String name) { fields.add(name); return this; }',
    'public Spool addAll(List<String> some) { if (some != null) { fields.addAll(some); } return this; }',
    'public Spool addAll(Schema.FieldSet some) { for (Schema.FieldSetMember one : some.getFields()) { fields.add(one.getFieldPath()); } return this; }',
    'public Spool sort(String name) { sorted.add(name); return this; }',
    "String rest() { return sorted.isEmpty() ? '' : ' ORDER BY ' + String.join(sorted, ', '); }",
    "public void run() { Database.query('SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen + rest()); }",
  );

  it('is not read for that use, and nothing else of the query is lost', () => {
    const uses = [
      "static void go() { new Spool('Swatch__c').add('Red__c').add('Blue__c').run(); }",
      "static void other() { new Spool('Tile__c').add('Brim__c').sort('Crest__c').run(); }",
    ];
    expect(namedBy(uses, { Spool: spool })).toEqual({ go: SWATCH, other: TILE });
  });

  it('leaves no comma behind that the query could not be read with', () => {
    const list = (query: string): string[] =>
      classOf(
        'Spool',
        'String chosen; List<String> fields = new List<String>();',
        'public Spool(String name) { chosen = name; }',
        'public Spool add(String name) { fields.add(name); return this; }',
        `public void run() { Database.query(${query} + ' FROM ' + chosen); }`,
      );
    const uses = [
      "static void go() { new Spool('Swatch__c').run(); }",
      "static void other() { new Spool('Tile__c').add('Brim__c').run(); }",
    ];
    for (const query of [
      "'SELECT Red__c, ' + String.join(fields, ', ')",
      "'SELECT ' + String.join(fields, ', ') + ', Red__c'",
    ]) {
      const named = namedBy(uses, { Spool: list(query) });
      expect(named, query).toEqual({ go: ['swatch', 'swatch.red'], other: ['tile', 'tile.brim', 'tile.red'] });
    }
  });

  it('is left out with the brackets around it, as the fields of related records', () => {
    const spool = classOf(
      'Spool',
      'String chosen; List<String> fields = new List<String>(); List<String> related = new List<String>();',
      'public Spool(String name) { chosen = name; }',
      'public Spool add(String name) { fields.add(name); return this; }',
      'public Spool ofOwner(String name) { related.add(name); return this; }',
      "String rest() { return related.isEmpty() ? '' : ', (SELECT ' + String.join(related, ', ') + ' FROM Tiles__r)'; }",
      "public void run() { Database.query('SELECT ' + String.join(fields, ', ') + rest() + ' FROM ' + chosen); }",
    );
    const uses = [
      "static void go() { new Spool('Swatch__c').add('Red__c').add('Blue__c').run(); }",
      "static void other() { new Spool('Tile__c').add('Brim__c').add('Crest__c').run(); }",
    ];
    expect(namedBy(uses, { Spool: spool })).toEqual({ go: SWATCH, other: TILE });
  });

  it('is read with the method that the type of what the use gives it chooses', () => {
    const uses = [
      "static void go() { new Spool('Swatch__c').addAll(new List<String>{ 'Red__c', 'Blue__c' }).run(); }",
      "static void other() { new Spool('Tile__c').add('Brim__c').addAll(new List<String>()).sort('Crest__c').run(); }",
    ];
    expect(namedBy(uses, { Spool: spool })).toEqual({ go: SWATCH, other: TILE });
  });
});

describe('a method of such a class that no use calls', () => {
  const USE = "static void go() { new Spool('Swatch__c').add('Red__c').andAlso('Blue__c = 1').run(); }";

  it('says nothing of what the uses give their objects', () => {
    expect(namedBy([USE], { Spool: SPOOL, Reel: REEL })).toEqual({ go: SWATCH, other: TILE });
    // A test that calls it says nothing of it either: what a test gives an object is the test's.
    const test = "@IsTest static void check() { new Spool('Tile__c').andAlso('Red__c = 1').tally(); }";
    expect(namedBy([USE, test], { Spool: SPOOL, Reel: REEL })).toEqual({ go: SWATCH, other: TILE });
  });

  it('says what an object can hold where a Visualforce page can run it: nothing says on which object', () => {
    const named = (markup: string): string[] => {
      const source = new ApexSource();
      for (const [object, fields] of Object.entries(ALIKE)) {
        source.object(object, '<label>Label</label>');
        for (const field of fields) source.field(object, field, '<type>Text</type>');
      }
      const give = "public static Spool give() { return new Spool('Swatch__c').andAlso('Red__c = 1'); }";
      source.apexClass('Spool', [...SPOOL, ''].join('\n'));
      source.apexClass('Sorter', [...classOf('Sorter', give), ''].join('\n'));
      source.page('Tones', markup);
      const { components } = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
      return components
        .filter(({ key }) => key.startsWith('ApexClass:spool#method:tally'))
        .flatMap(({ references }) => references)
        .filter(({ attrs }) => attrs?.['via'] === 'text')
        .map(({ to, toNameRaw }) => to ?? toNameRaw);
    };
    const page = (shown: string): string => `<apex:page controller="Sorter">{!${shown}}</apex:page>`;
    expect(named(page('give.tally')).sort()).toEqual(['CustomField:swatch__c.red__c', 'CustomObject:swatch__c']);
    expect(named(page('give.chosen'))).toEqual([]);
  });

  it('says that the object is not known where code outside the snapshot can call it', () => {
    // The use keeps its object to itself, so what it holds is none of what others run the method on.
    const offered = classOf('Spool', ...PARTS, RUN, TALLY.replace('public Integer', '@InvocableMethod global Integer'));
    expect(namedBy([USE], { Spool: offered })).toEqual({ go: SWATCH, tally: ['! ?'] });
  });
});

describe('a constructor that runs such a query, and that no code of the snapshot calls', () => {
  const hue = (constructor: string): string[] => [
    'public virtual class Hue {',
    'String chosen; String rim;',
    "public Hue(String name) { chosen = name; rim = 'Brim__c'; }",
    `${constructor} { chosen = 'Swatch__c'; rim = 'Red__c'; run(); }`,
    "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }",
    '}',
  ];
  const USE = "static void go() { new Hue('Tile__c').run(); }";

  it.each([
    ['a page makes its controller with', 'public Hue()', {}],
    ['a page makes an extension with', 'public Hue(ApexPages.StandardController some)', {}],
    ['a class that extends it runs', 'public Hue()', { Tone: ['public class Tone extends Hue { }'] }],
  ])('is said by the class where it is one that %s, and a use says what is its own', (_, constructor, more) => {
    const named = namedBy([USE], { Hue: hue(constructor), ...more });
    expect(named).toEqual({ go: ['tile', 'tile.brim'], run: ['swatch', 'swatch.red'] });
  });

  it('says nothing where code outside cannot call it', () => {
    const named = namedBy([USE], { Hue: hue('private Hue()') });
    expect(named).toEqual({ go: ['tile', 'tile.brim'] });
  });
});

describe('what the class itself gives each of its objects', () => {
  const named = (
    held: string,
    go = 'static void go() { new Hue().run(); new Hue().run(); }',
  ): Record<string, string[]> =>
    namedBy([go], {
      Hue: classOf('Hue', held, "public void run() { Database.query('SELECT Red__c FROM ' + chosen); }"),
    });
  const OF_CLASS = { run: ['swatch', 'swatch.red'] };

  it('is said once, by the method that reads it, and not at each call', () => {
    expect(named("String chosen = 'Swatch__c';")).toEqual(OF_CLASS);
    expect(named("static final String NAME = 'Swatch__c'; final String chosen = NAME;")).toEqual(OF_CLASS);
    expect(named("String chosen; { chosen = 'Swatch__c'; }")).toEqual(OF_CLASS);
    // So is what is not known of it: one warning where the class makes it.
    expect(named('String chosen = UserInfo.getName();')).toEqual({ run: ['! red'] });
    // And so are the names of a list or a map.
    const each = (held: string, ask: string): Record<string, string[]> =>
      namedBy(['static void go() { Hue own = new Hue(); own.run(); }'], {
        Hue: classOf('Hue', held, `public void run() { Swatch__c one = new Swatch__c(); ${ask} }`),
      });
    const loop = 'for (String name : all) { one.put(name, null); }';
    const ofList = { run: ['swatch.red'] };
    expect(each("public Set<String> all = new Set<String>{ 'Red__c' };", loop)).toEqual(ofList);
    expect(each("List<String> all = new List<String>(); public Hue() { all.add('Red__c'); }", loop)).toEqual(ofList);
    const ofMap = "Map<String, String> all = new Map<String, String>{ 'a' => 'Red__c' };";
    expect(each(ofMap, "one.put(all.get('a'), null);")).toEqual(ofList);
    const lazy = "String name { get { if (name == null) { name = 'Red__c'; } return name; } set; }";
    expect(each(lazy, 'one.put(name, null);')).toEqual(ofList);
  });

  it('is beside what the uses give, which each of them says', () => {
    const go = "static void go() { Hue own = new Hue(); own.chosen = 'Tile__c'; own.run(); }";
    expect(named("public String chosen = 'Swatch__c';", go)).toEqual({ go: ['tile', 'tile.red'], ...OF_CLASS });
  });

  it('is no name where the use never gives one and the code of others does', () => {
    const hue = classOf(
      'Hue',
      'public String chosen; public String rim;',
      "public void run() { Database.query('SELECT Id FROM ' + chosen); Swatch__c one = new Swatch__c(); one.put(rim, null); }",
    );
    const go = "static void go() { Hue own = new Hue(); own.chosen = 'Swatch__c'; own.run(); }";
    const other = "static void other() { Hue own = new Hue(); own.chosen = 'Tile__c'; own.rim = 'Red__c'; own.run(); }";
    // `go` puts nothing under no name, and nothing is missing from what it reads.
    expect(namedBy([go, other], { Hue: hue })).toEqual({ go: ['swatch'], other: ['swatch.red', 'tile'] });
  });
});

describe('an object of a class that extends the one which runs the query', () => {
  it('holds what its own constructor gives it, and what the use gives it', () => {
    const spool = ['public virtual class Spool {', ...PARTS, 'public Spool() {}', RUN, '}'];
    const hue = ['public class Hue extends Spool {', "public Hue() { super('Swatch__c'); add('Red__c'); }", '}'];
    const go = "static void go() { new Hue().andAlso('Blue__c = 1').run(); }";
    const named = namedBy([go], { Spool: spool, Hue: hue, Reel: REEL });
    expect(named).toEqual({ go: SWATCH, other: TILE });
  });
});

describe('an object that a static map of its class keeps by a name', () => {
  /** A class that reads a record of custom metadata once and keeps an object of it by the name of the record. */
  const hue = (get: string): string[] =>
    classOf(
      'Hue',
      'static Map<String, Hue> kept = new Map<String, Hue>(); public String chosen; public String rim;',
      `public static Hue get(String name) { ${get} }`,
      'static Hue make(String name) { Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance(name); Hue made = new Hue(); made.chosen = rule.Of__c; made.rim = rule.Aim__c; return made; }',
    );
  const spool = classOf(
    'Spool',
    'String chosen; String rim;',
    'public Spool of(String name) { Hue hue = Hue.get(name); chosen = hue.chosen; rim = hue.rim; return this; }',
    "public void run() { Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null'); }",
  );
  const uses = [
    "static void go() { new Spool().of('Warm').run(); }",
    "static void other() { new Spool().of('Edge').run(); }",
  ];
  const EACH = { go: ['swatch', 'swatch.red'], other: ['tile', 'tile.brim'] };

  it.each([
    [
      'it puts one where the map lacks it',
      'if (!kept.containsKey(name)) { kept.put(name, make(name)); } return kept.get(name);',
    ],
    [
      'it asks for it first',
      'Hue own = kept.get(name); if (own == null) { own = make(name); kept.put(name, own); } return own;',
    ],
    [
      'it gives it back at once',
      'if (kept.containsKey(name)) return kept.get(name); Hue own = make(name); kept.put(name, own); return own;',
    ],
  ])('is the one that was put under the name of the use, where %s', (_, get) => {
    const named = namedBy(uses, { Hue: hue(get), Spool: spool });
    // The name of the record is a reference to it, which the helper gives without a name.
    const ofObjects = Object.entries(named).map(([name, all]) => [name, all.filter((one) => one !== '')]);
    expect(Object.fromEntries(ofObjects.filter(([, all]) => all !== undefined && all.length > 0))).toEqual(EACH);
  });
});

describe('records that an object of a class is made with', () => {
  const hue = (held: string, run: string): string[] =>
    classOf('Hue', `${held} held;`, `public Hue(${held} some) { held = some; }`, `public void run() { ${run} }`);
  const uses = (of: (name: string) => string): string[] => [
    `static void go(${of('Swatch__c')} some) { new Hue(some).run(); }`,
    `static void other(${of('Tile__c')} some) { new Hue(some).run(); }`,
  ];

  it('are written and read at each use, of its object', () => {
    const put = "held.put('Red__c', null); update held;";
    expect(
      namedBy(
        uses((name) => name),
        { Hue: hue('SObject', put) },
      ),
    ).toEqual({
      go: ['swatch.red', 'update swatch'],
      other: ['tile.red', 'update tile'],
    });
    expect(
      namedBy(
        uses((name) => `List<${name}>`),
        { Hue: hue('List<SObject>', 'delete held;') },
      ),
    ).toEqual({
      go: ['delete swatch'],
      other: ['delete tile'],
    });
  });

  it('are of an object that is not known where the use does not say it, and not in the class', () => {
    const go = 'static void go(List<Swatch__c> some) { new Hue(some).run(); }';
    const other = 'static void other(List<SObject> some) { new Hue(some).run(); }';
    expect(namedBy([go, other], { Hue: hue('List<SObject>', 'Database.delete(held);') })).toEqual({
      go: ['delete swatch'],
      other: ['! ?'],
    });
  });

  it('are records of custom metadata whose fields name what the use reads', () => {
    const ask = (rule: string): string => `Database.query('SELECT ' + ${rule}.Aim__c + ' FROM ' + ${rule}.Of__c);`;
    const EACH = { go: ['swatch', 'swatch.red'], other: ['tile', 'tile.brim'] };
    const one = [
      "static void go() { new Hue(Tint_Rule__mdt.getInstance('Warm')).run(); }",
      "static void other() { new Hue(Tint_Rule__mdt.getInstance('Edge')).run(); }",
    ];
    const named = (sorter: readonly string[], of: readonly string[]): Record<string, string[]> =>
      Object.fromEntries(
        Object.entries(namedByText(reader, sorter, undefined, {}, { Hue: of }, ALIKE)).map(([name, all]) => [
          name,
          all.filter(Boolean),
        ]),
      );
    expect(named(one, hue('Tint_Rule__mdt', ask('held')))).toEqual(EACH);
    // A list that the use fills, or a method of the class.
    const every = "[SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']";
    const list = classOf(
      'Hue',
      'public List<Tint_Rule__mdt> held = new List<Tint_Rule__mdt>();',
      `public Hue fill() { held = ${every}; return this; }`,
      `public void run() { for (Tint_Rule__mdt rule : held) ${ask('rule')} }`,
    );
    const filled = [
      `static void go() { Hue own = new Hue(); own.held = ${every}; own.run(); }`,
      'static void other() { new Hue().fill().run(); }',
    ];
    expect(named(filled, list)).toEqual({ go: EACH.go, other: EACH.go });
  });
});

describe('methods of such a class that call each other', () => {
  it('leave what the objects hold to the class: no call is told what a method does that calls itself', () => {
    const spool = classOf(
      'Spool',
      'String chosen;',
      'public Spool(String name) { chosen = name; }',
      "public void run(Integer count) { Database.query('SELECT Red__c FROM ' + chosen); if (count > 0) { run(count - 1); } }",
    );
    const go = "static void go() { new Spool('Swatch__c').run(2); }";
    expect(namedBy([go], { Spool: spool })).toEqual({ go: ['swatch'], run: ['swatch', 'swatch.red'] });
  });

  it('are no such methods where one only asks another for a text', () => {
    // `label` asks what `text` gives, and `text` calls a method that asks for the label of another object.
    const spool = classOf(
      'Spool',
      'String chosen; Spool next;',
      'public Spool(String name) { chosen = name; }',
      'public Spool before(Spool other) { next = other; return this; }',
      "String text() { return 'SELECT Red__c FROM ' + chosen; }",
      'public void run() { Database.query(text()); if (next != null) { System.debug(next.text()); } }',
    );
    const go = [
      "static void go() { new Spool('Swatch__c').run(); }",
      "static void other() { new Spool('Tile__c').before(new Spool('Swatch__c')).run(); }",
    ];
    expect(namedBy(go, { Spool: spool })).toEqual({ go: ['swatch', 'swatch.red'], other: ['tile', 'tile.red'] });
  });
});
