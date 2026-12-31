/**
 * Records, tokens and ids of any object: which object they are of where the code holds a known one in a variable of the
 * type `SObject`, puts them in a list, or gives them to a method (decision record 0257).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import type { ObjectDescription } from '../src/sources/describe.ts';
import { namedByText } from './helpers/named-by-text.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** What each method names, also what it writes by DML: `insert swatch`. */
const namedBy = (...members: readonly string[]): Record<string, string[]> => namedByText(reader, members, 'dml');

/** A method that reads a field of a record it is given, by the name it is given. */
const READ = 'Object read(SObject one, String f) { return one.get(f); }';

describe('a record that a call gives a method for any object', () => {
  it('is of the object of the record, whose field the call reads or writes', () => {
    expect(
      namedBy(
        READ,
        "void write(SObject one) { one.put('Blue__c', 1); }",
        "void go(Swatch__c one) { read(one, 'Red__c'); write(one); }",
      ),
    ).toEqual({ go: ['swatch.blue', 'swatch.red'] });
  });

  it.each([
    ['a new record', 'new Swatch__c()'],
    ['an item of a list', 'new List<Swatch__c>()[0]'],
    ['a record of a query', '[SELECT Id FROM Swatch__c LIMIT 1]'],
    ['a new record of a token', 'Swatch__c.SObjectType.newSObject()'],
    ['a choice between two records of it', 'one == null ? new Swatch__c() : one'],
  ])('is of its object where the call gives %s', (_, given) => {
    expect(namedBy(READ, `void go(Swatch__c one) { read(${given}, 'Red__c'); }`)).toEqual({ go: ['swatch.red'] });
  });

  it('is of each object of the calls, and each call names its own', () => {
    expect(
      namedBy(READ, "void go() { read(new Swatch__c(), 'Red__c'); }", "void end() { read(new Tile__c(), 'Brim__c'); }"),
    ).toEqual({ go: ['swatch.red'], end: ['tile.brim'] });
  });

  it('is found through a method that hands it on, and through one that gives it back', () => {
    expect(
      namedBy(
        READ,
        "void mid(SObject one) { read(one, 'Red__c'); }",
        'SObject same(SObject one) { return one; }',
        "void go() { mid(new Swatch__c()); same(new Swatch__c()).put('Blue__c', 1); }",
      ),
    ).toEqual({ go: ['swatch.blue', 'swatch.red'] });
  });

  it('is written by the DML of the method, which the call names', () => {
    expect(
      namedBy(
        'void save(List<SObject> all) { insert all; Database.update(all, false); }',
        'void go() { save(new List<Swatch__c>()); }',
        'void end(Tile__c one) { save(new List<SObject>{ one }); }',
      ),
    ).toEqual({ go: ['insert swatch', 'update swatch'], end: ['insert tile', 'update tile'] });
  });

  it('gives its object to what the method asks it for', () => {
    expect(
      namedBy(
        "void use(SObject one) { one.getSObjectType().getDescribe().fields.getMap().get('Red__c').getDescribe(); }",
        'void go() { use(new Swatch__c()); }',
      ),
    ).toEqual({ go: ['swatch.red'] });
    expect(
      namedBy(
        "List<SObject> use(SObject one) { return Database.query('SELECT Red__c FROM ' + one.getSObjectType()); }",
        'void go() { use(new Swatch__c()); }',
      ),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });
});

describe('what else can give a method an object', () => {
  it.each([
    ['a token', 'Schema.SObjectType o', 'o.getDescribe().fields.getMap()', 'Swatch__c.SObjectType'],
    ['a describe', 'Schema.DescribeSObjectResult o', 'o.fields.getMap()', 'Schema.SObjectType.Swatch__c'],
    ['an id of a record', 'Id o', 'o.getSObjectType().getDescribe().fields.getMap()', 'new Swatch__c().Id'],
  ])('is %s', (_, param, map, given) => {
    const named = namedBy(`void use(${param}) { ${map}.get('Red__c').getDescribe(); }`, `void go() { use(${given}); }`);
    expect(named).toEqual({ go: ['swatch.red'] });
  });

  it('is a text of records that a method running later reads', () => {
    expect(
      namedBy(
        '@future static void later(String text) {',
        "  for (SObject one : (List<SObject>) JSON.deserialize(text, List<SObject>.class)) one.get('Red__c');",
        '}',
        'void go(List<Swatch__c> all) { later(JSON.serialize(all)); }',
      ),
    ).toEqual({ go: ['swatch.red'] });
  });

  it('is a map of records', () => {
    expect(
      namedBy(
        "void use(Map<Id, SObject> all) { for (Id key : all.keySet()) all.get(key).get('Red__c'); }",
        'void go(Map<Id, Swatch__c> all) { use(all); }',
      ),
    ).toEqual({ go: ['swatch.red'] });
  });

  it('is the name of the object in a text of a query, whose records are of it', () => {
    expect(
      namedBy(
        "List<SObject> all(String kind) { return Database.query('SELECT Id FROM ' + kind + '__c LIMIT 5'); }",
        "void go() { for (SObject one : all('Swatch')) one.get('Red__c'); }",
        "void mid(String kind) { SObject one = all(kind)[0]; one.put('Brim__c', 1); update one; }",
        "void end() { mid('Tile'); }",
      ),
    ).toEqual({ go: ['swatch', 'swatch.red'], end: ['tile', 'tile.brim', 'update tile'] });
  });
});

describe('a list for records of any object', () => {
  it('holds records of the objects that the code puts into it', () => {
    expect(
      namedBy(
        'void go() {',
        '  List<SObject> all = new List<SObject>();',
        '  all.add(new Swatch__c());',
        '  all.addAll(new List<Tile__c>());',
        '  insert all;',
        '}',
      ),
    ).toEqual({ go: ['insert swatch', 'insert tile'] });
  });

  it('holds what a loop that stands before puts into it in a later round', () => {
    expect(
      namedBy(
        'void go(Integer most) {',
        '  List<SObject> all = new List<SObject>();',
        '  for (Integer i = 0; i < most; i++) { insert all; all.add(new Swatch__c()); }',
        '}',
      ),
    ).toEqual({ go: ['insert swatch'] });
  });

  it('holds what a method that is given it puts into it', () => {
    expect(
      namedBy(
        'void fill(List<SObject> all) { all.add(new Swatch__c()); }',
        'void go() { List<SObject> all = new List<SObject>(); fill(all); insert all; }',
      ),
    ).toEqual({ go: ['insert swatch'] });
  });

  it('is of no known object where a method that is not read can fill it, or code puts such a record into it', () => {
    expect(
      namedBy(
        'void go(Filler other) {',
        '  List<SObject> all = new List<SObject>();',
        '  all.add(new Swatch__c());',
        '  other.fill(all);',
        '  insert all;',
        '}',
        'void end(Filler other) {',
        '  List<SObject> all = new List<SObject>{ new Swatch__c() };',
        '  all.add(other.make());',
        '  insert all;',
        '}',
      ),
    ).toEqual({ go: ['! ?', 'insert swatch'], end: ['! ?', 'insert swatch'] });
  });
});

describe('the scope of a batch', () => {
  const batch = (start: string): Record<string, string[]> =>
    namedBy(
      'class Load implements Database.Batchable<SObject> {',
      `  public Database.QueryLocator start(Database.BatchableContext c) { ${start} }`,
      "  public void execute(Database.BatchableContext c, List<SObject> scope) { scope[0].get('Red__c'); update scope; }",
      '}',
    );

  it('holds the records of the query that starts it', () => {
    expect(batch('return Database.getQueryLocator([SELECT Id FROM Swatch__c]);')).toEqual({
      inner: ['swatch.red', 'update swatch'],
    });
    expect(batch("return Database.getQueryLocator('SELECT Id FROM Swatch__c');")).toEqual({
      inner: ['swatch', 'swatch.red', 'update swatch'],
    });
    expect(
      batch("String text = 'SELECT Id FROM '; text += 'Swatch__c'; return Database.getQueryLocator(text);"),
    ).toEqual({ inner: ['swatch', 'swatch.red', 'update swatch'] });
  });

  it('is of no known object where the query is not known', () => {
    expect(batch('return Database.getQueryLocator(Queries.next());')).toEqual({ inner: ['! ?', '! red'] });
  });
});

describe('the ways of a method that asks for the object of a record', () => {
  it.each([
    ['instanceof', 'if (one instanceof Swatch__c) { RED } else { BRIM }'],
    ['a switch', 'switch on one { when Swatch__c x { RED } when else { BRIM } }'],
    ['the token', 'if (one.getSObjectType() == Swatch__c.SObjectType) { RED } else { BRIM }'],
    ['the name', "if (one.getSObjectType().getDescribe().getName() == 'Swatch__c') { RED } else { BRIM }"],
    ['the text of the token', "if (String.valueOf(one.getSObjectType()) == 'Swatch__c') { RED } else { BRIM }"],
  ])('are read for the objects they are for: %s', (_, body) => {
    const code = body.replace('RED', "one.get('Red__c');").replace('BRIM', "one.get('Brim__c');");
    const named = namedBy(
      `void use(SObject one) { ${code} }`,
      'void go() { use(new Swatch__c()); }',
      'void end() { use(new Tile__c()); }',
    );
    // The method names the object itself in the way that is for it, and the call names what it gives the other way.
    expect(named).toEqual({ use: ['swatch.red'], end: ['tile.brim'] });
  });

  it('are read for the object they name where no call says it', () => {
    expect(namedBy("public void use(SObject one) { if (one instanceof Swatch__c) one.get('Red__c'); }")).toEqual({
      use: ['swatch.red'],
    });
  });
});

describe('a record of no known object', () => {
  it('is said once, by the method, where a call gives one', () => {
    expect(
      namedBy(
        "void use(SObject one) { one.get('Red__c'); }",
        'void go(Filler other) { use(other.make()); }',
        'void mid(Filler other) { use(other.make()); }',
        'void end() { use(new Swatch__c()); }',
      ),
    ).toEqual({ use: ['! red'], end: ['swatch.red'] });
  });

  it('is said by the call where the call gives the name of the field', () => {
    expect(namedBy(READ, "void go(Filler other) { read(other.make(), 'Red__c'); }")).toEqual({ go: ['! red'] });
  });

  it('is said by the method where code that is not of the snapshot can call it', () => {
    expect(
      namedBy(
        "public void use(SObject one) { one.get('Red__c'); }",
        'void go(Object any) { ((Filler) any).use(null); }',
      ),
    ).toEqual({ use: ['! red'] });
  });

  it('is said once where nothing says the name of the field either', () => {
    expect(
      namedBy(
        "class Pick { String f; String at() { return f == null ? '' : f; } Object of(SObject one) { return one.get(at()); } }",
        'void mid(SObject one, Pick p) { p.of(one); }',
        'void go(Filler other) { mid(other.make(), new Pick()); }',
      ),
    ).toEqual({ inner: ['! ?'] });
  });
});

describe('a field that only some of the objects of a use have', () => {
  it('is left out of the objects whose files do not define it', () => {
    expect(
      namedBy(
        'void go(Boolean first) {',
        '  List<SObject> all = new List<SObject>{ new Swatch__c(), new Tile__c() };',
        "  for (SObject one : all) one.get('Red__c');",
        '}',
      ),
    ).toEqual({ go: ['swatch.red'] });
  });

  /** The fields that each member of classes names, and the warnings, where the org describes the two objects. */
  const described = (classes: Readonly<Record<string, string>>): { named: string[]; warned: string[] } => {
    const source = new ApexSource();
    const descriptions = Object.entries({ Swatch__c: ['Red__c', 'Blue__c'], Tile__c: ['Brim__c'] }).map(
      ([name, fields]): ObjectDescription => {
        source.object(name, '<label>Label</label>');
        for (const field of fields) source.field(name, field, '<type>Text</type>');
        return {
          name,
          fields: ['Id', ...fields].map((field) => ({
            name: field,
            type: 'string',
            referenceTo: [],
            relationshipName: null,
          })),
          childRelationships: [],
        };
      },
    );
    for (const [name, code] of Object.entries(classes)) source.apexClass(name, code);
    const analysis = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [], descriptions });
    const named = analysis.components.flatMap(({ key, references }) =>
      references
        .filter(({ to }) => to?.startsWith('CustomField') ?? true)
        .map(({ to, toNameRaw }) => `${key.split('#')[1] ?? ''} ${to ?? toNameRaw}`),
    );
    return {
      named,
      warned: analysis.issues.map(
        ({ code, details }) => `${code} ${(details as { readonly name?: string } | null)?.name ?? ''}`,
      ),
    };
  };

  it('is said where the call can run only the one method, and its record has no such field', () => {
    const { warned } = described({
      Reader: "public class Reader { public void use(SObject one) { one.get('Red__c'); } }",
      Caller: 'public class Caller { void go(Reader by) { by.use(new Tile__c()); } }',
    });
    expect(warned).toEqual(['FIELD_NOT_DESCRIBED Red__c']);
  });

  it('is left out where the call can run several methods, or the method asks for the object of its record', () => {
    const several = described({
      Reader: 'public interface Reader { void use(SObject one); }',
      Reds: "public class Reds implements Reader { public void use(SObject one) { one.get('Red__c'); } }",
      Brims: "public class Brims implements Reader { public void use(SObject one) { one.get('Brim__c'); } }",
      Caller: 'public class Caller { void go(Reader by) { by.use(new Tile__c()); } }',
    });
    expect(several.named).toEqual(['method:go(reader) CustomField:tile__c.brim__c']);
    expect(several.warned).toEqual([]);
    const asking = described({
      Reader:
        "public class Reader { public void use(SObject one) { Schema.SObjectType kind = one.getSObjectType(); one.get('Red__c'); } }",
      Caller: 'public class Caller { void go(Reader by) { by.use(new Tile__c()); by.use(new Swatch__c()); } }',
    });
    expect(asking.named).toEqual(['method:go(reader) CustomField:swatch__c.red__c']);
    expect(asking.warned).toEqual([]);
  });
});
