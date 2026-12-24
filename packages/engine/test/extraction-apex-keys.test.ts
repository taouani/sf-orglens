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
    const { kept, after, handed, assigned, round, field } = namedBy([
      'Set<String> names;',
      `void kept() { ${own} ${more} Set<String> names = own.keySet(); ${loop} }`,
      `void after() { ${own} Set<String> names = own.keySet(); ${more} ${loop} }`,
      `void handed() { ${own} Set<String> names = own.keySet(); more(own); ${loop} }`,
      `void assigned() { ${own} ${more} Set<String> names; names = own.keySet(); ${loop} }`,
      `void round() { ${own} Set<String> names = new Set<String>(own.keySet()); ${more} for (String name : own.keySet()) { ${query('own')} } }`,
      `void field() { ${own} ${more} this.names = own.keySet(); ${loop.replace('names', 'this.names')} }`,
      `void more(${MAP} into) { into.put('Tile__c', new List<String>{ 'Crest__c' }); }`,
    ]);
    const crest = ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.crest'];
    expect({ kept, round }).toEqual({ kept: crest, round: crest });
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

  it('adds to the list of each key', () => {
    expect(
      namedBy([
        `void go() { ${FIELDS} for (String name : fields.keySet()) fields.get(name).add('Crest__c'); for (String name : fields.keySet()) { ${query()} } }`,
      ]),
    ).toEqual({ go: ['none.crest', ...ALL.slice(0, 4), 'tile.brim', 'tile.crest'] });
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
});
