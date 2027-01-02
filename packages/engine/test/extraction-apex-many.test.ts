/**
 * A call that gives a method more names than are followed: the first of them are read, and the call says that there are
 * others (decision record 0233).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { MOST_HELD } from '../src/extraction/apex-texts.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

/** More names than the texts of a loop through a list are followed as. */
const MANY = MOST_HELD + 4;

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

/** The name of the method of a key. */
const nameOf = (key: string): string => /#method:([a-z0-9]+)/.exec(key)?.[1] ?? key;

/** A variable `one` that is one of the values, as the code writes them, by the number `at`. */
const oneOf = (values: readonly string[]): string =>
  `String one = ${String(values[0])}; ${values.map((value, at) => `if (at == ${String(at)}) one = ${value};`).join(' ')}`;

/** A variable `one` that is one of `count` names without an ending, by the number `at`. */
const textOf = (count: number): string =>
  `String one = 'F0'; ${Array.from({ length: count - 1 }, (_, at) => `if (at == ${String(at)}) one = 'F${String(at + 1)}';`).join(' ')}`;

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
        `void written(Swatch__c s) { ofList(s, ${listOf(MANY)}); }`,
        `void kept(Swatch__c s) { List<String> names = ${listOf(MANY)}; ofList(s, names); }`,
        `void inMap(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => ${listOf(MANY)} }; ofMap(s, lists); }`,
        `void byKey(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => ${listOf(MANY)} }; ofKey(s, lists, 'a'); }`,
        `void inParts(Swatch__c s) { ofBoth(s, 'Gre', ${listOf(MANY, 'en__c', 'y__c')}); }`,
        `void further(Swatch__c s) { onward(s, ${listOf(MANY)}); }`,
        // As many as are followed, and one more.
        `void enough(Swatch__c s) { ofList(s, ${listOf(MOST_HELD)}); }`,
        `void oneMore(Swatch__c s) { ofList(s, ${listOf(MOST_HELD + 1)}); }`,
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
        `private void between(Swatch__c s, String start) { ofBoth(s, start, ${listOf(MANY, 'en__c', 'y__c')}); }`,
        "void any(Swatch__c s) { between(s, 'Gre'); }",
      ]),
    ).toEqual({ between: [NOT_KNOWN], any: ['green'] });
  });

  it('says so where the names of the method itself are the first, and not where only those are left out', () => {
    expect(
      fieldsReadBy(reader, [
        `private void besideOwn(Swatch__c s, List<String> more) {`,
        `    List<String> names = ${listOf(MOST_HELD - 1, 'Grey__c', 'F99__c')};`,
        '    names.addAll(more);',
        '    for (String name : names) s.get(name);',
        '}',
        "void any(Swatch__c s) { besideOwn(s, new List<String>{ 'Red__c', 'Blue__c' }); }",
        "private void oneFirst(Swatch__c s, List<String> more) { for (String name : new List<String>{ 'Grey__c' }) s.get(name); ofOne(s, more); }",
        "private void ofOne(Swatch__c s, List<String> more) { List<String> names = new List<String>{ 'Green__c' }; names.addAll(more); for (String name : names) s.get(name); }",
        `void ones(Swatch__c s) { ofOne(s, ${listOf(MANY)}); }`,
      ]),
    ).toEqual({
      besideown: ['grey'],
      any: ['blue', 'red'],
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
        `private void beside(Swatch__c s, String name) { ofList(s, new List<String>{ name, ${itemsOf(MANY)} }); }`,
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
        "private void ofEnds(Swatch__c s, String start) { s.get(start + (s.Name == null ? '__c' : '1__c')); }",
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
    const names = Array.from({ length: 12 }, (_, at) => `'F${String(at)}__c'`);
    const one = oneOf([...names, 'name', 'name + marked(name, late)', "'F99__c'"]);
    const ofText = 'private void ofText(Swatch__c s, String one) { s.get(one); }';
    const rest = 'Swatch__c s, String given, Boolean late, Integer at';
    expect(
      fieldsReadBy(reader, [
        marked,
        ofText,
        `private void itself(${rest}) { ${start} ${one} s.get(one); }`,
        `private void byCall(${rest}) { ${start} ${one} ofText(s, one); }`,
        "void any(Swatch__c s, Integer at) { itself(s, 'Red__c', false, at); byCall(s, 'Blue__c', false, at); }",
      ]),
    ).toEqual({ itself: [NOT_KNOWN], bycall: [NOT_KNOWN], any: ['blue', 'blue__c2blue', 'red', 'red__c2red'] });
    // Beside a use of another place, or of another object at the same place, of which names are left out in both.
    const beside = [
      marked,
      `private void itself(${rest}) { ${start} ${one}`,
      `    for (String other : ${listOf(MANY)}) s.get(other);`,
      '    s.get(one);',
      '}',
      'private void ofTwo(Swatch__c s, Tint_Rule__mdt rule, String name, List<String> others) {',
      '    for (String other : others) rule.get(other); s.get(name);',
      '}',
      `private void byCall(Tint_Rule__mdt rule, ${rest}) { ${start} ${one}`,
      `    ofTwo(s, rule, one, ${listOf(MANY)});`,
      '}',
      "void any(Swatch__c s, Tint_Rule__mdt rule, Integer at) { itself(s, 'Red__c', false, at); byCall(rule, s, 'Blue__c', false, at); }",
    ];
    const possible = analysisOf(reader, beside).components.flatMap(({ key, references }) =>
      references
        .filter(({ confidence }) => confidence === 'possible')
        .map(({ to, location }) => `${nameOf(key)}: ${String(to)} in line ${String(location?.line)}`),
    );
    expect(possible).toEqual([
      'bycall: CustomObject:swatch__c in line 11',
      'bycall: CustomObject:tint_rule__mdt in line 11',
      'itself: CustomObject:swatch__c in line 4',
      'itself: CustomObject:swatch__c in line 5',
    ]);
  });

  it('says nothing of another use at the same call, of which every name is known', () => {
    const use = (first: string, second: string): string =>
      `private void use(Swatch__c s, List<String> names) { ${first} ${second} }`;
    const each = 'for (String name : names) s.get(name);';
    const query = "Database.query('SELECT ' + String.join(names, ',') + ' FROM Tint_Rule__mdt');";
    for (const method of [use(each, query), use(query, each)]) {
      const analysis = analysisOf(reader, [
        method,
        `private void between(Swatch__c s, String name) { use(s, new List<String>{ name, ${itemsOf(MANY)} }); }`,
        "void any(Swatch__c s) { between(s, 'Hue__c'); }",
      ]);
      const possible = analysis.components.flatMap(({ key, references }) =>
        references.filter(({ confidence }) => confidence === 'possible').map(({ to }) => `${key} ${String(to)}`),
      );
      expect(possible).toEqual(['ApexClass:sorter#method:between(swatch__c,string) CustomObject:swatch__c']);
    }
  });

  it('says of a query that not every text of it is known, where a part of each is', () => {
    const parts = (last: string, rest: string): string =>
      `new List<String>{ ${Array.from({ length: 39 }, (_, at) => `'F${String(at)}${rest}'`).join(', ')}, '${last}' }`;
    const lists = `${parts('Bl', '')}, ${parts('ue__c', '__c')}`;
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
    const conditions = `new List<String>{ ${Array.from({ length: MOST_HELD + 1 }, (_, at) => `'${at === 0 ? 'Red' : at === MOST_HELD ? 'Blue' : `F${String(at)}`}__c = null'`).join(', ')} }`;
    expect(
      fieldsReadBy(reader, [
        "private void ofWhere(List<String> all) { for (String one : all) Database.query('SELECT Id FROM Swatch__c WHERE ' + one); }",
        `void called() { ofWhere(${conditions}); }`,
      ]),
    ).toEqual({ called: [NOT_KNOWN, 'red'] });
  });

  it('names at each call what a method writes of a query that it cannot read (decision record 0234)', () => {
    expect(
      fieldsReadBy(reader, [
        "private void ofOrder(String one) { Database.query('SELECT Green__c FROM Swatch__c ' + one + ' DESC NULLS LAST'); }",
        "private void ofSign(String sign) { Database.query('SELECT Green__c FROM Swatch__c WHERE Grey__c !' + sign + ' null'); }",
        "void orders() { ofOrder('ORDER BY Red__c'); }",
        "void signs() { ofSign('='); }",
      ]),
    ).toEqual({ oforder: [NOT_KNOWN], ofsign: [NOT_KNOWN], orders: ['green', 'red'], signs: ['green', 'grey'] });
  });

  it('says it once of each use at a call, and not of one of which every name is known', () => {
    const possible = (...members: string[]): string[] =>
      analysisOf(reader, members).components.flatMap(({ key, references }) =>
        references
          .filter(({ confidence }) => confidence === 'possible')
          .map(({ to, location }) => {
            const line = members[(location?.line ?? 0) - 2] ?? '';
            return `${nameOf(key)}: ${String(to)} at ${/^\w+/.exec(line.slice((location?.column ?? 0) - 1))?.[0] ?? '?'}`;
          }),
      );
    // The record that a method reads two names of is one use to the key of neither.
    const two =
      'private void use(Swatch__c s, List<String> names, String one) { for (String name : names) s.get(name); s.get(one); }';
    const call = `void any(Swatch__c s) { use(s, ${listOf(MANY)}, 'Green__c'); }`;
    expect(possible(two, call)).toEqual(['any: CustomObject:swatch__c at List']);
    expect(possible(call, two)).toEqual(['any: CustomObject:swatch__c at List']);
    // An early round of a loop leaves out no name, and a later one does.
    const rounds = [
      'private void use(Swatch__c s, String first) {',
      '    String name = first;',
      `    for (String next : ${listOf(MANY)}) { s.get(name); name = next; }`,
      '}',
      "void any(Swatch__c s) { use(s, 'Green__c'); }",
    ];
    expect(possible(...rounds)).toEqual(['use: CustomObject:swatch__c at name']);
    // Nine names and a parameter, of which the first use makes twenty names and the second ten.
    const ends = "s.get(one + (s.Name == null ? '__c' : '1__c'));";
    const query = "Database.query('SELECT ' + one + '__c FROM Tint_Rule__mdt');";
    const caller = [
      `private void between(Swatch__c s, String name, Integer at) { ${textOf(9)} if (at == 9) one = name;`,
      '    use(s, one); }',
      "void any(Swatch__c s) { between(s, 'Hue', 1); }",
    ];
    for (const body of [ends + query, query + ends]) {
      expect(possible(`private void use(Swatch__c s, String one) { ${body} }`, ...caller)).toEqual([
        'between: CustomObject:swatch__c at one',
      ]);
    }
  });

  it('says it at the list of a map, where that gives the most names', () => {
    const members = [
      `private void use(Swatch__c s, String start, ${MAP} lists) {`,
      "    for (String name : lists.get('b')) s.get(start + name);",
      "    for (String name : lists.get('a')) s.get(start + name);",
      '}',
      'void any(Swatch__c s) {',
      `    ${MAP} lists = new ${MAP}{ 'a' => ${listOf(MANY, 'en__c', 'y__c')}, 'b' => new List<String>{ 'en__c' } };`,
      '    use(s,',
      "        'Gre',",
      '        lists);',
      '}',
    ];
    const lines = analysisOf(reader, members).components.flatMap(({ references }) =>
      references.filter(({ confidence }) => confidence === 'possible').map(({ location }) => location?.line),
    );
    expect(lines).toEqual([10]);
  });

  it('reads again the texts that a method alone writes only where they are read together with those of the call', () => {
    // A text that is no query is no part of what the code runs, where another way of the same value is a query.
    const query = [
      'private void use(String clause, Boolean late) {',
      "    String query = 'SELECT Red__c FROM Swatch__c'; if (late) query = 'WHERE ' + clause;",
      '    Database.query(query);',
      '}',
      "void any(Boolean late) { use('Red__c = null', late); }",
    ];
    expect(notFollowed(analysisOf(reader, query))).toEqual([]);
    // The space of the class is the method's, and its name the call's.
    const { components } = analysisOf(
      reader,
      ["private void make(String name) { Type.forName('', name); }", "void any() { make('Mixer'); }"],
      { Mixer: ['public class Mixer {}'] },
    );
    const uses = components.flatMap(({ key, references }) =>
      references.filter(({ kind }) => kind === 'uses-type').map(({ to }) => `${nameOf(key)}: ${String(to)}`),
    );
    expect(uses).toEqual(['any: ApexClass:mixer']);
  });

  it('says so of a method that has more texts of a query for its calls, also where one of those has a mode', () => {
    const marked =
      "private String marked(String end, Boolean late) { return (late ? 'USING SCOPE Mine ' : 'USING SCOPE Team ') + end; }";
    const orders = Array.from({ length: 5 }, (_, at) => `'ORDER BY F${String(at)}__c'`);
    for (const mode of ['', 'WITH USER_MODE ']) {
      const analysis = analysisOf(reader, [
        marked,
        'private void itself(String given, Boolean late, Integer at) {',
        `    String end = given; if (late) end = '${mode}ORDER BY F98__c';`,
        `    ${oneOf([...orders, 'end', 'marked(end, late)', "'ORDER BY F99__c'"])}`,
        "    Database.query('SELECT ' + (at == 99 ? 'Id' : 'Name') + ' FROM Swatch__c ' + one);",
        '}',
        "void any(Integer at) { itself('ORDER BY Red__c', false, at); }",
      ]);
      expect(notFollowed(analysis)).toEqual([
        'line 6: the text of the query is not known here, so what it reads was not followed.',
      ]);
    }
  });

  it('gives the warning of what the method does with the names, where the call gives them', () => {
    const analysis = analysisOf(reader, [
      "private void query(List<String> names) { for (String name : names) Database.query('SELECT Id FROM ' + name); }",
      'private void send(List<String> names) {',
      "    for (String name : names) { HttpRequest r = new HttpRequest(); r.setEndpoint('callout:' + name + '/a'); }",
      '}',
      'private void make(String space, List<String> names) { for (String name : names) Type.forName(space, name); }',
      // What is not known of the field stands where the field is declared, and not where the objects are handed on.
      'private void both(String field, String name) {',
      "    Database.query('SELECT ' + field + ' FROM ' + name);",
      '}',
      `void queries() { query(${listOf(MOST_HELD + 1)}); }`,
      `void sends() { send(${listOf(MOST_HELD + 1, 'Low', 'High')}); }`,
      'void makes() {',
      "    make('tint',",
      `        ${listOf(MOST_HELD + 1, 'Low', 'High')});`,
      '}',
      // The one text the call gives most of is no list.
      'private void ofEnds(String start, Boolean high) {',
      "    Database.query('SELECT Id FROM ' + start + (high ? 'High__c' : 'Low__c'));",
      '}',
      'void ofOne(Integer at) {',
      `    String one = 'F0'; ${Array.from({ length: 8 }, (_, at) => `if (at == ${String(at)}) one = 'F${String(at + 1)}';`).join(' ')}`,
      '    ofEnds(one,',
      '        at == 8);',
      '}',
      `void boths(Swatch__c s, Integer at) { ${textOf(17)}`,
      "    String field = 'Red__c'; if (s.Name == null) field = s.Name;",
      '    both(field, one);',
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
      'private void query(String name, String field) {',
      "    Database.query('SELECT ' +",
      "        field + ' FROM ' + name + '__c');",
      '}',
      `void any(Swatch__c s, Integer at) { ${textOf(9)}`,
      "    query(at == 1 ? 'Low' : at == 2 ? 'High' : 'Swatch',",
      '        at == 9 ? s.Name : one);',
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
