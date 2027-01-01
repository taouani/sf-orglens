/**
 * What an object of a class holds for the code that runs on it (decision record 0259): what the constructors of the
 * class, a class that extends it and the code that makes the object give it, and the object of which a method that is
 * used for several is read.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** What each method of the class `Sorter` names, and of the classes `classes`, each in a file of its own. */
const namedBy = (
  sorter: readonly string[],
  classes: Readonly<Record<string, readonly string[]>> = {},
  records: Readonly<Record<string, Readonly<Record<string, string | null>>>> = {},
): Record<string, string[]> => namedByText(reader, sorter, undefined, records, classes);

const SWATCH = ['swatch', 'swatch.red'];
const TILE = ['tile', 'tile.brim'];
const BOTH = [...SWATCH, ...TILE];
const OF_RULE = "Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c);";
const RUN_RULES = `void run() { for (Tint_Rule__mdt rule : rules) ${OF_RULE} }`;
const EVERY_RULE = '[SELECT Of__c, Aim__c FROM Tint_Rule__mdt]';
const NO_RULES = 'private List<Tint_Rule__mdt> rules = new List<Tint_Rule__mdt>();';

describe('a list of records that a class declares and that other code fills', () => {
  it('is that of the code that fills it through an object, its list by another name or what a method gives back', () => {
    const made = (rules: string, give: string): Record<string, string[]> => {
      const make = `static Sorter make() { Sorter one = new Sorter(); ${give} return one; }`;
      return namedBy([rules, make, 'static void go() { make().run(); }', RUN_RULES]);
    };
    expect(made('private List<Tint_Rule__mdt> rules;', `one.rules = ${EVERY_RULE};`)).toEqual({ go: BOTH });
    // Nothing says which object a member gives something by its list itself: so the class says it of any.
    expect(made(NO_RULES, `one.rules.addAll(${EVERY_RULE});`)).toEqual({ go: BOTH, run: BOTH });
    const run = (...members: readonly string[]): string[] | undefined => namedBy([...members, RUN_RULES])['run'];
    expect(run(NO_RULES, `void load() { List<Tint_Rule__mdt> own = rules; own.addAll(${EVERY_RULE}); }`)).toEqual(BOTH);
    const give = `List<Tint_Rule__mdt> all() { return rules; } void load() { all().addAll(${EVERY_RULE}); }`;
    expect(run(NO_RULES, give)).toEqual(BOTH);
    const keeps = `void load() { Map<String, List<Tint_Rule__mdt>> by = new Map<String, List<Tint_Rule__mdt>>{ 'a' => rules }; by.get('a').addAll(${EVERY_RULE}); }`;
    expect(run(NO_RULES, keeps)).toEqual(BOTH);
  });

  it('is empty where only a test can fill it, so that the records are those of the query beside it', () => {
    const query = "[SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE Coat__c = 'Paint']";
    const run = `void run() { for (Tint_Rule__mdt rule : rules.isEmpty() ? ${query} : rules) ${OF_RULE} }`;
    expect(namedBy([`@TestVisible private static${NO_RULES.replace('private', '')}`, run])).toEqual({ run: SWATCH });
  });
});

const JOINED = "Database.query('SELECT ' + String.join(fields, ',') + ' FROM ' + object);";
const HELD = 'String object; List<String> fields = new List<String>();';
const BLUE = "protected List<String> fields = new List<String>{ 'Blue__c' };";
const OF_SWATCH = "public void run() { Database.query('SELECT ' + String.join(fields, ',') + ' FROM Swatch__c'); }";

describe('a list of a class that a class that extends it fills', () => {
  const EACH = ['swatch', 'swatch.blue', 'swatch.red'];
  const add = 'protected void add(String name) { fields.add(name); }';

  it('holds what the constructor of the other class gives it, by a method, super or through a class between them', () => {
    const reel = ['public virtual class Reel {', BLUE, add, OF_SWATCH, '}'];
    const spool = (of: string): string[] => [
      `public class Spool extends ${of} {`,
      "public Spool() { add('Red__c'); }",
      '}',
    ];
    expect(namedBy([], { Reel: reel, Spool: spool('Reel') })).toEqual({ run: EACH });
    const watch = ['public virtual class Watch extends Reel {', '}'];
    expect(namedBy([], { Reel: reel, Watch: watch, Spool: spool('Watch') })).toEqual({ run: EACH });
    const taking = [
      'public virtual class Reel {',
      BLUE,
      'public Reel(String name) { fields.add(name); }',
      OF_SWATCH,
      '}',
    ];
    const giving = ['public class Spool extends Reel {', "public Spool() { super('Red__c'); }", '}'];
    expect(namedBy([], { Reel: taking, Spool: giving })).toEqual({ run: EACH });
  });

  it('goes with the object that the same class gives', () => {
    const reel = [
      'public virtual class Reel {',
      'protected String object; protected List<String> fields = new List<String>();',
      'public void of(String name) { object = name; }',
      'public void add(String name) { fields.add(name); }',
      `public void run() { ${JOINED} }`,
      '}',
    ];
    const spool = ['public class Spool extends Reel {', "public Spool() { of('Swatch__c'); add('Red__c'); }", '}'];
    const go =
      "void go() { Reel one = new Reel(); one.of('Tile__c'); one.add('Brim__c'); one.run(); new Spool().run(); }";
    expect(namedBy([go], { Reel: reel, Spool: spool })).toEqual({ go: BOTH });
  });
});

describe('a name that an object is given beside its object', () => {
  it('stays with the object where a method of the class or of another object chooses it', () => {
    const kept = (...members: readonly string[]): string =>
      `class Kept { String object; String field; Kept other; ${members.join(' ')} }`;
    const query = "Database.query('SELECT ' + field + ' FROM ' + object);";
    const chooses = "field = object == 'Swatch__c' ? 'Red__c' : 'Blue__c';";
    // The method runs before the constructor gives the object.
    const early = kept(
      'Kept(String name) { turn(); object = name; }',
      `void turn() { ${chooses} }`,
      `void run() { ${query} }`,
    );
    expect(namedBy([early, "void go() { new Kept('Swatch__c').run(); }"])['go']).toContain('swatch.blue');
    // The method runs on an object that is not the one whose name stands in the text.
    const key = "String key() { return object == 'Swatch__c' ? 'Red__c' : 'Blue__c'; }";
    const handed = kept(
      'Kept(String name) { object = name; }',
      key,
      `void run(Kept other) { field = other.key(); ${query} }`,
    );
    const go = "void go() { new Kept('Swatch__c').run(new Kept('Tile__c')); }";
    expect(namedBy([handed, go])['go']).toContain('swatch.blue');
  });

  it('is none that only a test gives the class', () => {
    const reel = [
      'public class Reel {',
      HELD,
      'public Reel of(String name) { object = name; return this; }',
      'public Reel add(String name) { fields.add(name); return this; }',
      `public void run() { ${JOINED} }`,
      '}',
    ];
    const go = "void go(Reel one) { one.of('Swatch__c').add('Red__c'); one.run(); }";
    const test = "@IsTest static void check() { new Reel().of('Tile__c').add('Brim__c').run(); }";
    expect(namedBy([go, test], { Reel: reel })).toEqual({ run: SWATCH });
  });
});

describe('an object that a constructor is given, beside a list that it fills with what metadata holds of it', () => {
  // `Coat__c` says which records name fields. `Tint` names a field for an object that no code asks for.
  const RULES = {
    Tint: { Of__c: 'Spot__c', Aim__c: 'Crest__c', Coat__c: 'Floor' },
  };
  const DESCRIBED = 'Schema.getGlobalDescribe().get(object).getDescribe().fields.getMap().get(name).getDescribe();';
  const QUERIED = "Database.query('SELECT ' + name + ' FROM ' + object);";
  const OF_NAMES = [
    'String object; List<String> names = new List<String>();',
    'public Reel(String of) { object = of; for (Tint_Rule__mdt rule : [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :of]) names.add(rule.Aim__c); }',
  ];
  const OF_RECORDS = [
    'String object; List<Tint_Rule__mdt> rules;',
    'public Reel(String of) { object = of; rules = [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = :of]; }',
  ];
  const EACH_RECORD =
    "for (Tint_Rule__mdt one : [SELECT Of__c FROM Tint_Rule__mdt WHERE Of__c != 'Spot__c']) new Reel(one.Of__c).run();";
  const EACH_ITEM = "for (String one : new List<String>{ 'Swatch__c', 'Tile__c' }) new Reel(one).run();";
  const EACH_CALL = "new Reel('Swatch__c').run(); new Reel('Tile__c').run();";

  it.each([
    ['a call for each record', EACH_RECORD],
    ['a call for each item of a list', EACH_ITEM],
    ['a call for each object', EACH_CALL],
  ])('goes with the fields of its records, by %s', (_, go) => {
    for (const does of [DESCRIBED, QUERIED]) {
      const ofNames = [...OF_NAMES, `public void run() { for (String name : names) ${does} }`];
      const ofRecords = [
        ...OF_RECORDS,
        `public void run() { for (Tint_Rule__mdt rule : rules) ${does.replace(/\bname\b/, 'rule.Aim__c')} }`,
      ];
      for (const reel of [ofNames, ofRecords])
        expect(namedBy([`void go() { ${go} }`], { Reel: ['public class Reel {', ...reel, '}'] }, RULES)).toEqual({
          go: BOTH,
        });
    }
  });
});

describe('a method that several members run on objects of their own', () => {
  const REEL = [
    'public virtual class Reel {',
    'String object;',
    'public Reel of(String name) { object = name; return this; }',
    'public virtual void show() { Schema.getGlobalDescribe().get(object).getDescribe(); }',
    "public void run() { Database.query('SELECT Id FROM ' + object); }",
    '}',
  ];
  const named = (...sorter: readonly string[]): Record<string, string[]> => namedBy(sorter, { Reel: REEL });
  const TILES = "void tiles() { new Reel().of('Tile__c').run(); }";

  it('is read at each of them, with what the object of the member holds', () => {
    const each = { one: ['swatch'], tiles: ['tile'] };
    expect(named("void one() { new Reel().of('Swatch__c').show(); }", TILES)).toEqual(each);
    expect(named("void one() { Reel own = new Reel(); own.of('Swatch__c'); own.show(); }", TILES)).toEqual(each);
    expect(named("Reel own = new Reel().of('Swatch__c');", 'void one() { own.show(); }', TILES)).toEqual(each);
    const make = "static Reel make() { return new Reel().of('Swatch__c'); }";
    expect(named(make, 'void one() { make().show(); }', TILES)).toEqual(each);
  });

  it('is read so where a method of the class calls it, which the members run', () => {
    const reel = [...REEL.slice(0, -1), 'public void go() { show(); }', '}'];
    const go = "void one() { new Reel().of('Swatch__c').go(); }";
    expect(namedBy([go, TILES], { Reel: reel })).toEqual({ one: ['swatch'], tiles: ['tile'] });
    // No code of the snapshot runs the public method, and no page names the class: it says nothing of the objects.
    const direct = "void one() { new Reel().of('Swatch__c').show(); }";
    expect(namedBy([direct, TILES], { Reel: reel })).toEqual({ one: ['swatch'], tiles: ['tile'] });
  });

  it('names what every object holds where the language runs it itself, as toString', () => {
    const reel = [...REEL.slice(0, -1), 'public override String toString() { show(); return object; }', '}'];
    const one = "void one() { new Reel().of('Swatch__c').toString(); }";
    for (const text of ["'' + own", 'String.valueOf(own)']) {
      const two = `void two() { Reel own = new Reel().of('Tile__c'); String text = ${text}; }`;
      expect(namedBy([one, two], { Reel: reel })).toEqual({ one: ['swatch'], show: ['tile'] });
    }
  });

  it('names what the other objects hold where the code runs it on one that is not known', () => {
    // The object of `tiles` is none of them: the member that makes it keeps it to itself.
    const any = { show: ['swatch'], tiles: ['tile'] };
    const use = 'static void use(Reel other) { other.show(); }';
    expect(named("void one() { use(new Reel().of('Swatch__c')); }", use, TILES)).toEqual(any);
    const either =
      "void one(Boolean flag) { Reel own = new Reel(); if (flag) own = new Reel().of('Swatch__c'); own.show(); }";
    expect(named(either, TILES)).toEqual(any);
    const copy = "void one() { Reel own = new Reel().of('Swatch__c'); ((Reel) own.clone()).show(); }";
    expect(named(copy, TILES)).toEqual(any);
    const loop = "void one() { for (Reel own : new List<Reel>{ new Reel().of('Swatch__c') }) own.show(); }";
    expect(named(loop, TILES)).toEqual(any);
  });

  it('names nothing that an object of another class holds, where only a class that extends its class runs it', () => {
    const watch = [
      'public abstract class Watch {',
      'protected SObject held;',
      'public Object start(SObject record) { held = record; return give(); }',
      'protected abstract Object give();',
      "protected Object read() { return held.get('Red__c'); }",
      '}',
    ];
    const reds = ['public class Reds extends Watch {', 'protected override Object give() { return read(); }', '}'];
    const none = ['public class Filler extends Watch {', 'protected override Object give() { return null; }', '}'];
    const go = 'void go() { new Reds().start(new Swatch__c()); new Filler().start(new Tile__c()); }';
    expect(namedBy([go], { Watch: watch, Reds: reds, Filler: none })).toEqual({ go: ['swatch.red'] });
  });
});

describe('what an object is given of what another one holds', () => {
  const REEL = [
    'public class Reel {',
    'public String object;',
    'public String aim;',
    'public Reel(String name) { object = name; }',
    'public Reel(String name, String aim) { object = name; this.aim = aim; }',
    'public Reel copy() { return new Reel(object); }',
    'public Reel with(String aim) { return new Reel(object, aim); }',
    'public String name() { return object; }',
    'public void take(Reel other) { object = other.object; }',
    "public void run() { Database.query('SELECT Id FROM ' + object); }",
    "public void show() { Database.query('SELECT ' + aim + ' FROM ' + object); }",
    '}',
  ];
  const named = (...sorter: readonly string[]): Record<string, string[]> => namedBy(sorter, { Reel: REEL });

  it('is named for that object too, where both are of one class', () => {
    const RED = "void one() { new Reel('Swatch__c').run(); }";
    for (const two of [
      "new Reel('Tile__c').copy().run();",
      "Reel own = new Reel('Tile__c'); new Reel(own.name()).run();",
      "Reel own = new Reel('Tile__c'); new Reel(own.object).run();",
      "Reel own = new Reel('Tile__c'); Reel other = new Reel(''); other.object = own.object; other.run();",
    ])
      expect(named(RED, `void two() { ${two} }`), two).toMatchObject({ one: ['swatch'], two: ['tile'] });
    // What the object that a method is handed holds is not followed in the method: it can be any of its class.
    const takes = "Reel own = new Reel('Tile__c'); Reel other = new Reel(''); other.take(own); other.run();";
    expect(named(RED, `void two() { ${takes} }`)).toMatchObject({ one: ['swatch'], two: ['swatch', 'tile'] });
    expect(named("void two() { new Reel('Tile__c').copy().run(); }")).toMatchObject({ two: ['tile'] });
  });

  it('goes with what that object is given beside it', () => {
    const one = "void one() { new Reel('Swatch__c').with('Red__c').show(); }";
    const two = "void two() { new Reel('Tile__c').with('Brim__c').show(); }";
    expect(named(one, two)).toMatchObject({ one: SWATCH, two: TILE });
  });

  it('is named where an object of another class hands on what a method of it is given', () => {
    const spool = [
      'public class Spool {',
      'private Reel own = new Reel(null);',
      'private Tone tone;',
      'public Spool(String name) { own.object = name; tone = new Tone().of(name); }',
      'public void go() { own.run(); tone.ask(); }',
      '}',
    ];
    const tone = [
      'public class Tone {',
      'private String object;',
      'public Tone of(String name) { object = name; return this; }',
      "public void ask() { Database.query('SELECT Id FROM ' + object); }",
      '}',
    ];
    const classes = { Reel: REEL, Spool: spool, Tone: tone };
    const other = "void two() { new Reel('Tile__c').run(); new Tone().of('Tile__c').ask(); }";
    expect(namedBy(["void one() { new Spool('Swatch__c').go(); }", other], classes)).toMatchObject({
      go: ['swatch', 'tile'],
      two: ['tile'],
    });
    // The object is made, given its text and used in one statement, by a method that a third class calls.
    const kept = [
      'public class Kept {',
      'private String object; private String word;',
      'public Kept(String name) { object = name; }',
      'public Kept find(String word) { this.word = word; return this; }',
      'public void go() { new Tone().of(object).ask(); new Tone().of(word).ask(); }',
      '}',
    ];
    const find = "void find(String word) { Kept own = new Kept('Swatch__c'); own.find(word); own.go(); }";
    expect(namedBy([find, 'void one(String word) { find(word); }'], { Tone: tone, Kept: kept })).toEqual({
      find: ['swatch'],
      one: ['! ?'],
    });
  });
});

describe('the object and the field that an object of a class takes from one record', () => {
  // Both objects have both fields, so that a field of the other record is named, too, where the two do not go together.
  const FIELDS = ['Red__c', 'Brim__c'];
  const reel = (...more: readonly string[]): string[] => [
    'public virtual class Reel {',
    'public String object; public String aim;',
    'public Reel with(Tint_Rule__mdt rule) { object = rule.Of__c; aim = rule.Aim__c; return this; }',
    ...more,
    "public void run() { Database.query('SELECT ' + aim + ' FROM ' + object); }",
    '}',
  ];
  const runOf = (code: string, classes: Readonly<Record<string, readonly string[]>>): string[] | undefined => {
    const go = `void go() { for (Tint_Rule__mdt rule : ${EVERY_RULE}) { ${code} } }`;
    const members = ['public static String same(String name) { return name; }', go];
    return namedByText(reader, members, undefined, {}, classes, { Swatch__c: FIELDS, Tile__c: FIELDS })['go'];
  };

  it('stay together where a method of the object changes it', () => {
    const again = 'public Reel again() { object = Sorter.same(object); aim = Sorter.same(aim); return this; }';
    expect(runOf('new Reel().with(rule).run();', { Reel: reel() })).toEqual(BOTH);
    expect(runOf('new Reel().with(rule).again().run();', { Reel: reel(again) })).toEqual(BOTH);
    expect(runOf('Reel own = new Reel(); own.with(rule).again(); own.run();', { Reel: reel(again) })).toEqual(BOTH);
  });

  it('stay together where another object is given both', () => {
    const copy = 'public Reel copy() { Reel own = new Reel(); own.object = object; own.aim = aim; return own; }';
    const make = 'public Reel() {} public Reel(Reel other) { object = other.object; aim = other.aim; }';
    const take = 'public void take(Reel other) { object = other.object; aim = other.aim; }';
    const [ONE, TWO] = ['Reel one = new Reel().with(rule);', 'Reel two = new Reel();'];
    expect(runOf('new Reel().with(rule).copy().copy().run();', { Reel: reel(copy) })).toEqual(BOTH);
    expect(runOf('new Reel(new Reel(new Reel().with(rule))).run();', { Reel: reel(make) })).toEqual(BOTH);
    expect(
      runOf(`${ONE} ${TWO} two.take(one); one.take(two); two.take(one); two.run();`, { Reel: reel(take) }),
    ).toEqual(BOTH);
    const give = `${ONE} ${TWO} two.object = one.object; two.aim = one.aim; two.run();`;
    expect(runOf(give, { Reel: reel() })).toEqual(BOTH);
  });

  it('go with what the object is given before it is copied again', () => {
    const members = (code: string): string[] => [`void go() { ${code} }`];
    const again = [
      'public class Reel {',
      'public String object; public String aim;',
      'public Reel(String object, String aim) { this.object = object; this.aim = aim; }',
      'public Reel copy() { return new Reel(object, aim); }',
      'public Reel with(String aim) { this.aim = aim; return this; }',
      "public void run() { Database.query('SELECT ' + aim + ' FROM ' + object); }",
      '}',
    ];
    for (const code of [
      "new Reel('Swatch__c', 'Red__c').copy().with('Blue__c').copy().run();",
      "new Reel('Swatch__c', 'Red__c').with('Blue__c').copy().run();",
      "Reel one = new Reel('Swatch__c', 'Red__c'); Reel two = new Reel(one.object, 'Blue__c'); new Reel(two.object, two.aim).run();",
    ])
      expect(namedBy(members(code), { Reel: again })['go'], code).toEqual(
        expect.arrayContaining(['swatch', 'swatch.blue']),
      );
  });

  it('are followed through many objects that are copied from one another', () => {
    const take = 'public void take(Reel other) { object = other.object; aim = other.aim; }';
    const many = Array.from({ length: 40 }, (_, index) => `Reel own${String(index)} = new Reel();`);
    const code = [
      ...many,
      'own0.with(rule);',
      ...many.slice(1).map((_, index) => `own${String(index + 1)}.take(own${String(index)});`),
      'own39.run();',
    ].join(' ');
    expect(runOf(code, { Reel: reel(take) })).toEqual(BOTH);
  });

  it('stay together in the object where another one is given only the field', () => {
    const spool = ['public class Spool extends Reel {', 'public Spool(Reel own) { this.aim = own.aim; }', '}'];
    const code = 'Reel own = new Reel().with(rule); own.run(); new Spool(own);';
    expect(runOf(code, { Reel: reel(), Spool: spool })).toEqual(BOTH);
  });
});

describe('a record that the code reads twice', () => {
  const RULES = `List<Tint_Rule__mdt> rules = ${EVERY_RULE};`;
  const ask = (rule: string): string => `Database.query('SELECT ' + ${rule}.Aim__c + ' FROM ' + ${rule}.Of__c);`;
  const EACH = 'for (Integer i = 0; i < rules.size(); i++)';
  const [WARM, EDGE] = ["Tint_Rule__mdt.getInstance('Warm')", "Tint_Rule__mdt.getInstance('Edge')"];
  const CROSSED = ['none.brim', 'none.red', ...BOTH];
  /** What `go` names, but the records that `getInstance` names. */
  const goOf = (...members: readonly string[]): string[] | undefined => namedBy(members)['go']?.filter(Boolean);

  it('is one record where a variable can hold several', () => {
    for (const code of [
      `Tint_Rule__mdt rule = ${WARM}; if (rule == null) rule = ${EDGE}; ${ask('rule')}`,
      `Tint_Rule__mdt rule = name == null ? ${WARM} : ${EDGE}; ${ask('rule')}`,
      `Tint_Rule__mdt rule; for (Tint_Rule__mdt own : ${EVERY_RULE}) { rule = own; ${ask('rule')} }`,
      `Tint_Rule__mdt rule; for (Tint_Rule__mdt own : ${EVERY_RULE}) { if (own.Of__c == name) rule = own; } ${ask('rule')}`,
    ])
      expect(goOf(`void go(String name) { ${code} }`), code).toEqual(BOTH);
  });

  it('is one record at one place of a list, and of one key', () => {
    for (const code of [
      `${RULES} ${ask('rules[0]')}`,
      `${RULES} ${EACH} { ${ask('rules[i]')} }`,
      `${RULES} ${EACH} { ${ask('rules.get(i)')} }`,
      `${RULES} ${EACH} { Tint_Rule__mdt rule = rules[i]; ${ask('rule')} }`,
      `Map<String, Tint_Rule__mdt> by = Tint_Rule__mdt.getAll(); for (String name : by.keySet()) { ${ask('by.get(name)')} }`,
      `for (String name : Tint_Rule__mdt.getAll().keySet()) { ${ask('Tint_Rule__mdt.getAll().get(name)')} }`,
      `for (String name : Tint_Rule__mdt.getAll().keySet()) { ${ask('Tint_Rule__mdt.getInstance(name)')} }`,
    ])
      expect(goOf(`void go() { ${code} }`), code).toEqual(BOTH);
    expect(goOf(`private ${RULES}`, `void go() { ${EACH} { ${ask('rules[i]')} } }`)).toEqual(BOTH);
  });

  it('can be another one where the variable, the place or the list changes between the two', () => {
    const later = (rule: string): string => `Database.query('SELECT ' + ${rule}.Aim__c + ' FROM ' + object);`;
    for (const code of [
      `${RULES} Database.query('SELECT ' + rules[1].Aim__c + ' FROM ' + rules[0].Of__c);`,
      `${RULES} String object = rules[0].Of__c; rules.sort(); ${later('rules[0]')}`,
      `${RULES} String object = rules[0].Of__c; rules[0] = rules[1]; ${later('rules[0]')}`,
      `${RULES} String object = rules[0].Of__c; while (!rules.isEmpty()) { ${later('rules[0]')} rules.remove(0); }`,
      `${RULES} ${EACH} { String object = rules[i].Of__c; i++; ${later('rules[i]')} }`,
      `Tint_Rule__mdt rule = ${WARM}; String object = rule.Of__c; rule = ${EDGE}; ${later('rule')}`,
    ])
      expect(goOf(`void go() { ${code} }`), code).toEqual(CROSSED);
  });

  it('can be another one where a method that is called or another name changes the list, the place or the record', () => {
    const go = (first: string, turn: string, then: string): string =>
      `void go() { String object = ${first}.Of__c; ${turn} Database.query('SELECT ' + ${then}.Aim__c + ' FROM ' + object); }`;
    const own = `private ${RULES}`;
    const forms: readonly (readonly string[])[] = [
      [own, 'void next() { rules.remove(0); }', go('rules[0]', 'next();', 'rules[0]')],
      [own, 'Integer at = 0;', go('rules[at]', 'this.at++;', 'rules[at]')],
      [own, 'Integer at = 0;', 'void next() { at += 1; }', go('rules[at]', 'next();', 'rules[at]')],
      [own, 'List<Tint_Rule__mdt> all() { return rules; }', go('rules[0]', 'all().remove(0);', 'rules[0]')],
      [own, go('rules[0]', 'List<Tint_Rule__mdt> more = rules; more.remove(0);', 'rules[0]')],
      [
        'static void cut(List<Tint_Rule__mdt> some) { some.remove(0); }',
        go('rules[0]', 'cut(rules);', 'rules[0]').replace('{', `{ ${RULES}`),
      ],
      [
        'private Map<String, Tint_Rule__mdt> kept = Tint_Rule__mdt.getAll();',
        "void next() { kept.put('now', kept.get('Edge')); }",
        go("kept.get('now')", 'next();', "kept.get('now')"),
      ],
    ];
    for (const members of forms) expect(goOf(...members), members.join(' ')).toEqual(CROSSED);
  });

  it('is another one of a variable of the class once code that is called gives it another', () => {
    const go = (turn: string, first = 'rule', then = 'rule'): string =>
      `void go() { String object = ${first}.Of__c; ${turn} Database.query('SELECT ' + ${then}.Aim__c + ' FROM ' + object); }`;
    const own = `Tint_Rule__mdt rule = ${WARM};`;
    const next = `void next() { rule = ${EDGE}; }`;
    // `Brim__c` is read of the object of the first record, which has no such field.
    expect(goOf('Tint_Rule__mdt rule;', next, go('next();').replace('{', `{ rule = ${WARM};`))).toEqual([
      'none.brim',
      'swatch',
    ]);
    expect(goOf(own, next, go('next();'))).toEqual(['swatch', ...TILE]);
    const tone = (...members: readonly string[]): Record<string, readonly string[]> => ({
      Tone: ['public class Tone {', ...members, '}'],
    });
    const kept = [
      'public Tint_Rule__mdt rule;',
      'public Tone(String name) { rule = Tint_Rule__mdt.getInstance(name); }',
    ];
    const both = "Tone one = new Tone('Warm'); Tone two = new Tone('Edge');";
    const apart = go('', 'one.rule', 'two.rule').replace('{', `{ ${both}`);
    expect(namedBy([apart], tone(...kept))['go']?.filter(Boolean)).toEqual(['none.brim', 'swatch']);
    // It stays the same one where the code that is called gives the variable nothing.
    const note = 'void note(String name) { System.debug(name); }';
    expect(goOf(own, next, note, go('note(object);'))).toEqual(BOTH);
  });
});

/**
 * A field that code gives another value is that of no record that metadata holds any more: a record is not found by it,
 * however the code writes the field.
 */
describe('a record that the code changes before it is asked for', () => {
  const runOf = (set: string): string[] | undefined => {
    const find = `static Tint_Rule__mdt find(String key) { Map<String, Tint_Rule__mdt> kept = new Map<String, Tint_Rule__mdt>(); for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt]) { ${set} kept.put(rule.Coat__c, rule); } return kept.get(key); }`;
    return namedBy([find, `void run() { Tint_Rule__mdt rule = find('Floor'); ${OF_RULE} }`])['run'];
  };

  it('is the one that the key names, or either where the code gave the key', () => {
    expect(runOf('')).toEqual(TILE);
    for (const set of [
      "rule.Coat__c = 'Floor';",
      "rule.put('Coat__c', 'Floor');",
      "rule.put(Tint_Rule__mdt.Coat__c, 'Floor');",
      "rule.put(Tint_Rule__mdt.SObjectType.fields.Coat__c, 'Floor');",
    ])
      expect(runOf(set), set).toEqual(BOTH);
  });
});

describe('the objects that many records name', () => {
  it('are each followed, however many there are', () => {
    const records = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [
        `Mild_${String(index)}`,
        { Of__c: `Tint_${String(index)}__c`, Aim__c: null },
      ]),
    );
    const go =
      "void go() { for (Tint_Rule__mdt rule : [SELECT Of__c FROM Tint_Rule__mdt]) delete Database.query('SELECT Id FROM ' + rule.Of__c); }";
    const { go: named = [] } = namedByText(reader, [go], 'dml', records);
    expect(named.filter((one) => one.startsWith('delete '))).toHaveLength(42);
    expect(named.filter((one) => one.startsWith('!'))).toEqual([]);
  });
});

describe('a list that a loop reads by a number', () => {
  it('gives each of its items, whichever way the loop counts', () => {
    const names = "List<String> names = new List<String>{ 'Red__c', 'Blue__c' };";
    const parts = "String[] names = new String[]{ 'Red', 'Blue' };";
    expect(
      namedBy([
        `void up(Swatch__c s) { ${parts} for (Integer i = 0; i < names.size(); i++) s.put(names[i] + '__c', 'a'); }`,
        `void down(Swatch__c s) { ${names} for (Integer i = names.size() - 1; i >= 0; i--) s.put(names.get(i), 'a'); }`,
        `void turns(Swatch__c s) { ${names} Integer i = 0; while (i < names.size()) { s.put(names[i], 'a'); i++; } }`,
        `void handed(Swatch__c s, Integer i) { ${names} s.put(names[i], 'a'); }`,
      ]),
    ).toEqual({
      up: ['swatch.blue', 'swatch.red'],
      down: ['swatch.blue', 'swatch.red'],
      turns: ['swatch.blue', 'swatch.red'],
      handed: ['swatch.blue', 'swatch.red'],
    });
  });

  it('gives of two lists the items of one place', () => {
    const both =
      "List<String> objects = new List<String>{ 'Swatch__c', 'Tile__c' }; List<String> names = new List<String>{ 'Red__c', 'Brim__c' };";
    const ASK = "Database.query('SELECT ' + names[i] + ' FROM ' + objects[i]);";
    const loop = `for (Integer i = 0; i < objects.size(); i++) ${ASK}`;
    for (const code of [
      loop,
      `Integer i = 0; while (i < objects.size()) { ${ASK} i++; }`,
      "Integer i = 0; do { String name = names.get(i); String object = objects.get(i); i += 1; Database.query('SELECT ' + name + ' FROM ' + object); } while (i < 2);",
      loop.replace('names[i]', 'names[place]').replace('Database', '{ Integer place = i; Database').replace(/$/, ' }'),
      `Integer i = count; ${ASK}`,
    ])
      expect(namedBy([`void go(Integer count) { ${both} ${code} }`]), code).toEqual({ go: BOTH });
    // Lists that a call gives, and those of the class.
    const use = `void use(List<String> objects, List<String> names) { ${loop} }`;
    expect(namedBy([use, `void go() { ${both} use(objects, names); }`])).toEqual({ go: BOTH });
    expect(namedBy([both.replaceAll('List<String> ', 'private List<String> '), `void go() { ${loop} }`])).toEqual({
      go: BOTH,
    });
  });

  it('gives any items of two lists of the class to which methods add, in the order of their calls', () => {
    const crossed = ['none.brim', 'none.red', ...BOTH];
    const loop =
      "for (Integer i = 0; i < objects.size(); i++) { Database.query('SELECT ' + names[i] + ' FROM ' + objects[i]); }";
    const objects = "private List<String> objects = new List<String>{ 'Tile__c', 'Swatch__c' };";
    const adds = [
      'private List<String> names = new List<String>();',
      "void red() { names.add('Red__c'); }",
      "void brim() { names.add('Brim__c'); }",
    ];
    expect(namedBy([objects, ...adds, `void go() { brim(); red(); ${loop} }`])['go']).toEqual(crossed);
    const sorted = "private List<String> names = new List<String>{ 'Red__c', 'Brim__c' };";
    expect(
      namedBy([objects, sorted, 'void order() { names.sort(); }', `void go() { order(); ${loop} }`])['go'],
    ).toEqual(crossed);
  });

  it('gives any items of two lists where the number changes between them, or the lists are not of one length', () => {
    const crossed = ['none.brim', 'none.red'];
    const names = "List<String> names = new List<String>{ 'Red__c', 'Brim__c' };";
    const objects = "List<String> objects = new List<String>{ 'Swatch__c', 'Tile__c' };";
    const apart = `void go(Integer i) { ${objects} ${names} String object = objects[i]; i--; Database.query('SELECT ' + names[i] + ' FROM ' + object); }`;
    expect(namedBy([apart])).toEqual({ go: [...crossed, ...BOTH] });
    const use =
      "void use(List<String> objects, List<String> names) { for (Integer i = 0; i < names.size(); i++) Database.query('SELECT ' + names[i] + ' FROM ' + objects[i]); }";
    const go = "void go() { use(new List<String>{ 'Swatch__c' }, new List<String>{ 'Red__c', 'Blue__c' }); }";
    expect(namedBy([use, go])).toEqual({ go: ['swatch', 'swatch.blue', 'swatch.red'] });
  });
});

describe('a text that a class keeps and hands to a method', () => {
  it('stays what it is, whatever the method does with it', () => {
    const uses = [
      "static String object = 'Swatch__c';",
      'static String path(String name) { name = name.toLowerCase(); return name; }',
      "void run() { path(object); Database.query('SELECT Id FROM ' + object); }",
    ];
    expect(namedBy(uses)).toEqual({ run: ['swatch'] });
    expect(namedBy(["private String object = 'Tile__c';", ...uses.slice(1)])).toEqual({ run: ['tile'] });
  });
});

describe('a text of which a call gives null', () => {
  it('takes the way where the condition does not hold, with ?. before the method', () => {
    const go = "void go() { use(null, 'Swatch__c'); use('Tile__c.Brim__c', 'Tile__c'); }";
    const use = (object: string): Record<string, string[]> =>
      namedBy([`void use(String path, String name) { ${object} Database.query('SELECT Id FROM ' + object); }`, go]);
    const each = { go: ['swatch', 'tile'] };
    expect(use("String object = path?.indexOf('.') > 0 ? path.substringBefore('.') : name;")).toEqual(each);
    expect(use("String object = path?.split('\\\\.').size() > 1 ? path.substringBefore('.') : name;")).toEqual(each);
    expect(
      use("List<String> parts = path?.split('\\\\.'); String object = parts?.size() > 1 ? parts[0] : name;"),
    ).toEqual(each);
  });

  it('is asked as the org writes a name, whose letters the code can write in another case', () => {
    const use =
      "void use(String name) { if (name.startsWith('Red')) Database.query('SELECT ' + name + ' FROM Swatch__c'); }";
    const go = 'void go() { use(Swatch__c.red__c.getDescribe().getName()); }';
    expect(namedBy([use, go])).toEqual({ use: ['swatch'], go: ['swatch.red'] });
  });
});

/**
 * What a member gives a variable of its class is what the variable holds until the code gives it something else. That
 * can be code of another class: what it gives a static variable, and the object where the class hands it on.
 */
describe('a value that a member gives a variable of its class', () => {
  const [RED, BLUE] = ["object = 'Swatch__c';", "object = 'Tile__c';"];
  const ASK = "Database.query('SELECT Id FROM ' + object);";
  const [ALONE, EITHER] = [['swatch'], ['swatch', 'tile']];
  const goOf = (
    members: readonly string[],
    classes: Readonly<Record<string, readonly string[]>> = {},
  ): string[] | undefined => namedBy(members, classes)['go'];
  const tone = (...members: readonly string[]): Record<string, readonly string[]> => ({
    Tone: ['public class Tone {', ...members, '}'],
  });

  it('can be another one once code that is handed the object has run', () => {
    const own = 'public String object;';
    const take = `public static void take(Sorter own) { own.${BLUE} }`;
    const set = `public void turn(String name) { object = name; }`;
    expect(goOf([own, `void go() { ${RED} Tone.take(this); ${ASK} }`], tone(take))).toEqual(EITHER);
    expect(goOf([own, 'void on() { Tone.take(this); }', `void go() { ${RED} on(); ${ASK} }`], tone(take))).toEqual(
      EITHER,
    );
    const turns = "public static void take(Sorter own) { own.turn('Tile__c'); }";
    expect(goOf([own, set, `void go() { ${RED} Tone.take(this); ${ASK} }`], tone(turns))).toEqual(EITHER);
    const kept = [
      'private Sorter own;',
      'public Tone(Sorter own) { this.own = own; }',
      `public void turn() { own.${BLUE} }`,
    ];
    const holds = 'private Tone tone = new Tone(this);';
    expect(goOf([own, holds, `void go() { ${RED} tone.turn(); ${ASK} }`], tone(...kept))).toEqual(EITHER);
  });

  it('is what it was where that code does not change it, or the member gives it again', () => {
    const own = 'public String object;';
    const reads = 'public static void take(Sorter own) { System.debug(own.object); }';
    const blue = `void blue() { ${BLUE} }`;
    expect(goOf([own, blue, `void go() { ${RED} Tone.take(this); ${ASK} }`], tone(reads))).toEqual(ALONE);
    const take = `public static void take(Sorter own) { own.${BLUE} }`;
    expect(goOf([own, `void go() { Tone.take(this); ${RED} ${ASK} }`], tone(take))).toEqual(ALONE);
  });

  it('can be another one where a static variable is given one by code that the call runs further on', () => {
    const own = 'public static String object;';
    const hue = (code: string): Record<string, readonly string[]> => ({
      Hue: ['public class Hue {', `public static void turn() { ${code} }`, '}'],
    });
    const take = tone('public static void take() { Hue.turn(); }');
    const go = `void go() { ${RED} Tone.take(); ${ASK} }`;
    expect(goOf([own, go], { ...take, ...hue(`Sorter.${BLUE}`) })).toEqual(EITHER);
    expect(goOf([own, go, `static void blue() { ${BLUE} }`], { ...take, ...hue('') })).toEqual(ALONE);
  });

  it('can be another one where a method that is worked out only later gives it further on', () => {
    const own = 'public String object;';
    const kept = [
      'private Sorter own;',
      'public Tone(Sorter own) { this.own = own; }',
      'public void turn() { give(); }',
      `private void give() { own.${BLUE} }`,
    ];
    const holds = 'private Tone tone = new Tone(this);';
    expect(goOf([own, holds, `void go() { ${RED} tone.turn(); ${ASK} }`], tone(...kept))).toEqual(EITHER);
    const take = ['public static void take(Sorter own) { give(own); }', `static void give(Sorter own) { own.${BLUE} }`];
    expect(goOf([own, `void go() { ${RED} Tone.take(this); ${ASK} }`], tone(...take))).toEqual(EITHER);
  });

  it('can be another one where a static variable keeps the object, or the member hands it on by another name', () => {
    const own = 'public String object;';
    const one = 'public static final Sorter ONE = new Sorter();';
    const go = `void go() { ${RED} Tone.take(); ${ASK} }`;
    const ofOne = tone(`public static void take() { Sorter.ONE.${BLUE} }`);
    expect(namedBy([own, one, go, 'static void on() { ONE.go(); }'], ofOne)).toMatchObject({ on: EITHER });
    expect(namedBy([own, one, go, 'static void on() { new Sorter().go(); }'], ofOne)).toMatchObject({ on: ALONE });
    const take = tone(`public static void take(Sorter own) { own.${BLUE} }`);
    for (const handed of ['Sorter me = this; Tone.take(me);', 'Tone.take(1 == 1 ? this : null);'])
      expect(goOf([own, `void go() { ${RED} ${handed} ${ASK} }`], take)).toEqual(EITHER);
  });
});

describe('a variable of another object that is read twice', () => {
  const BOTH = "Database.query('SELECT ' + tone.value + ' FROM ' + object);";
  const TONE = ['public class Tone {', 'public String value;', 'public Tone(String name) { load(name); }'];
  const turned = (between: string, start = "Tone tone = new Tone('Swatch__c');"): string[] | undefined =>
    namedBy([`void go() { ${start} String object = tone.value; ${between} ${BOTH} }`], {
      Tone: [...TONE, 'public void load(String name) { value = name; }', '}'],
      Hue: ['public class Hue {', "public static void turn(Tone tone) { tone.load('Red__c'); }", '}'],
    })['go'];

  it('is what the code gave the object in between', () => {
    for (const between of [
      "tone.load('Red__c');",
      "tone.value = 'Red__c';",
      'Hue.turn(tone);',
      "Tone other = tone; other.load('Red__c');",
    ])
      expect(turned(between), between).toContain('swatch.red');
  });
});
