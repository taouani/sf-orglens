/**
 * The keys of a map of texts to lists of texts, and the list that goes with each (decision record 0239).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const namedBy = (members: readonly string[]): Record<string, string[]> => namedByText(reader, members);

const MAP = 'Map<String, List<String>>';
/** A map of the names of two objects to the names of their fields, called `fields`. */
const FIELDS = `${MAP} fields = new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c', 'Blue__c' }, 'Tile__c' => new List<String>{ 'Brim__c' } };`;
/** A query of the fields that `map` holds of the object `name`. */
const query = (map = 'fields', name = 'name'): string =>
  `Database.query('SELECT ' + String.join(${map}.get(${name}), ', ') + ' FROM ' + ${name});`;
/** What a query of each object of `FIELDS` with its own fields names: no field that the other object lacks. */
const ALL = ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim'];

describe('a loop through the keys of a map', () => {
  it('gives the names of the keys, each with the list of that key', () => {
    expect(
      namedBy([
        FIELDS,
        `void ofvariable() { for (String name : fields.keySet()) { ${query()} } }`,
        `void ofthis() { for (String name : this.fields.keySet()) { ${query('this.fields')} } }`,
        `void ofmember() { ${FIELDS.replace('fields', 'own')} for (String name : own.keySet()) { ${query('own')} } }`,
        "void byeach() { for (String name : fields.keySet()) for (String one : fields.get(name)) Database.query('SELECT ' + one + ' FROM ' + name); }",
        'void byget(SObject record) { for (String name : fields.keySet()) { SObject one = Schema.getGlobalDescribe().get(name).newSObject(); } }',
      ]),
    ).toEqual({ ofvariable: ALL, ofthis: ALL, ofmember: ALL, byeach: ALL, byget: ['swatch', 'tile'] });
  });

  it('gives them of a list or a set that the keys are copied into', () => {
    const go = (keys: string, name = 'name'): string => `for (String ${name} : ${keys}) { ${query('fields', name)} }`;
    expect(
      namedBy([
        FIELDS,
        'Set<String> others;',
        'List<String> ordered = new List<String>();',
        "Sorter() { others = new Set<String>(fields.keySet()); others.remove('Tile__c'); ordered.addAll(fields.keySet()); }",
        `void ofset() { ${go('others')} }`,
        `void oflist() { ${go('this.ordered')} }`,
        `void ofcopy() { List<String> names = new List<String>(fields.keySet()); ${go('names')} }`,
        `void ofown() { ${FIELDS.replace('fields', 'own')} Set<String> names = new Set<String>(own.keySet()); ${go('names')} }`,
        `void written() { ${go("new List<String>{ 'Tile__c', 'Swatch__c' }")} }`,
      ]),
      // A key that the code takes out again counts too, as any item does (decision record 0235).
    ).toEqual({ ofset: ALL, oflist: ALL, ofcopy: ALL, ofown: ALL, written: ALL });
  });

  it('gives them of the set that `keySet` gives, unless the map can be given another key after it', () => {
    const own = FIELDS.replace('fields', 'own');
    const loop = `for (String name : names) { ${query('own')} }`;
    const more = "own.put('Tile__c', new List<String>{ 'Crest__c' });";
    const { kept, after, handed, assigned, round, field, only, asked, copied, apart } = namedBy([
      'Set<String> names;',
      `void kept() { ${own} ${more} Set<String> names = own.keySet(); ${loop} }`,
      `void after() { ${own} Set<String> names = own.keySet(); ${more} ${loop} }`,
      `void handed() { ${own} Set<String> names = own.keySet(); more(own); ${loop} }`,
      `void assigned() { ${own} ${more} Set<String> names; names = own.keySet(); ${loop} }`,
      `void round() { ${own} Set<String> names = new Set<String>(own.keySet()); ${more} for (String name : own.keySet()) { ${query('own')} } }`,
      `void only() { ${own} for (String name : own.keySet()) { ${query('own')} } ${more} }`,
      `void asked() { ${own} if (own.keySet().size() > 1) ${more} for (String name : own.keySet()) { ${query('own')} } }`,
      `void apart(Boolean b) { ${own} if (b) { own.put('Pale__c', new List<String>{ 'Deep__c' }); } else { for (String name : own.keySet()) Schema.getGlobalDescribe().get(name); } }`,
      `void copied() { ${own} List<String> names = new List<String>(); ${more} names.addAll(own.keySet()); ${loop} }`,
      `void field() { ${own} ${more} this.names = own.keySet(); ${loop.replace('names', 'this.names')} }`,
      `void more(${MAP} into) { into.put('Tile__c', new List<String>{ 'Crest__c' }); }`,
    ]);
    const crest = ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.crest'];
    expect({ kept, round, only, asked, copied, apart }).toEqual({
      // The map holds no other key where the loop runs.
      apart: ['swatch', 'tile'],
      copied: crest,
      kept: crest,
      round: crest,
      only: ALL,
      asked: ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim', 'tile.crest'],
    });
    expect({ after, handed, assigned, field }).toEqual({
      ...{ after: ['! ?'], handed: ['! ?'], assigned: ['! ?'], field: ['! ?'] },
    });
  });

  it('gives those that any code of the class puts in the map', () => {
    expect(
      namedBy([
        `${MAP} fields = new ${MAP}();`,
        `${MAP} copied = new ${MAP}();`,
        "Sorter() { fields.put('Swatch__c', new List<String>()); add('Tile__c', 'Brim__c'); }",
        "void more() { fields.get('Swatch__c').add('Red__c'); }",
        'void add(String name, String field) { fields.put(name, new List<String>{ field }); }',
        'void copy() { for (String name : fields.keySet()) copied.put(name, new List<String>(fields.get(name))); }',
        `void go() { for (String name : fields.keySet()) { ${query()} } }`,
        `void ofcopied() { for (String name : copied.keySet()) { ${query('copied')} } }`,
      ]),
    ).toMatchObject({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('gives a copy of one list to two keys, and not to a third', () => {
    const lists =
      "'Swatch__c' => new List<String>(names), 'Tile__c' => new List<String>{ 'Brim__c' }, 'Swatch__c ' => new List<String>(names)";
    expect(
      namedBy([
        "List<String> names = new List<String>{ 'Red__c' };",
        `void go() { ${MAP} own = new ${MAP}{ ${lists} }; for (String name : own.keySet()) for (String one : own.get(name)) Database.query('SELECT ' + one + ' FROM ' + name); }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('adds to the list of each key', () => {
    expect(
      namedBy([
        `void go() { ${FIELDS} for (String name : fields.keySet()) fields.get(name).add('Crest__c'); for (String name : fields.keySet()) { ${query()} } }`,
      ]),
    ).toEqual({ go: ['none.crest', ...ALL.slice(0, 4), 'tile.brim', 'tile.crest'] });
  });

  it('does not know them where one of them is not known, or is what a call gives', () => {
    const own = FIELDS.replace('fields', 'own');
    const loop = 'for (String name : own.keySet()) Schema.getGlobalDescribe().get(name);';
    expect(
      namedBy([
        `void lost() { ${own} own.put(UserInfo.getName(), new List<String>{ 'Red__c' }); ${loop} }`,
        `void use(String key) { ${MAP} own = new ${MAP}(); own.put(key, new List<String>{ 'Red__c' }); ${loop} }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ lost: ['! ?'], use: ['! ?'] });
  });

  it('does not know those of a map that a call gives, also where the method puts some in', () => {
    const { use = [], go } = namedBy([
      `void use(${MAP} some) { some.put('Swatch__c', new List<String>{ 'Red__c' }); for (String name : some.keySet()) { ${query('some')} } }`,
      `void go() { use(new ${MAP}{ 'Tile__c' => new List<String>{ 'Brim__c' } }); }`,
    ]);
    expect(use).toContain('! ?');
    expect(go).toBeUndefined();
  });

  it('says that others can be there where the code puts one in that is not known', () => {
    expect(
      namedBy([
        `${MAP} fields = new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c' } };`,
        "void put(SObject record) { fields.put(String.valueOf(record), new List<String>{ 'Blue__c' }); }",
        `void go() { for (String name : fields.keySet()) { ${query()} } }`,
      ])['go'],
    ).toEqual(['! ?', '! red', 'swatch', 'swatch.?', 'swatch.red']);
  });
});

describe('a key of which only some are known', () => {
  it('gives the lists of those, and says that others can be there', () => {
    const own = FIELDS.replace('fields', 'own');
    const many = Array.from({ length: 20 }, (_, index) => `'Shade${String(index)}__c' => new List<String>{ 'Red__c' }`);
    const {
      some,
      held,
      beyond = [],
    } = namedBy([
      FIELDS,
      `void held(Boolean b) { String name = b ? 'Swatch__c' : UserInfo.getName(); Database.query('SELECT ' + String.join(fields.get(name), ', ') + ' FROM Swatch__c'); }`,
      `void some(Boolean b) { ${own} String name = b ? 'Swatch__c' : UserInfo.getName(); Database.query('SELECT ' + String.join(own.get(name), ', ') + ' FROM Swatch__c'); }`,
      `void beyond() { ${MAP} own = new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c' }, ${many.join(', ')} }; for (String name : own.keySet()) { ${query('own')} } }`,
    ]);
    const each = ['swatch', 'swatch.?', 'swatch.blue', 'swatch.red'];
    expect({ some, held }).toEqual({ some: each, held: each });
    expect(beyond).toEqual(expect.arrayContaining(['! ?', 'swatch', 'swatch.red']));
  });

  it('does not know the lists of the map after one is added to that can be of any key', () => {
    const { of, other } = namedBy([
      `void of(Boolean b) { ${FIELDS} String name = b ? 'Swatch__c' : UserInfo.getName(); fields.get(name).add('Crest__c'); ${query('fields', "'Tile__c'")} }`,
      `void other(Boolean b) { ${FIELDS} String name = b ? 'Swatch__c' : 'Pale__c'; fields.get(name).add('Crest__c'); ${query('fields', "'Tile__c'")} }`,
    ]);
    expect({ of, other }).toEqual({ of: ['tile', 'tile.?'], other: ['tile', 'tile.brim'] });
  });
});

describe('a key that a call gives', () => {
  const USE = `void use(String name) { ${query()} }`;

  it('goes with the list of that key, and with no other', () => {
    expect(
      namedBy([
        FIELDS,
        'void go() { for (String name : fields.keySet()) use(name); }',
        "void bylist() { for (String name : new List<String>{ 'Swatch__c', 'Tile__c' }) use(name); }",
        USE,
      ]),
    ).toEqual({ go: ALL, bylist: ALL });
  });

  it('goes with it where the call gives the map too, or the list, or each item of the list', () => {
    const NAMES = "new List<String>{ 'Swatch__c', 'Tile__c' }";
    expect(
      namedBy([
        FIELDS,
        `void go() { ${FIELDS.replace('fields', 'own')} for (String name : ${NAMES}) use(name, own); }`,
        `void ofvariable() { for (String name : ${NAMES}) use(name, fields); }`,
        `void use(String name, ${MAP} map) { ${query('map')} }`,
        'void oflist() { for (String name : fields.keySet()) read(name, fields.get(name)); }',
        "void read(String name, List<String> some) { Database.query('SELECT ' + String.join(some, ', ') + ' FROM ' + name); }",
        'void ofeach() { for (String name : fields.keySet()) for (String one : fields.get(name)) see(name, one); }',
        "void see(String name, String one) { Database.query('SELECT ' + one + ' FROM ' + name); }",
      ]),
    ).toEqual({ go: ALL, ofvariable: ALL, oflist: ALL, ofeach: ALL });
  });

  it('goes with itself where the method uses it more than once', () => {
    expect(
      namedBy([
        "void go() { for (String one : new List<String>{ 'Red', 'Blue' }) use(one); }",
        "void use(String one) { Database.query('SELECT ' + one + '__c FROM Swatch__c WHERE ' + one + '__c = 1 ORDER BY Not' + one + '__c'); }",
      ]),
    ).toEqual({ go: ['none.notblue', 'none.notred', 'swatch.blue', 'swatch.red'], use: ['swatch'] });
  });

  it('goes with every text of another parameter that the method uses more than once', () => {
    const each = (name: string, ...items: string[]): string =>
      `for (String ${name} : new List<String>{ ${items.map((item) => `'${item}'`).join(', ')} })`;
    const { go, joined } = namedBy([
      `void go() { ${each('a', 'Red', 'Blue')} ${each('b', 'Deep', 'Pale')} use(a, b); }`,
      "void use(String a, String b) { Database.query('SELECT ' + a + b + '__c, Not' + a + b + '__c FROM Swatch__c'); }",
      `void joined() { ${each('a', 'Red', 'Blue')} join(a, new List<String>{ 'And', '__c' }); }`,
      "void join(String a, List<String> ends) { Database.query('SELECT ' + a + String.join(ends, a) + ' FROM Swatch__c'); }",
    ]);
    const made = [
      'bluedeep',
      'bluepale',
      'notbluedeep',
      'notbluepale',
      'notreddeep',
      'notredpale',
      'reddeep',
      'redpale',
    ];
    expect(go).toEqual(made.map((one) => `none.${one}`));
    expect(joined).toEqual(['none.blueandblue', 'none.redandred']);
  });

  it('goes with its list also where the method uses the list alone before', () => {
    const { go, own } = namedBy([
      FIELDS,
      "void go() { for (String name : new List<String>{ 'Swatch__c', 'Tile__c' }) use(name, fields); }",
      `void own() { ${FIELDS.replace('fields', 'own')} for (String name : new List<String>{ 'Swatch__c', 'Tile__c' }) use(name, own); }`,
      `void use(String name, ${MAP} some) { Database.query('SELECT ' + String.join(some.get(name), ', ') + ' FROM Swatch__c'); ${query('some')} }`,
    ]);
    // The first query reads the field of the other object from this one, as the code does.
    const each = ['none.brim', ...ALL];
    expect({ go, own }).toEqual({ go: each, own: each });
  });

  it('is told from the texts of another call of the same method', () => {
    const each = (name: string, ...items: string[]): string =>
      `for (String ${name} : new List<String>{ ${items.map((item) => `'${item}'`).join(', ')} })`;
    expect(
      namedBy([
        "String twice(String one) { return one + '__c, Not' + one + '__c'; }",
        `void go() { ${each('a', 'Red', 'Blue')} ${each('b', 'Red', 'Blue', 'Deep')} Database.query('SELECT ' + twice(a) + ', ' + twice(b) + ' FROM Swatch__c'); }`,
      ]),
    ).toEqual({
      go: ['none.deep', 'none.notblue', 'none.notdeep', 'none.notred', 'swatch', 'swatch.blue', 'swatch.red'],
    });
  });
});
