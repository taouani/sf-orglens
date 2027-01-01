/**
 * What goes together of what a class keeps or a method makes: the names that an object is made with, wherever the code
 * that makes it stands, the records that a query gives for what the class holds, and what a method does with a text of
 * which it asks something first (decision record 0259).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** One more record of an object that `Warm` is of. */
const MILD = { Mild: { Of__c: 'Swatch__c', Aim__c: 'Blue__c', Coat__c: null } };

/** What each method of the class `Sorter` names, and of the class `Reel`, which is in a file of its own. */
const namedBy = (sorter: readonly string[], reel: readonly string[] = []): Record<string, string[]> =>
  namedByText(reader, sorter, undefined, MILD, {
    ...(reel.length === 0 ? {} : { Reel: ['public class Reel {', ...reel, '}'] }),
  });

const EACH = ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim'];
const RULES = '[SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :name]';
const QUERY = "Database.query('SELECT Id, ' + String.join(fields, ',') + ' FROM ' + object);";
const HELD = 'String object; List<String> fields = new List<String>();';
const ADDS = `for (Tint_Rule__mdt rule : ${RULES}) fields.add(rule.Aim__c);`;
const TWICE = "void go() { new Reel('Swatch__c').run(); new Reel('Tile__c').run(); }";
const LOOP = 'void go() { for (Tint_Rule__mdt one : [SELECT Of__c FROM Tint_Rule__mdt]) new Reel(one.Of__c).run(); }';

describe('an object and the names of its fields that a class in a file of its own keeps', () => {
  it('go together as each call of the constructor gives them', () => {
    const reel = [HELD, `public Reel(String name) { object = name; ${ADDS} }`, `public void run() { ${QUERY} }`];
    expect(namedBy([TWICE], reel)).toEqual({ go: EACH });
    expect(namedBy([LOOP], reel)).toEqual({ go: EACH });
  });

  it('go together where the code puts the fields to a text one by one', () => {
    const run =
      "public void run() { String query = 'SELECT Id'; for (String field : fields) query += ',' + field; Database.query(query + ' FROM ' + object); }";
    expect(namedBy([LOOP], [HELD, `public Reel(String name) { object = name; ${ADDS} }`, run])).toEqual({ go: EACH });
  });

  it('go together where a method of the class asks for the records of the object that the class holds', () => {
    const fill = ADDS.replace(':name', ':object');
    const reel = [HELD, 'public Reel(String name) { object = name; fill(); }', `void fill() { ${fill} }`];
    expect(namedBy([TWICE], [...reel, `public void run() { ${QUERY} }`])).toEqual({ go: EACH });
    const later = [HELD, 'public Reel(String object) { this.object = object; }'];
    expect(namedBy([LOOP], [...later, `public void run() { ${fill} ${QUERY} }`])).toEqual({ go: EACH });
  });

  it('go together where a call hands the constructor the names as a list', () => {
    const lists = [
      "new Reel('Swatch__c', new List<String>{ 'Red__c', 'Blue__c' }).run();",
      "List<String> names = new List<String>{ 'Brim__c' }; new Reel('Tile__c', names).run();",
    ];
    const go = `void go() { ${lists.join(' ')} }`;
    const reelOf = (give: string): string[] => [
      HELD,
      `public Reel(String name, List<String> names) { object = name; ${give} }`,
      `public void run() { ${QUERY} }`,
    ];
    for (const give of [
      'fields.addAll(names);',
      'for (String one : names) fields.add(one);',
      'fields = new List<String>(names);',
    ])
      expect(namedBy([go], reelOf(give)), give).toEqual({ go: EACH });
    // The class and the code that calls the constructor hold one list, which each of them can change unseen.
    expect(namedBy([go], reelOf('fields = names;'))).toEqual({ go: ['swatch', 'swatch.?', 'tile', 'tile.?'] });
  });

  it('are each with each where the class can be given another object once it holds the fields', () => {
    const reel = [
      HELD,
      'public Reel(String name) { object = name; fill(); }',
      'public void turn(String name) { object = name; }',
      `void fill() { ${ADDS.replace(':name', ':object')} }`,
      `public void run() { ${QUERY} }`,
    ];
    const { go = [] } = namedBy([TWICE], reel);
    expect(go).toContain('none.brim');
    expect(go).toEqual(expect.arrayContaining(EACH));
  });

  it('are what a caller gives that knows no more than the class, beside an object that is not known', () => {
    const go = "void go(Object some) { new Reel('Swatch__c').run(); new Reel(String.valueOf(some)).run(); }";
    const reel = [HELD, 'public Reel(String name) { object = name; fill(); }'];
    expect(
      namedBy([go], [...reel, `void fill() { ${ADDS.replace(':name', ':object')} }`, `public void run() { ${QUERY} }`]),
    ).toEqual({ go: ['! brim, blue, red', 'swatch', 'swatch.blue', 'swatch.red'] });
  });
});

describe('an object that is given what it holds by its methods, kept in a variable of a class', () => {
  const REEL = [
    HELD,
    'public Reel of(String name) { object = name; return this; }',
    'public Reel add(String name) { fields.add(name); return this; }',
    `public void run() { ${QUERY} }`,
  ];
  const TILE = "of('Tile__c').add('Brim__c')";
  const SWATCH = "of('Swatch__c').add('Red__c')";
  const BOTH = { go: ['swatch', 'swatch.red'], other: ['tile', 'tile.brim'] };
  /** What the class `Sorter` with these members reads, where another one makes a `Reel` of `Tile__c`. */
  const runOf = (...sorter: string[]): Record<string, string[]> =>
    namedBy([...sorter, `static void other() { new Reel().${TILE}.run(); }`], REEL);

  it('goes with what the methods give it, wherever the code makes it', () => {
    expect(runOf('Reel reel = new Reel();', `void go() { reel.${SWATCH}; reel.run(); }`)).toEqual(BOTH);
    expect(runOf("static Reel reel = new Reel().of('Swatch__c');", "void go() { reel.add('Red__c').run(); }")).toEqual(
      BOTH,
    );
    const later = ['Reel reel;', "Sorter() { this.reel = new Reel().of('Swatch__c'); }"];
    expect(runOf(...later, "void go() { reel.add('Red__c'); reel.run(); }")).toEqual(BOTH);
  });

  it('is the one that a property makes where the code first asks for it', () => {
    const get = "get { if (reel == null) { reel = new Reel().of('Swatch__c'); } return reel; } set;";
    expect(runOf(`Reel reel { ${get} }`, "void go() { reel.add('Red__c').run(); }")).toEqual(BOTH);
  });

  it('reads the fields that each object has where a method is handed it and gives it more', () => {
    const go = "void go() { Reel reel = new Reel().of('Swatch__c'); fill(reel); reel.run(); }";
    expect(runOf("void fill(Reel some) { some.add('Red__c').add('Gone__c'); }", go)).toEqual({
      ...BOTH,
      go: ['none.gone', ...BOTH.go],
    });
  });

  it('reads the fields that each object has where the variable can hold another one', () => {
    const go = `void go() { reel.${SWATCH}; reel.run(); }`;
    // Which object it is is not known, so the class says what each can hold but the one that `other` keeps to itself.
    const ANY = { run: BOTH.go, other: BOTH.other };
    expect(runOf('Reel reel = new Reel();', 'void turn() { reel = new Reel(); }', go)).toEqual(ANY);
    expect(runOf('Reel reel;', 'Sorter(Reel some) { reel = some; }', go)).toEqual(ANY);
    const get = 'Reel reel { get { return pick(); } set; }';
    expect(runOf(get, 'Reel pick() { return new Reel(); }', go)).toEqual(ANY);
  });
});

describe('records that a list holds which the code gives it later', () => {
  const each = "for (Tint_Rule__mdt rule : rules) Database.query('SELECT ' + rule.Aim__c + ' FROM ' + name);";
  const run = "void run() { use('Swatch__c'); use('Tile__c'); }";
  const TESTED = '@TestVisible private static List<Tint_Rule__mdt> testRules;';

  it('are those of the query beside a list that only tests fill', () => {
    for (const give of [
      `List<Tint_Rule__mdt> rules = testRules != null ? testRules : ${RULES};`,
      `List<Tint_Rule__mdt> rules = testRules ?? ${RULES};`,
      `List<Tint_Rule__mdt> rules; if (testRules != null) rules = testRules; else rules = ${RULES};`,
    ])
      expect(namedBy([TESTED, `void use(String name) { ${give} ${each} }`, run])).toEqual({ run: EACH });
  });

  it('are those of the query that the code gives the variable after an empty list', () => {
    const give = `List<Tint_Rule__mdt> rules = new List<Tint_Rule__mdt>(); rules = ${RULES};`;
    expect(namedBy([`void use(String name) { ${give} ${each} }`, run])).toEqual({ run: EACH });
  });

  it('are any where the code gives it records that are not known', () => {
    const give = `List<Tint_Rule__mdt> rules = ${RULES}; if (more != null) rules = more;`;
    const { use = [] } = namedBy([`void use(String name, List<Tint_Rule__mdt> more) { ${give} ${each} }`]);
    expect(use).not.toEqual([]);
    const { run: named = [] } = namedBy([
      `void use(String name, List<Tint_Rule__mdt> more) { ${give} ${each} }`,
      "void run(List<Tint_Rule__mdt> more) { use('Tile__c', more); }",
    ]);
    expect(named).toEqual(expect.arrayContaining(['none.red', 'tile.brim']));
  });
});

describe('a text of which the code asks something', () => {
  const run = "void run() { use('Red__c', 'Swatch__c'); use('Tile__c.Brim__c', 'Swatch__c'); }";
  const query = "Database.query('SELECT Id FROM ' + object);";

  it('has two parts only where it holds the sign that parts it', () => {
    for (const body of [
      "String[] parts = path.split('\\\\.'); String object = parts.size() > 1 ? parts[0] : name;",
      "String object = name; List<String> parts = path.split('\\\\.'); if (1 < parts.size()) { object = parts[0]; }",
      "String object = path.split('\\\\.').size() == 1 ? name : path.split('\\\\.')[0];",
      "String object = name; if (path.contains('.')) object = path.substringBefore('.');",
      "String object = path.indexOf('.') == -1 ? name : path.substringBefore('.');",
      "String object = path.countMatches('.') >= 1 ? path.substringBefore('.') : name;",
      "String object = path.substringBefore('.'); if (path == object) object = name;",
      "String object = path == path.substringBefore('.') ? name : path.substringBefore('.');",
    ])
      expect(namedBy([`void use(String path, String name) { ${body} ${query} }`, run])).toEqual({
        run: ['swatch', 'tile'],
      });
  });

  it('is asked of a field of a record as of a text that a call gives', () => {
    const go = (body: string): string =>
      `void go() { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt]) { ${body} ${query} } }`;
    for (const body of [
      "String[] parts = rule.Aim__c.split('\\\\.'); String object = parts.size() > 1 ? parts[0] : rule.Of__c;",
      "String object = rule.Of__c; if (rule.Aim__c.indexOf('.') != -1) object = rule.Aim__c.substringBefore('.');",
    ])
      expect(namedBy([go(body)])).toEqual({ go: ['swatch', 'tile'] });
  });

  it('is given an end only where it lacks it', () => {
    const full = "String full(String name) { return name.endsWith('__c') ? name : name + '__c'; }";
    const read = (name: string): string => `Database.query('SELECT ' + full('${name}') + ' FROM Swatch__c');`;
    expect(namedBy([full, `void go() { ${read('Red')} ${read('Blue__c')} }`])).toEqual({
      go: ['swatch', 'swatch.blue', 'swatch.red'],
    });
  });

  it('says nothing where the code changes the text or its parts, or asks what is not read', () => {
    const parts = "path.split('\\\\.')";
    expect(
      [
        `String[] parts = ${parts}; path = name; String object = parts.size() > 1 ? parts[0] : name;`,
        `List<String> parts = ${parts}; parts.add(name); String object = parts.size() > 1 ? parts[0] : name;`,
        "String object = path.length() > 8 ? path.substringBefore('.') : name;",
      ].map((body) => namedBy([`void use(String path, String name) { ${body} ${query} }`, run])),
    ).toEqual([
      { run: ['none.red', 'swatch', 'tile'] },
      // What the first part of a list is that the code adds to is not known.
      { run: ['swatch'], use: ['! ?'] },
      { run: ['none.red', 'swatch', 'tile'] },
    ]);
  });
});

describe('a name that a class chooses by the object it keeps', () => {
  const run = "void run() { Database.query('SELECT ' + field + ' FROM ' + object); }";
  const twice = "void go() { new Kept('Swatch__c').run(); new Kept('Tile__c').run(); }";
  const CHOSEN = ['swatch', 'swatch.red', 'tile', 'tile.brim'];
  const kept = (...members: readonly string[]): string => `class Kept { String object; ${members.join(' ')} }`;

  const CHOICES = [
    "field = object == 'Swatch__c' ? 'Red__c' : 'Brim__c';",
    "if (object == 'Swatch__c') { field = 'Red__c'; } else { field = 'Brim__c'; }",
    "switch on object { when 'Swatch__c' { field = 'Red__c'; } when else { field = 'Brim__c'; } }",
  ];
  const STARTS = "this.field = this.object.startsWith('Swatch') ? 'Red__c' : 'Brim__c';";

  it('goes with the object, chosen in the constructor', () => {
    for (const give of [...CHOICES, STARTS])
      expect(namedBy([kept('String field;', `Kept(String name) { object = name; ${give} }`, run), twice])).toEqual({
        go: CHOSEN,
      });
  });

  it('goes with the object, chosen in a method that the constructor calls', () => {
    for (const give of CHOICES) {
      const members = ['String field;', 'Kept(String name) { object = name; turn(); }', `void turn() { ${give} }`];
      expect(namedBy([kept(...members, run), twice])).toEqual({ go: CHOSEN });
    }
  });

  it('goes with the object, chosen where it is used', () => {
    const use = run.replace('{ ', "{ String field = object == 'Swatch__c' ? 'Red__c' : 'Brim__c'; ");
    expect(namedBy([kept('Kept(String name) { object = name; }', use), twice])).toEqual({ go: CHOSEN });
  });

  it('is either where the constructor may not have given the object', () => {
    const give = "if (flag) object = name; field = object == 'Swatch__c' ? 'Red__c' : 'Brim__c';";
    const read = "void run() { Database.query('SELECT ' + field + ' FROM Tile__c'); }";
    expect(
      namedBy([
        kept('String field;', `Kept(String name, Boolean flag) { ${give} }`, read),
        "void go(Boolean flag) { new Kept('Swatch__c', flag).run(); }",
      ]),
    ).toEqual({ go: ['none.red', 'tile.brim'], inner: ['tile'] });
  });
});
