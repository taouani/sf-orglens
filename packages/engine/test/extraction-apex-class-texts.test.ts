/**
 * Texts, maps of texts and maps of lists that a variable of a class holds or a method is handed: what the code names by
 * them (decision record 0259).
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

describe('a text that a variable of a class holds', () => {
  it('is the one it is declared with, that a static block or a constructor gives it, or a call of the constructor', () => {
    expect(
      namedBy(
        "static String object = 'Swatch__c'; String query = 'SELECT Red__c FROM ' + object;",
        'void run() { Database.query(query); }',
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'] });
  });

  it('is what a constructor makes of what a call gives it', () => {
    expect(
      namedBy(
        'String query;',
        "Sorter(String field) { query = 'SELECT ' + field + ' FROM Swatch__c'; }",
        "Sorter() { this('Red__c'); }",
        'void run() { Database.query(query); }',
        "static void go() { new Sorter('Blue__c').run(); }",
        'static void other() { new Sorter().run(); }',
      ),
    ).toEqual({ go: ['swatch', 'swatch.blue'], other: ['swatch', 'swatch.red'] });
  });

  it('is that of every way of a constructor, and goes together with what the same way gives another variable', () => {
    expect(
      namedBy(
        'String object;',
        'String field;',
        "Sorter(String kind) { if (kind == 'paint') { object = 'Swatch__c'; field = 'Red__c'; } else { object = 'Tile__c'; field = 'Brim__c'; } }",
        "void run() { Database.query('SELECT ' + field + ' FROM ' + object); }",
        'static void go(String kind) { new Sorter(kind).run(); }',
        "static void other() { new Sorter('floor').run(); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'], other: ['tile', 'tile.brim'] });
  });

  it('goes together with what the same call of a constructor gives another variable, also through another constructor', () => {
    expect(
      namedBy(
        'String object;',
        'String field;',
        'Sorter(String object, String field) { this.object = object; this.field = field; }',
        "Sorter(String object) { this(object, 'Crest__c'); }",
        "void run() { Database.query('SELECT ' + field + ' FROM ' + object); }",
        "static void go() { new Sorter('Swatch__c', 'Red__c').run(); new Sorter('Tile__c').run(); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.crest'] });
  });

  it('goes together with what a class that extends the class gives the same constructor', () => {
    expect(
      namedBy(
        `virtual class Kept {
          String object; String field;
          Kept(String object, String field) { this.object = object; this.field = field; }
          void run() { Database.query('SELECT ' + field + ' FROM ' + object); }
        }`,
        "class Reel extends Kept { Reel() { super('Swatch__c', 'Red__c'); } }",
        'void go() { new Reel().run(); }',
        "void other() { new Kept('Tile__c', 'Brim__c').run(); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red'], other: ['tile', 'tile.brim'] });
  });

  it('is also the one that a member gives it before a call and replaces after it', () => {
    expect(
      namedBy(
        'String query;',
        "void go() { query = 'SELECT Red__c FROM Swatch__c'; run(); query = 'SELECT Brim__c FROM Tile__c'; run(); }",
        'void run() { Database.query(query); }',
      ),
    ).toEqual({ run: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('is followed through the member that changes it, and the methods that it calls on the way', () => {
    expect(
      namedBy(
        'String query;',
        "void run() { query = 'SELECT Red__c'; more(); add('Blue__c'); query += ' FROM Swatch__c'; Database.query(query); }",
        "private void more() { query += ', Id'; }",
        "private void add(String field) { query = query + ',' + field; }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.blue', 'swatch.red'] });
  });

  it('is the one that each method leaves in it, where another method reads it', () => {
    expect(
      namedBy(
        'String field;',
        "void first() { field = 'Red__c'; }",
        "void second() { field = 'Blue__c'; }",
        'void run(Swatch__c one) { one.get(field); }',
      ),
    ).toEqual({ run: ['swatch.blue', 'swatch.red'] });
  });

  it('is that of a property, and of one that fills itself', () => {
    expect(
      namedBy(
        "private String query { get { if (query == null) { query = 'SELECT Red__c FROM Swatch__c'; } return query; } set; }",
        'String field { get; set; }',
        "void run(Swatch__c one) { Database.query(query); field = 'Blue__c'; one.get(field); }",
        'void other(Swatch__c one) { one.get(field); }',
      ),
    ).toEqual({ other: ['swatch.blue'], run: ['swatch', 'swatch.blue', 'swatch.red'] });
  });

  it('is not known where code outside the snapshot, a page or JSON can give it another', () => {
    expect(
      namedBy(
        '@AuraEnabled public String query;',
        "void run() { query = 'SELECT Red__c FROM Swatch__c'; Database.query(query); }",
        'void other() { Database.query(query); }',
      ),
    ).toEqual({ other: ['! ?', 'swatch', 'swatch.red'], run: ['swatch', 'swatch.red'] });
  });

  it('is not known where a call gives it one that is not known, or no code gives it one', () => {
    expect(
      namedBy(
        'String query;',
        'String never;',
        'Sorter(String query) { this.query = query; }',
        'void run() { Database.query(query); }',
        'void idle(Swatch__c one) { one.get(never); }',
      ),
    ).toEqual({ idle: ['swatch.?'], run: ['! ?'] });
  });

  it('is the text of the object that the code reaches it through', () => {
    expect(
      namedBy(
        'class Kept { String object; String field; Kept(String object, String field) { this.object = object; this.field = field; } }',
        "void run() { Kept one = new Kept('Swatch__c', 'Red__c'); Kept two = new Kept('Tile__c', 'Brim__c'); Database.query('SELECT ' + one.field + ' FROM ' + one.object); }",
        // No call hands this one an object, and the other method keeps its two to itself.
        "void use(Kept some) { Database.query('SELECT ' + some.field + ' FROM ' + some.object); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'], use: ['! ?'] });
  });

  it('goes together with what a call gives the method that reads it, of the same object', () => {
    expect(
      namedBy(
        'String object;',
        'Sorter(String object) { this.object = object; }',
        "void run(String field) { Database.query('SELECT ' + field + ' FROM ' + object); }",
        "static void go() { new Sorter('Swatch__c').run('Red__c'); new Sorter('Tile__c').run('Brim__c'); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('is told by a condition on the parameter that names it', () => {
    expect(
      namedBy(
        'String object;',
        'String field;',
        "void give(String name, String value) { if (name == 'object') object = value; else if (name == 'field') field = value; }",
        "void run() { give('object', 'Swatch__c'); give('field', 'Red__c'); Database.query('SELECT ' + field + ' FROM ' + object); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'] });
  });

  it('is what the calls of an object that builds a query give it, one after another', () => {
    expect(
      namedBy(
        "class Kept { String object; List<String> fields = new List<String>(); Kept of(String object) { this.object = object; return this; } Kept with(String field) { fields.add(field); return this; } String text() { return 'SELECT ' + String.join(fields, ', ') + ' FROM ' + object; } }",
        "void first() { Database.query(new Kept().of('Swatch__c').with('Red__c').with('Blue__c').text()); }",
        "void second() { Kept one = new Kept().of('Tile__c'); one.with('Brim__c'); Database.query(one.text()); }",
      ),
    ).toEqual({ first: ['swatch', 'swatch.blue', 'swatch.red'], second: ['tile', 'tile.brim'] });
  });

  /** A class that puts a query together, with more members. */
  const kept = (...members: readonly string[]): string => `class Kept {
    String object; List<String> fields = new List<String>();
    Kept of(String object) { this.object = object; return this; }
    ${members.join('\n    ')}
    String text() { return 'SELECT ' + String.join(fields, ', ') + ' FROM ' + object; }
  }`;
  const WITH = 'Kept with(String field) { fields.add(field); return this; }';

  it('is of the object that a method makes and gives back', () => {
    expect(
      namedBy(
        kept(WITH),
        "Kept reds() { Kept one = new Kept(); one.of('Swatch__c').with('Red__c'); return one; }",
        "Kept brims() { return new Kept().of('Tile__c').with('Brim__c'); }",
        'void run() { Database.query(reds().text()); }',
        "void go() { Database.query(brims().with('Crest__c').text()); }",
      ),
    ).toEqual({ go: ['tile', 'tile.brim', 'tile.crest'], run: ['swatch', 'swatch.red'] });
  });

  it('goes together where the class that puts the query together runs it, for objects that several classes make', () => {
    expect(
      namedBy(
        kept(WITH, 'void run() { Database.query(text()); }'),
        "class Reel { void go() { new Kept().of('Swatch__c').with('Red__c').with('Blue__c').run(); } }",
        "class Spool { void go() { new Kept().of('Tile__c').with('Brim__c').run(); } }",
      ),
    ).toEqual({ inner: ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('names the fields of each object where the object hands a set of names of its own on', () => {
    expect(
      namedBy(
        kept('Kept with(Set<String> names) { fields.addAll(names); return this; }'),
        `class Reel {
          String object; Set<String> names = new Set<String>();
          Reel(String object) { this.object = object; }
          Reel with(String name) { names.add(name); return this; }
          Kept kept() { return new Kept().of(object).with(names); }
          void run() { Database.query(kept().text()); }
        }`,
        "void go() { new Reel('Swatch__c').with('Red__c').run(); new Reel('Tile__c').with('Brim__c').run(); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('goes together where the code sets the variables of an object that it makes', () => {
    expect(
      namedBy(
        "class Kept { String object; String field; String text() { return 'SELECT ' + field + ' FROM ' + object; } }",
        `void run() {
          Kept one = new Kept(); one.object = 'Tile__c'; one.field = 'Crest__c';
          Kept two = new Kept(); two.object = 'Swatch__c'; two.field = 'Blue__c';
          Database.query(one.text()); Database.query(two.text());
        }`,
      ),
    ).toEqual({ run: ['swatch', 'swatch.blue', 'tile', 'tile.crest'] });
  });

  it('is no field where a call gives one that is not known, and none of the words of a query that lacks a part', () => {
    expect(
      namedBy(
        'String object;',
        'String field;',
        'Sorter(String object, String field) { this.object = object; this.field = field; }',
        "void run() { Database.query('SELECT ' + field + ' FROM ' + object); }",
        "static void go(String given) { new Sorter('Swatch__c', given).run(); new Sorter('Tile__c', 'Brim__c').run(); }",
        "void words() { Database.query('SELECT Red__c FROM Swatch__c WHERE  AND Blue__c = 1'); }",
        "void search() { Search.query('FIND \\'x\\' IN ALL FIELDS RETURNING Swatch__c( ORDER BY )'); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.?', 'tile', 'tile.brim'], search: ['! ?'], words: ['! ?', 'swatch.?'] });
  });

  it('is a field of no known object, where it stands beside objects without it and there are too many pairs to read', () => {
    const kept =
      "class Kept { String object; String filter; Kept(String object) { this.object = object; } Kept with(String filter) { this.filter = filter; return this; } String text() { return 'SELECT Id FROM ' + object + (String.isBlank(filter) ? '' : ' WHERE ' + filter); } }";
    const swatches = ['Red__c = 1', 'Red__c = 2', 'Blue__c = 1', 'Blue__c = 2', 'Blue__c = 3', 'Blue__c = 4'];
    const kinds: (readonly [string, string])[] = [
      ...swatches.map((one) => ['Swatch__c', one] as const),
      ['Tile__c', 'Brim__c = 1'],
      ['Tile__c', 'Crest__c = 1'],
    ];
    const run = 'void run() { for (Kept one : all()) Database.query(one.text()); }';
    const named = (use: (kind: string, filter: string) => string, ...members: string[]) =>
      namedBy(
        kept,
        `List<Kept> all() { return new List<Kept>{ new Kept('Account'), new Kept('Contact'), ${kinds.map(([kind, filter]) => use(kind, filter)).join(', ')} }; }`,
        run,
        ...members,
      );
    // Another method is handed the object, so nothing says which object it gives a filter.
    expect(
      named(
        (kind, filter) => `filtered(new Kept('${kind}'), '${filter}')`,
        'Kept filtered(Kept one, String filter) { return one.with(filter); }',
      ),
    ).toEqual({ run: ['', '! ?', '! red, blue, brim, crest', 'swatch', 'tile'] });
    // Where the code gives it the filter where it makes it, the two go together.
    expect(named((kind, filter) => `new Kept('${kind}').with('${filter}')`)).toEqual({
      run: ['', 'swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim', 'tile.crest'],
    });
  });

  it('is of the class that extends it, where only that gives it', () => {
    expect(
      namedBy(
        'abstract class Checker { protected String field; void give(String field) { this.field = field; } }',
        "class Cold extends Checker { void fill() { give('Red__c'); } void run(Swatch__c one) { one.get(field); } }",
        "class Warm extends Checker { void fill() { field = 'Brim__c'; } void run(Tile__c one) { one.get(field); } }",
      ),
    ).toEqual({ inner: ['swatch.red', 'tile.brim'] });
  });

  it('is, of a static variable, what the member gives it by a call, and in another member what each gives it', () => {
    expect(
      namedBy(
        'static String query;',
        "static void give(String field) { query = 'SELECT ' + field + ' FROM Swatch__c'; }",
        "void run() { give('Red__c'); Database.query(query); }",
        "void other() { give('Blue__c'); }",
        'void later() { Database.query(query); }',
      ),
    ).toEqual({ later: ['swatch', 'swatch.blue', 'swatch.red'], run: ['swatch', 'swatch.red'] });
  });
});

describe('a map of texts', () => {
  it('gives the text of a key that is known, and that of each key where the code goes through them', () => {
    expect(
      namedBy(
        "void known(Swatch__c one) { Map<String, String> fields = new Map<String, String>{ 'one' => 'Red__c', 'two' => 'Blue__c' }; one.get(fields.get('one')); }",
        "void keys(Swatch__c one) { Map<String, String> fields = new Map<String, String>{ 'one' => 'Red__c', 'two' => 'Blue__c' }; for (String key : fields.keySet()) one.get(fields.get(key)); }",
        "void values(Swatch__c one) { Map<String, String> fields = new Map<String, String>{ 'one' => 'Red__c', 'two' => 'Blue__c' }; for (String field : fields.values()) one.get(field); }",
        "void lacking(Swatch__c one) { Map<String, String> fields = new Map<String, String>{ 'one' => 'Red__c', 'two' => 'Blue__c' }; one.get(fields.get('three')); }",
      ),
    ).toEqual({ keys: ['swatch.blue', 'swatch.red'], known: ['swatch.red'], values: ['swatch.blue', 'swatch.red'] });
  });

  it('gives of a key that is not known the texts that are fields of the object, where one is', () => {
    expect(
      namedBy(
        "void run(Swatch__c one, Tile__c other, String key) { Map<String, String> fields = new Map<String, String>{ 'one' => 'Red__c', 'two' => 'Brim__c' }; one.get(fields.get(key)); other.get(fields.get(key)); }",
      ),
    ).toEqual({ run: ['swatch.red', 'tile.brim'] });
  });

  it('gives the entry that a call names, and in a loop through its keys the value of the same entry', () => {
    expect(
      namedBy(
        "void use(Map<String, String> fields) { for (String object : fields.keySet()) Database.query('SELECT ' + fields.get(object) + ' FROM ' + object); }",
        "void run() { use(new Map<String, String>{ 'Swatch__c' => 'Red__c', 'Tile__c' => 'Brim__c' }); }",
        "void pick(Map<String, String> fields, Swatch__c one) { one.get(fields.get('one')); }",
        "void go(Swatch__c one) { pick(new Map<String, String>{ 'one' => 'Red__c', 'two' => 'Blue__c' }, one); }",
      ),
    ).toEqual({ go: ['swatch.red'], run: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('is followed where a method fills it and where a variable of a class keeps it', () => {
    expect(
      namedBy(
        'static Map<String, String> queries = new Map<String, String>();',
        "static void load() { queries.put('one', 'SELECT Red__c FROM Swatch__c'); queries.put('two', 'SELECT Brim__c FROM Tile__c'); }",
        "void run() { load(); Database.query(queries.get('one')); }",
        "void fill(Map<String, String> into, String field) { into.put('one', field); }",
        "void go(Swatch__c one) { Map<String, String> fields = new Map<String, String>(); fill(fields, 'Blue__c'); one.get(fields.get('one')); }",
      ),
    ).toEqual({ go: ['swatch.blue'], run: ['swatch', 'swatch.red'] });
  });

  it('gives the keys that a part of a key can be the start of', () => {
    expect(
      namedBy(
        "static Map<String, String> fields = new Map<String, String>{ 'a1' => 'Red__c', 'a2' => 'Brim__c', 'b' => 'Blue__c' };",
        "void run(Swatch__c one) { Database.query('SELECT ' + fields.get('a' + one.Name) + ' FROM Swatch__c'); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'] });
  });

  it('is not known where the code hands it to other code that can change it', () => {
    expect(
      namedBy(
        'Unknown_Store store;',
        "void run(Swatch__c one) { Map<String, String> fields = new Map<String, String>{ 'one' => 'Red__c' }; store.take(fields); one.get(fields.get('one')); }",
      ),
    ).toEqual({ run: ['swatch.?'] });
  });
});

describe('a map of texts to lists of texts', () => {
  it('gives of a key that is not known the lists whose items are fields of the object, and the list a call names', () => {
    expect(
      namedBy(
        'Map<String, List<String>> fields = new Map<String, List<String>>();',
        "Sorter() { fields.put('one', new List<String>{ 'Red__c' }); fields.put('two', new List<String>{ 'Brim__c' }); }",
        'void run(Swatch__c one, Tile__c other) { for (String field : fields.get(one.Name)) one.get(field); for (String field : fields.get(one.Name)) other.get(field); }',
        'void use(SObject one, String key) { for (String field : fields.get(key)) one.get(field); }',
        "void go(Tile__c other) { use(other, 'two'); }",
      ),
    ).toEqual({ go: ['tile.brim'], run: ['swatch.red', 'tile.brim'] });
  });

  it('gives the text of the key that a call names, also where the object has no such field', () => {
    expect(
      namedBy(
        "void go(Swatch__c one) { run(one, 'other'); }",
        "private void run(Swatch__c one, String key) { Map<String, String> names = new Map<String, String>{ 'one' => 'Red__c', 'other' => 'Gone__c' }; one.get(names.get(key)); }",
      ),
    ).toEqual({ run: ['none.gone', 'swatch.red'] });
  });

  it('is not known where it is filled from a map that is not', () => {
    expect(
      namedBy(
        `void run(Unknown_Store store, Swatch__c one) {
          Map<String, String> names = new Map<String, String>{ 'known' => 'Red__c' };
          names.putAll(store.all());
          one.get(names.get('other'));
        }`,
        `void go(Unknown_Store store) {
          Map<String, String> names = new Map<String, String>();
          names.putAll(store.all());
          Database.query(names.get('other'));
        }`,
      ),
    ).toEqual({ go: ['! ?'], run: ['swatch.?'] });
  });

  it('holds only the keys under which the method that fills it puts a list, as its call says', () => {
    expect(
      namedBy(
        'Map<String, Set<String>> paints = new Map<String, Set<String>>();',
        'Map<String, Set<String>> floors = new Map<String, Set<String>>();',
        "Sorter() { fill('Paint', paints); fill('Floor', floors); }",
        'void fill(String coat, Map<String, Set<String>> into) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE Coat__c = :coat]) { if (!into.containsKey(rule.Of__c)) into.put(rule.Of__c, new Set<String>()); into.get(rule.Of__c).add(rule.Aim__c); } }',
        "void run() { for (String object : paints.keySet()) Database.query('SELECT ' + String.join(new List<String>(paints.get(object)), ',') + ' FROM ' + object); }",
        "void go() { Map<String, Set<String>> all = new Map<String, Set<String>>(); fill('Floor', all); for (String object : all.keySet()) Database.query('SELECT Id FROM ' + object); }",
      ),
    ).toEqual({ go: ['tile'], run: ['swatch', 'swatch.red'] });
  });
});
