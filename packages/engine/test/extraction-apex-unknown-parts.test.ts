/**
 * Queries whose text holds a part that is not known where another one would be lost with it, and names that the code
 * does not run: it checks them first, takes them out of a set, or writes them on a way that a constant rules out
 * (decision record 0266).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { type SourceAnalysis, analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';
import { namedByText } from './helpers/named-by-text.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** The fields that a method reads by the text of this query, where nothing calls it. */
const readBy = (query: string, params = 'String p, String q'): string[] =>
  fieldsReadBy(reader, [`void any(${params}) { Database.query(${query}); }`])['any'] ?? [];
/** The codes of the warnings of a class with these members. */
const warnings = (members: readonly string[]): string[] => analysisOf(reader, members).issues.map(({ code }) => code);

describe('a query with a part that is not known', () => {
  const START = "'SELECT Red__c FROM Swatch__c WHERE Blue__c ";

  it('is read around an operator of a condition', () => {
    for (const query of [
      `${START}' + p + ' 1'`,
      `${START}' + p + ' :q'`,
      `${START}' + p + ' ' + q`,
      `${START}' + p + q + ' LIMIT 1'`,
      `${START}' + p + ' (1, 2)'`,
      `${START}' + p + ' \\'' + q + '\\''`,
      "'SELECT Red__c FROM Swatch__c WHERE Blue__c' + p + '1'",
      "'SELECT Red__c FROM Swatch__c WHERE CALENDAR_YEAR(Blue__c) ' + p + ' 2000'",
    ])
      expect(readBy(query), query).toEqual(['blue', 'red']);
    expect(readBy(`${START}' + p + ' 1 AND Green__c = null ORDER BY Grey__c'`)).toEqual([
      'blue',
      'green',
      'grey',
      'red',
    ]);
  });

  it('takes no word of the query for the field of a condition', () => {
    expect(readBy("'SELECT Red__c FROM Swatch__c WHERE  LIMIT ' + p")).toEqual([NOT_KNOWN]);
    expect(readBy("'SELECT Red__c FROM Swatch__c WHERE Blue__c = null LIMIT ' + p")).toEqual(['blue', 'red']);
    expect(readBy("'SELECT Red__c FROM Swatch__c WHERE Blue__c = null ORDER BY Green__c ' + p")).toEqual([
      'blue',
      'green',
      'red',
    ]);
  });

  it('is read where a word stands right behind a value', () => {
    for (const value of ["= \\'x\\'", '= 1', '= null', "= ' + p + '", "IN (\\'x\\')"])
      expect(readBy(`'SELECT Red__c FROM Swatch__c WHERE Blue__c ${value}AND Green__c = null'`), value).toEqual([
        'blue',
        'green',
        'red',
      ]);
    expect(readBy("'SELECT Red__c FROM Swatch__c WHERE (Blue__c = ' + p + ')AND Green__c = null'")).toEqual([
      'blue',
      'green',
      'red',
    ]);
  });

  it('is read where its start is not known', () => {
    expect(readBy("p + ' FROM Swatch__c WHERE Blue__c = null'")).toEqual([NOT_KNOWN, 'blue']);
    expect(readBy("p + ', Red__c FROM Swatch__c WHERE Blue__c = null'")).toEqual([NOT_KNOWN, 'blue', 'red']);
  });
});

describe('a name that the code takes out of a set', () => {
  const QUERY = "Database.query('SELECT ' + String.join(new List<String>(hues), ', ') + ' FROM Swatch__c');";
  const HUES = "Set<String> hues = new Set<String>{ 'Red__c', 'Blue__c', 'Stray__c' };";
  /** What the method `any` of these members reads, which warn of nothing. */
  const read = (...members: readonly string[]): Record<string, string[]> => {
    expect(warnings(members)).toEqual([]);
    return fieldsReadBy(reader, members);
  };

  it('is not read, and is again where the code puts it back', () => {
    expect(read(`void any() { ${HUES} hues.remove('Stray__c'); ${QUERY} }`)).toEqual({ any: ['blue', 'red'] });
    expect(read(`void any() { ${HUES} hues.removeAll(new List<String>{ 'Stray__c', 'Red__c' }); ${QUERY} }`)).toEqual({
      any: ['blue'],
    });
    expect(
      read(
        `void any() { ${HUES} hues.removeAll(new Set<String>{ 'Stray__c', 'Red__c' }); hues.add('Red__c'); ${QUERY} }`,
      ),
    ).toEqual({ any: ['blue', 'red'] });
    // Of a set a name in another case is another one.
    expect(read(`void any() { ${HUES} hues.remove('red__c'); hues.remove('Stray__c'); ${QUERY} }`)).toEqual({
      any: ['blue', 'red'],
    });
  });

  it('is read on the way that does not take it out', () => {
    const members = `void any(Boolean wide) { ${HUES} hues.remove('Stray__c'); if (!wide) hues.remove('Red__c'); ${QUERY} }`;
    expect(read(members)).toEqual({ any: ['blue', 'red'] });
  });

  it('is not read where a method takes it out of the set that a call gives it', () => {
    const use = `private void use(Set<String> hues) { hues.remove('Stray__c'); ${QUERY} }`;
    expect(read(use, `void any() { ${HUES} use(hues); }`)).toEqual({ any: ['blue', 'red'] });
    const quits = "private void quits(Set<String> hues) { hues.remove('Stray__c'); }";
    expect(read(quits, `void any() { ${HUES} quits(hues); ${QUERY} }`)).toEqual({ any: ['blue', 'red'] });
    // Through a method between the two that takes out another one.
    const between = "private void between(Set<String> hues) { hues.remove('Red__c'); use(hues); }";
    expect(read(use, between, `void any() { ${HUES} between(hues); }`)).toEqual({ any: ['blue'] });
    // A loop through what is left.
    const each = `private void each(Set<String> hues) { hues.remove('Stray__c'); for (String hue : hues) Database.query('SELECT ' + hue + ' FROM Swatch__c'); }`;
    expect(read(each, `void any() { ${HUES} each(hues); }`)).toEqual({ any: ['blue', 'red'] });
  });

  it('is not read of a map whose key the code takes out', () => {
    const MAP =
      "Map<String, String> hues = new Map<String, String>{ 'Red__c' => 'Blue__c', 'Stray__c' => 'Stray__c' };";
    const both =
      "Database.query('SELECT ' + String.join(new List<String>(hues.keySet()), ', ') + ', ' + String.join(hues.values(), ', ') + ' FROM Swatch__c');";
    expect(read(`void any() { ${MAP} hues.remove('Stray__c'); ${both} }`)).toEqual({ any: ['blue', 'red'] });
    const use = `private void use(Map<String, String> hues) { hues.remove('Stray__c'); ${both} }`;
    expect(read(use, `void any() { ${MAP} use(hues); }`)).toEqual({ any: ['blue', 'red'] });
  });

  it('leaves a set that is not known where the code does not say which one it takes, or takes it in a loop', () => {
    for (const takes of ['hues.remove(one);', "for (Integer i = 0; i < 2; i++) { hues.remove('Stray__c'); }"])
      expect(fieldsReadBy(reader, [`void any(String one) { ${HUES} ${takes} ${QUERY} }`]), takes).toEqual({
        any: [NOT_KNOWN],
      });
    // By its place in a list, the code takes any of them.
    const list = HUES.replaceAll('Set<', 'List<');
    expect(fieldsReadBy(reader, [`void any() { ${list} hues.remove(0); ${QUERY} }`])).toEqual({ any: [NOT_KNOWN] });
    // A set of a round of its own is known in each.
    expect(
      read(`void any() { for (Integer i = 0; i < 2; i++) { ${HUES} hues.remove('Stray__c'); ${QUERY} } }`),
    ).toEqual({
      any: ['blue', 'red'],
    });
  });
});

describe('a text that a constant chooses', () => {
  const QUERY = (name: string): string => `'SELECT ${name} FROM Swatch__c'`;

  it('is the one of the way that runs', () => {
    for (const [constant, chosen] of [
      ['static final Boolean WIDE = true;', 'red'],
      ['static final Boolean WIDE = false;', 'blue'],
    ] as const) {
      const ways = [
        `void any() { Database.query(WIDE ? ${QUERY('Red__c')} : ${QUERY('Blue__c')}); }`,
        `void any() { String text = ${QUERY('Blue__c')}; if (WIDE) text = ${QUERY('Red__c')}; Database.query(text); }`,
        `void any() { String text = ${QUERY('Red__c')}; if (!WIDE) { text = ${QUERY('Blue__c')}; } Database.query(text); }`,
      ];
      for (const way of ways) expect(fieldsReadBy(reader, [constant, way]), way).toEqual({ any: [chosen] });
    }
    expect(readBy(`false ? ${QUERY('Red__c')} : ${QUERY('Blue__c')}`)).toEqual(['blue']);
  });

  it('leaves the code of the other way, and the constant, as they are read', () => {
    const { components } = analysisOf(reader, [
      'static final Boolean WIDE = true;',
      'void any(Swatch__c swatch) { if (!WIDE) { swatch.Red__c = null; } }',
    ]);
    const read = components.flatMap(({ references }) => references.map(({ to }) => to));
    expect(read).toContain('ApexClass:sorter#var:wide');
    expect(read).toContain('CustomField:swatch__c.red__c');
  });

  it('is both where the code can give the variable another value', () => {
    for (const variable of ['static Boolean WIDE = true;', 'static final Boolean WIDE = Test.isRunningTest();'])
      expect(
        fieldsReadBy(reader, [
          variable,
          `void any() { Database.query(WIDE ? ${QUERY('Red__c')} : ${QUERY('Blue__c')}); }`,
        ]),
      ).toEqual({ any: ['blue', 'red'] });
  });
});

describe('a text that the name of an object chooses, which a variable of the class holds', () => {
  const HOLDS = 'List<SObject> swatches; String name;';
  const MAKES =
    'Sorter(List<SObject> swatches) { this.swatches = swatches; name = swatches[0].getSObjectType().getDescribe().getName(); }';
  const USES =
    "void use() { String text = name == 'Swatch__c' ? 'Red__c' : 'Blue__c'; for (SObject one : swatches) one.get(text); }";
  const RUNS = 'public void execute(QueueableContext context) { use(); }';
  const HANDS = 'static void any(List<Swatch__c> swatches) { System.enqueueJob(new Sorter(swatches)); }';

  it('is the one of the way that every object of the class goes', () => {
    expect(namedByText(reader, [HOLDS, MAKES, USES, RUNS, HANDS])).toEqual({ use: ['swatch.red'] });
  });

  it('is one of both where an object of the class can hold no name', () => {
    const more = 'Sorter(List<SObject> swatches, Integer high) { this.swatches = swatches; }';
    const left = MAKES.replace(' name = ', ' if (swatches.size() > 1) return; name = ');
    for (const members of [
      [HOLDS, MAKES, more, USES, RUNS, HANDS.replace('(swatches))', '(swatches, 1))')],
      [HOLDS, left, USES, RUNS, HANDS],
    ])
      expect(namedByText(reader, members)['use'], members[1]).toEqual(
        expect.arrayContaining(['swatch.blue', 'swatch.red']),
      );
  });
});

describe('a name that the code asks the object for first', () => {
  const described: ObjectDescription = {
    name: 'Swatch__c',
    childRelationships: [],
    fields: ['Id', 'Name', 'Red__c'].map((name) => ({
      name,
      type: name === 'Id' ? 'id' : 'string',
      custom: name.endsWith('__c'),
      referenceTo: [],
      relationshipName: null,
    })),
  };
  const analysed = (body: string): SourceAnalysis => {
    const source = new ApexSource();
    source.object('Swatch__c', '<label>Swatch</label>');
    source.field('Swatch__c', 'Red__c', '<type>Text</type>');
    source.apexClass('Sorter', `public class Sorter {\n  void any(SObject swatch, String name) { ${body} }\n}\n`);
    return analyseSource(source.tree, source.listed, { apex: reader, duplicates: [], descriptions: [described] });
  };
  const codes = (body: string): string[] => analysed(body).issues.map(({ code }) => code);
  const FIELDS = 'Map<String, Schema.SObjectField> fields = Schema.SObjectType.Swatch__c.fields.getMap();';
  const READS = "Database.query('SELECT Stray__c FROM Swatch__c');";

  it('is unresolved, without a warning, since the code runs without the field as well', () => {
    for (const asks of [
      "fields.containsKey('Stray__c')",
      "fields.keySet().contains('stray__c')",
      "fields.get('Stray__c') != null",
    ]) {
      const body = `${FIELDS} if (${asks}) { ${READS} }`;
      expect(codes(body), asks).toEqual([]);
      const names = analysed(body).components.flatMap(({ references }) =>
        references.filter(({ toNameRaw }) => toNameRaw === 'Stray__c').map(({ resolution }) => resolution),
      );
      expect(new Set(names), asks).toEqual(new Set(['unresolved']));
    }
  });

  it('warns of a name that it does not ask for, or asks another object for', () => {
    expect(codes(READS)).toEqual(['FIELD_NOT_DESCRIBED']);
    expect(codes(`${FIELDS} if (fields.containsKey('Red__c')) { ${READS} }`)).toEqual(['FIELD_NOT_DESCRIBED']);
    const other = FIELDS.replace('Swatch__c', 'Account');
    expect(codes(`${other} if (fields.containsKey('Stray__c')) { ${READS} }`)).toEqual(['FIELD_NOT_DESCRIBED']);
  });
});

describe('the parent of a row that Salesforce keeps of a record', () => {
  it('is the record, of a history, a share and a feed', () => {
    for (const object of ['Swatch__History', 'Swatch__Share', 'Swatch__Feed']) {
      const row = `${object} one = [SELECT Parent.Red__c FROM ${object} LIMIT 1]; String hue = one.Parent.Blue__c;`;
      const { components } = analysisOf(reader, [`void any() { ${row} }`]);
      const fields = components.flatMap(({ references }) =>
        references.flatMap(({ to }) => (to?.startsWith('CustomField:swatch__c') === true ? [to] : [])),
      );
      expect(fields, object).toEqual(['CustomField:swatch__c.red__c', 'CustomField:swatch__c.blue__c']);
      expect(readBy(`'SELECT Parent.Red__c FROM ${object}'`), object).toEqual(['red']);
    }
  });
});
