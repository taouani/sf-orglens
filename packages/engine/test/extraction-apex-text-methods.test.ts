/** Methods of a text that give a part of it, another text or a list of its parts (decision record 0258). */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** What each method names, also what it writes by DML: `insert swatch`. */
const namedBy = (...members: readonly string[]): Record<string, string[]> => namedByText(reader, members, 'dml');

describe('a method of a text', () => {
  it('is worked out where the text is known', () => {
    expect(
      namedBy(
        "void run(Swatch__c one) { String field = 'xxBlue__c'; one.get(field.substring(2)); one.get('Swatch__c.Red__c'.substringAfter('.')); }",
        "void more(Swatch__c one) { one.get('red__c'.capitalize()); one.get('xxBlue__c'.right(7)); one.get('Red__c;Blue__c'.split(';')[1]); }",
      ),
    ).toEqual({ more: ['swatch.blue', 'swatch.red'], run: ['swatch.blue', 'swatch.red'] });
  });

  it('is worked out at the call where a parameter is the text', () => {
    expect(
      namedBy(
        "void replaced(String path, Swatch__c one) { one.get(path.replace('x', 'e')); }",
        "void split(String path, Swatch__c one) { one.get(path.split('-').get(0)); }",
        "void run(Swatch__c one) { replaced('Rxd__c', one); split('Blue__c-1', one); }",
        "void last(String path, SObject one) { if (path.contains('.')) { String field = path.substringAfterLast('.'); one.get(field); } }",
        "void go() { last('Tile__c.Brim__c', new Tile__c()); }",
      ),
    ).toEqual({ go: ['tile.brim'], run: ['swatch.blue', 'swatch.red'] });
  });

  it('is worked out of the name of the object of a record, and of what a variable of a class keeps', () => {
    expect(
      namedBy(
        'String kept;',
        "void give(SObject one) { kept = String.valueOf(one.getSObjectType()).removeEnd('__c'); }",
        "void run() { Database.query('SELECT Red__c FROM ' + kept.trim() + '__c'); }",
        'void go() { give(new Swatch__c()); run(); }',
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'] });
  });

  it('that is not one of those leaves what is made of it not known', () => {
    expect(namedBy("void run(Swatch__c one) { one.get('Red__c'.reverse()); one.get('Red__c'.repeat(2)); }")).toEqual({
      run: ['swatch.?'],
    });
  });
});

describe('a list that a text is split into', () => {
  it('gives each part to a loop, to the item at a place and to a text that joins them', () => {
    expect(
      namedBy(
        "void run(Swatch__c one) { for (String field : 'Red__c;Blue__c'.split(';')) one.get(field); }",
        "void joined() { Database.query('SELECT ' + String.join('Red__c-Blue__c'.split('-'), ', ') + ' FROM Swatch__c'); }",
        "void use(String fields, Swatch__c one) { for (String field : fields.split(',')) { one.get(field.trim()); } }",
        "void go(Swatch__c one) { use('Red__c, Blue__c', one); }",
      ),
    ).toEqual({
      go: ['swatch.blue', 'swatch.red'],
      joined: ['swatch', 'swatch.blue', 'swatch.red'],
      run: ['swatch.blue', 'swatch.red'],
    });
  });

  it('is a list that the code adds to', () => {
    expect(
      namedBy(
        "void use(String path, Swatch__c one) { List<String> fields = path.split('-'); fields.add('Red__c'); for (String field : fields) one.get(field); }",
        "void run(Swatch__c one) { use('Blue__c', one); }",
      ),
    ).toEqual({ run: ['swatch.blue'], use: ['swatch.red'] });
  });

  it('is split by a pattern of characters, and by no other pattern', () => {
    expect(
      namedBy(
        "void use(String path, Swatch__c one) { one.get(path.split('[,;]')[1]); one.get(path.substringBetween(',', ';')); }",
        "void run(Swatch__c one) { use('RED__C,Blue__c;x', one); }",
        "void other(Swatch__c one) { one.get('Red__c1Blue__c'.split('\\\\d+')[0]); }",
      ),
    ).toEqual({ other: ['swatch.red'], run: ['swatch.blue'] });
  });
});
