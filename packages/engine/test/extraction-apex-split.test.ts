/**
 * A query or a search of which a method writes a part and a call gives another: each name is told once, by the method
 * where the method alone says it, and by the call where the call has a part in it (decision record 0234).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { type Text, composed } from '../src/extraction/apex-texts.ts';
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
    expect(read("'SELECT Green__c FROM Swatch__c WHERE Grey__c !' + p + ' null'", "'='")).toEqual({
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
        "private void between(String p) { use('Red__c !' + p); }",
        "void any() { between('='); }",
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
    const not = "'SELECT Green__c FROM Swatch__c WHERE Red__c !' + p + ' null'";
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
          "void any(Boolean first) { use(first, '='); }",
        ]),
      ).toEqual({ use: [NOT_KNOWN, 'blue', 'grey'], any: ['green', 'red'] });
    }
    // Of a text that no one can read, the call says so at what it gives, and of the other what the method does not.
    const none = "'SELECT Grey__c FROM Swatch__c WHERE ' + p";
    for (const [one, other] of [
      [not, none],
      [none, not],
    ]) {
      const members = [
        `private void use(Boolean first, String p) { String query = ${String(one)}; if (first) query = ${String(other)};`,
        'Database.query(query); }',
        "void any(Boolean first) { use(first, '='); }",
      ];
      expect(fieldsReadBy(reader, members)).toEqual({ use: [NOT_KNOWN, 'grey'], any: ['green', 'red'] });
      expect(analysisOf(reader, members).issues).toContainEqual(
        expect.objectContaining({
          code: 'PATH_NOT_FOLLOWED',
          details: expect.objectContaining({ line: 4 }) as Record<string, unknown>,
        }),
      );
    }
  });

  it('leaves to the method what only the method does not know', () => {
    expect(
      fieldsReadBy(reader, [
        'private void use(Swatch__c s, String p) {',
        "  Database.query('SELECT Green__c, ' + s.Name + ' FROM Swatch__c WHERE Red__c !' + p + ' null');",
        '}',
        "void any(Swatch__c s) { use(s, '='); }",
      ]),
    ).toEqual({ use: [NOT_KNOWN], any: ['green', 'red'] });
  });

  it('says that a query is not known whole also where another text names its object at the same place', () => {
    expect(
      fieldsReadBy(reader, [
        'void use(Swatch__c s, Boolean more) {',
        "  String query = 'SELECT Green__c FROM Swatch__c';",
        "  if (more) query += ' WHERE Red__c !' + s.Name + ' null';",
        '  Database.query(query);',
        '}',
      ]),
    ).toEqual({ use: [NOT_KNOWN, 'green'] });
  });

  it('says of a text that is no query where the method does not know it, and at a call that gives a part of it', () => {
    const { issues } = analysisOf(reader, [
      "private void use(Swatch__c s, String p) { Database.query('SELECT ' + p + s.Name + ' WHERE = 1'); }",
      "void any(Swatch__c s) { use(s, 'Red__c'); }",
    ]);
    expect(issues).toMatchObject([
      { code: 'PATH_NOT_FOLLOWED', details: { line: 2, column: 76 } },
      { code: 'PATH_NOT_FOLLOWED', details: { line: 3, column: 25 } },
    ]);
    // So it is of one text of a value of which another is read, in whatever order the code makes them.
    const not = "'SELECT Red__c FROM Swatch__c WHERE Green__c !' + p + ' 1'";
    const can = "'SELECT Grey__c FROM Swatch__c WHERE Green__c = null' + p";
    for (const [one, other] of [
      [not, can],
      [can, not],
    ]) {
      const ways = [
        `private void use(Boolean first, String p) { String query = ${String(one)};`,
        `if (first) query = ${String(other)}; Database.query(query); }`,
        "void any(Boolean first, Swatch__c s) { use(first, ' LIMIT 1' + s.Name); }",
      ];
      expect(analysisOf(reader, ways).issues.map(({ details }) => details?.['line'])).toEqual([one === not ? 2 : 3, 4]);
    }
  });

  it('says at the call that what it gives is in no query, also where the method names the object', () => {
    /** Where each `possible` reference stands. */
    const unsure = (members: readonly string[]): unknown[] =>
      analysisOf(reader, members).components.flatMap(({ references }) =>
        references.flatMap(({ to, confidence, location }) =>
          confidence === 'possible' ? [[to, location?.line, location?.column]] : [],
        ),
      );
    const ways = [
      "private void use(String k, String p) { String v = ''; if (k == 'a') v = 'WHERE Red__c ';",
      "Database.query('SELECT Red__c FROM Swatch__c ' + v + p); }",
    ];
    // The method can read its query on the other way, and no one reads what this call gives.
    expect(unsure([...ways, "void any() { use('a', '= {0} AND Green__c = {1}'); }"])).toEqual([
      ['CustomObject:swatch__c', 4, 14],
    ]);
    expect(unsure([...ways, "void any() { use('b', 'WHERE Green__c = null'); }"])).toEqual([]);
    // The method cannot read its query at all without what a call gives, and one of two calls gives nothing readable.
    const alone =
      "private void use(String p) { Database.query('SELECT Red__c FROM Swatch__c WHERE Green__c !' + p + ' 1'); }";
    expect(unsure([alone, "void any() { use('= +5 AND Red__c ='); }", "void more() { use('='); }"])).toEqual([
      ['CustomObject:swatch__c', 3, 14],
      ['CustomObject:swatch__c', 2, 65],
    ]);
  });

  it('says nothing at a call of a way that only other calls of a method between the two take', () => {
    const between = (of: string): string => `private void between(${of} k) { use(k, ' LIMIT 1'); }`;
    const byText = [
      "private String of(String k) { if (k == 'a') return 'Red__c'; return 'Blue__c'; }",
      "private void use(String k, String p) { Database.query('SELECT ' + of(k) + ' FROM Swatch__c' + p); }",
      between('String'),
    ];
    expect(fieldsReadBy(reader, [...byText, "void any() { between('b'); }"])).toEqual({ use: ['blue'] });
    expect(fieldsReadBy(reader, [...byText, "void any() { between('a'); }"])).toEqual({ use: ['red'] });
    const byFlag = [
      "private void use(Boolean k, String p) { String q = 'SELECT Red__c FROM Swatch__c'; if (k) q += ' WITH USER_MODE';",
      'Database.query(q + p); }',
      between('Boolean'),
    ];
    expect(Object.keys(fieldsReadBy(reader, [...byFlag, 'void any() { between(false); }']))).toEqual(['use']);
  });

  it('says at the call that the text is no query, where the call gives what the method does not know', () => {
    const { issues } = analysisOf(reader, [
      "private void use(String p) { Database.query('SELECT ' + p + ' WHERE = 1'); }",
      "void any() { use('Id'); }",
    ]);
    expect(issues).toMatchObject([{ code: 'PATH_NOT_FOLLOWED', details: { line: 3, column: 14 } }]);
  });

  it('names at the call what the method names only on a way that no call takes', () => {
    const queryOf = [
      'private String queryOf(String kind, String name) {',
      "if (kind == 'swatch') return 'SELECT Green__c, Red__c FROM Swatch__c';",
      "return 'SELECT Green__c, Red__c FROM ' + name; }",
      'private void run(String kind, String name) { Database.query(queryOf(kind, name)); }',
    ];
    const other = "run('other', 'Swatch__c');";
    expect(fieldsReadBy(reader, [...queryOf, `void any() { ${other} }`])).toEqual({ any: ['green', 'red'] });
    // Where a call takes the way, the method names them, and the call that takes another way leaves them to it.
    expect(fieldsReadBy(reader, [...queryOf, `void any() { ${other} }`, "void more() { run('swatch', ''); }"])).toEqual(
      {
        run: ['green', 'red'],
      },
    );
    // Through a method between the two, whose calls choose the way.
    expect(
      fieldsReadBy(reader, [
        ...queryOf,
        "private void between(String kind) { run(kind, 'Swatch__c'); }",
        "void any() { between('other'); }",
      ]),
    ).toEqual({ between: ['green', 'red'] });
    expect(
      fieldsReadBy(reader, [
        'private String same(String q) { return q; }',
        "private void use(String p, Boolean own) { String q = 'SELECT Green__c FROM ' + p;",
        "if (own) q = 'SELECT Green__c FROM Swatch__c'; Database.query(same(q)); }",
        "void any() { use('Swatch__c', false); }",
      ]),
    ).toEqual({ any: ['green'] });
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

describe('a query of which the method says less than the call makes of it', () => {
  it('names at the call a name that the method takes for an alias', () => {
    const own = { use: ['swatch__c'] };
    const both = { ...own, any: ['swatch__c.green__c', 'swatch__c.red__c'] };
    const list = "'SELECT Id, ' + p + ' Green__c FROM Swatch__c'";
    expect(namedBy(list, "''")).toEqual({ ...own, any: ['swatch__c.green__c'] });
    expect(namedBy(list, "'Red__c,'")).toEqual(both);
    expect(namedBy("p + ' Green__c FROM Swatch__c'", "'SELECT Id,'")).toEqual({ ...own, any: ['swatch__c.green__c'] });
    expect(namedBy("'FIND {x} RETURNING Swatch__c(' + p + ' Green__c)'", "'Red__c,'", 'Search.query')).toEqual(both);
    expect(namedBy("'SELECT Green__c FROM ' + p + ' Swatch__c'", "''")).toEqual({
      use: [],
      any: ['swatch__c', 'swatch__c.green__c'],
    });
  });

  it('names at the call what two parts side by side make', () => {
    const query = "'FIND {x} RETURNING Swatch__c(Green__c WHERE Red__c = ' + p + r + ')'";
    const members = [
      `private void use(String p, String r) { Search.query(${query}); }`,
      "void any() { use('\\'a', 'b\\''); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ any: ['green', 'red'] });
  });

  it('says once what the method and one between it and the call say', () => {
    const members = [
      "private void use(String p) { Database.query('SELECT Green__c FROM Swatch__c WHERE ' + p); }",
      "private void between(String b) { use('Red__c !' + b + ' null AND Blue__c = null'); }",
      "void any() { between('='); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ use: ['green'], between: [NOT_KNOWN], any: ['blue', 'red'] });
    // Of an `=` between the two, the method between says both itself.
    const whole = [
      "private void between(String b) { use('Red__c = null ' + b); }",
      "void any() { between(' LIMIT 1'); }",
    ];
    expect(fieldsReadBy(reader, [members[0] ?? '', ...whole])).toEqual({ use: ['green'], between: ['red'] });
    // The name that both make is of the method between.
    const made = [
      "private void use(String p) { Database.query('SELECT Gre' + p); }",
      "private void between(String b) { use('en__c FROM Swatch__c WHERE ' + b); }",
      "void any() { between('Red__c = null'); }",
    ];
    expect(fieldsReadBy(reader, made)).toEqual({ between: ['green'], any: ['red'] });
    const typeOf = "'SELECT TYPEOF What WHEN Swatch__c THEN ' + p + ' END FROM Event'";
    expect(namedBy(typeOf, "'Red__c WHEN Tint__c THEN Red__c'")).toEqual({
      use: ['event', 'event.whatid', 'swatch__c'],
      any: ['swatch__c.red__c', 'tint__c', 'tint__c.red__c'],
    });
  });

  it('names at the call the object that the method says only as one with a field that is not known', () => {
    const { components } = analysisOf(reader, [
      "private void use(String p) { Database.query('SELECT Green__c FROM Swatch__c WHERE Red__c !' + p + ' null'); }",
      "void any() { use('='); }",
    ]);
    const tiersOf = (method: string): string[] =>
      components
        .filter(({ key }) => key.includes(`#method:${method}(`))
        .flatMap(({ references }) => references.filter(({ to }) => to === 'CustomObject:swatch__c'))
        .map(({ confidence }) => confidence);
    expect(tiersOf('use')).toEqual(['possible']);
    expect(tiersOf('any')).toEqual(['probable']);
  });

  it('says at the call that a field is not known where the method takes it for a value', () => {
    const query = "'SELECT ' + p + ' FROM Swatch__c WHERE Red__c = \\'' + q + s.Name + r + '\\''";
    const members = [
      `private void use(Swatch__c s, String p, String q, String r) { Database.query(${query}); }`,
      "void any(Swatch__c s) { use(s, 'Green__c', 'x\\' AND ', ' = \\'y'); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ use: ['red'], any: [NOT_KNOWN, 'green'] });
    // So it is where a method between the two hands each part on.
    const between = 'private void between(Swatch__c s, String p, String q, String r) { use(s, p, q, r); }';
    const any = "void any(Swatch__c s) { between(s, 'Green__c', 'x\\' AND ', ' = \\'y'); }";
    expect(fieldsReadBy(reader, [members[0] ?? '', between, any])).toEqual({ use: ['red'], any: [NOT_KNOWN, 'green'] });
  });

  it('reads a query with two parts that are not known and a space between them', () => {
    const query = "'SELECT Red__c FROM Swatch__c ' + s.Name + ' ' + s.Name + ' LIMIT 1'";
    expect(fieldsReadBy(reader, [`void any(Swatch__c s) { Database.query(${query}); }`])).toEqual({
      any: [NOT_KNOWN, 'red'],
    });
  });

  it('leaves to the method a parameter that is no text', () => {
    const members = [
      "private void use(Schema.SObjectField t, String p) { Database.query('SELECT ' + p + ' FROM ' + t); }",
      'void any(Swatch__c s) { use(null, s.Name); }',
    ];
    const { issues } = analysisOf(reader, members);
    expect(issues).toMatchObject([
      { details: { line: 2, endsAt: 'object' } },
      {
        message: expect.stringContaining('the name of the field is a text that is not known') as string,
        details: { line: 3 },
      },
    ]);
  });

  it('says at the call that a field is not known beside the object, which stands at the same place', () => {
    const members = [
      "private void use(Swatch__c s, String p) { Search.query(p + ' {x} RETURNING Swatch__c(' + s.Name + ', Red__c)'); }",
      "void any(Swatch__c s) { use(s, 'FIND'); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ any: [NOT_KNOWN, 'red'] });
  });

  it('says at the call that it gives a part that is not known to a text that no one can read as a query', () => {
    const { components } = analysisOf(reader, [
      "private void use(String p) { Database.query('SELECT Id FROM Swatch__c WHERE Red__c !' + p + ' null'); }",
      'void any(Swatch__c s) { use(s.Name); }',
    ]);
    const possible = components.flatMap(({ references }) =>
      references.flatMap(({ to, confidence, location }) =>
        confidence === 'possible' ? [[to, location?.line, location?.column]] : [],
      ),
    );
    expect(possible.sort()).toEqual([
      ['CustomObject:swatch__c', 2, 61],
      ['CustomObject:swatch__c', 3, 31],
    ]);
  });

  it('leaves to the method an address whose named credential the method writes whole', () => {
    const { components } = analysisOf(reader, [
      'private void use(String p) {',
      "  HttpRequest request = new HttpRequest(); request.setEndpoint('callout:Paints' + p);",
      '}',
      "void any() { use('/shades'); }",
    ]);
    const credentials = components.flatMap(({ key, references }) =>
      references.flatMap(({ attrs }) => (attrs?.['via'] === 'credential' ? [/#method:([a-z]+)/.exec(key)?.[1]] : [])),
    );
    expect(credentials).toEqual(['use']);
  });

  it('leaves to the method what is not known at the place where a parameter enters the text too', () => {
    const members = [
      'private void use(Swatch__c s, Boolean b, String p) { String x = b ? p : s.Name;',
      "Database.query('SELECT ' + x + ' FROM Swatch__c'); }",
      "void any(Swatch__c s, Boolean b) { use(s, b, 'Red__c'); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ use: [NOT_KNOWN], any: ['red'] });
    const field = 'private void use(Swatch__c s, String p) { Object o = s.get(p + s.Name); }';
    expect(fieldsReadBy(reader, [field, "void any(Swatch__c s) { use(s, ''); }"])).toEqual({ use: [NOT_KNOWN] });
  });

  it('does not take what a query binds for a name of the query', () => {
    const query = "'SELECT ' + p + '.Red__c FROM Tile__c WHERE Name = :s.Red__c'";
    expect(namedBy(query, "'Swatch__r'", 'Swatch__c s = null; Database.query')).toEqual({
      use: ['swatch__c.red__c', 'tile__c', 'tile__c.name'],
      any: ['swatch__c.red__c', 'tile__c.swatch__c'],
    });
  });

  it('gives a warning at the call that the method does not give, and no other', () => {
    const warned = (...members: string[]): unknown[] =>
      analysisOf(reader, members).issues.map(({ code, details }) => [
        code,
        details?.['line'],
        details?.['notFollowed'],
      ]);
    // The names that are not followed are more at the call.
    const object =
      "private void use(Swatch__c s, String p) { Database.query('SELECT Red__c, ' + p + ' FROM ' + s.Name); }";
    expect(warned(object, "void any(Swatch__c s) { use(s, 'Green__c'); }")).toEqual([
      ['PATH_NOT_FOLLOWED', 2, ['Red__c']],
      ['PATH_NOT_FOLLOWED', 3, ['Red__c', 'Green__c']],
    ]);
    // Two relationships that nothing defines, one of the method and one of the call.
    const path =
      "private void use(String p) { Database.query('SELECT Nowhere__r.Green__c, ' + p + '.Green__c FROM Swatch__c'); }";
    expect(warned(path, "void any() { use('Elsewhere__r'); }")).toEqual([
      ['RELATIONSHIP_GUESSED', 2, undefined],
      ['PATH_NOT_FOLLOWED', 2, ['Green__c']],
      ['RELATIONSHIP_GUESSED', 3, undefined],
      ['PATH_NOT_FOLLOWED', 3, ['Green__c']],
    ]);
  });

  it('says where the call gives a part of a text that is no query and that it does not know itself', () => {
    const { issues } = analysisOf(reader, [
      "private void use(Swatch__c s, String p) { Database.query('SELECT ' + s.Name + p + ' WHERE = 1'); }",
      "void any(Swatch__c s) { use(s, 'Red__c' + s.Name); }",
    ]);
    expect(issues).toMatchObject([{ details: { line: 2, column: 72 } }, { details: { line: 3, column: 45 } }]);
  });

  it('says at the call what it gives and is not followed', () => {
    const typeOf = "'SELECT TYPEOF What WHEN Swatch__c THEN Green__c ELSE ' + p + ' END FROM Event'";
    const { issues } = analysisOf(reader, [
      `private void use(String p) { Database.query(${typeOf}); }`,
      "void any() { use('Phone'); }",
    ]);
    expect(issues.filter(({ code }) => code === 'PATH_NOT_FOLLOWED')).toMatchObject([
      { details: { line: 3, column: 14, notFollowed: ['Phone'], via: 'text' } },
    ]);
  });

  it('says in the method what no call of the snapshot gives', () => {
    const members = [
      "@AuraEnabled public static void use(String p, Boolean more) { String q = 'SELECT Red__c FROM Swatch__c';",
      "if (more) q += ' WHERE Green__c != null ' + p + ' LIMIT 1'; Database.query(q); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ use: [NOT_KNOWN, 'red'] });
  });

  it('names at the call the object of a subquery whose relationship has the object in front', () => {
    expect(namedBy("'SELECT Id, (SELECT Green__c FROM ' + p + '.Swatches__r) FROM Tile__c'", "'Tile__c'")).toEqual({
      use: ['tile__c'],
      any: ['swatch__c', 'swatch__c.green__c', 'swatch__c.tile__c'],
    });
  });
});

describe('what a method puts between the items of a list that a call gives', () => {
  const joined = (between: string, more: string, given: string): readonly string[] => [
    `private void use(List<String> l${more}) { Database.query('SELECT ' + String.join(l, ${between}) + ' FROM Swatch__c'); }`,
    `void any() { use(new List<String>{ 'Red__c', 'Green__c' }${given}); }`,
  ];

  it('stands at the call, which is the one to name it', () => {
    const { components } = analysisOf(reader, joined("', Blue__c, '", '', ''));
    const any = components.find(({ key }) => key.includes('#method:any('));
    expect(any?.references.filter(({ to }) => to === 'CustomField:swatch__c.blue__c')).toMatchObject([
      { confidence: 'probable', location: { line: 3, column: 14 } },
    ]);
  });

  it('is what the call gives, where it is a parameter too', () => {
    expect(fieldsReadBy(reader, joined('s', ', String s', ", ', '"))).toEqual({ any: ['green', 'red'] });
    expect(fieldsReadBy(reader, joined('s', ', String s', ", ', Blue__c, '"))).toEqual({
      any: ['blue', 'green', 'red'],
    });
    expect(fieldsReadBy(reader, joined("', ' + s + '__c, '", ', String s', ", 'Blue'"))).toEqual({
      any: ['blue', 'green', 'red'],
    });
  });

  it('is not a parameter of the member that calls', () => {
    const [use = ''] = joined('s', ', String s', '');
    const between = "private void between(String a, String b) { use(new List<String>{ 'Red__c', 'Green__c' }, ', '); }";
    expect(fieldsReadBy(reader, [use, between, "void any() { between('Blue__c', ', Grey__c, '); }"])).toEqual({
      between: ['green', 'red'],
    });
  });
});

describe('how a query runs that a method and its call write together', () => {
  /** How the reads of each method run, and where that stands. */
  const runsOf = (members: readonly string[]): Record<string, unknown[]> =>
    Object.fromEntries(
      analysisOf(reader, members).components.flatMap(({ key, references }) => {
        const method = /#method:([a-z]+)/.exec(key)?.[1];
        const reads = references.filter(({ kind, attrs }) => kind === 'reads' && attrs?.['via'] === 'text');
        const how = reads.map(({ attrs }) => (attrs?.['mark'] === undefined ? null : [attrs['how'], attrs['mark']]));
        return method === undefined ? [] : [[method, how]];
      }),
    );

  it('is marked where the method writes the word, also of a query that it cannot read itself', () => {
    const use = "private void use(String p) { Database.query('SELECT ' + p + ' WITH USER_MODE'); }";
    const marked = ['user-mode', { line: 2, column: 68 }];
    expect(runsOf([use, "void any() { use('Red__c FROM Swatch__c'); }"])).toEqual({ use: [], any: [marked, marked] });
    const between = "private void between(String b) { use(b + ' FROM Swatch__c'); }";
    expect(runsOf([use, between, "void any() { between('Red__c'); }"])).toEqual({
      use: [],
      between: [marked],
      any: [marked],
    });
  });

  it('is not marked where the method does not know the word', () => {
    const members = [
      "private void use(Swatch__c s, Boolean b, String p) { String m = b ? s.Name : 'SECURITY_ENFORCED';",
      "Database.query('SELECT ' + p + ' WITH ' + m); }",
      "void any(Swatch__c s, Boolean b) { use(s, b, 'Red__c FROM Swatch__c'); }",
    ];
    const marked = ['security-enforced', { line: 2, column: 79 }];
    expect(runsOf(members)).toEqual({ use: [], any: [null, marked, null, marked] });
  });

  it('is not known in the method where a part that is not known follows WITH, and is known at the call', () => {
    const use = "private void use(String p) { Database.query('SELECT Red__c FROM Swatch__c WITH ' + p); }";
    const marked = ['user-mode', { line: 3, column: 19 }];
    expect(runsOf([use, "void any() { use('USER_MODE'); }"])).toEqual({ use: [null, null], any: [marked, marked] });
  });

  it('is told of each way the query can run, also of a name that the method names on another way', () => {
    expect(
      runsOf([
        "private void use(Boolean own, String name) { String q = 'SELECT Red__c FROM ' + name;",
        "if (own) q = 'SELECT Red__c FROM Swatch__c WITH USER_MODE'; Database.query(q); }",
        "void any(Boolean own) { use(own, 'Swatch__c'); }",
      ]),
    ).toEqual({
      use: [
        ['user-mode', { line: 3, column: 49 }],
        ['user-mode', { line: 3, column: 49 }],
      ],
      any: [null, null],
    });
  });

  it('is marked at the word of the way, where each way has its own', () => {
    expect(
      runsOf([
        'private void use(Boolean a, String p) { String q;',
        "if (a) q = 'SELECT Id FROM Swatch__c WHERE ' + p + ' WITH USER_MODE';",
        "else q = 'SELECT Id FROM Swatch__c WHERE Id = null AND ' + p + ' WITH USER_MODE'; Database.query(q); }",
        "void any(Boolean a) { use(a, 'Green__c = null'); }",
      ])['any'],
    ).toEqual([
      ['user-mode', { line: 3, column: 59 }],
      ['user-mode', { line: 4, column: 71 }],
    ]);
  });

  it('is that of the query only, and not of one in brackets that the member runs after the call', () => {
    const { components } = analysisOf(reader, [
      "private void use(String p) { Database.query('SELECT ' + p + ' WITH USER_MODE'); }",
      "void any() { use('Red__c FROM Swatch__c'); List<Swatch__c> l = [SELECT Id FROM Swatch__c WITH USER_MODE]; }",
    ]);
    const marks = components.flatMap(({ references }) =>
      references.filter(({ attrs }) => attrs?.['via'] === 'soql').map(({ attrs }) => attrs?.['mark']),
    );
    expect(marks).toEqual([{ line: 3, column: 95 }]);
  });

  it('is marked where a method between the two writes the word', () => {
    const use = "private void use(String p) { Database.query('SELECT Red__c FROM Swatch__c ' + p); }";
    const between = "private void between(String b) { use('WHERE ' + b + ' = null WITH USER_MODE'); }";
    const marked = ['user-mode', { line: 3, column: 67 }];
    expect(runsOf([use, between, "void any() { between('Green__c'); }"])).toEqual({
      use: [null, null],
      between: [marked, marked],
      any: [marked],
    });
  });

  it('is marked at the word also where the call gives what stands against it', () => {
    const runs = (query: string, given: string): unknown =>
      runsOf([`private void use(String p) { Database.query(${query}); }`, `void any() { use(${given}); }`])['any'];
    const at = (column: number): unknown => ['user-mode', { line: 2, column }];
    const glued = runs("'SELECT Red__c FROM Swatch__c' + p + 'WITH USER_MODE'", "' WHERE Green__c = null '");
    expect(glued).toEqual([at(88), at(88), at(88)]);
    expect(runs("p + ' USER_MODE'", "'SELECT Red__c FROM Swatch__c WITH'")).toEqual([at(51), at(51)]);
    // The same words in a value of the query are none of its mode.
    const quoted =
      "'SELECT Id FROM Swatch__c WHERE Green__c = \\'with user_mode\\' AND Red__c !' + p + ' null WITH USER_MODE'";
    expect(runs(quoted, "'='")).toEqual([at(139), at(139), at(139)]);
    // A word that the method writes in two pieces stands where the first one starts.
    expect(runs("'SELECT Red__c FROM Swatch__c WHERE Green__c !' + p + ' null WITH USER_' + 'MODE'", "'='")).toEqual([
      at(111),
      at(111),
      at(111),
    ]);
    expect(runs("'SELECT Red__c FROM Swatch__c WITH USER_' + 'MODE' + p", "' LIMIT 1'")).toEqual([]);
    // Nor is the name of a field that holds the word.
    const named = "'SELECT Red__c FROM Swatch__c WITH USER_MODE ORDER BY User_Mode__c' + p";
    expect(runs(named, "', Green__c'")).toEqual([at(80)]);
    // Where a part of the call can stand in the word, only the call makes it.
    const made = ['user-mode', { line: 3, column: 14 }];
    expect(runs("'SELECT Red__c FROM Swatch__c WITH USER_' + p + 'MODE'", "''")).toEqual([made, made]);
  });
});

describe('a text with parts that are not known', () => {
  it('is filled by what stands after the parts that are not known, also where they follow one another', () => {
    const chars = (text: string): Text[number] => ({ k: 'chars', text, at: undefined });
    const hole = (column: number): Text[number] => ({ k: 'hole', at: { line: 1, column }, of: 'text' });
    const filled = (...text: Text): string => composed(text).source.replace(/zzOrgLensHole/g, 'h');
    expect(filled(chars('SELECT Id FROM Swatch__c WHERE '), hole(1), hole(2), chars('__c = null'))).toBe(
      'SELECT Id FROM Swatch__c WHERE h0h1__c = null',
    );
  });
});

describe('a path of a query that is not followed', () => {
  /** What the warnings of each method name that was not followed. */
  const lost = (query: string, given: string): Record<string, unknown> =>
    Object.fromEntries(
      analysisOf(reader, [
        `private void use(String p) { Database.query(${query}); }`,
        `void any() { use(${given}); }`,
      ]).issues.map(({ code, componentKey, details }) => {
        expect(code).toBe('PATH_NOT_FOLLOWED');
        return [/#method:([a-z]+)/.exec(String(componentKey))?.[1] ?? '', details?.['notFollowed']];
      }),
    );

  it('holds at the call the names that the call gives after one that the method says it does not follow', () => {
    expect(lost("'SELECT What.Tint__r.' + p + ' FROM Event'", "'Red__c'")).toEqual({
      use: ['Tint__r'],
      any: ['Tint__r', 'Red__c'],
    });
    expect(lost("'SELECT What.Tint__r.Red__c FROM Event ' + p", "'LIMIT 1'")).toEqual({ use: ['Tint__r', 'Red__c'] });
  });

  it('holds every name of each path that stands at the call', () => {
    const query = "'SELECT What.Red__c, Who.Tint__r.Blue__c FROM Event WHERE Subject !' + p + ' null'";
    expect(lost(query, "'='")).toEqual({ any: ['Red__c', 'Tint__r', 'Blue__c'] });
  });

  it('tells at the call of each relationship that it takes for a lookup', () => {
    const { issues } = analysisOf(reader, [
      "private void use(String p) { Database.query('SELECT Nowhere__r.Id, Elsewhere__r.Id FROM ' + p); }",
      "void any() { use('Swatch__c'); }",
    ]);
    expect(issues).toMatchObject([
      { code: 'RELATIONSHIP_GUESSED', details: { relationship: 'Nowhere__r', line: 3, column: 14 } },
      { code: 'RELATIONSHIP_GUESSED', details: { relationship: 'Elsewhere__r', line: 3, column: 14 } },
    ]);
  });
});
