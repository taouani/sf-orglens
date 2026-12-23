/**
 * A query or a search of which a method writes a part and a call gives another: each name is told once, by the method
 * where the method alone says it, and by the call where the call has a part in it (decision record 0234).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { type Text, composed, withoutGiven } from '../src/extraction/apex-texts.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** What the method `use` with this query of its parameter `p`, and the method `any` that calls it, read. */
const read = (query: string, given: string, run = 'Database.query'): Record<string, string[]> =>
  fieldsReadBy(reader, [`private void use(String p) { ${run}(${query}); }`, `void any() { use(${given}); }`]);

/** What each method reads by a name in a text, where three objects refer to each other. */
const namedBy = (query: string, given: string, run = 'Database.query'): Record<string, string[]> => {
  const source = new ApexSource();
  const lookup = (to: string, children: string): string =>
    `<type>Lookup</type><referenceTo>${to}</referenceTo><relationshipName>${children}</relationshipName>`;
  source.object('Swatch__c', '<label>Swatch</label>');
  source.object('Tile__c', '<label>Tile</label>');
  source.object('Tint__c', '<label>Tint</label>');
  for (const field of ['Red__c', 'Green__c']) source.field('Swatch__c', field, '<type>Text</type>');
  source.field('Tint__c', 'Red__c', '<type>Text</type>');
  source.field('Swatch__c', 'Tint__c', lookup('Tint__c', 'Shades'));
  source.field('Swatch__c', 'Tile__c', lookup('Tile__c', 'Swatches'));
  source.field('Tile__c', 'Swatch__c', lookup('Swatch__c', 'Tiles'));
  source.apexClass(
    'Sorter',
    `public class Sorter {\nprivate void use(String p) { ${run}(${query}); }\nvoid any() { use(${given}); }\n}\n`,
  );
  const analysis = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
  expect(analysis.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  return Object.fromEntries(
    analysis.components.flatMap(({ key, references }) => {
      const method = /#method:([a-z]+)/.exec(key)?.[1];
      const names = references.flatMap(({ to, attrs }) =>
        attrs?.['via'] === 'text' ? [String(to).replace(/^Custom(?:Object|Field):/, '')] : [],
      );
      return method === undefined ? [] : [[method, [...new Set(names)].sort()]];
    }),
  );
};

describe('a query that a method and its call write together', () => {
  it('names at the call each name of which the call gives a part', () => {
    expect(read("'SELECT Gre' + p + ' FROM Swatch__c'", "'en__c'")).toEqual({ any: ['green'] });
    expect(read("'SELECT ' + p + 'en__c FROM Swatch__c'", "'Gre'")).toEqual({ any: ['green'] });
    expect(read("'SELECT Red__c, Gre' + p + ' FROM Swatch__c'", "'en__c'")).toEqual({ use: ['red'], any: ['green'] });
    expect(read("'SELECT Green__c FROM ' + p + '__c WHERE Red__c = null'", "'Swatch'")).toEqual({
      any: ['green', 'red'],
    });
    expect(read("'SELECT Green__c FROM Swa' + p + ' WHERE Red__c = null'", "'tch__c'")).toEqual({
      any: ['green', 'red'],
    });
    expect(read("'FIND {x} RETURNING Swatch__c(Gre' + p + ')'", "'en__c'", 'Search.query')).toEqual({ any: ['green'] });
    expect(read("'FIND {x} RETURNING Swat' + p + '(Red__c)'", "'ch__c'", 'Search.query')).toEqual({ any: ['red'] });
  });

  it('names at the call a name beside a part for which the call gives an empty text', () => {
    // The prefix of a namespace, which an org without one leaves empty.
    expect(
      read("'SELECT ' + p + 'Green__c, ' + p + 'Red__c FROM ' + p + 'Swatch__c WHERE ' + p + 'Blue__c = null'", "''"),
    ).toEqual({ any: ['blue', 'green', 'red'] });
    expect(read("'SELECT Gre' + p + 'en__c FROM Swatch__c'", "''")).toEqual({ any: ['green'] });
    expect(read("'SELECT Green__c FROM Swatch__c ORDER BY Red__c' + p + ', Blue__c'", "''")).toEqual({
      use: ['blue', 'green'],
      any: ['red'],
    });
    // The method says itself what stands whole in what it writes.
    expect(read("'SELECT Green__c FROM Swatch__c' + p", "''")).toEqual({ use: ['green'] });
  });

  it('leaves to the method each name that it says itself', () => {
    expect(read("'SELECT Green__c FROM Swatch__c' + p", "' WHERE Red__c = null'")).toEqual({
      use: ['green'],
      any: ['red'],
    });
    expect(read("'SELECT Green__c' + p + ' FROM Swatch__c'", "', Red__c'")).toEqual({ use: ['green'], any: ['red'] });
  });

  it('names at the call the whole of a query that the method cannot read without it', () => {
    expect(read("'SELECT Green__c ' + p + ' Swatch__c'", "'FROM'")).toEqual({ any: ['green'] });
    expect(read("'SELECT Green__c FROM Swatch__c WHERE Grey__c ' + p + ' null'", "'!='")).toEqual({
      use: [NOT_KNOWN],
      any: ['green', 'grey'],
    });
    expect(read("'FIND {x} RETURNING Swatch__c(Red__c ' + p + ' DESC)'", "'ORDER BY Blue__c'", 'Search.query')).toEqual(
      { any: ['blue', 'red'] },
    );
  });

  it('follows the parts through a method between the two', () => {
    expect(
      fieldsReadBy(reader, [
        "private void use(String p) { Database.query('SELECT G' + p + ' FROM Swatch__c'); }",
        "private void between(String p) { use('re' + p); }",
        "void any() { between('en__c'); }",
      ]),
    ).toEqual({ any: ['green'] });
    expect(
      fieldsReadBy(reader, [
        "private void use(String p) { Database.query('SELECT Green__c FROM Swatch__c WHERE ' + p + ' null'); }",
        "private void between(String p) { use('Red__c ' + p); }",
        "void any() { between('!='); }",
      ]),
    ).toEqual({ use: [NOT_KNOWN], between: [NOT_KNOWN], any: ['green', 'red'] });
  });

  it('says of a name with two parts that are not known who does not know it', () => {
    // The call gives both.
    const both = "private void use(String p, String r) { Database.query('SELECT ' + p + r + '__c FROM Swatch__c'); }";
    expect(fieldsReadBy(reader, [both, "void any() { use('Gre', 'en'); }"])).toEqual({ any: ['green'] });
    // The call gives one, and does not know the other.
    expect(fieldsReadBy(reader, [both, "void any(Swatch__c s) { use('Gre', s.Name); }"])).toEqual({ any: [NOT_KNOWN] });
    // The method does not know the other, whatever a call gives.
    expect(
      fieldsReadBy(reader, [
        "private void use(Swatch__c s, String p) { Database.query('SELECT ' + p + s.Name + '__c FROM Swatch__c'); }",
        "void any(Swatch__c s) { use(s, 'Gre'); }",
      ]),
    ).toEqual({ use: [NOT_KNOWN] });
  });

  it('asks of each text of a value whether the method can read it', () => {
    const not = "'SELECT Green__c FROM Swatch__c WHERE Red__c ' + p + ' null'";
    const can = "'SELECT Grey__c FROM Swatch__c WHERE Blue__c = \\'' + p + '\\''";
    for (const [one, other] of [
      [not, can],
      [can, not],
    ]) {
      expect(
        fieldsReadBy(reader, [
          'private void use(Boolean first, String p) {',
          `  String query = ${String(one)};`,
          `  if (first) query = ${String(other)};`,
          '  Database.query(query);',
          '}',
          "void any(Boolean first) { use(first, '!='); }",
        ]),
      ).toEqual({ use: [NOT_KNOWN, 'blue', 'grey'], any: ['green', 'red'] });
    }
  });

  it('leaves to the method what only the method does not know', () => {
    expect(
      fieldsReadBy(reader, [
        'private void use(Swatch__c s, String p) {',
        "  Database.query('SELECT Green__c, ' + s.Name + ' FROM Swatch__c WHERE Red__c ' + p + ' null');",
        '}',
        "void any(Swatch__c s) { use(s, '!='); }",
      ]),
    ).toEqual({ use: [NOT_KNOWN], any: ['green', 'red'] });
  });

  it('says that a query is not known whole also where another text names its object at the same place', () => {
    expect(
      fieldsReadBy(reader, [
        'void use(Swatch__c s, Boolean more) {',
        "  String query = 'SELECT Green__c FROM Swatch__c';",
        "  if (more) query += ' WHERE Red__c ' + s.Name + ' null';",
        '  Database.query(query);',
        '}',
      ]),
    ).toEqual({ use: [NOT_KNOWN, 'green'] });
  });

  it('says of a text that is no query where the method does not know it, and at a call that gives a part of it', () => {
    const { issues } = analysisOf(reader, [
      "private void use(Swatch__c s, String p) { Database.query('SELECT ' + p + s.Name + ' WHERE = 1'); }",
      "void any(Swatch__c s) { use(s, ''); }",
    ]);
    expect(issues.filter(({ code }) => code === 'PATH_NOT_FOLLOWED')).toMatchObject([
      { details: { line: 2, column: 76 } },
      { details: { line: 3, column: 25 } },
    ]);
  });

  it('puts the name where the call gives its part', () => {
    const { components } = analysisOf(reader, [
      "private void use(String p) { Database.query('SELECT Gre' + p + ' FROM Swatch__c'); }",
      "void any() { use('en__c'); }",
    ]);
    const any = components.find(({ key }) => key.includes('#method:any('));
    expect(any?.references.filter(({ to }) => to === 'CustomField:swatch__c.green__c')).toMatchObject([
      { confidence: 'probable', location: { line: 3, column: 19 }, attrs: { via: 'text', step: 'built' } },
    ]);
  });
});

describe('a name of a query whose meaning a call gives', () => {
  it('names at the call the field behind a relationship', () => {
    const field = { use: ['tile__c'], any: ['swatch__c.green__c', 'tile__c.swatch__c'] };
    expect(namedBy("'SELECT ' + p + '.Green__c FROM Tile__c'", "'Swatch__r'")).toEqual(field);
    expect(namedBy("'SELECT ' + p + 'Green__c FROM Tile__c'", "'Swatch__r.'")).toEqual(field);
    expect(namedBy("'SELECT ' + p + '__r.Green__c FROM Tile__c'", "'Swatch'")).toEqual(field);
    expect(namedBy("'SELECT Swat' + p + '.Green__c FROM Tile__c'", "'ch__r'")).toEqual(field);
    expect(namedBy("'SELECT Id FROM Tile__c WHERE ' + p + '.Green__c = null'", "'Swatch__r'")).toEqual(field);
    expect(namedBy("'FIND {x} RETURNING Tile__c(' + p + '.Green__c)'", "'Swatch__r'", 'Search.query')).toEqual(field);
    // Each relationship after it too.
    expect(namedBy("'SELECT ' + p + '.Tint__r.Red__c FROM Tile__c'", "'Swatch__r'")).toEqual({
      use: ['tile__c'],
      any: ['swatch__c.tint__c', 'tile__c.swatch__c', 'tint__c.red__c'],
    });
    // The method says itself what stands in front of the name that the call gives.
    expect(namedBy("'SELECT Swatch__r.' + p + '.Red__c FROM Tile__c'", "'Tint__r'")).toEqual({
      use: ['tile__c', 'tile__c.swatch__c'],
      any: ['swatch__c.tint__c', 'tint__c.red__c'],
    });
  });

  it('leaves to the method the names after such a path', () => {
    expect(namedBy("'SELECT ' + p + '.Green__c, Swatch__c FROM Tile__c'", "'Swatch__r'")).toEqual({
      use: ['tile__c', 'tile__c.swatch__c'],
      any: ['swatch__c.green__c', 'tile__c.swatch__c'],
    });
    expect(namedBy("'SELECT ' + p + '.Green__c, Tint__r.Red__c FROM Swatch__c'", "'Tile__r.Swatch__r'")).toEqual({
      use: ['swatch__c', 'swatch__c.tint__c', 'tint__c.red__c'],
      any: ['swatch__c.green__c', 'swatch__c.tile__c', 'tile__c.swatch__c'],
    });
  });

  it('says of which object a field is that the method does not know behind a relationship of the call', () => {
    // The method says it of the object of the query, and the call of the object the relationship leads to.
    expect(namedBy("'SELECT ' + p + '.' + UserInfo.getUserId() + ' FROM Tile__c'", "'Swatch__r'")).toEqual({
      use: ['tile__c'],
      any: ['swatch__c', 'tile__c.swatch__c'],
    });
  });

  it('says of which object a field is that the method knows only in part', () => {
    expect(namedBy("'SELECT Swatch__r.' + p + UserInfo.getUserId() + '__c FROM Tile__c'", "'Gre'")).toEqual({
      use: ['swatch__c', 'tile__c', 'tile__c.swatch__c'],
      any: [],
    });
  });

  it('names at the call the field behind an alias', () => {
    expect(namedBy("'SELECT ' + p + '.Green__c FROM Swatch__c ' + p", "'one'")).toEqual({
      use: ['swatch__c'],
      any: ['swatch__c.green__c'],
    });
  });

  it('names at the call the fields of a subquery through a relationship, and those of a TYPEOF', () => {
    const child = { use: ['tile__c'], any: ['swatch__c', 'swatch__c.green__c', 'swatch__c.tile__c'] };
    expect(namedBy("'SELECT Id, (SELECT Green__c FROM ' + p + ') FROM Tile__c'", "'Swatches__r'")).toEqual(child);
    expect(namedBy("'SELECT Id, (SELECT Green__c FROM Swat' + p + ') FROM Tile__c'", "'ches__r'")).toEqual(child);
    const typeOf = { use: ['event'], any: ['event.whatid', 'swatch__c', 'swatch__c.green__c'] };
    expect(namedBy("'SELECT TYPEOF What WHEN ' + p + ' THEN Green__c END FROM Event'", "'Swatch__c'")).toEqual(typeOf);
    expect(namedBy("'SELECT TYPEOF ' + p + ' WHEN Swatch__c THEN Green__c END FROM Event'", "'What'")).toEqual(typeOf);
  });
});

describe('the text of a query without what a call gives', () => {
  const call = { line: 9, column: 5 };
  const own = (text: string): Text[number] => ({ k: 'chars', text, at: call });
  const given = (text: string, column: number): Text[number] => ({ k: 'chars', text, at: { line: 3, column } });

  it('has one part that is not known for what the call gives at a place', () => {
    const text = [
      own('SELECT Gre'),
      given('en', 7),
      given('__c', 11),
      own(' FROM Swatch__c WHERE Red__c = '),
      given('', 15),
    ];
    const put = composed(text);
    expect(put.source).toBe('SELECT Green__c FROM Swatch__c WHERE Red__c = ');
    const method = withoutGiven(text, put, call);
    expect(method?.source.replace(/zzOrgLensHole/g, 'h')).toBe('SELECT Gre, h0 FROM Swatch__c WHERE Red__c = null');
    // `Green__c`, `Swatch__c` and `Red__c`.
    expect(method?.partOf(7, 8)).toEqual({ line: 3, column: 7 });
    expect(method?.partOf(21, 9)).toBeUndefined();
    expect(method?.partOf(37, 6)).toBeUndefined();
  });

  it('is nothing where the call gives nothing of the text', () => {
    const text = [own('SELECT Id FROM Swatch__c')];
    expect(withoutGiven(text, composed(text), call)).toBeUndefined();
  });

  it('is filled by what stands after the parts that are not known, also where they follow one another', () => {
    const hole = (column: number): Text[number] => ({ k: 'hole', at: { line: 1, column }, of: 'text' });
    const filled = (...text: Text): string => composed(text).source.replace(/zzOrgLensHole/g, 'h');
    expect(filled(own('SELECT Id FROM Swatch__c WHERE '), hole(1), hole(2), own('__c = null'))).toBe(
      'SELECT Id FROM Swatch__c WHERE h0h1__c = null',
    );
  });
});
