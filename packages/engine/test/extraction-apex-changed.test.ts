/**
 * What a method of a text such as `trim` or `removeEnd` makes of a text that a call hands to a method (decision record
 * 0235).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const fieldsRead = (members: readonly string[]) => fieldsReadBy(reader, members);

/** What `go` reads, which hands `given` to a method that reads the field `name` of its parameter `p`. */
const readOf = (name: string, given: string): Record<string, string[]> =>
  fieldsRead([
    `void use(Swatch__c s, String p) { s.get(${name}); }`,
    `void go(Swatch__c s, String own) { use(s, ${given}); }`,
  ]);

/** The same, where a method between the two hands `handed` on, of its own parameter `q`. */
const readThrough = (name: string, handed: string, given: string): Record<string, string[]> =>
  fieldsRead([
    `void use(Swatch__c s, String p) { s.get(${name}); }`,
    `void mid(Swatch__c s, String q) { use(s, ${handed}); }`,
    `void go(Swatch__c s) { mid(s, ${given}); }`,
  ]);

describe('a text that a method changes', () => {
  it.each([
    ['p.trim()', "' Red__c '"],
    ["p.toLowerCase().removeEnd('_old')", "'RED__C_OLD'"],
    ["p.removeStart('S.') + '__c'", "'S.Red'"],
    ['String.escapeSingleQuotes(p.trim())', "' Red__c'"],
    ["p.trim().removeEnd('a').trim().removeEnd('b').trim().removeEnd('d').trim()", "'Red__c'"],
    // Less than what is taken away, where nothing of it stands beside.
    ["('Red' + p).removeEnd('__x')", "'__c'"],
    ["('Red__c' + p).trim()", "' '"],
    ["('Red__c' + p).removeEnd('_old')", "''"],
    ["(p + 'Red__c').removeStart('S.')", "''"],
    ["(p + 'Red__c').trim()", "' '"],
  ])('is at the call what is left of it: %s of %s', (name, given) => {
    expect(readOf(name, given)).toEqual({ go: ['red'] });
  });

  it.each([
    ["p.trim() + 'Red__c'", "''"],
    ["p.trim() + 'Red__c'", "' '"],
    ["'Red__c' + p.trim()", "' '"],
    ["p.removeEnd('x_') + 'Red__c'", "'x_'"],
    ["p.removeStart('x_') + 'Red__c'", "'x_'"],
    ["String.escapeSingleQuotes(p.trim()) + 'Red__c'", "' '"],
  ])('leaves the call the name that the method makes of an empty text: %s of %s', (name, given) => {
    expect(readOf(name, given)).toEqual({ go: ['red'] });
    expect(readThrough(name, 'q', given)).toEqual({ go: ['red'] });
  });

  it('leaves the call the name that is made of an item of a list, also of an empty one', () => {
    const of = (name: string, item: string): Record<string, string[]> =>
      fieldsRead([
        `void use(Swatch__c s, List<String> all) { for (String p : all) s.get(${name}); }`,
        `void go(Swatch__c s) { use(s, new List<String>{ ${item} }); }`,
      ]);
    expect(of("p + 'Red__c'", "''")).toEqual({ go: ['red'] });
    expect(of("p.trim() + 'Red__c'", "' '")).toEqual({ go: ['red'] });
    expect(of("p.removeEnd('_old')", "'Red__c_old'")).toEqual({ go: ['red'] });
    expect(of("p.removeEnd('__c')", "'Red__c', UserInfo.getName() + 'c'")).toEqual({ go: [NOT_KNOWN] });
  });

  it('leaves the call the name that is made of an empty item of a list whose key it gives', () => {
    expect(
      fieldsRead([
        "Map<String, List<String>> tints = new Map<String, List<String>>{ 'warm' => new List<String>{ '_x' } };",
        "void use(Swatch__c s, String k) { for (String p : tints.get(k)) s.get(p.removeEnd('_x') + 'Red__c'); }",
        "void go(Swatch__c s) { use(s, 'warm'); }",
      ]),
    ).toEqual({ go: ['red'] });
  });

  it('is another text as an item of a list than as the list in one text, in a loop too', () => {
    expect(
      fieldsRead([
        `void use(Swatch__c s, List<String> names) {
          for (String first : names) {
            String a = first;
            String b = 'Blue__c';
            for (Integer i = 0; i < 9; i++) { b = a; a = String.join(names, ''); }
            s.get(b);
          }
        }`,
        "void go(Swatch__c s) { use(s, new List<String>{ 'Red', '__c' }); }",
      ]),
    ).toEqual({ go: [NOT_KNOWN, 'red'], use: ['blue'] });
  });

  it('is another text than the one that is not changed, in a loop too', () => {
    // The third round reads by what the first one made of the parameter.
    expect(
      fieldsRead([
        "void use(Swatch__c s, String p) { String t = p; String u = p; for (Integer i = 0; i < 3; i++) { s.get(t); t = u; u = p.removeEnd('_x'); } }",
        "void go(Swatch__c s) { use(s, 'Red__c_x'); }",
      ]),
    ).toEqual({ go: ['red'] });
    // So does it where another change made the text before.
    expect(
      fieldsRead([
        "void use(Swatch__c s, String p) { String t = p; String u = p.removeEnd('_y'); for (Integer i = 0; i < 3; i++) { s.get(t); t = u; u = p.removeEnd('_x'); } }",
        "void go(Swatch__c s) { use(s, 'Red__c_x'); }",
      ]),
    ).toEqual({ go: ['red'] });
  });

  /** A text changed this many times, each time in another way. */
  const often = (name: string, times: number): string =>
    `${name}${Array.from({ length: times }, (_, index) => `.removeEnd('${String(index)}')`).join('')}`;

  it.each([
    // The end stands in part in the text the call gives, and in part beside it.
    ["('Red__c_o' + p).removeEnd('_old')", "'ld'"],
    ["('Red__c_old' + p).removeEnd('_old')", "''"],
    ["(p + 'old_Red__c').removeStart('old_')", "''"],
    ["(p + 'ld_Red__c').removeStart('old_')", "'o'"],
    ["('Red__c ' + p).trim()", "''"],
    ["(p + ' Red__c').trim()", "' '"],
    // What the call gives is not known as a whole, and the end goes over into the part that is not.
    ["p.removeEnd('__c')", "UserInfo.getName() + 'c'"],
    ["p.removeStart('__')", "'_' + UserInfo.getName()"],
    ["p.removeEnd('__c')", "own + 'c'"],
  ])('is not known at the call where the change goes over into what stands beside it: %s of %s', (name, given) => {
    expect(readOf(name, given)).toEqual({ go: [NOT_KNOWN] });
  });

  it('is not known in the method where no call can say it, as where it is changed more often than is followed', () => {
    expect(readOf(often('p', 9), "'Red__c'")).toEqual({ use: [NOT_KNOWN] });
  });

  it.each([
    ["(p + 'old').removeEnd('_old')", "'Red__c_'"],
    ["(p + 'c').removeEnd('.c')", "'Red__'"],
    ["('S' + p).removeStart('S.')", "'.Red__c'"],
    ["('R' + p).removeStart('R.')", "'ed__c'"],
    ["(p + 'OLD').toLowerCase().removeEnd('_old')", "'RED__C_'"],
  ])('loses an end or a start of which the call gives a part, and keeps it otherwise: %s of %s', (name, given) => {
    expect(readOf(name, given)).toEqual({ go: ['red'] });
    expect(readThrough(name, 'q', given)).toEqual({ go: ['red'] });
  });

  it('names nothing in a query that a part of an end stands behind', () => {
    const members = (given: string): string[] => [
      "void use(String p) { Database.query('SELECT ' + (p + '_old').removeEnd('__old') + ' FROM Swatch__c'); }",
      `void go() { use(${given}); }`,
    ];
    expect(fieldsRead(members("'Red__c'"))).toEqual({});
    expect(fieldsRead(members("'Red__c_'"))).toEqual({ go: ['red'] });
  });

  it('is known beside an empty text, where nothing beside that is white space', () => {
    const both = (p: string, q: string, after = "''"): Record<string, string[]> =>
      fieldsRead([
        `void use(Swatch__c s, String p, String q) { s.get((p + q).trim() + ${after}); }`,
        `void go(Swatch__c s) { use(s, ${p}, ${q}); }`,
      ]);
    expect(both("'Red__c'", "''")).toEqual({ go: ['red'] });
    expect(both("' '", "'Red__c '")).toEqual({ go: ['red'] });
    expect(both("' Red__c'", "' '")).toEqual({ go: ['red'] });
    expect(both("''", "' '", "'Red__c'")).toEqual({ go: ['red'] });
    expect(readOf("(p + ' ').trim() + 'Red__c'", "''")).toEqual({ go: ['red'] });
    expect(readOf("(p + 'x').trim().removeEnd('x') + 'Red__c'", "''")).toEqual({ go: ['red'] });
    expect(
      fieldsRead([
        "void use(Swatch__c s, String p, String q) { s.get((p + q + '_x').trim().removeEnd('_x')); }",
        "void go(Swatch__c s) { use(s, '', 'Red__c'); }",
      ]),
    ).toEqual({ go: ['red'] });
    // The end takes away what the white space stood in front of.
    expect(
      fieldsRead([
        "void use(Swatch__c s, String p, String q) { s.get((p + q).trim().removeEnd(' Red__c') + 'Blue__c'); }",
        "void go(Swatch__c s) { use(s, ' ', ' Red__c'); }",
      ]),
    ).toEqual({ go: [NOT_KNOWN] });
    expect(
      fieldsRead([
        "static void put(List<String> all, String p, String q) { all.add((p + q).trim()); all.add('x'); }",
        'void go(Swatch__c s) {',
        '    List<String> all = new List<String>();',
        "    put(all, ' ', '');",
        "    for (String one : all) s.get(one + 'Red__c');",
        '}',
      ]),
    ).toEqual({ go: ['red'] });
    // White space on both sides of an empty text can go: one is taken away before the other text is there.
    expect(readOf("('Red__c ' + (p + ' ').trim()).trim()", "''")).toEqual({ go: [NOT_KNOWN] });
    expect(readOf("('Red__c' + (p + ' ').trim()).trim()", "''")).toEqual({ go: ['red'] });
    // The white space in front of the empty text is no part of what `trim` changes.
    expect(
      fieldsRead([
        "void use(String p) { Database.query('SELECT Id, ' + (p + ' ').trim() + 'Red__c FROM Swatch__c'); }",
        "void go() { use(''); }",
      ]),
    ).toEqual({ go: ['red'] });
    expect(both("'Red__c '", "''")).toEqual({ go: [NOT_KNOWN] });
    // An end is taken away after the white space, also of what stood beside the empty text.
    expect(readOf("('Red__c_x' + p).trim().removeEnd('_x')", "' '")).toEqual({ go: [NOT_KNOWN] });
    // The space in front of the name goes with the end here, though it was white space at the start before.
    expect(readOf("(p + ' Red__c').trim().removeEnd(' Red__c') + 'Blue__c'", "''")).toEqual({ go: [NOT_KNOWN] });
    expect(readThrough("(p + ' Red__c').trim().removeEnd(' Red__c') + 'Blue__c'", 'q', "''")).toEqual({
      go: [NOT_KNOWN],
    });
    expect(readThrough("('x' + (p.trim() + ' Red__c').trim()).removeStart('x')", "' ' + q", "''")).toEqual({
      go: [NOT_KNOWN],
    });
    expect(readOf("(p + ' Red__c').trim().removeEnd('Red__c').trim() + 'Blue__c'", "''")).toEqual({ go: [NOT_KNOWN] });
  });

  it('does not know what a later `trim` leaves of a text that an end took whole after a `trim` of another', () => {
    // The first `trim` takes the space of `q` as well, where `p` is empty: the end is not there then.
    const use = (end: string, given: string): Record<string, string[]> =>
      fieldsRead([
        `void use(Swatch__c s, String p, String q) { s.get(('Red_' + (p + q).trim().removeEnd('${end}')).trim()); }`,
        `void go(Swatch__c s) { use(s, ${given}); }`,
      ]);
    expect(use(' _c', "'', ' _c'")).toEqual({ go: [NOT_KNOWN] });
    expect(use(' _c', "' ', '  _c'")).toEqual({ go: [NOT_KNOWN] });
    expect(use('_c', "'_c', '_c'")).toEqual({ go: ['red'] });
    // The same at the start: the first `trim` takes the space behind the start where `q` is empty.
    const useOfStart = (given: string): Record<string, string[]> =>
      fieldsRead([
        "void use(Swatch__c s, String p, String q) { s.get(((p + q).trim().removeStart('S. ') + 'Red__c').trim()); }",
        `void go(Swatch__c s) { use(s, ${given}); }`,
      ]);
    expect(useOfStart("'S. ', ''")).toEqual({ go: [NOT_KNOWN] });
    expect(useOfStart("'S.  ', ' '")).toEqual({ go: [NOT_KNOWN] });
    expect(readThrough("(p + ' ').trim().removeStart('S.  ').trim() + 'Red__c'", "'S. ' + q", "'  '")).toEqual({
      go: [NOT_KNOWN],
    });
  });

  it('keeps white space that goes over into what stands beside it, where a later `trim` finds nothing there', () => {
    const name = (after: string): string => `(p + ' Blue').trim().removeEnd(' Blue').trim() + ${after}`;
    expect(readOf(name("'__c'"), "' '")).toEqual({ go: [NOT_KNOWN] });
    expect(readOf(name("'Red__c'"), "' x'")).toEqual({});
  });

  it('is not known where a change can have taken from any part beside it what a call gives less of', () => {
    const makes = (name: string, given: string, after = "''"): Record<string, string[]> =>
      fieldsRead([
        `String make(String p, String q) { return ${name}; }`,
        `void go(Swatch__c s) { s.get(make(${given}) + ${after}); }`,
      ]);
    const taken = "(p + q + ' Red').trim().removeEnd(' Red')";
    expect(makes(`${taken}.trim()`, "' ', ' '", "'__c'")).toEqual({ go: [NOT_KNOWN] });
    expect(makes("(p + q + ' Red__c').trim().removeEnd(' Red__c')", "'', ''", "'Blue__c'")).toEqual({
      go: [NOT_KNOWN],
    });
    // Nothing of the end can have been white space that a part had to give.
    expect(makes("(p + q + 'Red').trim().removeEnd('Red')", "'', ''", "'Blue__c'")).toEqual({ go: ['blue'] });
  });

  it('is not known where a text that a call or a variable gives is the whole end that is taken away', () => {
    expect(
      fieldsRead([
        "String make(String p, String q) { return (p + q).trim().removeEnd(' Red'); }",
        "void go(Swatch__c s) { s.get(make('', ' Red') + '__c'); }",
      ]),
    ).toEqual({ go: [NOT_KNOWN] });
    expect(
      fieldsRead([
        "String kept = ' Red';",
        "void use(Swatch__c s, String p) { s.get((p + kept).trim().removeEnd(' Red') + '__c'); }",
        "void go(Swatch__c s) { use(s, ''); }",
      ]),
      // The variable holds the only text its class gives it (decision record 0258), so the call says it.
    ).toEqual({ go: [NOT_KNOWN] });
  });

  it('is not known where nothing is left of a part, and the end that is taken away starts with white space', () => {
    // Java makes `Red__c` of it: `trim` takes the white space that the end starts with.
    const name = "(p + p + 'Red__c ').trim().removeEnd(' Red__c')";
    expect(readOf(name, "' '")).toEqual({ go: [NOT_KNOWN] });
    expect(
      fieldsRead([`String make(String p) { return ${name}; }`, "void go(Swatch__c s) { s.get(make(' ')); }"]),
    ).toEqual({ go: [NOT_KNOWN] });
  });

  it('stays not known in the next call, whatever that puts beside it', () => {
    const makes = "String make(String p) { return ('Red ' + p).trim(); }";
    expect(
      fieldsRead([
        makes,
        "void more(Swatch__c s, String p) { s.get(p + '__c'); }",
        "void go(Swatch__c s) { more(s, make('').removeStart('Red ')); }",
      ]),
    ).toEqual({ go: [NOT_KNOWN] });
    expect(
      fieldsRead([
        makes,
        "void more(Swatch__c s, String p) { s.get(p + 'Blue__c'); }",
        "void go(Swatch__c s) { more(s, make('').removeStart('Red ')); }",
      ]),
    ).toEqual({ go: [NOT_KNOWN] });
  });

  it('is not known where a method between the two makes it of its own parameter', () => {
    // The method between them says so where no call of it can, and its call where it can.
    expect(readThrough("p.removeEnd('__c')", "q + 'c'", "'Red__c__'")).toEqual({ go: ['red'] });
    expect(readThrough("p.removeStart('S.')", "'S' + q", "'.Red__c'")).toEqual({ go: ['red'] });
    expect(readThrough(often('p', 9), 'q', "'Red__c'")).toEqual({ use: [NOT_KNOWN] });
    expect(readThrough(often('p', 8), "q.removeEnd('a')", "'Red__c'")).toEqual({ mid: [NOT_KNOWN] });
    expect(readThrough("('Red__c ' + p).trim()", 'q', "' '")).toEqual({ go: [NOT_KNOWN] });
    expect(readThrough("('Red__c_o' + p).removeEnd('_old')", "'l' + q", "'d'")).toEqual({ go: [NOT_KNOWN] });
    expect(readThrough("(p + 'Red__c').removeStart('S.')", "q + '.'", "'S'")).toEqual({ go: [NOT_KNOWN] });
  });

  it('goes over into the text of another parameter only where the last one is less than the end', () => {
    expect(
      fieldsRead([
        "void use(Swatch__c s, String p, String q) { s.get((p + q).removeEnd('__c') + '__c'); }",
        "void less(Swatch__c s) { use(s, 'Red__c', ''); }",
        "void more(Swatch__c s) { use(s, 'Bl', 'ue__c'); }",
      ]),
    ).toEqual({ less: [NOT_KNOWN], more: ['blue'] });
  });

  it('keeps the names of a query in front of an end that is not known', () => {
    expect(
      fieldsRead([
        "void use(String q) { Database.query(q.removeEnd(' AND ')); }",
        "void go() { use('SELECT Red__c FROM Swatch__c WHERE Blue__c = 1 AND ' + UserInfo.getName() + ' '); }",
      ]),
    ).toEqual({ go: [NOT_KNOWN, 'blue', 'red'] });
  });

  it('keeps a query whole whose text the method escapes', () => {
    const members = (name: string): string[] => [
      `void use(String p) { Database.query('SELECT Red__c FROM Swatch__c WHERE Name = \\'' + ${name} + '\\''); }`,
      "void go() { use('it\\'s'); }",
    ];
    expect(fieldsRead(members('String.escapeSingleQuotes(p)'))).toEqual({ use: ['red'] });
    expect(fieldsRead(members('p'))).toEqual({ use: ['red'], go: [NOT_KNOWN] });
  });

  it('is made only on the way of the method that the call chooses', () => {
    const members = (name: string): string[] => [
      `void use(Swatch__c s, String k, String p) { String t = 'Green__c'; if (k == 'a') t = p; s.get(${name}); }`,
      "void go(Swatch__c s) { use(s, 'b', 'Blue__c '); }",
    ];
    expect(fieldsRead(members('t.trim()'))).toEqual({ use: ['green'] });
    expect(fieldsRead(members("t.removeEnd('c').removeEnd('_')"))).toEqual({});
    expect(fieldsRead(members(often('t', 9)))).toEqual({ use: [NOT_KNOWN, 'green'] });
  });

  it('leaves the call the name of an object that is made of an empty text', () => {
    const analysis = analysisOf(reader, [
      "void use(String p) { Schema.getGlobalDescribe().get(p.trim() + 'Swatch__c'); }",
      "void go() { use(' '); }",
    ]);
    const naming = analysis.components.filter(({ references }) =>
      references.some(({ to }) => to === 'CustomObject:swatch__c'),
    );
    expect(naming.map(({ key }) => key)).toEqual(['ApexClass:sorter#method:go()']);
  });
});
