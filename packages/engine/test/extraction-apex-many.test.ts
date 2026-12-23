/**
 * A call that gives a method more names than are followed: the first of them are read, and the call says that there are
 * others (decision record 0233).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** `count` names that the code writes: `first`, names that nothing defines, and `last`. */
const itemsOf = (count: number, first = 'Red__c', last = 'Blue__c'): string => {
  const between = Array.from({ length: count - 2 }, (_, at) => `F${String(at)}__c`);
  return [first, ...between, last].map((name) => `'${name}'`).join(', ');
};
const listOf = (count: number, first?: string, last?: string): string =>
  `new List<String>{ ${itemsOf(count, first, last)} }`;

/** The paths of the class that were not followed, as the warnings say it. */
const notFollowed = (analysis: ReturnType<typeof analysisOf>): string[] =>
  analysis.issues
    .filter(({ code }) => code === 'PATH_NOT_FOLLOWED')
    .map(({ message }) => message.replace('classes/Sorter.cls, ', ''));

const MAP = 'Map<String, List<String>>';
const OF_LIST = 'private void ofList(Swatch__c s, List<String> names) { for (String name : names) s.get(name); }';
const OF_BOTH =
  'private void ofBoth(Swatch__c s, String start, List<String> names) { for (String name : names) s.get(start + name); }';

describe('a call that gives a method more names than are followed', () => {
  it('says that there are others, whatever holds the names', () => {
    expect(
      fieldsReadBy(reader, [
        OF_LIST,
        OF_BOTH,
        `private void ofMap(Swatch__c s, ${MAP} lists) { for (String name : lists.get('a')) s.get(name); }`,
        `private void ofKey(Swatch__c s, ${MAP} lists, String key) { for (String name : lists.get(key)) s.get(name); }`,
        'private void onward(Swatch__c s, List<String> names) { ofList(s, names); }',
        `void written(Swatch__c s) { ofList(s, ${listOf(20)}); }`,
        `void kept(Swatch__c s) { List<String> names = ${listOf(20)}; ofList(s, names); }`,
        `void inMap(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => ${listOf(20)} }; ofMap(s, lists); }`,
        `void byKey(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => ${listOf(20)} }; ofKey(s, lists, 'a'); }`,
        `void inParts(Swatch__c s) { ofBoth(s, 'Gre', ${listOf(20, 'en__c', 'y__c')}); }`,
        `void further(Swatch__c s) { onward(s, ${listOf(20)}); }`,
        // As many as are followed, and one more.
        `void enough(Swatch__c s) { ofList(s, ${listOf(16)}); }`,
        `void oneMore(Swatch__c s) { ofList(s, ${listOf(17)}); }`,
      ]),
    ).toEqual({
      written: [NOT_KNOWN, 'red'],
      kept: [NOT_KNOWN, 'red'],
      inmap: [NOT_KNOWN, 'red'],
      bykey: [NOT_KNOWN, 'red'],
      inparts: [NOT_KNOWN, 'green'],
      further: [NOT_KNOWN, 'red'],
      enough: ['blue', 'red'],
      onemore: [NOT_KNOWN, 'red'],
    });
  });

  it('says nothing of what a method between them gives, which says so itself', () => {
    expect(
      fieldsReadBy(reader, [
        OF_BOTH,
        `private void between(Swatch__c s, String start) { ofBoth(s, start, ${listOf(20, 'en__c', 'y__c')}); }`,
        "void any(Swatch__c s) { between(s, 'Gre'); }",
      ]),
    ).toEqual({ between: [NOT_KNOWN], any: ['green'] });
  });

  it('says so where the names of the method itself are the first', () => {
    expect(
      fieldsReadBy(reader, [
        `private void besideOwn(Swatch__c s, List<String> more) {`,
        `    List<String> names = ${listOf(15, 'Grey__c', 'F99__c')};`,
        '    names.addAll(more);',
        '    for (String name : names) s.get(name);',
        '}',
        "void any(Swatch__c s) { besideOwn(s, new List<String>{ 'Red__c', 'Blue__c' }); }",
        "private void oneFirst(Swatch__c s, List<String> more) { for (String name : new List<String>{ 'Grey__c' }) s.get(name); ofOne(s, more); }",
        "private void ofOne(Swatch__c s, List<String> more) { List<String> names = new List<String>{ 'Green__c' }; names.addAll(more); for (String name : names) s.get(name); }",
        `void ones(Swatch__c s) { ofOne(s, ${listOf(20)}); }`,
      ]),
    ).toEqual({
      besideown: ['grey'],
      any: [NOT_KNOWN],
      onefirst: [NOT_KNOWN, 'grey'],
      ofone: ['green'],
      ones: [NOT_KNOWN, 'red'],
    });
  });

  it('says so where the names stand beside parameters of the caller, whose calls give those alone', () => {
    const params = Array.from({ length: 17 }, (_, at) => `p${String(at)}`);
    expect(
      fieldsReadBy(reader, [
        OF_LIST,
        `private void beside(Swatch__c s, String name) { ofList(s, new List<String>{ name, ${itemsOf(20)} }); }`,
        "void besides(Swatch__c s) { beside(s, 'Grey__c'); }",
        `private void alone(Swatch__c s, ${params.map((name) => `String ${name}`).join(', ')}) {`,
        `    ofList(s, new List<String>{ ${params.join(', ')} });`,
        '}',
        `void alones(Swatch__c s) { alone(s, ${itemsOf(17)}); }`,
        // The variable that holds too many texts holds the parameter as well, and stands where it is handed on.
        `private void either(Swatch__c s, String name, Integer at) {`,
        `    String one = 'Red__c'; ${Array.from({ length: 16 }, (_, at) => `if (at == ${String(at)}) one = 'F${String(at)}__c';`).join(' ')}`,
        '    if (at == 16) one = name;',
        '    ofText(s, one);',
        '}',
        'private void ofText(Swatch__c s, String name) { s.get(name); }',
        "void eithers(Swatch__c s) { either(s, 'Grey__c', 1); }",
        // The names that the caller has are few enough, and what the method makes of them is not.
        'private void few(Swatch__c s, String name, Integer at) {',
        `    String one = 'F0'; ${Array.from({ length: 8 }, (_, at) => `if (at == ${String(at)}) one = 'F${String(at + 1)}';`).join(' ')}`,
        '    if (at == 8) one = name;',
        '    ofEnds(s, one);',
        '}',
        "private void ofEnds(Swatch__c s, String start) { for (String end : new List<String>{ '__c', '1__c' }) s.get(start + end); }",
        "void fews(Swatch__c s) { few(s, 'Green', 1); }",
      ]),
    ).toEqual({
      beside: [NOT_KNOWN, 'red'],
      besides: ['grey'],
      alone: [NOT_KNOWN],
      alones: ['red'],
      either: [NOT_KNOWN],
      eithers: ['grey'],
      few: [NOT_KNOWN],
      fews: ['green'],
    });
  });

  it('says so where a method has more texts for its calls than where it is read by itself', () => {
    // Every call gives `late` as `false`, so of what `marked` gives back only one way is read in the method.
    const marked = 'private String marked(String name, Boolean late) { if (late) return name + 1; return 2 + name; }';
    const start = "String name = given; if (late) name = 'F98__c';";
    const names = `new List<String>{ ${itemsOf(12, 'F96__c', 'F97__c')}, name, name + marked(name, late), 'F99__c' }`;
    expect(
      fieldsReadBy(reader, [
        marked,
        OF_LIST,
        `private void itself(Swatch__c s, String given, Boolean late) { ${start} for (String one : ${names}) s.get(one); }`,
        `private void byCall(Swatch__c s, String given, Boolean late) { ${start} ofList(s, ${names}); }`,
        "void any(Swatch__c s) { itself(s, 'Red__c', false); byCall(s, 'Blue__c', false); }",
      ]),
    ).toEqual({ itself: [NOT_KNOWN], bycall: [NOT_KNOWN] });
  });

  it('says nothing of another use at the same call, of which every name is known', () => {
    const use = (first: string, second: string): string =>
      `private void use(Swatch__c s, List<String> names) { ${first} ${second} }`;
    const each = 'for (String name : names) s.get(name);';
    const query = "Database.query('SELECT ' + String.join(names, ',') + ' FROM Tint_Rule__mdt');";
    for (const method of [use(each, query), use(query, each)]) {
      const analysis = analysisOf(reader, [
        method,
        `private void between(Swatch__c s, String name) { use(s, new List<String>{ name, ${itemsOf(20)} }); }`,
        "void any(Swatch__c s) { between(s, 'Hue__c'); }",
      ]);
      const possible = analysis.components.flatMap(({ key, references }) =>
        references.filter(({ confidence }) => confidence === 'possible').map(({ to }) => `${key} ${String(to)}`),
      );
      expect(possible).toEqual(['ApexClass:sorter#method:between(swatch__c,string) CustomObject:swatch__c']);
    }
  });

  it('says of a query that not every text of it is known, where a part of each is', () => {
    const lists =
      "new List<String>{ 'F1', 'F2', 'F3', 'F4', 'Bl' }, new List<String>{ '1__c', '2__c', '3__c', '4__c', 'ue__c' }";
    const query = "Database.query('SELECT ' + start + end + ' FROM Swatch__c');";
    expect(
      fieldsReadBy(reader, [
        'private void ofQuery(List<String> starts, List<String> ends) {',
        `    for (String start : starts) for (String end : ends) ${query}`,
        '}',
        `void called() { ofQuery(${lists}); }`,
        // The same without a call.
        `void written() { for (String start : ${lists.split('}, ')[0] ?? ''} }) for (String end : ${lists.split('}, ')[1] ?? ''}) ${query} }`,
      ]),
    ).toEqual({ called: [NOT_KNOWN], written: [NOT_KNOWN] });
  });

  it('says so of a query that is no query with what stands for the names', () => {
    const conditions = `new List<String>{ ${Array.from({ length: 17 }, (_, at) => `'${at === 0 ? 'Red' : at === 16 ? 'Blue' : `F${String(at)}`}__c = null'`).join(', ')} }`;
    expect(
      fieldsReadBy(reader, [
        "private void ofWhere(List<String> all) { for (String one : all) Database.query('SELECT Id FROM Swatch__c WHERE ' + one); }",
        `void called() { ofWhere(${conditions}); }`,
      ]),
    ).toEqual({ called: [NOT_KNOWN, 'red'] });
  });

  it('leaves to the calls what is not known of a query that cannot be read without what they give', () => {
    expect(
      fieldsReadBy(reader, [
        "private void ofOrder(List<String> all) { for (String one : all) Database.query('SELECT Id FROM Swatch__c ' + one + ' DESC'); }",
        "void called() { ofOrder(new List<String>{ 'ORDER BY Red__c' }); }",
        'void other(Swatch__c s) { ofOrder(new List<String>{ s.Name }); }',
      ]),
    ).toEqual({ called: ['red'], other: [NOT_KNOWN] });
  });

  it('gives the warning of what the method does with the names, where the call gives them', () => {
    const analysis = analysisOf(reader, [
      "private void query(List<String> names) { for (String name : names) Database.query('SELECT Id FROM ' + name); }",
      'private void send(List<String> names) {',
      "    for (String name : names) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:' + name + '/a'); }",
      '}',
      'private void make(String space, List<String> names) { for (String name : names) Type.forName(space, name); }',
      // What is not known of the field stands where the field is declared, and not where the objects are handed on.
      'private void both(String field, List<String> names) {',
      "    for (String name : names) Database.query('SELECT ' + field + ' FROM ' + name);",
      '}',
      `void queries() { query(${listOf(17)}); }`,
      `void sends() { send(${listOf(17, 'Low', 'High')}); }`,
      'void makes() {',
      "    make('tint',",
      `        ${listOf(17, 'Low', 'High')});`,
      '}',
      // The one text the call gives most of is no list.
      'private void ofEnds(String start, List<String> ends) {',
      "    for (String end : ends) Database.query('SELECT Id FROM ' + start + end);",
      '}',
      'void ofOne(Integer at) {',
      `    String one = 'F0'; ${Array.from({ length: 8 }, (_, at) => `if (at == ${String(at)}) one = 'F${String(at + 1)}';`).join(' ')}`,
      '    ofEnds(one,',
      "        new List<String>{ 'Low__c', 'High__c' });",
      '}',
      'void boths(Swatch__c s) {',
      "    String field = 'Red__c'; if (s.Name == null) field = s.Name;",
      `    both(field, ${listOf(17, 'Low__c', 'Swatch__c')});`,
      '}',
    ]);
    expect(notFollowed(analysis)).toEqual([
      'line 10: the object of the query is a text that is not known here, so the query was not followed.',
      'line 11: the address of the request is a text that is not known here, so the named credential it can name was not followed.',
      'line 14: the name of the class is a text that is not known here, so it was not followed.',
      'line 21: the text of the query is not known here, so what it reads was not followed.',
      'line 26: the text of the query is not known here, so what it reads was not followed.',
    ]);
  });

  it('gives a warning for an object left out, where a field that is not known stands at the same place', () => {
    const analysis = analysisOf(reader, [
      'private void query(List<String> objects, List<String> fields) {',
      '    for (String name : objects) for (String field : fields)',
      "        Database.query('SELECT ' + field + ' FROM ' + name + '__c');",
      '}',
      'void any(Swatch__c s) {',
      "    query(new List<String>{ 'Low', 'High', 'Swatch' },",
      "        new List<String>{ s.Name, 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9' });",
      '}',
    ]);
    expect(notFollowed(analysis)).toEqual([
      'line 8: the text of the query is known only in part here, and it could not be read as a query as far as it is known, so what it reads was not followed.',
    ]);
  });

  it('says of a query of two texts what is not known of the one that cannot be read', () => {
    const analysis = analysisOf(reader, [
      'void any(Swatch__c s, Boolean late) {',
      "    String query = 'SELECT Id FROM Swatch__c WHERE Red__c = ' + s.Name;",
      "    if (late) query = 'SELECT Id ' + s.Name;",
      '    Database.query(query);',
      '}',
    ]);
    expect(notFollowed(analysis)).toEqual([
      'line 4: the text of the query is known only in part here, and it could not be read as a query as far as it is known, so what it reads was not followed.',
    ]);
  });
});
