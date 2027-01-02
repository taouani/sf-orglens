/**
 * Records of a custom metadata type that a method is handed, a variable of a class holds or a map gives, and what their
 * lookups lead to (decision record 0259).
 */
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

/** The same beside a record of `Tint_Rule__mdt` whose file leaves its coat empty. */
const namedBesideBare = (...members: readonly string[]): Record<string, string[]> =>
  namedByText(reader, members, 'dml', { Bare: { Of__c: 'Swatch__c', Aim__c: 'Blue__c', Coat__c: null } });

describe('a record of a custom metadata type', () => {
  it('that a method is handed is the one that the call says', () => {
    expect(
      namedBy(
        "void use(Tint_Rule__mdt rule) { Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c); }",
        "void run() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']) use(rule); }",
        'void put(Tint_Rule__mdt rule, SObject one) { one.put(rule.Aim__c, null); }',
        "void go(Tile__c one) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt WHERE Coat__c = 'Floor']) put(rule, one); }",
      ),
    ).toEqual({ go: ['tile.brim'], use: ['swatch', 'swatch.red'] });
  });

  it('is any of them where no call of the method is known, and holds the fields of one record together', () => {
    expect(
      namedBy("void use(Tint_Rule__mdt rule) { Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c); }"),
    ).toEqual({ use: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('that a variable of a class holds is the one that a constructor or a method gives it', () => {
    expect(
      namedBy(
        'Tint_Rule__mdt kept;',
        'Sorter(Tint_Rule__mdt rule) { kept = rule; }',
        "void run() { Database.query('SELECT ' + kept.Aim__c + ' FROM ' + kept.Of__c); }",
        "static void go() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']) new Sorter(rule).run(); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });

  it('goes together with what the constructor makes of it for two variables', () => {
    expect(
      namedBy(
        'class Kept { String object; String field; Kept with(Tint_Rule__mdt rule) { object = rule.Of__c; field = rule.Aim__c; return this; } }',
        'void run() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) use(new Kept().with(rule)); }',
        "void use(Kept some) { Database.query('SELECT ' + some.field + ' FROM ' + some.object); }",
      ),
    ).toEqual({ use: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });
});

describe('a record of a custom metadata type that a method hands on', () => {
  const RULES = '[SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]';
  const SWATCHES =
    "void swatches(Tint_Rule__mdt rule) { Database.query('SELECT ' + rule.Aim__c + ' FROM Swatch__c'); }";
  const TILES = "void tiles(Tint_Rule__mdt rule) { Database.query('SELECT ' + rule.Aim__c + ' FROM Tile__c'); }";

  it('is one of those that hold what the way asks for', () => {
    const asks = "if (rule.Coat__c == 'Paint') { swatches(rule); } else { tiles(rule); }";
    const expected = { swatches: ['swatch', 'swatch.red'], tiles: ['tile', 'tile.brim'] };
    expect(namedBy(`void any() { for (Tint_Rule__mdt rule : ${RULES}) { ${asks} } }`, SWATCHES, TILES)).toEqual(
      expected,
    );
    expect(
      namedBy(
        `void any() { for (Tint_Rule__mdt rule : ${RULES}) sifted(rule); }`,
        `void sifted(Tint_Rule__mdt rule) { ${asks} }`,
        SWATCHES,
        TILES,
      ),
    ).toEqual(expected);
  });

  it('goes the way of its checkbox, also where a method is handed the checkbox', () => {
    const RULE = `for (Tint_Rule__mdt rule : ${RULES.replace('Coat__c', 'Lit__c')})`;
    expect(
      namedBy(
        `void any() { ${RULE} sifted(rule); }`,
        'void sifted(Tint_Rule__mdt rule) { if (rule.Lit__c) swatches(rule); else tiles(rule); }',
        SWATCHES,
        TILES,
      ),
    ).toEqual({ swatches: ['swatch', 'swatch.red'], tiles: ['tile', 'tile.brim'] });
    expect(
      namedBy(
        `void any() { ${RULE} sifted(rule.Aim__c, rule.Lit__c); }`,
        "void sifted(String name, Boolean isLit) { Database.query('SELECT ' + name + ' FROM ' + (isLit ? 'Swatch__c' : 'Tile__c')); }",
      ),
    ).toEqual({ any: ['swatch.red', 'tile.brim'], sifted: ['swatch', 'tile'] });
  });

  it('is still one of those that its caller hands the method', () => {
    expect(
      namedBy(
        "void any() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']) sifted(rule); }",
        "void sifted(Tint_Rule__mdt rule) { if (rule.Aim__c != 'Hue__c') use(rule); }",
        "void use(Tint_Rule__mdt rule) { Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c); }",
      ),
    ).toEqual({ use: ['swatch', 'swatch.red'] });
  });

  it('goes together with its other fields where a method asks for one of two that it is handed', () => {
    const sifts =
      "void sifted(String name, String coat) { Database.query('SELECT ' + name + ' FROM ' + (coat == 'Paint' ? 'Swatch__c' : 'Tile__c')); }";
    const any = (coat: string): string =>
      `void any() { for (Tint_Rule__mdt rule : ${RULES}) sifted(rule.Aim__c, ${coat}); }`;
    expect(namedBy(any('rule.Coat__c'), sifts)).toEqual({
      any: ['swatch.red', 'tile.brim'],
      sifted: ['swatch', 'tile'],
    });
    // A record that holds nothing there goes the other way, to an object that lacks its field.
    expect(namedBesideBare(any('rule.Coat__c'), sifts)).toEqual({
      any: ['none.blue', 'swatch.red', 'tile.brim'],
      sifted: ['swatch', 'tile'],
    });
    // And so does every record where the code can hand on `null` in place of its text.
    expect(namedBy(any('Limits.getQueries() > 9 ? rule.Coat__c : null'), sifts)).toEqual({
      any: ['none.red', 'swatch.red', 'tile.brim'],
      sifted: ['swatch', 'tile'],
    });
  });
});

describe('a list or a map of records of a custom metadata type', () => {
  it('holds those that a condition of the code puts there, also in a list that a condition chooses', () => {
    expect(
      namedBy(
        'static List<Tint_Rule__mdt> paints = new List<Tint_Rule__mdt>();',
        'static List<Tint_Rule__mdt> floors = new List<Tint_Rule__mdt>();',
        "static { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) { (rule.Coat__c == 'Paint' ? paints : floors).add(rule); } }",
        'void run(Swatch__c one, Tile__c other) { for (Tint_Rule__mdt rule : paints) one.get(rule.Aim__c); use(floors, other); }',
        'void use(List<Tint_Rule__mdt> rules, Tile__c other) { for (Tint_Rule__mdt rule : rules) other.get(rule.Aim__c); }',
      ),
    ).toEqual({ run: ['swatch.red'], use: ['tile.brim'] });
  });

  it('is, of a map, the record of the key, and in a loop through its keys the one of the same entry', () => {
    expect(
      namedBy(
        'static Map<String, Tint_Rule__mdt> kept = new Map<String, Tint_Rule__mdt>();',
        'static { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) kept.put(rule.Coat__c, rule); }',
        "void run(Tile__c one) { one.get(kept.get('Floor').Aim__c); Tint_Rule__mdt rule = kept.get('Floor'); one.put(rule.Aim__c, null); }",
        "void every() { for (String key : kept.keySet()) Database.query('SELECT ' + kept.get(key).Aim__c + ' FROM ' + kept.get(key).Of__c); }",
      ),
    ).toEqual({ every: ['swatch', 'swatch.red', 'tile', 'tile.brim'], run: ['tile.brim'] });
  });

  it('is, of a map of texts, what the code reads of a record for each key', () => {
    expect(
      namedBy(
        "void run() { Map<String, String> fields = new Map<String, String>(); for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) fields.put(rule.Of__c, rule.Aim__c); for (String object : fields.keySet()) Database.query('SELECT ' + fields.get(object) + ' FROM ' + object); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });
});

describe('what a record of a custom metadata type leads to', () => {
  it('is the object, the field and the record that its lookups name', () => {
    expect(
      namedBy(
        "void run() { for (Tint_Rule__mdt rule : [SELECT Aspect__r.QualifiedApiName, Goal__r.QualifiedApiName FROM Tint_Rule__mdt]) Database.query('SELECT ' + rule.Aspect__r.QualifiedApiName + ' FROM ' + rule.Goal__r.QualifiedApiName); }",
        "void more() { for (Tint_Rule__mdt rule : [SELECT Aim__c, Group__r.Into__c FROM Tint_Rule__mdt]) Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Group__r.Into__c); }",
      ),
    ).toEqual({
      more: ['swatch', 'swatch.red', 'tile', 'tile.brim'],
      run: ['swatch', 'swatch.blue', 'tile', 'tile.crest'],
    });
  });

  it('is the text that a picklist of it holds', () => {
    expect(
      namedBy(
        "void run() { for (Tint_Rule__mdt rule : [SELECT Of__c, Gloss__c FROM Tint_Rule__mdt]) Database.query('SELECT ' + rule.Gloss__c + ' FROM ' + rule.Of__c); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.blue', 'tile', 'tile.crest'] });
  });
});

describe('a field that the file of a record names and leaves empty', () => {
  it('is equal to no text in a condition of a query, and to an empty text and `null` where the code gives one', () => {
    expect(
      namedBesideBare(
        "void literal(Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']) one.get(rule.Aim__c); }",
        "void other(Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Coat__c != 'Floor']) one.get(rule.Aim__c); }",
        'void paint(String coat, Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Coat__c = :coat]) one.get(rule.Aim__c); }',
        'void none(String coat, Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Coat__c = :coat]) one.get(rule.Aim__c); }',
        'void empty(String coat, Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Coat__c = :coat]) one.get(rule.Aim__c); }',
        "void go(Swatch__c one) { paint('Paint', one); none(null, one); empty('', one); }",
      ),
    ).toEqual({
      empty: ['swatch.blue'],
      literal: ['swatch.red'],
      none: ['none.brim', 'swatch.blue', 'swatch.red'],
      other: ['swatch.blue', 'swatch.red'],
      paint: ['swatch.red'],
    });
  });

  it('is `null` in a comparison and blank in a test of the code', () => {
    expect(
      namedBesideBare(
        "void equal(Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) { if (rule.Coat__c == 'Paint') one.get(rule.Aim__c); } }",
        'void none(Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) { if (rule.Coat__c == null) one.get(rule.Aim__c); } }',
        'void blank(Swatch__c one) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) { if (String.isBlank(rule.Coat__c)) one.get(rule.Aim__c); } }',
        "void full() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) { if (String.isNotBlank(rule.Coat__c)) Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c); } }",
      ),
    ).toEqual({
      blank: ['swatch.blue'],
      equal: ['swatch.red'],
      full: ['swatch', 'swatch.red', 'tile', 'tile.brim'],
      none: ['swatch.blue'],
    });
  });
});
