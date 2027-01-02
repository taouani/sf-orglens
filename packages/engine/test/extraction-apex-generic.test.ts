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

  it('is a text of records, or an id, that a method hands on to another', () => {
    expect(
      namedBy(
        "void read(String text) { for (SObject one : (List<SObject>) JSON.deserialize(text, List<SObject>.class)) one.get('Red__c'); }",
        'void mid(String text) { read(text); }',
        'void go(List<Swatch__c> all) { mid(JSON.serialize(all)); }',
      ),
    ).toEqual({ go: ['swatch.red'] });
    expect(
      namedBy(
        "void read(Id key) { key.getSObjectType().getDescribe().fields.getMap().get('Red__c').getDescribe(); }",
        // Methods that hand it on in a circle ask for it where one of them does.
        'void mid(Id key, Boolean anew) { if (anew) mid(key, false); else read(key); }',
        'void go(Swatch__c one) { mid(one.Id, true); }',
      )['go'],
    ).toEqual(['swatch.red']);
  });

  it.each([
    ['casts', 'Id key = (Id) text;', 'key'],
    ['casts where it asks', '', '((Id) text)'],
    ['gives an id', 'Id key = text;', 'key'],
    ['makes an id of with `Id.valueOf`', '', 'Id.valueOf(text)'],
  ])('is an id that the method is given as a text, which it %s', (_, start, key) => {
    const ask = `${key}.getSObjectType().getDescribe().fields.getMap().get('Red__c').getDescribe();`;
    const named = (...go: readonly string[]): Record<string, string[]> =>
      namedBy(`void use(String text) { ${start} ${ask} }`, ...go);
    const mid = 'void mid(String text) { use(text); }';
    expect(named(mid, 'void go(Swatch__c one) { mid(one.Id); }')).toEqual({ go: ['swatch.red'] });
    expect(named('void go(Swatch__c one) { String copy = one.Id; use(copy); }')).toEqual({ go: ['swatch.red'] });
    expect(named('void go(Swatch__c one) { use(String.valueOf(one.Id)); }')).toEqual({ go: ['swatch.red'] });
  });

  it.each(['key != null ? NAME : key', 'key == null ? key : NAME', 'null != key ? NAME : (key)'])(
    'is an id of which a method gives the name of the object, or `null` where it is none: %s',
    (way) => {
      const gives = `String nameOf(Id key) { return ${way.replace('NAME', 'String.valueOf(key.getSObjectType())')}; }`;
      const use = "void use(Id key) { Database.query('SELECT Red__c FROM ' + nameOf(key)); }";
      expect(namedBy(gives, use, 'void go(Swatch__c one) { use(one.Id); }')).toEqual({ go: ['swatch', 'swatch.red'] });
    },
  );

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

  it('holds the records that it starts with where nothing is put into it', () => {
    expect(
      namedBy(
        "void go() { List<SObject> all = new List<SObject>{ new Swatch__c() }; all[0].get('Red__c'); insert all; }",
      ),
    ).toEqual({ go: ['insert swatch', 'swatch.red'] });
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

describe('a list for records of any object that other code can change', () => {
  it.each([
    ['another variable of it', 'List<SObject> also = all; also.add(new Tile__c());'],
    ['a new object that is given it', 'new Filler(all).run();'],
    ['a variable of the class', 'kept = all;'],
  ])('holds records of no known object too where %s can put one into it', (_, code) => {
    expect(
      namedBy(
        'List<SObject> kept; void more(SObject one) { List<SObject> other = kept; other.add(one); }',
        `void go(List<Swatch__c> some) { List<SObject> all = new List<SObject>(some); ${code} insert all; }`,
      )['go'],
    ).toContain('! ?');
  });

  it('is of the records that it is made with where a method that is not read is handed it', () => {
    expect(
      namedBy('void go(List<Swatch__c> some) { List<SObject> all = some; Filler.take(all); insert all; }')['go'],
    ).toEqual(['insert swatch']);
  });

  it('is of the records that it is made with where the other variable only reads them', () => {
    expect(
      namedBy(
        'void run(List<SObject> all) {',
        "  List<SObject> also = all; for (SObject one : also) one.put('Red__c', 1); insert all;",
        '}',
        'void go() { run(new List<Swatch__c>()); }',
      ),
    ).toEqual({ go: ['insert swatch', 'swatch.red'] });
  });

  it('is changed by nothing that only changes one of its records', () => {
    expect(
      namedBy(
        'void run(List<SObject> all) {',
        "  List<SObject> also = all; also[0].put('Red__c', 1); insert all;",
        '}',
        'void go() { run(new List<Swatch__c>()); }',
      ),
    ).toEqual({ go: ['insert swatch', 'swatch.red'] });
  });
});

describe('records of several objects that one call gives', () => {
  const given = 'void go() { run(new List<SObject>{ new Swatch__c(), new Tile__c() }); }';

  it('are all of the DML of the list, also under a condition on one of them', () => {
    // The method names the object it asks for, and the call the others.
    expect(namedBy('void run(List<SObject> all) { if (all[0] instanceof Swatch__c) { update all; } }', given)).toEqual({
      run: ['update swatch'],
      go: ['update swatch', 'update tile'],
    });
  });

  it('are those a condition on one of them leaves where the code uses that one', () => {
    expect(
      namedBy(
        'void run(List<SObject> all) {',
        "  for (SObject one : all) { if (one instanceof Swatch__c) { one.put('Red__c', 1); } else { one.put('Brim__c', 1); } }",
        '}',
        given,
      ),
    ).toEqual({ run: ['swatch.red'], go: ['tile.brim'] });
  });
});

describe('two conditions on a record', () => {
  it('leave the objects that both of them leave', () => {
    expect(
      namedBy(
        'void run(SObject one) {',
        '  if (one instanceof Swatch__c || one instanceof Tile__c) {',
        "    if (one instanceof Swatch__c) { one.put('Red__c', 1); }",
        '  }',
        '}',
      ),
    ).toEqual({ run: ['swatch.red'] });
  });
});

describe('a row of a query with an aggregate function', () => {
  it.each([
    [
      'a text of one object',
      "SObject one = Database.query('SELECT Red__c, COUNT(Id) n FROM Swatch__c GROUP BY Red__c')[0];",
      '',
    ],
    ['brackets', 'SObject one = [SELECT Red__c, COUNT(Id) n FROM Swatch__c GROUP BY Red__c][0];', ''],
    [
      'a text whose object a call gives',
      "List<SObject> all = Database.query('SELECT MAX(Red__c) n FROM ' + o);",
      'all[0]',
    ],
  ])('has no field, whatever is asked of it, where the query is in %s', (_, query, one) => {
    const row = one === '' ? 'one' : one;
    const named = namedBy(
      'Object read(SObject row, String f) { return row.get(f); }',
      `void run(String o) { ${query} ${row}.get('n'); ${row}.get('expr0'); read(${row}, 'n'); }`,
      "void go() { run('Swatch__c'); }",
    );
    const all = Object.values(named).flat();
    expect(all.filter((name) => !['swatch', 'swatch.red'].includes(name))).toEqual([]);
  });

  it('has no field, where a list that is empty at first holds the rows, also those of another query later', () => {
    const rows = "for (SObject row : all) row.get('n');";
    expect(
      namedBy(
        "String query() { return 'SELECT Red__c, COUNT(Id) n FROM Swatch__c GROUP BY Red__c'; }",
        `void run() { List<SObject> all = new List<SObject>(); all = Database.query(query()); ${rows} all.clear(); all = Database.query(query()); ${rows} }`,
        `void go() { List<SObject> all = new List<SObject>(); all = [SELECT COUNT(Id) n FROM Swatch__c]; ${rows} }`,
      ),
    ).toEqual({ run: ['swatch', 'swatch.red'] });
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

  it('holds the records of the query of a class that extends the one that has the method', () => {
    expect(
      namedBy(
        'abstract class Load implements Database.Batchable<SObject> {',
        '  public abstract Database.QueryLocator start(Database.BatchableContext c);',
        "  public void execute(Database.BatchableContext c, List<SObject> scope) { scope[0].get('Red__c'); }",
        '}',
        'class Reds extends Load {',
        '  public override Database.QueryLocator start(Database.BatchableContext c) {',
        '    return Database.getQueryLocator([SELECT Id FROM Swatch__c]);',
        '  }',
        '}',
      ),
    ).toEqual({ inner: ['swatch.red'] });
  });

  it('holds what a call of the method gives too', () => {
    const named = namedBy(
      'class Load implements Database.Batchable<SObject> {',
      '  public Database.QueryLocator start(Database.BatchableContext c) {',
      '    return Database.getQueryLocator([SELECT Id FROM Swatch__c]);',
      '  }',
      '  public void execute(Database.BatchableContext c, List<SObject> scope) { update scope; }',
      '}',
      'void go() { new Load().execute(null, new List<Tile__c>()); }',
    );
    expect(named).toEqual({ inner: ['update swatch'], go: ['update tile'] });
  });

  it('is of no known object where the query is not known', () => {
    expect(batch('return Database.getQueryLocator(Queries.next());')).toEqual({ inner: ['! ?', '! red'] });
  });
});

describe('the name of the object of a record', () => {
  it.each([
    ['getName() of its describe', 'one.getSObjectType().getDescribe().getName()'],
    ['getLocalName() of its describe', 'one.getSObjectType().getDescribe().getLocalName()'],
    ['toString() of its token', 'one.getSObjectType().toString()'],
    ['String.valueOf of its token', 'String.valueOf(one.getSObjectType())'],
    ['its token beside a text', "'' + one.getSObjectType()"],
  ])('is a text: %s', (_, name) => {
    expect(
      namedBy(
        `void use(SObject one) { Database.query('SELECT Red__c FROM ' + ${name}); }`,
        'void go() { use(new Swatch__c()); }',
      ),
    ).toEqual({ go: ['swatch', 'swatch.red'] });
  });

  const NAME = 'one.getSObjectType().getDescribe().getName()';
  const RULES =
    'List<Tint_Rule__mdt> of(String kind) { return [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :kind]; }';
  it.each([
    ['the condition of a query', `for (Tint_Rule__mdt r : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :${NAME}])`],
    ['a variable in the condition of a query', `String kind = ${NAME}; for (Tint_Rule__mdt r : of(kind))`],
    ['what a call gives a method that asks for the records', `for (Tint_Rule__mdt r : of(${NAME}))`],
    ['an if', `for (Tint_Rule__mdt r : Tint_Rule__mdt.getAll().values()) if (r.Of__c == ${NAME})`],
  ])('chooses the records of custom metadata of the object of each call: %s', (_, loop) => {
    expect(
      namedBy(
        RULES,
        `void use(SObject one) { ${loop} { one.get(r.Aim__c); } }`,
        'void go() { use(new Swatch__c()); }',
        'void end() { use(new Tile__c()); }',
      ),
    ).toEqual({ go: ['swatch.red'], end: ['tile.brim'] });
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

describe('a relationship that a method asks a record for, whose object it asks for too', () => {
  const lookup = (name: string, relationshipName: string): ObjectDescription['fields'][number] => ({
    name,
    type: 'reference',
    referenceTo: ['User'],
    relationshipName,
  });
  const text = (name: string): ObjectDescription['fields'][number] => ({
    name,
    type: 'string',
    referenceTo: [],
    relationshipName: null,
  });
  const CREATED = lookup('CreatedById', 'CreatedBy');
  /** What an org describes: only a swatch has a lookup of its own and notes, and only a tile has a rim. */
  const OF_AN_ORG: readonly ObjectDescription[] = [
    { name: 'Account', fields: [CREATED], childRelationships: [] },
    {
      name: 'Swatch__c',
      fields: [CREATED, lookup('Of__c', 'Of__r')],
      childRelationships: [{ childSObject: 'Note', field: 'ParentId', relationshipName: 'Notes' }],
    },
    { name: 'Tile__c', fields: [CREATED, text('Brim__c')], childRelationships: [] },
  ];
  /** The fields that the calls of `use` name, and the warnings, of an org or of files alone. */
  const named = (code: string, descriptions?: readonly ObjectDescription[]): string[] => {
    const source = new ApexSource();
    for (const [name, field] of Object.entries({ Swatch__c: 'Of__c', Tile__c: 'Brim__c' })) {
      source.object(name, '<label>Label</label>');
      const type = field === 'Of__c' ? '<type>Lookup</type><referenceTo>User</referenceTo>' : '<type>Text</type>';
      source.field(name, field, type);
    }
    source.apexClass(
      'Sorter',
      [
        'public class Sorter {',
        `void use(SObject one) { if (one instanceof Account) { System.debug(1); } ${code} }`,
        'void go() { use(new Swatch__c()); }',
        'void end() { use(new Tile__c()); }',
        '}',
        '',
      ].join('\n'),
    );
    const { components, issues } = analyseSource(source.tree, source.listed, {
      apex: reader,
      duplicates: [],
      ...(descriptions === undefined ? {} : { descriptions }),
    });
    const fields = components
      .filter(({ key }) => key.startsWith('ApexClass:'))
      .flatMap(({ references }) => references.map(({ to }) => to ?? ''))
      .filter((to) => to.startsWith('CustomField:'))
      .map((to) => to.replace('CustomField:', ''));
    return [...fields, ...issues.map((one) => one.code)].sort();
  };

  it('is the lookup behind it, of each object that has one', () => {
    const [created, of] = ["one.getSObject('CreatedBy');", "one.getSObject('Of__r');"];
    for (const org of [OF_AN_ORG, undefined])
      expect(named(created, org)).toEqual(['swatch__c.createdbyid', 'tile__c.createdbyid']);
    for (const org of [OF_AN_ORG, undefined]) expect(named(of, org)).toEqual(['swatch__c.of__c']);
    expect(named("one.putSObject('Of__r', null);", OF_AN_ORG)).toEqual(['swatch__c.of__c']);
  });

  it('is the lookup behind a list of other records, of each object that has them', () => {
    expect(named("one.getSObjects('Notes');", OF_AN_ORG)).toEqual(['note.parentid']);
  });

  it('is no field of an object that surely lacks it', () => {
    expect(named("one.get('Brim__c');", OF_AN_ORG)).toEqual(['tile__c.brim__c']);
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

  it.each(['global static', '@AuraEnabled public static'])(
    'is said by the method where code that is not of the snapshot can call it, as one that is %s',
    (modifiers) => {
      expect(
        namedBy(`${modifiers} void use(SObject one) { one.get('Red__c'); }`, 'void go() { use(new Swatch__c()); }'),
      ).toEqual({ use: ['! red'], go: ['swatch.red'] });
    },
  );

  it('is said by the call where a text that the call gives names the object of the records', () => {
    const run = (body: string): string => `private void run(String o) { ${body} one.put('Red__c', 1); update one; }`;
    // The call gives a text that nothing says: the field and the DML are of no known object there.
    for (const body of [
      "SObject one = Database.query('SELECT Id FROM ' + o);",
      "SObject one = Database.query('SELECT Id FROM ' + String.escapeSingleQuotes(o));",
      "List<SObject> all = new List<SObject>(); all.addAll(Database.query('SELECT Id FROM ' + o)); SObject one = all[0];",
    ]) {
      const named = namedBy(run(body), 'void go(Filler by) { run(by.name()); }', "void end() { run('Swatch__c'); }");
      expect(named['end'], body).toEqual(['swatch', 'swatch.red', 'update swatch']);
      expect(named['go'], body).toContain('! red');
      expect(named['run'], body).toBeUndefined();
    }
  });

  it('is said once where nothing says the name of the field either', () => {
    expect(
      namedBy(
        "class Pick { String f = UserInfo.getName(); String at() { return f == null ? '' : f; } Object of(SObject one) { return one.get(at()); } }",
        'void mid(SObject one, Pick p) { p.of(one); }',
        'void go(Filler other) { mid(other.make(), new Pick()); }',
      ),
    ).toEqual({ inner: ['! ?'] });
  });
});

describe('what the analysis says of a record of any object', () => {
  /** The references that each member of a class makes to `object` and what is of it, with the confidence of each. */
  const madeTo = (object: string, ...members: readonly string[]): string[] => {
    const source = new ApexSource();
    for (const [name, field] of Object.entries({ Swatch__c: 'Red__c', Tile__c: 'Brim__c' })) {
      source.object(name, '<label>Label</label>');
      source.field(name, field, '<type>Text</type>');
    }
    source.apexClass('Sorter', ['public class Sorter {', ...members, '}', ''].join('\n'));
    const { components } = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
    return components.flatMap(({ key, references }) =>
      references
        .filter(({ to, attrs }) => to?.includes(object) === true && attrs?.['via'] !== 'type')
        .map(
          ({ to, kind, confidence }) => `${/#method:([a-z]+)/.exec(key)?.[1] ?? key} ${kind} ${to ?? ''} ${confidence}`,
        ),
    );
  };

  it('is that its DML is sure where the code writes the object as a type, and likely where only a text names it', () => {
    expect(
      madeTo(
        'CustomObject:swatch__c',
        'void go() { List<SObject> all = new List<SObject>(); all.add(new Swatch__c()); insert all; }',
        "void end() { List<SObject> all = new List<SObject>(); all.addAll(Database.query('SELECT Id FROM Swatch__c')); insert all; }",
      ).filter((one) => one.includes(' writes ')),
    ).toEqual(['end writes CustomObject:swatch__c probable', 'go writes CustomObject:swatch__c confirmed']);
  });

  it('is that the field set of the object is not followed, with a warning', () => {
    expect(
      namedBy(
        "void use(SObject one) { one.getSObjectType().getDescribe().fieldSets.getMap().get('Heap').getFields(); }",
        'void go() { use(new Swatch__c()); }',
      ),
    ).toEqual({ use: ['! ?'] });
  });

  it('is that a custom object has no field that Salesforce gives other objects alone', () => {
    const code = [
      "void use(List<SObject> all) { all[0].get('StageName'); all[0].get('Name'); }",
      'void go() { use(new List<SObject>{ new Swatch__c(), new Opportunity() }); }',
    ];
    expect(madeTo('.stagename', ...code)).toEqual(['go reads CustomField:opportunity.stagename probable']);
    expect(madeTo('.name', ...code)).toHaveLength(2);
  });

  it('is that the copy of a record is one of any object where the record is', () => {
    const named = namedBy(
      "void one(SObject row) { row.get('Red__c'); }",
      "void one(Swatch__c row) { row.get('Blue__c'); }",
      'void go() { SObject any = new Swatch__c(); one(any.clone()); }',
      'void end() { one(new Swatch__c().clone()); }',
      'void mid() { one(Swatch__c.SObjectType.newSObject()); }',
    );
    expect(named).toEqual({ one: ['swatch.blue'], go: ['swatch.red'], mid: ['swatch.red'] });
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

  it('is left out of an object that no file gives the field, where the method asks for the object of its record', () => {
    const asking = (field: string): string =>
      `void use(SObject one) { if (one.getSObjectType() != null) one.get('${field}'); }`;
    // `Red__c` is a field of another object. Nothing defines `Gone__c`, which can be one that the repository lacks.
    expect(namedBy(asking('Red__c'), 'void go() { use(new Tile__c()); }')).toEqual({});
    expect(namedBy(asking('Gone__c'), 'void go() { use(new Tile__c()); }')).toEqual({ go: ['none.gone'] });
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

  it('is left out where a call gives a list of records of several objects', () => {
    const { named, warned } = described({
      Reader: "public class Reader { public void use(List<SObject> all) { all[0].get('Red__c'); } }",
      Caller:
        'public class Caller { void go(Reader by) { by.use(new List<SObject>{ new Tile__c(), new Swatch__c() }); } }',
    });
    expect(named).toEqual(['method:go(reader) CustomField:swatch__c.red__c']);
    expect(warned).toEqual([]);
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
