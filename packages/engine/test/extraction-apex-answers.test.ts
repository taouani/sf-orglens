/**
 * What a snapshot holds the answer to although the code keeps it, or asks for it, in another way (decision record 0264):
 * the answer of a condition in a `Boolean`, a property whose accessors only keep a value, a field of a record of a custom
 * metadata type by its name, and the object that the records of a list are of.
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

/** Each object has each of the fields: nothing but the condition says which goes with which. */
const FIELDS = ['Red__c', 'Blue__c', 'Brim__c', 'Crest__c'];
const OBJECTS = { Swatch__c: FIELDS, Tile__c: FIELDS };
const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const BOTH = ['swatch', 'swatch.brim', 'swatch.red'];

/** What a name of something else than the two objects is for `namedByText`, as a field of the settings record. */
const ELSE = '';

/**
 * What the methods name of the two objects, those of `Sorter` in `sorter`, of the class `Hue` in `hue` where it is given.
 */
const named = (sorter: readonly string[], hue?: readonly string[]): Record<string, string[]> => {
  const classes = hue === undefined ? {} : { Hue: ['public class Hue {', ...hue, '}'] };
  const all = Object.entries(namedByText(reader, sorter, undefined, {}, classes, OBJECTS));
  const ofThem = all.map(([method, what]) => [method, what.filter((one) => one !== ELSE)] as const);
  return Object.fromEntries(ofThem.filter(([, what]) => what.length > 0));
};

describe('a local variable that keeps the answer of a condition', () => {
  const uses = ["static void go() { begin('Swatch__c'); }", "static void other() { begin('Tile__c'); }"];
  const begin = (body: string): string => `static void begin(String name) { ${body} }`;
  const query = (wide = 'wide'): string =>
    `Database.query('SELECT ' + (${wide} ? 'Red__c' : 'Brim__c') + ' FROM ' + name);`;

  it.each([
    ['of a comparison', `Boolean wide = name == 'Swatch__c'; ${query()}`],
    ['of a method of a text', `Boolean wide = name.startsWith('Sw'); ${query()}`],
    ['of another answer', `Boolean wide = name == 'Swatch__c'; Boolean some = !wide; ${query('!some')}`],
    [
      'that an `if` asks',
      "Boolean wide = name == 'Swatch__c'; String rim = 'Brim__c'; if (wide) rim = 'Red__c'; " +
        query().replace("(wide ? 'Red__c' : 'Brim__c')", 'rim'),
    ],
  ])('chooses the way of each call, %s', (_, body) => {
    expect(named([begin(body), ...uses])).toEqual({ go: SWATCH, other: TILE });
  });

  it('chooses the way of a method that is handed it, as the condition itself does', () => {
    const handed = 'static void puts(String name, Boolean wide) { ' + query() + ' }';
    const gives = "static String columnsIn(Boolean wide) { return wide ? 'Red__c' : 'Brim__c'; }";
    const asks = "Database.query('SELECT ' + columnsIn(name == 'Swatch__c') + ' FROM ' + name);";
    const both = { go: SWATCH, other: TILE };
    expect(named([handed, begin("Boolean some = name == 'Swatch__c'; puts(name, some);"), ...uses])).toEqual(both);
    expect(named([handed, begin("puts(name, name == 'Swatch__c');"), ...uses])).toEqual(both);
    expect(named([gives, begin(asks), ...uses])).toEqual(both);
  });

  it('chooses none where the code gives the variable something again, or the condition says nothing', () => {
    const again = `Boolean wide = name == 'Swatch__c'; wide = name.length() > local; ${query()}`;
    const body = (code: string): string => begin(code).replace('String name', 'String name, Integer local');
    const go = "static void go() { begin('Swatch__c', 1); }";
    expect(named([body(again), go])).toEqual({ go: BOTH });
    expect(named([body(`Boolean wide = local > 3; ${query()}`), go])).toEqual({ go: BOTH });
  });
});

describe('a variable of a class that keeps the answer of a condition', () => {
  const run = "public void run() { Database.query('SELECT ' + (wide ? 'Red__c' : 'Brim__c') + ' FROM ' + chosen); }";
  const keeps = ['String chosen;', 'Boolean wide;'];
  const uses = (swatch: string, tile: string): string[] => [
    `static void go() { new Hue('Swatch__c'${swatch}).run(); }`,
    `static void other() { new Hue('Tile__c'${tile}).run(); }`,
  ];

  it('chooses the way of each object, whether a constructor works it out or a use gives it', () => {
    const made = "public Hue(String name) { chosen = name; wide = name == 'Swatch__c'; }";
    const own = "public Hue(String name) { chosen = name; wide = chosen.startsWith('Sw'); }";
    const given = 'public Hue(String name, Boolean some) { chosen = name; wide = some; }';
    const both = { go: SWATCH, other: TILE };
    expect(named(uses('', ''), [...keeps, made, run])).toEqual(both);
    expect(named(uses('', ''), [...keeps, own, run])).toEqual(both);
    expect(named(uses(', true', ', false'), [...keeps, given, run])).toEqual(both);
  });

  it('chooses what the constructor gives another variable', () => {
    const own =
      "public Hue(String name) { chosen = name; wide = name == 'Swatch__c'; rim = wide ? 'Red__c' : 'Brim__c'; }";
    const body = "public void run() { Database.query('SELECT ' + rim + ' FROM ' + chosen); }";
    expect(named(uses('', ''), [...keeps, 'String rim;', own, body])).toEqual({ go: SWATCH, other: TILE });
  });

  it.each([
    ['a local variable that holds the text', "String tone = chosen; Boolean wide = tone == 'Swatch__c';"],
    ['what it holds', "Boolean wide = chosen.contains('wat');"],
    ['how it starts', "Boolean wide = chosen.startsWith('Sw');"],
    ['how it ends, the other way', "Boolean wide = !chosen.endsWith('le__c');"],
  ])('chooses the way of each object, where the condition asks %s', (_, asks) => {
    const body = `public void run() { ${asks} Database.query('SELECT ' + (wide ? 'Red__c' : 'Brim__c') + ' FROM ' + chosen); }`;
    const hue = ['String chosen;', 'public Hue(String name) { chosen = name; }', body];
    expect(named(uses('', ''), hue)).toEqual({ go: SWATCH, other: TILE });
    // A use that gives a name which nothing here knows can take either way.
    const unsure = 'static void go(String name) { new Hue(name).run(); }';
    expect(named([unsure, ...uses('', '').slice(1)], hue)).toMatchObject({ other: TILE });
  });

  it('goes with the object where only the flag is given', () => {
    const body = "public void run() { Database.query('SELECT ' + (wide ? 'Red__c' : 'Blue__c') + ' FROM Swatch__c'); }";
    const sorter = ['static void go() { new Hue(true).run(); }', 'static void other() { new Hue(false).run(); }'];
    expect(named(sorter, ['Boolean wide;', 'public Hue(Boolean some) { wide = some; }', body])).toEqual({
      run: ['swatch', 'swatch.blue', 'swatch.red'],
      go: SWATCH,
      other: ['swatch', 'swatch.blue'],
    });
  });
});

describe('a property that only keeps a value', () => {
  const read = "Database.query('SELECT ' + rim + ' FROM Swatch__c');";
  const uses = ["static void go() { new Hue('Red__c').run(); }", "static void other() { new Hue('Blue__c').run(); }"];

  it.each([['{ get; set; }'], ['{ get; private set; }'], ['{ get { return rim; } private set; }']])(
    'is read as a variable: `%s`',
    (accessors) => {
      const hue = [
        `public String rim ${accessors}`,
        'public Hue(String name) { rim = name; }',
        `public void run() { ${read} }`,
      ];
      expect(named(uses, hue)).toEqual({ run: ['swatch'], go: ['swatch.red'], other: ['swatch.blue'] });
    },
  );

  it('holds what its getter fills it with too', () => {
    const fills = "{ get { if (rim == null) rim = 'Crest__c'; return rim; } private set; }";
    const hue = [
      `public String rim ${fills}`,
      'public Hue(String name) { rim = name; }',
      `public void run() { ${read} }`,
    ];
    expect(named(uses, hue)).toEqual({ run: ['swatch', 'swatch.crest'], go: ['swatch.red'], other: ['swatch.blue'] });
  });

  it('is read as a variable where it is a list or a map, also one that it fills when it is first asked for', () => {
    const fill = "rims = new Map<String, String>{ 'Warm' => 'Red__c', 'Cold' => 'Blue__c' };";
    const hue = [
      `static Map<String, String> rims { get { if (rims == null) { ${fill} } return rims; } private set; }`,
      'List<String> brims { get; set; }',
      'public Hue(String name) { brims = new List<String>{ name }; }',
      "public void run() { Database.query('SELECT ' + String.join(brims, ', ') + ' FROM Swatch__c'); }",
      "public static void warm() { Database.query('SELECT ' + rims.get('Warm') + ' FROM Swatch__c'); }",
    ];
    expect(named(uses, hue)).toEqual({
      warm: ['swatch', 'swatch.red'],
      run: ['swatch'],
      go: ['swatch.red'],
      other: ['swatch.blue'],
    });
  });

  /** What a use and the member that reads the property name, of one with a getter of its own. */
  const ofGetter = (getter: string): Record<string, string[]> => {
    const own = [`public String rim { get { ${getter} } set; }`, `public void run() { ${read} }`];
    return named(["static void go() { Hue hue = new Hue(); hue.rim = 'Red__c'; hue.run(); }"], own);
  };

  it.each([
    ['rim += ", Blue__c"; return rim;', ['swatch', 'swatch.?', 'swatch.blue']],
    ['return "Blue__c, " + rim;', ['swatch', 'swatch.?', 'swatch.blue']],
    [
      'return rim == null ? "Crest__c" : "Blue__c, " + rim.trim();',
      ['swatch', 'swatch.?', 'swatch.blue', 'swatch.crest'],
    ],
    ['return String.escapeSingleQuotes(rim);', ['swatch']],
    ['if (rim.left(3) == "x") { return "Blue__c"; } return rim;', ['swatch', 'swatch.blue']],
  ])('holds the names of the uses and those its getter puts beside them: `%s`', (getter, run) => {
    expect(ofGetter(getter.replaceAll('"', "'"))).toEqual({ go: ['swatch.red'], run });
  });

  it.each([
    ['return rim.reverse();'],
    ['return rim + "__x";'],
    ['return "Tile__r." + rim;'],
    ['return UserInfo.getName() + rim;'],
    ['rim += "__x"; return rim;'],
  ])('is not followed where its getter makes another name of it: `%s`', (getter) => {
    expect(ofGetter(getter.replaceAll('"', "'"))).toEqual({ run: ['swatch', 'swatch.?'] });
  });

  it('can hold another value where a page gives it one', () => {
    const shown = (markup: string): string[] => {
      const source = new ApexSource();
      source.object('Swatch__c', '<label>Label</label>');
      for (const field of FIELDS) source.field('Swatch__c', field, '<type>Text</type>');
      const lines = ['public class Hue {', 'public List<String> rims { get; set; }', 'public String rim { get; set; }'];
      const own = "public Hue() { rims = new List<String>{ 'Red__c' }; rim = 'Blue__c'; }";
      const run = "public void run() { Database.query('SELECT ' + String.join(rims, ', ') + ' FROM Swatch__c'); }";
      const go = `public void go() { ${read} }`;
      source.apexClass('Hue', [...lines, own, run, go, '}', ''].join('\n'));
      source.page('Tones', `<apex:page controller="Hue"><apex:input value="{!${markup}}" /></apex:page>`);
      const { components } = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
      return components.flatMap(({ key, references }) =>
        references
          .filter(({ attrs, confidence }) => attrs?.['via'] === 'text' && confidence === 'possible')
          .map(() => /#method:(\w+)/.exec(key)?.[1] ?? key),
      );
    };
    // The methods that can name a field which is not known.
    expect(['rims', 'rim', 'other'].map(shown)).toEqual([['run'], ['go'], []]);
  });
});

describe('a field of a record of a custom metadata type that the code reads by its name', () => {
  const loop = (body: string): string =>
    `static void go() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt]) { ${body} } }`;
  const each = [...SWATCH, ...TILE];

  it.each([
    ['as it is written', "rule.get('Aim__c')"],
    ['with a cast', "(String) rule.get('Aim__c')"],
    ['in a constant', '(String) rule.get(ASKED)'],
  ])('holds what its record holds, %s', (_, field) => {
    const query = `Database.query('SELECT ' + ${field} + ' FROM ' + rule.Of__c);`;
    expect(named(["static final String ASKED = 'Aim__c';", loop(query)])).toEqual({ go: each });
  });

  it('holds that of each name a loop goes through, and nothing known where the name is not', () => {
    const names = "for (String one : new List<String>{ 'Aim__c', 'Gloss__c' })";
    const query = "Database.query('SELECT ' + (String) rule.get(one) + ' FROM ' + rule.Of__c);";
    expect(named([loop(`${names} ${query}`)])).toEqual({
      go: ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim', 'tile.crest'],
    });
    const unsure = loop(query).replace('go()', 'go(String one)');
    expect(named([unsure])['go']).toContain('swatch.?');
  });

  it('holds in a helper what the fields hold that the calls name, and no more', () => {
    const query = "Database.query('SELECT ' + (String) rule.get(one) + ' FROM ' + rule.Of__c);";
    const helper = `static void begin(Tint_Rule__mdt rule, String one) { ${query} }`;
    expect(named([helper, loop("begin(rule, 'Aim__c');")])).toEqual({ begin: each });
  });

  it('names a field of the record that a helper is handed', () => {
    const helper =
      "static Object fills(SObject swatch, Tint_Rule__mdt rule) { return swatch.get((String) rule.get('Aim__c')); }";
    const sorter = [helper, loop("if (rule.Of__c == 'Swatch__c') fills(new Swatch__c(), rule);")];
    expect(named(sorter)).toEqual({ go: ['swatch.red'] });
  });
});

describe('the object that the records of a list are of', () => {
  const helper = (body: string, of = 'SObject'): string => `static void begin(List<${of}> swatches) { ${body} }`;
  const uses = [
    'static void go() { begin([SELECT Id FROM Swatch__c]); }',
    'static void other() { begin([SELECT Id FROM Tile__c]); }',
  ];
  const query = "Database.query('SELECT ' + (name.startsWith('Sw') ? 'Red__c' : 'Brim__c') + ' FROM ' + name);";

  it.each([
    ['as a text', 'String name = String.valueOf(swatches.getSObjectType());'],
    ['by its describe', 'String name = swatches.getSObjectType().getDescribe().getName();'],
  ])('is what the calls give, and conditions on its name choose the way of each, %s', (_, name) => {
    expect(named([helper(`${name} ${query}`), ...uses])).toEqual({ go: SWATCH, other: TILE });
  });

  it('is the one the list is declared with, of which a condition leaves one way', () => {
    const body = `String name = String.valueOf(swatches.getSObjectType()); ${query}`;
    expect(named([helper(body, 'Swatch__c')])).toEqual({ begin: SWATCH });
    const equal = body.replace("name.startsWith('Sw')", "name != 'Tile__c'");
    expect(named([helper(equal, 'Tile__c')])).toEqual({ begin: TILE });
  });

  it('names the share object of each, and its lookup field', () => {
    const body = [
      'String name = String.valueOf(swatches.getSObjectType());',
      "Boolean wide = name.endsWith('__c');",
      "SObject spare = (SObject) Type.forName((wide ? name.removeEnd('c') : name) + 'Share').newInstance();",
      "spare.put(wide ? 'ParentId' : name + 'Id', null);",
    ].join(' ');
    const more = 'static void other() { begin([SELECT Id FROM Account]); }';
    const all = namedByText(reader, [helper(body), uses[0] ?? '', more], undefined, {}, {}, OBJECTS);
    // No file holds a share object. That of an account is one that every org has, with `AccountId`.
    expect(all).toEqual({ go: ['none.parentid'], other: [ELSE] });
  });

  it('is that of the records of a list of the class which the code puts into one of its own', () => {
    const rows = 'for (SObject swatch : swatches) { more.add(swatch); } for (SObject tile : more) tile.get(rim);';
    const hue = [
      'List<SObject> swatches; String rim;',
      'public Hue(List<SObject> some, String rim) { swatches = some; this.rim = rim; }',
      `public void run() { List<SObject> more = new List<SObject>(); ${rows} }`,
      'public void begins() { swatches = new List<SObject>(swatches); reads(); }',
      'void reads() { for (SObject swatch : swatches) swatch.get(rim); }',
    ];
    const of = (run: string): readonly string[] => [
      `static void go() { new Hue([SELECT Id FROM Swatch__c], 'Red__c').${run}(); }`,
      `static void other() { new Hue([SELECT Id FROM Tile__c], 'Brim__c').${run}(); }`,
    ];
    const each = { go: ['swatch.red'], other: ['tile.brim'] };
    expect(named(of('run'), hue)).toEqual(each);
    expect(named(of('begins'), hue)).toEqual(each);
  });

  it('is known also where another use gives the class no list', () => {
    const hue = [
      'List<SObject> swatches; public Hue(List<SObject> some) { swatches = some; }',
      'public Hue() { }',
      'public void run() { List<SObject> more = new List<SObject>(); for (SObject swatch : swatches) more.add(swatch); update more; }',
    ];
    const sorter = [
      'static void go() { new Hue([SELECT Id FROM Swatch__c]).run(); }',
      'static void other() { new Hue().run(); }',
    ];
    const classes = { Hue: ['public class Hue {', ...hue, '}'] };
    expect(namedByText(reader, sorter, 'dml', {}, classes, OBJECTS)).toEqual({ go: ['update swatch'] });
  });

  it('stays that of a list of the class which the code gives a list of its own, filled from it', () => {
    const fill = 'for (SObject swatch : swatches) { more.add(swatch); } swatches = more;';
    const hue = [
      'List<SObject> swatches; String rim;',
      'public Hue(List<SObject> some, String rim) { swatches = new List<SObject>(some); this.rim = rim; }',
      `public void run() { List<SObject> more = new List<SObject>(); ${fill} reads(); }`,
      'void reads() { for (SObject swatch : swatches) swatch.get(rim); }',
    ];
    const sorter = [
      "static void go() { new Hue([SELECT Id FROM Swatch__c], 'Red__c').run(); }",
      "static void other() { new Hue([SELECT Id FROM Tile__c], 'Brim__c').run(); }",
    ];
    expect(named(sorter, hue)).toEqual({ go: ['swatch.red'], other: ['tile.brim'] });
  });
});

describe('what one constructor gives the variables of a class that Salesforce runs', () => {
  const uses = (give: (name: string) => string): readonly string[] => [
    `static void go() { System.enqueueJob(new Hue(${give('Swatch__c')})); }`,
    `static void other() { System.enqueueJob(new Hue(${give('Tile__c')})); }`,
  ];
  const hue = (members: string, made: string, run: string): Record<string, readonly string[]> => ({
    Hue: [
      'public class Hue implements Queueable {',
      `String name; ${members}`,
      made,
      `public void execute(QueueableContext context) { ${run} }`,
      '}',
    ],
  });
  const all = (sorter: readonly string[], classes: Record<string, readonly string[]>): string[] | undefined =>
    namedByText(reader, sorter, undefined, {}, classes, OBJECTS)['execute'];

  it.each([
    ['a flag', 'Boolean wide;', "wide = name == 'Swatch__c';", 'wide'],
    ['a text', 'String tone;', "tone = name == 'Swatch__c' ? 'a' : 'b';", "tone == 'a'"],
  ])('goes together in what the class reads, %s and a name', (_, members, gives, asks) => {
    const made = `public Hue(String name) { this.name = name; ${gives} }`;
    const run = `Database.query('SELECT ' + (${asks} ? 'Red__c' : 'Brim__c') + ' FROM ' + name);`;
    expect(
      all(
        uses((name) => `'${name}'`),
        hue(members, made, run),
      ),
    ).toEqual([...SWATCH, ...TILE]);
  });

  it('goes with the records that only some of the uses give', () => {
    const made = [
      'public Hue(List<SObject> swatches, Map<Id, SObject> before) {',
      'this.swatches = swatches; this.before = before;',
      'name = swatches[0].getSObjectType().getDescribe().getName(); }',
    ].join(' ');
    const run =
      "String rim = name == 'Swatch__c' ? 'Red__c' : 'Brim__c'; " +
      'for (SObject swatch : swatches) before.get(swatch.Id).get(rim);';
    const some = (name: string): string =>
      `[SELECT Id FROM ${name}], ${name === 'Swatch__c' ? 'new Map<Id, SObject>([SELECT Id FROM Swatch__c])' : 'null'}`;
    const members = 'List<SObject> swatches; Map<Id, SObject> before;';
    expect(all(uses(some), hue(members, made, run))).toEqual(['swatch.red']);
  });
});
