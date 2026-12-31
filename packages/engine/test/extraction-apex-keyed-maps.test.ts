/**
 * The record of a custom metadata type that the code takes by a key which a call gives, from `getInstance`, `getAll()` or
 * a map that the code fills with each record under one of its fields (decision record 0259).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const BOTH = [...SWATCH, ...TILE];
const MAP = 'Map<String, Tint_Rule__mdt>';
const NEW_MAP = `new ${MAP}()`;
const EACH = 'for (Tint_Rule__mdt rule : [SELECT DeveloperName, Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt])';
const BY_COAT = `static { ${EACH} kept.put(rule.Coat__c, rule); }`;

/** What the call `queryOf(key)` names, where the method takes its record with `take` from what `members` hold. */
const taken = (
  take: string,
  key: string,
  members: readonly string[] = [],
  classes: Readonly<Record<string, readonly string[]>> = {},
): string[] | undefined =>
  namedByText(
    reader,
    [
      ...members,
      `static String queryOf(String name) { Tint_Rule__mdt rule = ${take}; return 'SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c; }`,
      `void run() { Database.query(queryOf('${key}')); }`,
    ],
    undefined,
    {},
    classes,
  )['run'];

/** The same of a map `kept` of the class. */
const keptBy = (key: string, ...members: readonly string[]): string[] | undefined =>
  taken('kept.get(name)', key, members);

describe('a record of a custom metadata type that is taken by its name', () => {
  it('is the one that the call names', () => {
    // The call names the record beside what it holds.
    expect(taken('Tint_Rule__mdt.getInstance(name)', 'Edge')).toEqual(['', ...TILE]);
    expect(taken('Tint_Rule__mdt.getAll().get(name)', 'warm')).toEqual(['', ...SWATCH]);
    expect(taken('Tint_Rule__mdt.getAll().deepClone().get(name)', 'Edge')).toEqual(['', ...TILE]);
  });

  it('is the one that the call names of what a variable, a property or a method of another class keeps', () => {
    expect(keptBy('Edge', `static final ${MAP} kept = Tint_Rule__mdt.getAll();`)).toEqual(TILE);
    expect(
      keptBy(
        'Edge',
        `static ${MAP} kept { get { if (kept == null) kept = Tint_Rule__mdt.getAll(); return kept; } set; }`,
      ),
    ).toEqual(TILE);
    const pail = [
      'public class Pail {',
      `@TestVisible private static ${MAP} made;`,
      `public static ${MAP} all() { return made ?? Tint_Rule__mdt.getAll().deepClone(); }`,
      `static void add(Tint_Rule__mdt rule) { made = made ?? ${NEW_MAP}; made.put(rule.DeveloperName, rule); }`,
      '}',
    ];
    expect(taken('kept.get(name)', 'Edge', [`static ${MAP} kept = Pail.all();`], { Pail: pail })).toEqual(TILE);
  });

  it('names nothing, with a warning, where the snapshot has no record of the name', () => {
    expect(keptBy('Gone', `static final ${MAP} kept = Tint_Rule__mdt.getAll();`)).toEqual(['! ?']);
  });
});

describe('a record that is taken from a map by one of its fields', () => {
  it('is one that holds the key in the field, by which the code puts every record into the map', () => {
    expect(keptBy('Floor', `static ${MAP} kept = ${NEW_MAP};`, BY_COAT)).toEqual(TILE);
    expect(
      keptBy(
        'paint',
        `static ${MAP} kept = ${NEW_MAP};`,
        BY_COAT.replace('rule.Coat__c', 'rule.Coat__c.toLowerCase()'),
      ),
    ).toEqual(SWATCH);
    const load = `static ${MAP} load() { ${MAP} all = ${NEW_MAP}; ${EACH} { all.put(rule.Coat__c, rule); } return all; }`;
    expect(keptBy('Floor', `static ${MAP} kept = load();`, load)).toEqual(TILE);
  });

  it('is any where the code puts a record there by something else', () => {
    const kept = `static ${MAP} kept = ${NEW_MAP};`;
    const warm = "Tint_Rule__mdt.getInstance('Warm')";
    expect(keptBy('Floor', kept, BY_COAT.replace('rule.Coat__c', "rule.Coat__c + '!'"))).toEqual(BOTH);
    expect(keptBy('Floor', kept, BY_COAT, `static { kept.put('Floor', ${warm}); }`)).toEqual(BOTH);
    expect(keptBy('Floor', kept, BY_COAT, `static { ${EACH} kept.put(rule.DeveloperName, rule); }`)).toEqual(BOTH);
    expect(keptBy('Floor', kept, BY_COAT, `static { ${MAP} own = kept; own.put('Floor', ${warm}); }`)).toEqual(BOTH);
    const mine = `static ${MAP} mine() { return kept; } static void more() { mine().put('Floor', ${warm}); }`;
    expect(keptBy('Floor', kept, BY_COAT, mine)).toEqual(BOTH);
    const second = `static ${MAP} second = kept; static { second.put('Floor', ${warm}); }`;
    expect(keptBy('Floor', kept, BY_COAT, second)).toEqual(BOTH);
  });

  it('is any where code besides the tests makes records of the type, or sets the field', () => {
    const kept = `static ${MAP} kept = ${NEW_MAP};`;
    const make = "Tint_Rule__mdt own = new Tint_Rule__mdt(Coat__c = 'Floor'); kept.put(own.Coat__c, own);";
    expect(keptBy('Floor', kept, BY_COAT, `static void more() { ${make} }`)).toEqual(BOTH);
    const set = BY_COAT.replace('kept.put', "{ rule.Coat__c = 'Floor'; kept.put").replace('); }', '); } }');
    expect(keptBy('Floor', kept, set)).toEqual(BOTH);
    const pail = ['@isTest public class Pail {', `static void more() { ${make.replace('kept', 'Sorter.kept')} }`, '}'];
    expect(taken('kept.get(name)', 'Floor', [`public ${kept}`, BY_COAT], { Pail: pail })).toEqual(TILE);
  });

  it('is any where a class of another file can put a record there, and not where only a test does', () => {
    const members = [`public static ${MAP} kept = ${NEW_MAP};`, BY_COAT];
    const pail = (test: string): string[] => [
      `${test}public class Pail {`,
      "static void add() { Sorter.kept.put('Floor', Tint_Rule__mdt.getInstance('Warm')); }",
      '}',
    ];
    expect(taken('kept.get(name)', 'Floor', members, { Pail: pail('') })).toEqual(BOTH);
    expect(taken('kept.get(name)', 'Floor', members, { Pail: pail('@isTest ') })).toEqual(TILE);
  });

  it('is told of maps that classes give each other in a circle, whichever is asked about first', () => {
    const second = `static ${MAP} second = ${NEW_MAP}; static void swap() { kept = second; second = kept; }`;
    const other = "static void more() { second.put('Floor', Tint_Rule__mdt.getInstance('Warm')); }";
    const kept = `static ${MAP} kept = ${NEW_MAP};`;
    expect(keptBy('Floor', kept, BY_COAT, second)).toEqual(TILE);
    expect(keptBy('Floor', kept, BY_COAT, second, other)).toEqual(BOTH);
    const twice = namedByText(reader, [
      ...[kept, BY_COAT, second, other],
      'static String a(String name) { return kept.get(name).Of__c; }',
      'static String b(String name) { return second.get(name).Of__c; }',
      "void run() { Database.query('SELECT Id FROM ' + a('Floor')); Database.query('SELECT Id FROM ' + b('Floor')); }",
    ]);
    expect(twice['run']).toEqual(['swatch', 'tile']);
  });
});
