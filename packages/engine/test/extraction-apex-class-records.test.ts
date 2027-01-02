/**
 * Records, tokens and describes of any object that a variable of a class holds, a batch job is given or a type makes:
 * which object they are of (decision record 0259).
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

describe('a record that a variable of a class holds', () => {
  it('is of the object of the record that a constructor is given, with the text that the same call gives', () => {
    expect(
      namedBy(
        'SObject one;',
        'String field;',
        'Sorter(SObject one, String field) { this.one = one; this.field = field; }',
        "void run() { one.get(field); one.get('Id'); }",
        "static void go(Swatch__c first, Tile__c second) { new Sorter(first, 'Red__c').run(); new Sorter(second, 'Brim__c').run(); }",
      ),
    ).toEqual({ go: ['swatch.red', 'tile.brim'] });
  });

  it('is what the member itself gives it, and else what every member gives it', () => {
    expect(
      namedBy(
        'SObject one;',
        "void first() { one = new Swatch__c(); one.put('Red__c', null); insert one; }",
        "void second() { one = new Tile__c(); one.put('Brim__c', null); insert one; }",
        'void last() { delete one; }',
      ),
    ).toEqual({
      first: ['insert swatch', 'swatch.red'],
      last: ['delete swatch', 'delete tile'],
      second: ['insert tile', 'tile.brim'],
    });
  });

  it('is that of an event which a class that extends the class of the variable is given', () => {
    expect(
      namedBy(
        'abstract class Checker { protected SObject event; public Boolean evaluate(SObject given) { event = given; return check(); } abstract Boolean check(); }',
        "class Cold extends Checker { Boolean check() { return event.get('Red__c') == null; } }",
        'static void go(Swatch__c one) { new Cold().evaluate(one); }',
      ),
    ).toEqual({ go: ['swatch.red'] });
  });

  it('is of the class whose constructor hands it on', () => {
    expect(
      namedBy(
        'abstract class Checker { protected SObject one; Checker(SObject one) { this.one = one; } }',
        "class Cold extends Checker { Cold(Swatch__c one) { super(one); } void run() { one.get('Red__c'); } }",
        "class Warm extends Checker { Warm(Tile__c one) { super(one); } void run() { one.get('Brim__c'); } }",
        'static void go(Swatch__c first, Tile__c second) { new Cold(first).run(); new Warm(second).run(); }',
      ),
    ).toEqual({ go: ['swatch.red', 'tile.brim'] });
  });

  it('is not known where no code gives it one, or one of an object that is not known', () => {
    expect(
      namedBy(
        'SObject one;',
        'SObject other;',
        'Sorter(SObject other) { this.other = other; }',
        "void run() { one.get('Red__c'); other.get('Blue__c'); }",
      ),
    ).toEqual({ run: ['! blue', '! red'] });
  });

  it('is of the object that a condition says, where the variable holds records of several', () => {
    expect(
      namedBy(
        'SObject one;',
        "void run() { if (one instanceof Tile__c) { one.get('Brim__c'); } else { one.get('Red__c'); } }",
        'static void go(Tile__c first, Swatch__c second) { Sorter some = new Sorter(); some.one = first; some.run(); Sorter other = new Sorter(); other.one = second; other.run(); }',
      ),
    ).toEqual({ go: ['swatch.red', 'tile.brim'] });
  });
});

describe('a list or a map of records that a variable of a class holds', () => {
  it('is of the objects of the records that the code adds to it', () => {
    expect(
      namedBy(
        'static List<SObject> all = new List<SObject>();',
        'static void add() { all.add(new Tile__c()); }',
        "void run() { all[0].get('Brim__c'); for (SObject one : all) one.put('Crest__c', null); insert all; }",
      ),
    ).toEqual({ run: ['insert tile', 'tile.brim', 'tile.crest'] });
  });

  it('is of those that a method adds to the list it is handed', () => {
    expect(
      namedBy(
        'List<SObject> gone = new List<SObject>();',
        'void add(List<SObject> into, SObject one) { into.add(one); }',
        'void run() { add(gone, new Tile__c()); delete gone; }',
      ),
    ).toEqual({ run: ['delete tile'] });
  });

  it('is, of a map, of the records that the code puts into it', () => {
    expect(
      namedBy(
        'Map<Id, SObject> byId = new Map<Id, SObject>();',
        'void fill(List<Swatch__c> all) { for (Swatch__c one : all) byId.put(one.Id, one); }',
        "void run(Id id) { byId.get(id).get('Red__c'); for (SObject one : byId.values()) one.put('Blue__c', null); update byId.values(); }",
      ),
    ).toEqual({ run: ['swatch.blue', 'swatch.red', 'update swatch'] });
  });

  it.each([
    ['by its index', 'void go() { kept[0] = new Tile__c(); }'],
    ['by another variable', 'void go() { List<SObject> other = kept; other.add(new Tile__c()); }'],
    [
      'by a method that is handed it',
      'void fill(List<SObject> some) { some.add(new Tile__c()); } void go() { fill(kept); }',
    ],
  ])('is also of the object of a record that the code puts into it %s', (_, code) => {
    expect(
      namedBy('List<SObject> kept = new List<SObject>{ new Swatch__c() };', code, 'void run() { insert kept; }')['run'],
    ).toEqual(['insert swatch', 'insert tile']);
  });

  it('is not known where the code puts a record into what a method gives back of it', () => {
    expect(
      namedBy(
        'List<SObject> kept = new List<SObject>{ new Swatch__c() };',
        'List<SObject> all() { return kept; }',
        'void go() { all().add(new Tile__c()); }',
        'void run() { insert kept; }',
      ),
    ).toEqual({ run: ['! ?', 'insert swatch'] });
  });

  it('is also of the object of a record that the code puts into a list of a map, or into the map by another variable', () => {
    expect(
      namedBy(
        "Map<String, List<SObject>> lists = new Map<String, List<SObject>>{ 'a' => new List<SObject>{ new Swatch__c() } };",
        "void first() { List<SObject> inner = lists.get('a'); inner.add(new Tile__c()); }",
        "void run() { insert lists.get('a'); }",
        'Map<Id, SObject> kept = new Map<Id, SObject>{ null => new Swatch__c() };',
        'void second(Id key) { Map<Id, SObject> other = this.kept; other.put(key, new Tile__c()); }',
        'void go() { insert kept.values(); }',
      ),
    ).toEqual({ go: ['insert swatch', 'insert tile'], run: ['insert swatch', 'insert tile'] });
  });

  it('is not known where other code can add to it', () => {
    expect(
      namedBy(
        'List<SObject> all = new List<SObject>();',
        'Unknown_Store store;',
        'void add() { all.add(new Tile__c()); store.take(all); }',
        'void run() { insert all; }',
      ),
    ).toEqual({ run: ['! ?', 'insert tile'] });
  });
});

describe('a token or a describe that a variable of a class holds', () => {
  it('is of the object that the code gives it', () => {
    expect(
      namedBy(
        'Schema.SObjectType kind;',
        'Schema.DescribeSObjectResult described;',
        "Sorter(Schema.SObjectType kind) { this.kind = kind; described = Schema.getGlobalDescribe().get('Tile__c').getDescribe(); }",
        "void run() { Database.query('SELECT Red__c FROM ' + kind); kind.getDescribe().fields.getMap().get('Blue__c'); described.fields.getMap().get('Brim__c'); }",
        'static void go() { new Sorter(Swatch__c.SObjectType).run(); }',
      ),
    ).toEqual({ ctor: ['tile'], go: ['swatch', 'swatch.blue', 'swatch.red', 'tile.brim'] });
  });

  it('is, of a map of fields, of the object whose fields a method puts there', () => {
    expect(
      namedBy(
        'static Map<String, Schema.SObjectField> fields;',
        'static void load(String object) { fields = Schema.getGlobalDescribe().get(object).getDescribe().fields.getMap(); }',
        "void run() { load('Swatch__c'); fields.get('Red__c'); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'] });
  });

  it('is, of a map of every object, the one that the code asks it for', () => {
    expect(
      namedBy(
        'static Map<String, SObjectType> kept;',
        'static Map<String, SObjectType> all() { if (kept == null) { kept = Schema.getGlobalDescribe(); } return kept; }',
        'static SObjectType of(String object) { Map<String, SObjectType> every = all(); return every.get(object); }',
        "void run() { all().get('Swatch__c').getDescribe().fields.getMap().get('Red__c').getDescribe(); SObject one = of('Tile__c').newSObject(); one.put('Brim__c', 1); }",
      ),
    ).toEqual({ run: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });
});

describe('the records that a batch job is given', () => {
  it('are of the object of the query that a constructor puts together, also in a method they are handed to', () => {
    expect(
      namedBy(
        'String query;',
        "Sorter(String object) { query = 'SELECT Id FROM ' + object; }",
        'Database.QueryLocator start(Database.BatchableContext context) { return Database.getQueryLocator(query); }',
        "void execute(Database.BatchableContext context, List<SObject> scope) { for (SObject one : scope) one.put('Red__c', null); update scope; wipe(scope); }",
        "void wipe(List<SObject> all) { for (SObject one : all) one.put('Blue__c', null); }",
        "static void go() { Database.executeBatch(new Sorter('Swatch__c')); }",
      ),
    ).toEqual({ execute: ['swatch.blue', 'swatch.red', 'update swatch'], start: ['swatch'] });
  });

  it('are of that object in a local list or a map they are added to (decision record 0264)', () => {
    const batch = (body: string, text = "String text = 'SELECT Id FROM Swatch__c';"): Record<string, string[]> =>
      namedBy(
        text,
        'Database.QueryLocator start(Database.BatchableContext context) { return Database.getQueryLocator(text); }',
        `void execute(Database.BatchableContext context, List<SObject> scope) { ${body} }`,
      );
    const list =
      'List<SObject> swatches = new List<SObject>(); ' +
      "for (SObject one : scope) { one.put('Red__c', null); swatches.add(one); } update swatches;";
    const map =
      'Map<Id, SObject> swatches = new Map<Id, SObject>(); ' +
      "for (SObject one : scope) { one.put('Red__c', null); swatches.put(one.Id, one); } update swatches.values();";
    const all = { execute: ['swatch.red', 'update swatch'], start: ['swatch'] };
    expect(batch(list)).toEqual(all);
    expect(batch(map)).toEqual(all);
    expect(batch(list, "String text; Sorter() { text = 'SELECT Id FROM Swatch__c'; }")).toEqual(all);
  });

  it('are not known where the query is not', () => {
    expect(
      namedBy(
        'String query;',
        'Sorter(String query) { this.query = query; }',
        'Database.QueryLocator start(Database.BatchableContext context) { return Database.getQueryLocator(query); }',
        "void execute(Database.BatchableContext context, List<SObject> scope) { for (SObject one : scope) one.put('Red__c', null); }",
        'static void go(String query) { Database.executeBatch(new Sorter(query)); }',
      ),
    ).toEqual({ start: ['! ?'], execute: ['! red'] });
  });
});

describe('a type that the code names', () => {
  it('says the object of the record that it makes', () => {
    expect(
      namedBy(
        "void run() { SObject one = (SObject) Type.forName('Swatch__c').newInstance(); one.put('Red__c', null); insert one; }",
        "void other(String object) { SObject one = (SObject) Type.forName(object).newInstance(); one.put('Brim__c', null); }",
        "void go() { other('Tile__c'); }",
        "void literal() { Type kind = Swatch__c.class; SObject one = (SObject) kind.newInstance(); one.put('Blue__c', 1); }",
      ),
    ).toEqual({ go: ['tile.brim'], literal: ['swatch.blue'], run: ['insert swatch', 'swatch.red'] });
  });

  it('says the object of the records that JSON is read as', () => {
    expect(
      namedBy(
        "void run(String body, String object) { List<SObject> all = (List<SObject>) JSON.deserialize(body, Type.forName('List<' + object + '>')); for (SObject one : all) one.put('Red__c', 1); upsert all; }",
        "void go(String body) { run(body, 'Swatch__c'); }",
        'void literal(String body) { List<SObject> all = (List<SObject>) JSON.deserialize(body, List<Tile__c>.class); update all; }',
      ),
    ).toEqual({ go: ['swatch.red', 'upsert swatch'], literal: ['update tile'] });
  });
});

describe('a name that the code compares', () => {
  it('is the one it is compared with, where nothing else is known of it', () => {
    expect(
      namedBy(
        "void run(Id id) { String object = id.getSObjectType().getDescribe().getName(); if (object == 'Swatch__c') { Database.query('SELECT Red__c FROM ' + object); } else if (object.equals('Tile__c')) { Database.query('SELECT Brim__c FROM ' + object); } }",
        "void choose(SObject one) { String object = one.getSObjectType().getDescribe().getName(); switch on object { when 'Swatch__c' { one.put('Red__c', 1); } when 'Tile__c' { one.put('Brim__c', 1); } } }",
        "void token(Id id) { if (id.getSObjectType() == Swatch__c.SObjectType) { SObject one = id.getSObjectType().newSObject(id); one.put('Blue__c', null); update one; } }",
      ),
    ).toEqual({
      choose: ['swatch.red', 'tile.brim'],
      run: ['swatch', 'swatch.red', 'tile', 'tile.brim'],
      token: ['swatch.blue', 'update swatch'],
    });
  });
});
