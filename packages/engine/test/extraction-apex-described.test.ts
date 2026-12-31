/**
 * A field that a text names of an object whose describe another text named, as a call that gives a method the names of
 * both (decision record 0238).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { MOST_HELD } from '../src/extraction/apex-texts.ts';
import { namedByText } from './helpers/named-by-text.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const namedBy = (members: readonly string[], beside?: 'place' | 'step'): Record<string, string[]> =>
  namedByText(reader, members, beside);

/** The ways the code gets the map of the fields of an object that the text `o` names. */
const MAPS = [
  'Schema.getGlobalDescribe().get(o).getDescribe().fields.getMap()',
  'Schema.describeSObjects(new List<String>{ o })[0].fields.getMap()',
  'Schema.describeSObjects(new String[]{ o })[0].fields.getMap()',
  'Schema.describeSObjects(new String[]{ o })[0].getSObjectType().getDescribe().fields.getMap()',
];
const [MAP = ''] = MAPS;

describe('a field of an object that a text names', () => {
  it.each(MAPS)('is one of the object that a call gives: %s', (map) => {
    expect(
      namedBy([
        `void use(String o) { Map<String, Schema.SObjectField> all = ${map}; all.get('Red__c').getDescribe(); }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
    expect(
      namedBy([
        `void use(String o, String f) { ${map}.get(f).getDescribe(); }`,
        "void go() { use('Swatch__c', 'Red__c'); use('Tile__c', 'Brim__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('stands where the call gives its name, or at the call that gives only the object', () => {
    expect(
      namedBy(
        [`void use(String o, String f) { ${MAP}.get(f); }`, "void go() { use('Swatch__c', 'Red__c'); }"],
        'place',
      ),
    ).toEqual({ go: ['swatch at 3:18', 'swatch.red at 3:31'] });
    expect(
      namedBy([`void use(String o) { ${MAP}.get('Red__c'); }`, "void go() { use('Swatch__c'); }"], 'place'),
    ).toEqual({
      go: ['swatch at 3:18', 'swatch.red at 3:13'],
    });
  });

  it('is found through a method that hands the object on', () => {
    expect(
      namedBy([
        `void use(String o, String f) { ${MAP}.get(f); }`,
        "void mid(String o) { use(o + '__c', 'Red__c'); }",
        "void go() { mid('Swatch'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });

  it('is found through what the texts of a list and of records of custom metadata name', () => {
    const use = `void use(String o, List<String> all) { Map<String, Schema.SObjectField> map1 = ${MAP}; for (String f : all) map1.get(f).getDescribe(); }`;
    expect(namedBy([use, "void go() { use('Swatch__c', new List<String>{ 'Red__c', 'Blue__c' }); }"])).toEqual({
      go: ['swatch', 'swatch.blue', 'swatch.red'],
    });
    // The object of a record goes with the field of the same record.
    expect(
      namedBy([
        `void use(String o, String f) { ${MAP}.get(f); }`,
        'void go() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt]) use(rule.Of__c, rule.Aim__c); }',
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
    // Its step is that of the name of the field.
    expect(
      namedBy(
        [
          `void use(String o, String f) { ${MAP}.get(f); }`,
          "void go() { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = 'Swatch__c']) use('Swatch__c', rule.Aim__c); }",
        ],
        'step',
      ),
    ).toEqual({ go: ['swatch built', 'swatch.red metadata'] });
    // What the method reads itself of a record is the call's, which gives the object.
    expect(
      namedBy([
        `void use(String o) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = 'Swatch__c']) ${MAP}.get(rule.Aim__c); }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });

  it('is one of the object that the same record names, where a call gives the rest of a name', () => {
    expect(
      namedBy([
        `void use(String rest) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt]) { String o = rule.Of__c + rest; ${MAP}.get(rule.Aim__c); } }`,
        "void go() { use(''); }",
      ])['go'],
    ).toEqual(['swatch', 'swatch.red', 'tile', 'tile.brim']);
  });

  it('is one of each object that the texts of the code name, where the two can go together', () => {
    expect(namedBy([`void go(Boolean b) { String o = b ? 'Swatch__c' : 'Tile__c'; ${MAP}.get('Red__c'); }`])).toEqual({
      go: ['none.red', 'swatch', 'swatch.red', 'tile'],
    });
    // One way of a condition on a parameter gives the one object, and the other way the other.
    expect(
      namedBy([
        `void go(Boolean b) { String o = b ? 'Swatch__c' : 'Tile__c'; String f = b ? 'Red__c' : 'Brim__c'; ${MAP}.get(f); }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('is of the call only where the call gives the object or the field', () => {
    const choice = "void use(Boolean b, String given) { String o = b ? 'Tile__c' : given;";
    expect(namedBy([`${choice} ${MAP}.get('Brim__c'); }`, "void go(Boolean b) { use(b, 'Swatch__c'); }"])).toEqual({
      go: ['none.brim', 'swatch'],
      use: ['tile', 'tile.brim'],
    });
    expect(
      namedBy([`${choice} ${MAP}.get(UserInfo.getName()); }`, "void go(Boolean b) { use(b, 'Swatch__c'); }"]),
    ).toEqual({ go: ['swatch', 'swatch.?'], use: ['! ?', 'tile', 'tile.?'] });
  });

  it('is written by a record that is given its token, where it is one field', () => {
    const kinds = (o: string, field: string): (string | null)[][] => {
      const source = new ApexSource();
      source.object('Swatch__c', '<label>Label</label>');
      for (const name of ['Red__c', 'Blue__c']) source.field('Swatch__c', name, '<type>Text</type>');
      source.object('Tile__c', '<label>Label</label>');
      source.field('Tile__c', 'Red__c', '<type>Text</type>');
      const code = `void go(Boolean b, SObject r) { String o = ${o}; r.put(${MAP}.get(${field}), 'x'); }`;
      source.apexClass('Sorter', ['public class Sorter {', code, '}', ''].join('\n'));
      return analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] })
        .components.flatMap(({ references }) => references)
        .filter(({ to }) => to?.startsWith('CustomField:') === true)
        .map(({ kind, to }) => [kind, to]);
    };
    expect(kinds("b ? 'Swatch__c' : UserInfo.getName()", "'Red__c'")).toEqual([
      ['writes', 'CustomField:swatch__c.red__c'],
    ]);
    // Two texts that name one object lead to one field.
    expect(kinds("b ? 'Swatch__c' : 'SWATCH__C'", "'Red__c'")).toEqual([['writes', 'CustomField:swatch__c.red__c']]);
    expect(kinds("b ? 'Swatch__c' : 'Tile__c'", "'Red__c'")).toEqual([
      ['references', 'CustomField:swatch__c.red__c'],
      ['references', 'CustomField:tile__c.red__c'],
    ]);
  });

  it('is one of the object that the text named when the describe was made', () => {
    expect(
      namedBy([
        `void use(String o) { Map<String, Schema.SObjectField> all = ${MAP}; o = 'Tile__c'; all.get('Red__c').getDescribe(); }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });
});

describe('a field of one of two objects', () => {
  const GO = "void go(Boolean b) { use(b, 'Swatch__c'); }";
  const TOKEN = 'Schema.getGlobalDescribe().get(o)';

  it.each([
    ['tokens', `(b ? ${TOKEN} : Tile__c.SObjectType).getDescribe().fields.getMap()`],
    ['tokens, the known one first', `(b ? Tile__c.SObjectType : ${TOKEN}).getDescribe().fields.getMap()`],
    ['tokens, one where the other is `null`', `(${TOKEN} ?? Tile__c.SObjectType).getDescribe().fields.getMap()`],
    ['describes', `(b ? ${TOKEN}.getDescribe() : Schema.SObjectType.Tile__c).fields.getMap()`],
    ['maps of fields', `(b ? ${MAP} : Schema.SObjectType.Tile__c.fields.getMap())`],
    [
      'lists of describes',
      `(b ? Schema.describeSObjects(new String[]{ o }) : Schema.describeSObjects(new String[]{ 'Tile__c' }))[0].fields.getMap()`,
    ],
  ])('is one of each that the code can take: %s', (_, map) => {
    const { go = [], use = [] } = namedBy([`void use(Boolean b, String o) { ${map}.get('Red__c'); }`, GO]);
    expect(go).toEqual(['swatch', 'swatch.red']);
    expect(use.filter((one) => one !== 'tile')).toEqual(['none.red']);
  });

  it('is one of each of two tokens that the code writes, and of one where the other is not known', () => {
    const FIELD = ".getDescribe().fields.getMap().get('Red__c')";
    expect(namedBy([`void go(Boolean b) { (b ? Tile__c.SObjectType : Swatch__c.SObjectType)${FIELD}; }`])).toEqual({
      go: ['none.red', 'swatch.red'],
    });
    expect(
      namedBy([`void go(Boolean b, SObject r) { (b ? Swatch__c.SObjectType : r.getSObjectType())${FIELD}; }`]),
    ).toEqual({
      go: ['! red', 'swatch.red'],
    });
    expect(namedBy([`void go(Boolean b) { (b ? Swatch__c.SObjectType : null)${FIELD}; }`])).toEqual({
      go: ['swatch.red'],
    });
  });

  it.each([
    [
      'the describe of a record',
      'Schema.SObjectType.Swatch__c',
      'i.getSObjectType().getDescribe()',
      '.fields.getMap()',
    ],
    ['a token that a lookup gives', 'Swatch__c.SObjectType', 'f.getReferenceTo()[0]', '.getDescribe().fields.getMap()'],
    ['a map that is a parameter', 'Schema.SObjectType.Swatch__c.fields.getMap()', 'm', ''],
  ])('is said to be one of another where the type of the other way says no object: %s', (_, known, other, map) => {
    const go = (of: string): Record<string, string[]> =>
      namedBy([
        `void go(Boolean b, Id i, Schema.DescribeFieldResult f, Map<String, Schema.SObjectField> m) { (${of})${map}.get('Red__c'); }`,
      ]);
    expect(go(`b ? ${known} : ${other}`)).toEqual({ go: ['! red', 'swatch.red'] });
    expect(go(`b ? ${other} : ${known}`)).toEqual({ go: ['! red', 'swatch.red'] });
  });

  it('is of the way that gives the object where the other gives `null`', () => {
    const go = (token: string): Record<string, string[]> =>
      namedBy([
        `void go(Boolean b) { Schema.SObjectType o = ${token}; String f = b ? 'Brim__c' : 'Red__c'; if (o != null) o.getDescribe().fields.getMap().get(f); }`,
      ]);
    expect(go('b ? Tile__c.SObjectType : null')).toEqual({ go: ['tile.brim'] });
    expect(go('b ? null : Swatch__c.SObjectType')).toEqual({ go: ['swatch.red'] });
  });

  it('is of the way that the call takes', () => {
    const use = `void use(String o) { (o == 'Tile__c' ? Tile__c.SObjectType : ${TOKEN}).getDescribe().fields.getMap().get('Brim__c'); }`;
    expect(namedBy([use, "void go() { use('Tile__c'); }"])).toEqual({ use: ['tile.brim'] });
    expect(namedBy([use, "void go() { use('Swatch__c'); }"])).toEqual({
      go: ['none.brim', 'swatch'],
      use: ['tile.brim'],
    });
    const list = (name: string): string => `Schema.describeSObjects(new String[]{ ${name} })`;
    const lists = `void use(String o) { (o == 'Tile__c' ? ${list("'Tile__c'")} : ${list('o')})[0].fields.getMap().get('Brim__c'); }`;
    expect(namedBy([lists, "void go() { use('Tile__c'); }"])).toEqual({ use: ['tile', 'tile.brim'] });
  });

  it('follows as many fields of each object as of one', () => {
    const names = Array.from({ length: 10 }, (_, index) => `k == ${String(index)} ? 'Pale${String(index)}__c' : `);
    const read = namedBy([
      `void use(Integer k, String o) { ${MAP.replace('get(o)', "get(k == 0 ? 'Tile__c' : o)")}.get(${names.join('')}'Red__c'); }`,
      "void go(Integer k) { use(k, 'Swatch__c'); }",
    ]);
    expect(read['go']).toHaveLength(12);
    expect(read['go']).toContain('swatch.red');
    expect(read['use']).toHaveLength(12);
    expect(read['use']).toContain('none.red');
  });
});

describe('a list of describes', () => {
  const LIST = 'List<Schema.DescribeSObjectResult> all = Schema.describeSObjects(new String[]{ o });';
  const GO = "void go() { use('Swatch__c'); }";

  it('holds the object that the text names where the code only reads it', () => {
    expect(
      namedBy([
        `void use(String o) { ${LIST} for (Schema.DescribeSObjectResult one : all) one.fields.getMap().get('Red__c'); all[0].fields.getMap().get('Blue__c'); }`,
        GO,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.blue', 'swatch.red'] });
  });

  it.each([
    ['adds to it', 'all.addAll(others());', '! red'],
    // The object that the code names, which has no such field (decision record 0257).
    ['sets an item of it', 'all[0] = Schema.SObjectType.Tile__c;', 'none.red'],
    ['hands it on', 'keep(all);', '! red'],
  ])('can hold another object too where the code %s', (_, changes, other) => {
    const FIELD = "all[0].fields.getMap().get('Red__c');";
    expect(namedBy([`void use(String o) { ${LIST} ${changes} ${FIELD} }`, GO])).toEqual({
      go: ['swatch', 'swatch.red'],
      use: [other],
    });
    expect(namedBy([`void go() { ${LIST.replace('{ o }', "{ 'Swatch__c' }")} ${changes} ${FIELD} }`])).toEqual({
      go: [other, 'swatch', 'swatch.red'].sort(),
    });
  });

  it('does not say which of several objects one of its describes is of', () => {
    expect(
      namedBy([
        "void use(String o) { Schema.describeSObjects(new List<String>{ 'Swatch__c', o })[1].fields.getMap().get('Brim__c'); }",
        "void go() { use('Tile__c'); }",
      ]),
    ).toEqual({ go: ['tile'], use: ['! brim', 'swatch'] });
  });
});

describe('what is not known of the object or of the field', () => {
  it('is one of the texts that name the object: the field is one of the other, and is not followed too', () => {
    expect(
      namedBy([`void go(Boolean b) { String o = b ? 'Swatch__c' : UserInfo.getName(); ${MAP}.get('Red__c'); }`]),
    ).toEqual({ go: ['! ?', '! red', 'swatch', 'swatch.red'] });
    // An empty text names no object.
    expect(namedBy([`void go() { String o = ''; ${MAP}.get('Red__c'); }`])).toEqual({ go: ['! ?', '! red'] });
  });

  it('are the objects beyond the first of many', () => {
    const names = Array.from({ length: MOST_HELD }, (_, index) => `'Swatch${String(index)}__c'`).join(', ');
    expect(
      namedBy([`void go() { for (String o : new List<String>{ 'Swatch__c', ${names} }) ${MAP}.get('Red__c'); }`])['go'],
    ).toEqual(expect.arrayContaining(['! ?', '! red', 'swatch', 'swatch.red']));
  });

  it('is the object of a call: the field is not followed', () => {
    const use = `void use(String o, String f) { ${MAP}.get(f); }`;
    expect(namedBy([use, "void go() { use(UserInfo.getName(), 'Red__c'); }"])).toEqual({ go: ['! ?', '! red'] });
    expect(namedBy([`void use(String o) { ${MAP}.get('Red__c'); }`, 'void go() { use(UserInfo.getName()); }'])).toEqual(
      { go: ['! ?', '! red'] },
    );
  });

  it('is the field of a call: it is one of the object', () => {
    const use = `void use(String o, String f) { ${MAP}.get(f); }`;
    expect(namedBy([use, "void go() { use('Swatch__c', UserInfo.getName()); }"], 'place')).toEqual({
      go: ['swatch at 3:18', 'swatch.? at 3:39'],
    });
    expect(namedBy([use, 'void go() { use(UserInfo.getName(), UserInfo.getName()); }'])).toEqual({ go: ['! ?'] });
  });

  it('is the field of the method: the call says of which object it is one', () => {
    expect(
      namedBy([`void use(String o) { ${MAP}.get(UserInfo.getName()); }`, "void go() { use('Swatch__c'); }"], 'place'),
    ).toEqual({ go: ['swatch at 3:18', 'swatch.? at 3:18'], use: ['! ? at 2:99'] });
    // Where the call does not know the object, it says that, and nothing of the field.
    expect(
      namedBy(
        [`void use(String o) { ${MAP}.get(UserInfo.getName()); }`, 'void go() { use(UserInfo.getName()); }'],
        'place',
      ),
    ).toEqual({ go: ['! ? at 3:26'], use: ['! ? at 2:99'] });
  });

  it('is the object of the method: the field is not followed where the call gives it, and else in the method', () => {
    const map = MAP.replace('get(o)', 'get(UserInfo.getName())');
    expect(namedBy([`void use(String f) { ${map}.get(f); }`, "void go() { use('Red__c'); }"])).toEqual({
      go: ['! red'],
      use: ['! ?'],
    });
    expect(namedBy([`void use(String f) { ${map}.get('Red__c'); }`, "void go() { use('Red__c'); }"])).toEqual({
      use: ['! ?', '! red'],
    });
  });

  it('is said by a method that code outside the snapshot can call too', () => {
    expect(
      namedBy([
        `@AuraEnabled public static void use(String o) { ${MAP}.get('Red__c'); }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'], use: ['! ?', '! red'] });
  });

  it('is which of several objects a describe is of', () => {
    expect(
      namedBy([
        "void go() { Schema.describeSObjects(new List<String>{ 'Swatch__c', 'Tile__c' })[0].fields.getMap().get('Red__c'); }",
      ]),
    ).toEqual({ go: ['! red', 'swatch', 'tile'] });
    expect(
      namedBy([
        "void use(String a, String b) { Schema.describeSObjects(new List<String>{ a, b })[0].fields.getMap().get('Red__c'); }",
        "void go() { use('Swatch__c', 'Tile__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'tile'], use: ['! red'] });
  });
});

describe('a list or a map that has the name of the fields of a describe', () => {
  const read = (all: string): string =>
    `Map<String, Schema.SObjectField> map1 = ${MAP}; for (String f : ${all}) map1.get(f).getDescribe();`;

  it('is followed as one of any other name', () => {
    expect(
      namedBy([
        `void use(List<String> fields, String o) { ${read('fields')} }`,
        "void go() { use(new List<String>{ 'Red__c' }, 'Swatch__c'); }",
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
    expect(
      namedBy([
        `void go() { String o = 'Swatch__c'; List<String> fields = new List<String>{ 'Red__c' }; ${read('fields')} }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
    expect(
      namedBy([
        `void go() { String o = 'Swatch__c'; Map<String, List<String>> fields = new Map<String, List<String>>{ 'k' => new List<String>{ 'Red__c' } }; ${read("fields.get('k')")} }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
    expect(
      namedBy([
        "List<String> fields = new List<String>{ 'Red__c' };",
        `void go() { String o = 'Swatch__c'; ${read('fields')} }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });

  it('is not followed where the code hands it on as a variable of another object', () => {
    expect(
      namedBy([
        "List<String> fields = new List<String>{ 'Red__c' };",
        'static void fill(Sorter other) { Filler.fill(other.fields); }',
        `void go() { String o = 'Swatch__c'; ${read('fields')} }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.?'] });
  });
});

describe('a field that a text names in a map of fields of which nothing says the object (decision record 0240)', () => {
  const FIELDS = 'Map<String, Schema.SObjectField>';
  const OF_SWATCH = 'Schema.SObjectType.Swatch__c.fields.getMap()';

  it.each([
    ['given after its declaration', [`void go() { ${FIELDS} all; all = ${OF_SWATCH}; all.get('Red__c'); }`]],
    ['that a method gives back', [`${FIELDS} all() { return ${OF_SWATCH}; }`, "void go() { all().get('Red__c'); }"]],
    ['in another map', [`Map<String, ${FIELDS}> all;`, "void go() { all.get('Swatch__c').get('Red__c'); }"]],
    ['of describes', ['Map<String, Schema.DescribeFieldResult> all;', "void go() { all.get('Red__c').getLabel(); }"]],
    ['from objects', ['Map<Object, Schema.SObjectField> all;', "void go() { all.get('Red__c'); }"]],
    ['of a parameter', [`void go(${FIELDS} all, Swatch__c s) { s.get(all.get('Red__c')); }`]],
  ])('is said not to be followed: a map %s', (_, members) => {
    expect(namedBy(members)).toEqual({ go: ['! red'] });
  });

  it('is one of the object where a variable of the class keeps it, and of others too where the code can put them in', () => {
    const kept = [`${FIELDS} all = ${OF_SWATCH};`, "void go() { all.get('Red__c'); }"];
    expect(namedBy(kept)).toEqual({ go: ['swatch.red'] });
    for (const more of [
      "void more(Schema.SObjectField one) { all.put('Brim__c', one); }",
      'void more(Schema.SObjectType one) { all = one.getDescribe().fields.getMap(); }',
    ]) {
      expect(namedBy([...kept, more])).toEqual({ go: ['! red', 'swatch.red'] });
    }
  });

  it('is said where the call gives the name, and to be not known where nothing gives it', () => {
    expect(
      namedBy([`void use(${FIELDS} all, String f) { all.get(f); }`, `void go() { use(${OF_SWATCH}, 'Red__c'); }`]),
    ).toEqual({ go: ['! red'] });
    expect(namedBy([`void go(${FIELDS} all, Swatch__c s) { all.get(s.Name); }`])).toEqual({ go: ['! ?'] });
  });

  it('is said in a copy of the map of an object, into which the code can put other fields', () => {
    for (const copy of ['clone', 'deepClone']) {
      expect(
        namedBy([
          `void go() { ${FIELDS} all = ${OF_SWATCH}.${copy}(); all.putAll(Schema.SObjectType.Tile__c.fields.getMap());`,
          "    all.get('Brim__c'); }",
        ]),
      ).toEqual({ go: ['! brim'] });
      // The names of the objects are the same in a copy.
      expect(
        namedBy([`void go() { Schema.getGlobalDescribe().${copy}().get('Swatch__c').newSObject().get('Red__c'); }`]),
      ).toEqual({ go: ['swatch', 'swatch.red'] });
      // A variable of a class that keeps a copy is one that keeps the map (decision records 0112 and 0258).
      expect(
        namedBy([
          `Map<String, Schema.SObjectType> all = Schema.getGlobalDescribe().${copy}();`,
          "void go() { all.get('Swatch__c'); }",
        ]),
      ).toEqual({ go: ['swatch'] });
    }
  });

  it('says nothing of a map that holds something else or has another key, or where the code takes no field', () => {
    expect(
      namedBy([
        'Map<String, Swatch__c> rows;',
        'Map<Id, Schema.SObjectField> byId;',
        'Map<Integer, Schema.SObjectField> byPlace;',
        'Map<Swatch__c, Schema.SObjectField> byRow;',
        `${FIELDS} all;`,
        'void other(Id one, Integer at, Swatch__c s) { byId.get(one); byPlace.get(at); byPlace.get(0); byRow.get(s); }',
        "void go() { rows.get('Red__c'); if (all.containsKey('Red__c')) { all.remove('Red__c'); } }",
      ]),
    ).toEqual({});
  });
});
