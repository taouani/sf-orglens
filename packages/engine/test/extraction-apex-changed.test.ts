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

  it('is another text than the one that is not changed, in a loop too', () => {
    // The third round reads by what the first one made of the parameter.
    expect(
      fieldsRead([
        "void use(Swatch__c s, String p) { String t = p; String u = p; for (Integer i = 0; i < 3; i++) { s.get(t); t = u; u = p.removeEnd('_x'); } }",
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
    expect(readOf("(p + 'c').removeEnd('__c')", "'Red__'")).toEqual({ use: [NOT_KNOWN] });
  });

  it('is not known where a method between the two makes it of its own parameter', () => {
    // The method between them says so where no call of it can, and its call where it can.
    expect(readThrough("p.removeEnd('__c')", "q + 'c'", "'Red__c__'")).toEqual({ mid: [NOT_KNOWN] });
    expect(readThrough("p.removeStart('S.')", "'S' + q", "'.Red__c'")).toEqual({ mid: [NOT_KNOWN] });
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
