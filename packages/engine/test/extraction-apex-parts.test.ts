/**
 * Queries that the code puts together of many parts it can leave out (decision record 0255): the texts that lack some of
 * them are read as one text, so that each name stays with the object of its query, however many parts there are.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { SourceAnalysis } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** The parameters `f0`, `f1` and so on. */
const flags = (count: number): string => Array.from({ length: count }, (_, at) => `Boolean f${String(at)}`).join(', ');
/** As many conditions on fields that nothing defines, each added where its parameter is `true`. */
const conditions = (count: number): string =>
  Array.from({ length: count }, (_, at) => `if (f${String(at)}) q += ' AND N${String(at)} = null';`).join(' ');
const START = "String q = 'SELECT Id FROM Swatch__c WHERE Id != null';";

/** What a class names by texts, of each field its object with it, also one that nothing defines, each once. */
const named = (analysis: SourceAnalysis): string[] => {
  const names = analysis.components.flatMap(({ references }) =>
    references.flatMap(({ to, toNameRaw, attrs }) => {
      if (attrs?.['via'] !== 'text') return [];
      const { object } = attrs;
      return [to ?? `${typeof object === 'string' ? object : ''}.${toNameRaw}`];
    }),
  );
  return [...new Set(names)].sort();
};

const warnings = (analysis: SourceAnalysis): string[] => analysis.issues.map(({ code }) => code);

describe('a query of parts that the code can leave out', () => {
  it('is read as a whole, however many parts there are', () => {
    for (const count of [3, 6, 20]) {
      const members = [
        `void find(${flags(count + 1)}) { ${START} ${conditions(count)} if (f${String(count)}) q += ' AND Red__c = null'; q += ' ORDER BY Blue__c'; Database.query(q); }`,
      ];
      expect(fieldsReadBy(reader, members)).toEqual({ find: ['blue', 'red'] });
      expect(warnings(analysisOf(reader, members)).filter((code) => code === 'PATH_NOT_FOLLOWED')).toEqual([]);
    }
  });

  it('keeps each name on the object of its own query', () => {
    const members = [
      `void find(String kind, ${flags(5)}) {`,
      '    String q;',
      "    if (kind == 'a') q = 'SELECT Red__c FROM Swatch__c WHERE Id != null';",
      "    else q = 'SELECT Hue__c FROM Tint_Rule__mdt WHERE Id != null';",
      `    ${conditions(5)}`,
      "    if (kind == 'a') q += ' AND Blue__c = null'; else q += ' AND Of__c = null';",
      '    Database.query(q);',
      '}',
    ];
    const names = named(analysisOf(reader, members)).filter((name) => !/n\d/i.test(name));
    expect(names).toEqual([
      'CustomField:swatch__c.blue__c',
      'CustomField:swatch__c.red__c',
      'CustomField:tint_rule__mdt.hue__c',
      'CustomField:tint_rule__mdt.of__c',
      'CustomObject:swatch__c',
      'CustomObject:tint_rule__mdt',
    ]);
  });

  it('is read in its parts where the whole is no query', () => {
    // A query takes one order only.
    const members = [
      `void find(${flags(7)}) { ${START} ${conditions(5)} if (f5) q += ' ORDER BY Red__c'; if (f6) q += ' ORDER BY Blue__c'; Database.query(q); }`,
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ find: ['blue', 'red'] });
  });

  it('names nothing at a call that leaves a part out', () => {
    const members = [
      `private void find(${flags(6)}, String field) { ${START} ${conditions(5)} if (f5) q += ' AND ' + field + ' = null'; Database.query(q); }`,
      "void with() { find(true, true, true, true, true, true, 'Green__c'); }",
      "void without() { find(true, true, true, true, true, false, 'Grey__c'); }",
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ with: ['green'] });
  });

  it('is not one of parts of a name, which make another name', () => {
    const members = [
      `void find(${flags(6)}) { ${START} ${conditions(5)} q += ' AND Red'; if (f5) q += '_Old'; q += '__c = null'; Database.query(q); }`,
    ];
    const names = named(analysisOf(reader, members)).filter((name) => /red/i.test(name));
    expect(names).toEqual(['CustomField:swatch__c.red__c', 'Swatch__c.Red_Old__c']);
  });

  it('keeps a query that runs as the user apart from one that does not', () => {
    const members = [
      `void find(${flags(6)}) { ${START} ${conditions(5)} if (f5) q += ' WITH USER_MODE'; Database.query(q); }`,
    ];
    const runs = analysisOf(reader, members)
      .components.flatMap(({ references }) => references)
      .filter(({ to }) => to === 'CustomObject:swatch__c')
      .map(({ attrs }) => attrs?.['runs']);
    expect(runs.sort()).toEqual(['user', undefined]);
  });

  it('is one also where a list holds the parts', () => {
    const adds = Array.from({ length: 6 }, (_, at) => `if (f${String(at)}) names.add('N${String(at)}');`).join(' ');
    const members = [
      `void find(${flags(7)}) { List<String> names = new List<String>{ 'Id' }; ${adds} if (f6) names.add('Red__c'); Database.query('SELECT ' + String.join(names, ', ') + ' FROM Swatch__c'); }`,
    ];
    expect(fieldsReadBy(reader, members)).toEqual({ find: ['red'] });
  });
});

describe('a query that no reader knew', () => {
  const where = (condition: string): string => `Database.query('SELECT Red__c FROM Swatch__c WHERE ${condition});`;

  it('is read with a date that has an offset, a list without a value and a value known in part', () => {
    expect(
      fieldsReadBy(reader, [
        `void offset() { ${where("CreatedDate > 2021-10-12T16:25:11.000+0000 AND Blue__c = null'")} }`,
        `void empty() { ${where("Id IN ( ) AND Blue__c NOT IN ()'")} }`,
        `void range(String of) { ${where("CreatedDate = THIS_' + of")} }`,
        `void days(Integer of) { ${where("CreatedDate = LAST_N_DAYS:' + of + ' AND Blue__c = null'")} }`,
        `void time(Date of) { ${where("CreatedDate >= ' + of + 'T00:00:00Z ORDER BY Blue__c'")} }`,
        `void amount(String of) { ${where("Amount > USD' + of")} }`,
        // In quotes, both are the text that they are.
        `void quoted() { ${where("Blue__c = \\'2021-10-12T16:25:11.000+0000 IN ()\\' AND Id IN ()'")} }`,
      ]),
    ).toEqual({
      offset: ['blue', 'red'],
      empty: ['blue', 'red'],
      range: ['red'],
      days: ['blue', 'red'],
      time: ['blue', 'red'],
      amount: ['red'],
      quoted: ['blue', 'red'],
    });
  });

  it('is said not to be known where what stands behind a whole value can be a condition', () => {
    const analysis = analysisOf(reader, [
      `void behind(String more) { ${where("Id = null' + more + ' AND Blue__c = null'")} }`,
      `void two(String value, String more) { ${where("Id = ' + value + more + ' AND Blue__c = null'")} }`,
    ]);
    const possible = analysis.components.flatMap(({ references }) =>
      references.flatMap(({ to, confidence }) =>
        to === 'CustomObject:swatch__c' && confidence === 'possible' ? [to] : [],
      ),
    );
    expect(possible).toEqual(['CustomObject:swatch__c', 'CustomObject:swatch__c']);
  });

  it('leaves a warning where the whole text is known and is no query', () => {
    const said = (condition: string): string[] =>
      analysisOf(reader, [`void find() { ${where(condition)} }`]).issues.map(({ code, message }) =>
        code === 'PATH_NOT_FOLLOWED' ? message.replace(/^.*line \d+: /, '') : code,
      );
    expect(said("AND Blue__c = null'")).toEqual([
      'the text of the query could not be read as a query, so what it reads was not followed.',
    ]);
    expect(said("Blue__c = null'")).toEqual([]);
  });
});
