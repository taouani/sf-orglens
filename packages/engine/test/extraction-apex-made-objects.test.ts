/**
 * What the variables of an object hold for the member that makes the object, or that a call hands it (decision record
 * 0261): what that member gives them, and not what every object of the class is given.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

/** What each method names, of the class `Sorter` and of the classes `classes`, each in a file of its own. */
const namedBy = (
  sorter: readonly string[],
  classes: Readonly<Record<string, readonly string[]>> = {},
  objects?: Readonly<Record<string, readonly string[]>>,
): Record<string, string[]> => namedByText(reader, sorter, undefined, {}, classes, objects);

const OF_COAT = '[SELECT Of__c FROM Tint_Rule__mdt WHERE Coat__c = :coat]';

/** A class whose object holds the object of a record of custom metadata, which the code reads by the coat. */
const HUE = [
  'public class Hue {',
  'public String chosen;',
  'public Hue() {}',
  `public Hue(String coat) { chosen = ${OF_COAT}.Of__c; }`,
  `public static Hue get(String coat) { Tint_Rule__mdt rule = ${OF_COAT}; Hue made = new Hue(); made.chosen = rule.Of__c; return made; }`,
  `public Hue fill(String coat) { chosen = ${OF_COAT}.Of__c; return this; }`,
  'public String myOwn() { return chosen; }',
  '}',
];

/** The two uses of the class `Sorter`: one of the paint, which is of `Swatch__c`, and one of the floor, of `Tile__c`. */
const TONE = [
  'public class Tone {',
  "static void warm() { new Sorter().one('Paint').andAlso('Red__c').run(); }",
  "static void edge() { new Sorter().one('Floor').andAlso('Blue__c').run(); }",
  '}',
];
/** Two objects with the same fields: nothing but the use says which field goes with which object. */
const ALIKE = { Swatch__c: ['Red__c', 'Blue__c'], Tile__c: ['Red__c', 'Blue__c'] };

/**
 * A class that keeps the object and a field of its query in two variables and runs the query itself. `one` gives it the
 * object, by the coat of a record.
 */
const sorter = (one: string, keeps = ''): string[] => [
  `String chosen; String rim; String text; ${keeps}`,
  `public Sorter one(String coat) { ${one} return this; }`,
  'public Sorter andAlso(String name) { rim = name; return this; }',
  'public Sorter run() { make(); Database.query(text); return this; }',
  "void make() { text = 'SELECT Id FROM ' + chosen + ' ORDER BY ' + rim; }",
];

/** What each use names: the class that runs the query itself is read at the call of each (decision record 0263). */
const [OF_PAINT, OF_FLOOR] = [
  ['swatch', 'swatch.red'],
  ['tile', 'tile.blue'],
];
const EACH = { warm: OF_PAINT, edge: OF_FLOOR };

describe('the object of a query that a class takes from an object another class gives it', () => {
  const run = (one: string, keeps?: string): Record<string, string[]> =>
    namedBy(sorter(one, keeps), { Hue: HUE, Tone: TONE }, ALIKE);

  it('goes with the field that the same use gives, where the method reads it of what a call gives back', () => {
    expect(run('chosen = Hue.get(coat).chosen;')).toEqual(EACH);
    expect(run('Hue hue = Hue.get(coat); chosen = hue.chosen;')).toEqual(EACH);
    expect(run('Hue hue = Hue.get(coat); chosen = hue.myOwn();')).toEqual(EACH);
  });

  it('does so where the class keeps the other object in a variable', () => {
    expect(run('hue = Hue.get(coat); chosen = hue.chosen;', 'Hue hue;')).toEqual(EACH);
    expect(run('this.hue = Hue.get(coat); this.chosen = this.hue.chosen;', 'Hue hue;')).toEqual(EACH);
    expect(run('hue = Hue.get(coat); chosen = hue.myOwn();', 'Hue hue;')).toEqual(EACH);
  });

  it('does so where the method makes the other object, and gives it the text or has a method of it do so', () => {
    expect(run('chosen = new Hue(coat).chosen;')).toEqual(EACH);
    expect(run('Hue hue = new Hue(coat); chosen = hue.chosen;')).toEqual(EACH);
    expect(run('hue = new Hue(coat); chosen = hue.chosen;', 'Hue hue;')).toEqual(EACH);
    expect(run('Hue hue = new Hue(); hue.fill(coat); chosen = hue.chosen;')).toEqual(EACH);
    expect(run('chosen = new Hue().fill(coat).chosen;')).toEqual(EACH);
    expect(run(`Hue hue = new Hue(); hue.chosen = ${OF_COAT}.Of__c; chosen = hue.chosen;`)).toEqual(EACH);
  });
});

const BY_NAME = '[SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE DeveloperName = :name]';
/** Ways in which an object of a class comes to hold the object and a field that one record of custom metadata names. */
const PAIRS_OF = {
  'a method that gives an object back': [
    `public static Hue get(String name) { Tint_Rule__mdt rule = ${BY_NAME}; Hue made = new Hue(); made.chosen = rule.Of__c; made.rim = rule.Aim__c; return made; }`,
  ],
  'a constructor': [
    `public Hue(String name) { Tint_Rule__mdt rule = ${BY_NAME}; chosen = rule.Of__c; rim = rule.Aim__c; }`,
  ],
};
const hueOf = (members: readonly string[]): string[] => [
  'public class Hue {',
  'public String chosen;',
  'public String rim;',
  'public Hue() {}',
  ...members,
  '}',
];
/** A record that names the other object, with a field that both objects have. */
const COLD = { Cold: { Of__c: 'Tile__c', Aim__c: 'Blue__c' } };

describe('the object and a field of a query that one record of custom metadata gives an object of another class', () => {
  /** A class that takes both from the other object and runs a query and a search of them. */
  const members = (made: string, more: readonly string[] = []): string[] => [
    'String chosen; String rim;',
    `public Sorter one(String name) { Hue hue = ${made}; chosen = hue.chosen; rim = hue.rim; return this; }`,
    ...more,
    "public void run() { Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null'); }",
    "public void seek() { Search.query('FIND \\'x\\' RETURNING ' + chosen + ' (Id WHERE ' + rim + ' != null)'); }",
  ];
  const tone = (method: string): string[] => [
    'public class Tone {',
    `static void warm() { new Sorter().one('Warm').${method}(); }`,
    `static void cold() { new Sorter().one('Cold').${method}(); }`,
    '}',
  ];
  const named = (sorter: readonly string[], hue: readonly string[], method = 'run'): Record<string, string[]> =>
    namedByText(reader, sorter, undefined, COLD, { Hue: hueOf(hue), Tone: tone(method) }, ALIKE);
  const OF_RECORDS = { warm: OF_PAINT, cold: OF_FLOOR };

  it.each(Object.entries(PAIRS_OF))('goes together as the record holds them, through %s', (way, hue) => {
    const made = way === 'a constructor' ? 'new Hue(name)' : 'Hue.get(name)';
    expect(named(members(made), hue)).toEqual(OF_RECORDS);
    // A search is sorted as a query is.
    expect(named(members(made), hue, 'seek')).toEqual(OF_RECORDS);
  });

  it('is sorted by the fields that the snapshot knows, where the other class keeps its objects in a map', () => {
    // The map gives back what was put under the name that the call asks for.
    const kept = [
      'static Map<String, Hue> kept = new Map<String, Hue>();',
      `public static Hue get(String name) { if (!kept.containsKey(name)) { Tint_Rule__mdt rule = ${BY_NAME}; Hue made = new Hue(); made.chosen = rule.Of__c; made.rim = rule.Aim__c; kept.put(name, made); } return kept.get(name); }`,
    ];
    const edge = (method: string): string[] => [
      'public class Tone {',
      `static void warm() { new Sorter().one('Warm').${method}(); }`,
      `static void edge() { new Sorter().one('Edge').${method}(); }`,
      '}',
    ];
    const SORTED = { warm: ['swatch', 'swatch.red'], edge: ['tile', 'tile.brim'] };
    for (const method of ['run', 'seek']) {
      const classes = { Hue: hueOf(kept), Tone: edge(method) };
      expect(namedByText(reader, members('Hue.get(name)'), undefined, {}, classes)).toEqual(SORTED);
    }
    // A field that Salesforce gives custom objects, which no file names (`''`), is of the object of its record alone.
    const three = [...edge('run').slice(0, -1), "static void mild() { new Sorter().one('Mild').run(); }", '}'];
    const records = { Mild: { Of__c: 'Swatch__c', Aim__c: 'OwnerId' } };
    const classes = { Hue: hueOf(kept), Tone: three };
    expect(namedByText(reader, members('Hue.get(name)'), undefined, records, classes)).toEqual({
      ...SORTED,
      mild: ['', 'swatch'],
    });
  });

  it('goes with a field that the same call names, and with one that a later call of the same use adds', () => {
    const [get = ''] = PAIRS_OF['a method that gives an object back'];
    const given = [
      'String chosen; String rim;',
      'public Sorter one(String name, String rim) { Hue hue = Hue.get(name); chosen = hue.chosen; this.rim = rim; return this; }',
      "public void run() { Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null'); }",
    ];
    const calls = [
      'public class Tone {',
      "static void warm() { new Sorter().one('Warm', 'Red__c').run(); }",
      "static void cold() { new Sorter().one('Cold', 'Blue__c').run(); }",
      '}',
    ];
    expect(namedByText(reader, given, undefined, COLD, { Hue: hueOf([get]), Tone: calls }, ALIKE)).toEqual(OF_RECORDS);
    const adds = members('Hue.get(name)', [
      "public Sorter andAlso(String name) { rim += ' != null AND ' + name; return this; }",
    ]);
    const later = [
      'public class Tone {',
      "static void warm() { new Sorter().one('Warm').andAlso('Blue__c').run(); }",
      "static void cold() { new Sorter().one('Cold').run(); }",
      '}',
    ];
    expect(namedByText(reader, adds, undefined, COLD, { Hue: hueOf([get]), Tone: later }, ALIKE)).toEqual({
      warm: ['swatch', 'swatch.blue', 'swatch.red'],
      cold: OF_FLOOR,
    });
  });
});

describe('a condition that one use adds to a query whose object another class keeps in a map', () => {
  const RECORDS = { Mild: { Of__c: 'Swatch__c', Aim__c: 'Red__c != null' }, Bare: { Of__c: 'Tile__c' } };
  /** The other class keeps its objects by the name of their record: nothing ties one it gives back to the name. */
  const KEPT = hueOf([
    'static Map<String, Hue> kept = new Map<String, Hue>();',
    `public static Hue get(String name) { Hue made = kept.get(name); if (made == null) { Tint_Rule__mdt rule = ${BY_NAME}; kept.put(name, made = new Hue()); made.chosen = rule.Of__c; made.rim = rule.Aim__c; } return made; }`,
  ]);
  /** A class that takes the object and a condition from the other one, lets a use add conditions, and counts. */
  const sorter = (ending: string): string[] => [
    'String chosen; String rim; Integer topmost;',
    'public Sorter one(String name) { Hue hue = Hue.get(name); chosen = hue.chosen; rim = hue.rim; return this; }',
    "public Sorter andAlso(String one) { if (!String.isBlank(rim)) { rim += ' AND ' + one; } else { rim = one; } return this; }",
    `public Integer tally() { String text = 'SELECT COUNT() FROM ' + chosen; if (rim != null) { text += ' WHERE ' + rim; } ${ending} return Database.countQuery(text); }`,
  ];
  /** Two uses: one of `Swatch__c`, which adds conditions, and one of `Tile__c`, which adds none. */
  const named = (chain: string, first = '', ending = ''): Record<string, string[]> => {
    const tone = [
      'public class Tone {',
      `static void mild(${first}) { new Sorter().one('Mild')${chain}.tally(); }`,
      "static void bare() { new Sorter().one('Bare').tally(); }",
      '}',
    ];
    return namedByText(reader, sorter(ending), undefined, RECORDS, { Hue: KEPT, Tone: tone });
  };
  const OF_ITS_USE = { mild: ['swatch', 'swatch.blue', 'swatch.red'], bare: ['tile'] };

  it('is not of the object of another use', () => {
    const given = [
      'String chosen; String rim;',
      'public Sorter one(String name, String rim) { Hue hue = Hue.get(name); chosen = hue.chosen; this.rim = rim; return this; }',
      "public Integer tally() { return Database.countQuery('SELECT COUNT() FROM ' + chosen + ' WHERE ' + rim); }",
    ];
    const tone = [
      'public class Tone {',
      "static void mild() { new Sorter().one('Mild', 'Blue__c = 1').tally(); }",
      "static void bare() { new Sorter().one('Bare', 'Crest__c = 1').tally(); }",
      '}',
    ];
    expect(namedByText(reader, given, undefined, RECORDS, { Hue: KEPT, Tone: tone })).toEqual({
      mild: ['swatch', 'swatch.blue'],
      bare: ['tile', 'tile.crest'],
    });
  });

  it('is so where a later call of the use adds it to what the record holds', () => {
    expect(named(".andAlso('Blue__c = 1')")).toEqual(OF_ITS_USE);
  });

  it('is so where the query has more forms than are followed, and is one text with parts that can be left out', () => {
    // Twenty forms: each part of the one text keeps what it was made under, which is not what the object was.
    const chain = ".andAlso('Red__c = 1').andAlso(wide ? 'Blue__c = 1' : 'Blue__c = 2')";
    const ending = "if (topmost != null) { text += ' LIMIT ' + topmost; }";
    expect(named(chain, 'Boolean wide', ending)).toEqual(OF_ITS_USE);
  });
});

describe('a class that many places use, each for the record whose name its caller hands on', () => {
  /** The class takes the object and a field from an object of the other class, and runs a query of both. */
  const sorter = [
    'String chosen; String rim;',
    'public Sorter one(String name) { Hue hue = Hue.get(name); chosen = hue.chosen; rim = hue.rim; return this; }',
    "public void run() { Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null'); }",
  ];
  /** Ways in which the other class comes to the one record of a name, and gives an object back that holds both. */
  const WAYS = {
    'a query': `Tint_Rule__mdt rule = ${BY_NAME}; made.chosen = rule.Of__c; made.rim = rule.Aim__c;`,
    'its name':
      'Tint_Rule__mdt rule = Tint_Rule__mdt.getInstance(name); made.chosen = rule.Of__c; made.rim = rule.Aim__c;',
    'a loop':
      'for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) { if (rule.DeveloperName == name) { made.chosen = rule.Of__c; made.rim = rule.Aim__c; } }',
  };
  const hue = (read: string): string[] =>
    hueOf([`public static Hue get(String name) { Hue made = new Hue(); ${read} return made; }`]);
  /** As many places that use the class, each in a method that is handed the name of the record. */
  const places = (count: number): string[] => [
    'public class Tone {',
    ...Array.from(
      { length: count },
      (_, index) => `static void anyOf${String(index)}(String name) { new Sorter().one(name).run(); }`,
    ),
    '}',
  ];
  /** Two objects with the same fields: only the record says which field goes with which object. */
  const SAME = { Swatch__c: ['Red__c', 'Blue__c', 'Brim__c'], Tile__c: ['Red__c', 'Blue__c', 'Brim__c'] };
  const HELD = ['swatch', 'swatch.red', 'tile', 'tile.blue', 'tile.brim'];

  it.each(Object.entries(WAYS))('reads each object with the field of its own record, found by %s', (_way, read) => {
    for (const count of [1, 3]) {
      const classes = { Hue: hue(read), Tone: places(count) };
      // Each place is handed the name of the record, and can be handed that of each.
      const each = Object.fromEntries(Array.from({ length: count }, (_, index) => [`anyof${String(index)}`, HELD]));
      expect(namedByText(reader, sorter, undefined, COLD, classes, SAME)).toEqual(each);
    }
  });

  it('does so for more records than pairs are put together each with each, and more places than a list holds items for', () => {
    const numbers = Array.from({ length: 40 }, (_, index) => String(index + 1));
    const objects = Object.fromEntries(numbers.map((one) => [`Spot_${one}__c`, [`Hem_${one}__c`]]));
    const records = Object.fromEntries(
      numbers.map((one) => [`Mild_${one}`, { Of__c: `Spot_${one}__c`, Aim__c: `Hem_${one}__c` }]),
    );
    // The two records that every test has, and the 40: no field beside an object of another record, and no warning.
    const each = [
      'swatch',
      'swatch.red',
      'tile',
      'tile.brim',
      ...numbers.flatMap((one) => [`spot_${one}`, `spot_${one}.hem_${one}`]),
    ].sort();
    // Also where a loop finds the record: each text names a record of its own, and all of them the one place that
    // makes the object, which ties every pair and is not asked beside the record.
    for (const way of [WAYS['a query'], WAYS['a loop']]) {
      for (const count of [1, 64]) {
        const classes = { Hue: hue(way), Tone: places(count) };
        const named = namedByText(reader, sorter, undefined, records, classes, { ...SAME, ...objects });
        expect(Object.keys(named)).toHaveLength(count);
        for (const one of Object.values(named)) expect(one).toEqual(each);
      }
    }
  });
});

describe('a field of a record of custom metadata that a record leaves empty', () => {
  /** A record that names an object no other record names, and leaves the field of the condition empty. */
  const BARE = { Bare: { Of__c: 'Spot__c', Aim__c: null } };
  const OBJECTS = { Swatch__c: ['Red__c'], Tile__c: ['Brim__c'], Spot__c: ['Blue__c'] };
  const RULE = 'Tint_Rule__mdt rule = [SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE DeveloperName = :name];';
  const ALL = ['spot', 'swatch', 'swatch.red', 'tile', 'tile.brim'];
  const named = (...members: string[]): Record<string, string[]> =>
    namedByText(reader, members, undefined, BARE, {}, OBJECTS);

  it('leaves the text of the other fields of the record as it is: the object of the record is read', () => {
    const query = "Database.query('SELECT Id FROM ' + rule.Of__c + ' ORDER BY ' + rule.Aim__c);";
    expect(named(`static void run(String name) { ${RULE} ${query} }`)).toEqual({ run: ALL });
    // Every record of the type, one after the other.
    expect(
      named(`static void run() { for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) { ${query} } }`),
    ).toEqual({ run: ALL });
  });

  it('does so where the texts are kept in variables first, and where a call hands them on', () => {
    const kept =
      "String chosen = rule.Of__c; String rim = rule.Aim__c; Database.query('SELECT Id FROM ' + chosen + ' ORDER BY ' + rim);";
    expect(named(`static void run(String name) { ${RULE} ${kept} }`)).toEqual({ run: ALL });
    expect(
      named(
        `static void run(String name) { ${RULE} read(rule.Of__c, rule.Aim__c); }`,
        "static void read(String chosen, String rim) { Database.query('SELECT Id FROM ' + chosen + ' ORDER BY ' + rim); }",
      ),
    ).toEqual({ run: ALL });
  });
});

describe('a name that a loop makes with its counter', () => {
  const OBJECTS = { Swatch__c: ['Red__c', 'Tile_1__c', 'Tile_2__c', 'Tile_3__c'] };
  const named = (loop: string, first = ''): string[] | undefined =>
    namedByText(
      reader,
      [
        `static void run(${first}) { String text = 'SELECT Red__c'; ${loop} Database.query(text + ' FROM Swatch__c'); }`,
      ],
      undefined,
      {},
      {},
      OBJECTS,
    )['run'];

  it('is read for each number, where the loop counts from a number to a number that the code writes', () => {
    const TWO = ['swatch', 'swatch.red', 'swatch.tile_1', 'swatch.tile_2'];
    expect(named("for (Integer i = 1; i <= 2; i++) { text += ', Tile_' + i + '__c'; }")).toEqual(TWO);
    expect(named("for (Integer i = 1; i < 3; i++) { text += ', Tile_' + i + '__c'; }")).toEqual(TWO);
    expect(named("for (Integer i = 1; i < 3; i += 1) { text += ', Tile_' + String.valueOf(i) + '__c'; }")).toEqual(TWO);
  });

  it('is a part that is not known where the code does not write how far the loop counts', () => {
    const NOT_KNOWN = ['swatch', 'swatch.?', 'swatch.red'];
    expect(named("for (Integer i = 1; i <= brink; i++) { text += ', Tile_' + i + '__c'; }", 'Integer brink')).toEqual(
      NOT_KNOWN,
    );
  });

  it('is one number in a round, where a round writes it twice and the text starts in one of two ways', () => {
    // The two names of a round are of one number: four rounds make four texts for each way, not sixteen.
    const fields = ['Red__c', 'Blue__c', 'Tile_1__c', 'Tile_2__c', 'Tile_3__c', 'Tile_4__c'];
    const run = (way: string, first = ''): string =>
      [
        `static void run(${first}) { String rim = 'Red__c = 1'; if (${way}) { rim = 'Blue__c = 1'; }`,
        "for (Integer i = 1; i <= 4; i++) { rim += ' AND (Tile_' + i + '__c = null OR Tile_' + i + '__c = 1)'; }",
        "Database.query('SELECT Id FROM Swatch__c WHERE ' + rim); }",
      ].join(' ');
    const ALL = [
      'swatch',
      'swatch.blue',
      'swatch.red',
      'swatch.tile_1',
      'swatch.tile_2',
      'swatch.tile_3',
      'swatch.tile_4',
    ];
    for (const [way, first] of [["UserInfo.getName() == 'x'"], ["brink == 'x'", 'String brink']] as const)
      expect(namedByText(reader, [run(way, first)], undefined, {}, {}, { Swatch__c: fields })['run']).toEqual(ALL);
  });
});

const WHERE = "return wheres.isEmpty() ? '' : ' WHERE ' + String.join(wheres, ' AND ');";

/**
 * A class that builds the text of a query from lists and gives the text back. `build` is how it writes the conditions,
 * and `more` are more members.
 */
const spool = (build = WHERE, more: readonly string[] = [], wheres = 'new String[0]'): string[] => [
  'public class Spool {',
  'private String[] fields = new String[0];',
  'private String chosen = null;',
  `public String[] wheres = ${wheres};`,
  'public Spool withFields(String[] names) { fields.addAll(names); return this; }',
  'public Spool withFrom(String name) { chosen = name; return this; }',
  'public Spool withWhere(String one) { wheres.add(one); return this; }',
  ...more,
  `public String build() { return 'SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen + buildWhere(); }`,
  `private String buildWhere() { ${build} }`,
  '}',
];
const OF_SWATCH = "new Spool().withFields(new String[]{ 'Red__c' }).withFrom('Swatch__c')";
/** A use that gives the list of conditions an item, so that the list of the class holds one. */
const REEL = [
  'public class Reel {',
  "static void edge() { Database.query(new Spool().withFields(new String[]{ 'Brim__c' }).withFrom('Tile__c').withWhere('Crest__c != null').build()); }",
  '}',
];
const TILE = ['tile', 'tile.brim', 'tile.crest'];
const SWATCH = ['swatch', 'swatch.red'];
const BOTH = ['swatch', 'swatch.blue', 'swatch.red'];

describe('a list of an object that a member makes and hands to nothing', () => {
  const use = (chain: string): string => `static void run() { Database.query(${chain}.build()); }`;

  it('is empty where no call of the member gives it an item, whatever another member gives its own object', () => {
    const named = namedBy([use(OF_SWATCH)], { Spool: spool(), Reel: REEL });
    expect(named).toEqual({ run: SWATCH, edge: TILE });
    // The same class, each object with what its member gave it.
    const narrowed = namedBy([use(`${OF_SWATCH}.withWhere('Blue__c != null')`)], { Spool: spool(), Reel: REEL });
    expect(narrowed).toEqual({ run: BOTH, edge: TILE });
  });

  it('is so however the class asks whether the list is empty', () => {
    const joined = "' WHERE ' + String.join(wheres, ' AND ')";
    const asks = [
      `if (wheres.size() > 0) { return ${joined}; } return '';`,
      `if (wheres.size() == 0) { return ''; } return ${joined};`,
      `if (wheres != null && !wheres.isEmpty()) { return ${joined}; } return '';`,
      `String joined = String.join(wheres, ' AND '); return String.isBlank(joined) ? '' : ' WHERE ' + joined;`,
      "String made = ''; for (Integer i = 0; i < wheres.size(); i++) { made += (i == 0 ? ' WHERE ' : ' AND ') + wheres[i]; } return made;",
    ];
    for (const build of asks) {
      expect(namedBy([use(OF_SWATCH)], { Spool: spool(build), Reel: REEL })).toEqual({ run: SWATCH, edge: TILE });
    }
  });

  it('holds what the class gives every object: an item it starts with, or one that its constructor adds', () => {
    const starts = spool(WHERE, [], "new String[]{ 'Blue__c != null' }");
    expect(namedBy([use(OF_SWATCH)], { Spool: starts })).toEqual({ run: BOTH });
    const adds = spool(WHERE, ["public Spool() { wheres.add('Blue__c != null'); }"]);
    expect(namedBy([use(OF_SWATCH)], { Spool: adds })).toEqual({ run: BOTH });
    const calls = spool(WHERE, ["public Spool() { withWhere('Blue__c != null'); }"]);
    expect(namedBy([use(OF_SWATCH)], { Spool: calls })).toEqual({ run: BOTH });
  });

  it('holds what a method that the member calls on the object gives it through another method', () => {
    const gives = spool(WHERE, ["public Spool withBlue() { return withWhere('Blue__c != null'); }"]);
    expect(namedBy([use(`${OF_SWATCH}.withBlue()`)], { Spool: gives })).toEqual({ run: BOTH });
  });

  it('is not known where a call of the member can give it something that is not followed', () => {
    const NOT_KNOWN = ['swatch', 'swatch.?', 'swatch.red'];
    // A method that assigns the list what another method made of what it was handed.
    const clean =
      'private String[] clean(String[] some) { String[] made = new String[0]; for (String one : some) { if (String.isNotBlank(one)) { made.add(one); } } return made; }';
    const assigns = spool(WHERE, [
      'public Spool narrowed(String[] some) { wheres = clean(some); return this; }',
      clean,
    ]);
    const narrowed = `${OF_SWATCH}.narrowed(new String[]{ 'Blue__c != null' })`;
    expect(namedBy([use(narrowed)], { Spool: assigns, Reel: REEL })).toEqual({ run: NOT_KNOWN, edge: TILE });
    // A method that assigns the list it is handed.
    const takes = spool(WHERE, ['public Spool narrowed(String[] some) { wheres = some; return this; }']);
    expect(namedBy([use(narrowed)], { Spool: takes })['run']).toEqual(NOT_KNOWN);
  });

  it('is not known where the member gives the list an item by another name of it, or in a loop', () => {
    const NOT_KNOWN = ['swatch', 'swatch.?', 'swatch.red'];
    const own = `static void run() { Spool made = ${OF_SWATCH}; String[] theirs = made.wheres; theirs.add('Blue__c != null'); Database.query(made.build()); }`;
    expect(namedBy([own], { Spool: spool() })['run']).toEqual(NOT_KNOWN);
    const loop = `static void run(List<String> asked) { Spool made = ${OF_SWATCH}; for (String one : asked) { made.withWhere(one); } Database.query(made.build()); }`;
    expect(namedBy([loop], { Spool: spool(), Reel: REEL })).toEqual({ run: NOT_KNOWN, edge: TILE });
  });
});

describe('a text that a class builds of an object a caller of its caller names', () => {
  /** A class whose two methods run the text that a third builds, of the object they are handed. */
  const watch = (text: string): string[] => [
    'public class Watch {',
    'public List<SObject> warm(String name) { String text = text(name); return Database.query(text); }',
    'public List<SObject> cold(String name) { String text = text(name); return Database.query(text); }',
    `private String text(String name) { ${text} }`,
    '}',
  ];
  const SORTER = [
    'Watch watch = new Watch();',
    'private void both(String name) { List<SObject> one = watch.warm(name); List<SObject> two = watch.cold(name); }',
    "public void run() { both('Swatch__c'); }",
  ];
  const built =
    "return new Spool().withFields(new String[]{ 'Red__c' }).withFrom(name).withWhere('Blue__c != null').build();";

  it('is read where the object is written, with no warning of a method between, as a text written in one piece is', () => {
    const plain = "return 'SELECT Red__c FROM ' + name + ' WHERE Blue__c != null';";
    expect(namedBy(SORTER, { Watch: watch(plain), Spool: spool(), Reel: REEL })).toEqual({ run: BOTH, edge: TILE });
    expect(namedBy(SORTER, { Watch: watch(built), Spool: spool(), Reel: REEL })).toEqual({ run: BOTH, edge: TILE });
  });

  it('is so where the class keeps a list that only another use fills, and a text that only another use gives', () => {
    const ordered = [
      'public class Spool {',
      'private String[] fields = new String[0];',
      'private String chosen = null;',
      'private String[] ranks = new String[0];',
      'private String brink;',
      'public Spool withFields(String[] names) { fields.addAll(names); return this; }',
      'public Spool withFrom(String name) { chosen = name; return this; }',
      'public Spool withSort(String one) { ranks.add(one); return this; }',
      'public Spool withMost(String one) { brink = one; return this; }',
      "public String build() { String made = 'SELECT ' + String.join(fields, ', ') + ' FROM ' + chosen; if (!ranks.isEmpty()) { made += ' ORDER BY ' + String.join(ranks, ', '); } if (String.isNotBlank(brink)) { made += ' LIMIT ' + brink; } return made; }",
      '}',
    ];
    const reel = [
      'public class Reel {',
      "static void edge() { Database.query(new Spool().withFields(new String[]{ 'Brim__c' }).withFrom('Tile__c').withSort('Crest__c').withMost('5').build()); }",
      '}',
    ];
    const text = "return new Spool().withFields(new String[]{ 'Red__c' }).withFrom(name).build();";
    expect(namedBy(SORTER, { Watch: watch(text), Spool: ordered, Reel: reel })).toEqual({ run: SWATCH, edge: TILE });
  });
});

/** A query of the object and a field that an object holds in two variables. */
const RUNS = "public void run() { Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null'); }";
const QUERY_OF_HUE = "Database.query('SELECT Id FROM ' + hue.chosen + ' WHERE ' + hue.rim + ' != null');";
const toneOf = (...members: string[]): string[] => ['public class Tone {', ...members, '}'];
const EACH_OF_BOTH = ['swatch', 'swatch.red', 'tile', 'tile.brim'];

describe('an object that a member makes before a loop over the records of custom metadata', () => {
  const EACH_RULE = 'for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values())';
  /** A class that takes the object and the field of its query from an object that `Hue.one` fills in such a loop. */
  const SORTER = [
    'String chosen; String rim;',
    'public Sorter one() { Hue hue = Hue.one(); chosen = hue.chosen; rim = hue.rim; return this; }',
    RUNS,
  ];
  /** Both objects have the field of each record: what is not of one record is read, and not left to the snapshot. */
  const SAME = { Swatch__c: ['Red__c', 'Brim__c'], Tile__c: ['Red__c', 'Brim__c'] };
  const ofClasses = (classes: Readonly<Record<string, readonly string[]>>, records = {}): string[] | undefined =>
    namedByText(reader, SORTER, undefined, records, classes, SAME)['warm'];
  const run = (round: string, records = {}): string[] | undefined => {
    const one = `public static Hue one() { Hue made = new Hue(); ${EACH_RULE} { ${round} } return made; }`;
    return ofClasses({ Hue: hueOf([one]), Tone: toneOf('static void warm() { new Sorter().one().run(); }') }, records);
  };
  /** The two statements of a round that give the object the two names of its record. */
  const [FIRST, SECOND] = ['made.chosen = rule.Of__c;', 'made.rim = rule.Aim__c;'];
  /** Each name of a record, and beside the one of the other record. */
  const CROSSED = ['swatch', 'swatch.brim', 'swatch.red', 'tile', 'tile.brim', 'tile.red'];
  /** A condition that no record and no parameter says anything of. */
  const LEAVES = "UserInfo.getName() == 'x'";

  it('holds what two rounds give it, each of a record of its own: the record of a round ties nothing to another', () => {
    const rounds = `if (rule.DeveloperName == 'Warm') { hue.chosen = rule.Of__c; } if (rule.DeveloperName == 'Edge') { hue.rim = rule.Aim__c; }`;
    const member = `public void run() { Hue hue = new Hue(); ${EACH_RULE} { ${rounds} } ${QUERY_OF_HUE} }`;
    // The object of one record with the field of the other: the code asks for just that.
    expect(namedBy([member], { Hue: hueOf([]) }, SAME)['run']).toEqual(['swatch', 'swatch.brim']);
    // Two records that each hold one of the two names, as a setting of a name and a value does.
    const byName =
      "if (rule.DeveloperName == 'Mild') { made.chosen = rule.Of__c; } if (rule.DeveloperName == 'Bare') { made.rim = rule.Of__c; }";
    const records = { Mild: { Of__c: 'Swatch__c' }, Bare: { Of__c: 'Red__c' } };
    expect(run(byName, records)).toEqual(['swatch', 'swatch.red']);
  });

  it('holds what a later round gives one of its variables beside what another round gave the other', () => {
    const later =
      "if (rule.DeveloperName == 'Warm') { made.chosen = rule.Of__c; made.rim = rule.Aim__c; } if (rule.DeveloperName == 'Edge') { made.rim = rule.Aim__c; }";
    expect(run(later)).toEqual(['swatch', 'swatch.brim', 'swatch.red']);
    // A statement with a condition of its own is a line of its own, also without braces.
    const plain = "made.chosen = rule.Of__c; if (rule.DeveloperName == 'Edge') made.rim = rule.Aim__c;";
    expect(run(plain)).toEqual(['swatch', 'swatch.brim', 'tile', 'tile.brim']);
  });

  it('holds the two names of one record together where one line of statements of a round gives both', () => {
    const both =
      "if (rule.Coat__c == 'Paint' || rule.Coat__c == 'Floor') { made.chosen = rule.Of__c; made.rim = rule.Aim__c; }";
    expect(run(both)).toEqual(EACH_OF_BOTH);
  });

  it('does so whatever stands between the two statements, as long as the round runs both or neither', () => {
    const [first, second] = ['made.chosen = rule.Of__c;', 'made.rim = rule.Aim__c;'];
    const between = [
      "if (rule.Coat__c == 'Paint') { System.debug(rule); }",
      "for (String name : new String[]{ 'x' }) { System.debug(name); }",
      'Boolean wide = rule.Of__c != null && rule.Aim__c != null;',
      'String name = rule.Aim__c != null ? rule.Aim__c : null;',
    ];
    for (const one of between) expect(run(`${first} ${one} ${second}`)).toEqual(EACH_OF_BOTH);
    // A block of its own and the block of a `try` run where the statement before them does.
    expect(run(`{ ${first} } { ${second} }`)).toEqual(EACH_OF_BOTH);
    expect(run(`${first} try { ${second} } catch (Exception e) { System.debug(e); }`)).toEqual(EACH_OF_BOTH);
    // What follows a statement that leaves the round runs as a whole too.
    expect(run(`if (rule.Of__c == null) { continue; } ${first} ${second}`)).toEqual(EACH_OF_BOTH);
    // An arm of a condition that calls something is a line of its own, and what follows it is of the line around it.
    const choice = "made.rim = rule.Coat__c == 'Paint' ? Tone.same(rule.Aim__c) : rule.Aim__c;";
    const one = `public static Hue one() { Hue made = new Hue(); ${EACH_RULE} { ${first} ${choice} } return made; }`;
    const tone = toneOf(
      'static void warm() { new Sorter().one().run(); }',
      'public static String same(String name) { return name; }',
    );
    expect(ofClasses({ Hue: hueOf([one]), Tone: tone })).toEqual(EACH_OF_BOTH);
  });

  it('holds what a round gives before it can leave apart from what it gives after that', () => {
    const left = (leaves: string): string =>
      `made.chosen = rule.Of__c; if (${leaves}) { continue; } made.rim = rule.Aim__c;`;
    expect(run(left("UserInfo.getName() == 'x'"))).toEqual(CROSSED);
    // Where the record says whether the round leaves, the second name is of the records that do not leave it.
    expect(run(left("rule.Coat__c == 'Paint'"))).toEqual(['swatch', 'swatch.brim', 'tile', 'tile.brim']);
    // So does a clause of a `try`, which runs only where the block stops.
    const onFault = 'try { made.chosen = rule.Of__c; } catch (Exception e) { made.rim = rule.Aim__c; }';
    expect(run(onFault)).toEqual(CROSSED);
  });

  it('holds them together where what stands between leaves only a loop of its own, or ends the member', () => {
    const between = [
      "for (String name : new String[]{ 'x' }) { if (name == 'y') { break; } }",
      "for (String name : new String[]{ 'x' }) { if (name == 'y') { continue; } }",
      'Integer some = 0; do { some++; if (some > 2) { break; } } while (some < 5);',
      // What is thrown here ends the member: no clause of a `try` around it takes it.
      'try { System.debug(rule); } catch (Exception e) { throw e; }',
      `if (${LEAVES}) { throw new IllegalArgumentException('x'); }`,
    ];
    for (const one of between) expect(run(`${FIRST} ${one} ${SECOND}`)).toEqual(EACH_OF_BOTH);
    // A `return` in a loop of its own leaves the round too.
    const returns = "for (String name : new String[]{ 'x' }) { if (name == 'y') { return made; } }";
    expect(run(`${FIRST} ${returns} ${SECOND}`)).toEqual(CROSSED);
    // So does a `throw` that a clause of the member takes: the round goes on after the statement with one name given.
    const thrown = `if (${LEAVES}) { throw new IllegalArgumentException('x'); }`;
    expect(run(`try { ${FIRST} ${thrown} ${SECOND} } catch (Exception e) { System.debug(e); }`)).toEqual(CROSSED);
    // What follows the statement runs wherever what stands before it does, since the clause takes what is thrown.
    const taken = `try { ${thrown} } catch (Exception e) { System.debug(e); }`;
    expect(run(`${FIRST} ${taken} ${SECOND}`)).toEqual(EACH_OF_BOTH);
    expect(run(`try { ${FIRST} ${taken} ${SECOND} } catch (Exception e) { System.debug(e); }`)).toEqual(EACH_OF_BOTH);
    // What a clause throws is taken by no clause of its own statement: it ends the member.
    const clause = `try { System.debug(rule); } catch (Exception e) { ${FIRST} ${thrown} ${SECOND} }`;
    expect(run(clause)).toEqual(EACH_OF_BOTH);
  });

  it('holds them apart where a `when`, a loop or a `try` hands on what leaves the round', () => {
    const thrown = `if (${LEAVES}) { throw new IllegalArgumentException('x'); }`;
    const taken = 'catch (Exception e) { System.debug(e); }';
    // A `when` of a `switch` that leaves the round, and a block of a `try` that does so before its `finally`.
    const when = "switch on UserInfo.getName() { when 'x' { continue; } when else { System.debug(rule); } }";
    expect(run(`${FIRST} ${when} ${SECOND}`)).toEqual(CROSSED);
    const leaves = `try { ${FIRST} if (${LEAVES}) { continue; } } finally { System.debug(rule); } ${SECOND}`;
    expect(run(leaves)).toEqual(CROSSED);
    // What a loop, a `try` without a clause or a clause throws is taken by the clause of a `try` around them.
    const handsOn = [
      `for (String name : new String[]{ 'x' }) { ${thrown} }`,
      `try { ${thrown} } finally { System.debug(rule); }`,
      'try { System.debug(rule); } catch (Exception e) { throw e; }',
    ];
    for (const one of handsOn) expect(run(`try { ${FIRST} ${one} ${SECOND} } ${taken}`)).toEqual(CROSSED);
    // A `try` without a clause takes nothing: what is thrown in its block ends the member.
    expect(run(`try { ${thrown} ${FIRST} } finally { ${SECOND} }`)).toEqual(EACH_OF_BOTH);
  });

  it('reads the block after `finally` in the line that its statement starts in: it runs however the block ends', () => {
    expect(run(`try { ${FIRST} } finally { ${SECOND} }`)).toEqual(EACH_OF_BOTH);
    expect(run(`${FIRST} try { if (${LEAVES}) { continue; } } finally { ${SECOND} }`)).toEqual(EACH_OF_BOTH);
    // A round that leaves the block before the first statement gives the second name alone.
    expect(run(`try { if (${LEAVES}) { continue; } ${FIRST} } finally { ${SECOND} }`)).toEqual(CROSSED);
  });

  it('reads the block of `System.runAs` in the line around it, and a `when` and the step of a loop as lines of their own', () => {
    expect(run(`${FIRST} System.runAs(new User()) { ${SECOND} }`)).toEqual(EACH_OF_BOTH);
    const when = `switch on UserInfo.getName() { when 'x' { ${SECOND} } when else { System.debug(rule); } }`;
    expect(run(`${FIRST} ${when}`)).toEqual(CROSSED);
    // What a loop does after each round, it does not do where no round runs.
    expect(run(`${FIRST} for (Integer some = 0; some < 2; made.rim = rule.Aim__c) { some++; }`)).toEqual(CROSSED);
  });

  it('reads an arm of a condition as a line of its own: the code can leave it out', () => {
    const pick = 'public Boolean pick(String name) { rim = name; return true; }';
    const arms = [
      `Boolean wide = ${LEAVES} && made.pick(rule.Aim__c);`,
      `Boolean wide = ${LEAVES} || made.pick(rule.Aim__c);`,
      `Boolean wide = ${LEAVES} ? made.pick(rule.Aim__c) : false;`,
    ];
    for (const choice of arms) {
      const one = `public static Hue one() { Hue made = new Hue(); ${EACH_RULE} { ${FIRST} ${choice} } return made; }`;
      const classes = { Hue: hueOf([pick, one]), Tone: toneOf('static void warm() { new Sorter().one().run(); }') };
      expect(ofClasses(classes)).toEqual(CROSSED);
    }
  });

  it('reads what stands after `&&` and `||` under the condition of what stands before', () => {
    // The query runs for the records of the paint alone, as in an `if` of the same condition.
    const query = "Database.query('SELECT Id FROM ' + rule.Of__c).isEmpty()";
    const member = (condition: string): string => `public void run() { ${EACH_RULE} { Boolean wide = ${condition}; } }`;
    expect(namedBy([member(`rule.Coat__c == 'Paint' && ${query}`)])['run']).toEqual(['swatch']);
    expect(namedBy([member(`rule.Coat__c != 'Paint' || ${query}`)])['run']).toEqual(['swatch']);
    expect(namedBy([member(`rule.Coat__c == 'Paint' || ${query}`)])['run']).toEqual(['tile']);
    // A limit that the record names: what the left side says of a local variable does not narrow it on the right side.
    const ofLocal = "name == 'Swatch__c' && Database.query('SELECT Id FROM ' + name).isEmpty()";
    const local = `public void run() { String name = ${LEAVES} ? 'Swatch__c' : 'Tile__c'; Boolean wide = ${ofLocal}; }`;
    expect(namedBy([local])['run']).toEqual(['swatch', 'tile']);
  });

  it('reads the condition of a `do` in the line around the loop, though a round can leave before it', () => {
    // A limit that the record names: the round that returns gives the object the first name alone.
    const pick = 'public Boolean pick(String name) { rim = name; return true; }';
    const round = `${FIRST} do { if (${LEAVES}) { return made; } } while (made.pick(rule.Aim__c));`;
    const one = `public static Hue one() { Hue made = new Hue(); ${EACH_RULE} { ${round} } return made; }`;
    const classes = { Hue: hueOf([pick, one]), Tone: toneOf('static void warm() { new Sorter().one().run(); }') };
    expect(ofClasses(classes)).toEqual(EACH_OF_BOTH);
  });

  it('holds what a call of a round gives it with what the round gives beside the call, where the method gives it in any case', () => {
    const round = "made.pick(rule.Of__c); if (rule.Coat__c == 'Paint') { System.debug(rule); } made.rim = rule.Aim__c;";
    const given = (pick: string): string[] | undefined => {
      const one = `public static Hue one() { Hue made = new Hue(); ${EACH_RULE} { ${round} } return made; }`;
      const classes = { Hue: hueOf([pick, one]), Tone: toneOf('static void warm() { new Sorter().one().run(); }') };
      return ofClasses(classes);
    };
    expect(given('public void pick(String name) { chosen = name; }')).toEqual(EACH_OF_BOTH);
    // A method that can leave the variable as it is gives it in some rounds only.
    const some = 'public void pick(String name) { if (name != null) { chosen = name; } }';
    expect(given(some)).toEqual(CROSSED);
  });

  it('holds what a round gives an object that the round makes together, on whatever lines', () => {
    const round =
      'Hue made = new Hue(); if (rule.Of__c != null) { made.chosen = rule.Of__c; } if (rule.Aim__c != null) { made.rim = rule.Aim__c; } if (rule.Coat__c != null) { return made; }';
    const one = `public static Hue one() { ${EACH_RULE} { ${round} } return null; }`;
    const classes = { Hue: hueOf([one]), Tone: toneOf('static void warm() { new Sorter().one().run(); }') };
    expect(ofClasses(classes)).toEqual(EACH_OF_BOTH);
  });

  it('ties nothing where the round gives two local variables, or two variables of the object whose code holds the loop', () => {
    // A limit that the record names: only what a line gives an object that the member makes is tied by its record.
    const both = "if (rule.Coat__c == 'Paint' || rule.Coat__c == 'Floor') { chosen = rule.Of__c; rim = rule.Aim__c; }";
    const query = "Database.query('SELECT Id FROM ' + chosen + ' WHERE ' + rim + ' != null');";
    const local = `public void run() { String chosen; String rim; ${EACH_RULE} { ${both} } ${query} }`;
    expect(namedBy([local], {}, SAME)['run']).toEqual(CROSSED);
    const tone = { Tone: toneOf('static void warm() { new Sorter().run(); }') };
    const inConstructor = ['String chosen; String rim;', `public Sorter() { ${EACH_RULE} { ${both} } }`, RUNS];
    expect(namedBy(inConstructor, tone, SAME)['warm']).toEqual(CROSSED);
    const inMethod = [
      'String chosen; String rim;',
      `void fill() { ${EACH_RULE} { ${both} } }`,
      `public void run() { fill(); ${query} }`,
    ];
    expect(namedBy(inMethod, tone, SAME)['warm']).toEqual(CROSSED);
  });
});

describe('an object and a field that one place gives an object of a class, where another place gives another', () => {
  const SORTER = [
    'String chosen; String rim;',
    'public Sorter one(String name, String spare) { chosen = name; rim = spare; return this; }',
    RUNS,
  ];
  const TILE_BRIM = ['tile', 'tile.brim'];
  const use = (method: string, name: string, field: string): string =>
    `static void ${method}() { new Sorter().one('${name}', '${field}').run(); }`;

  it('are read of the place that gives both: a field that its object lacks is named as such', () => {
    const two = toneOf(use('warm', 'Swatch__c', 'Brim__c'), use('edge', 'Tile__c', 'Brim__c'));
    expect(namedBy(SORTER, { Tone: two })).toEqual({ warm: ['none.brim', 'swatch'], edge: TILE_BRIM });
    const three = toneOf(use('mild', 'Swatch__c', 'Red__c'), ...two.slice(1, -1));
    expect(namedBy(SORTER, { Tone: three })).toEqual({ mild: SWATCH, warm: ['none.brim', 'swatch'], edge: TILE_BRIM });
  });

  it('are sorted by what the snapshot knows, where the place gives one of two fields, which a condition chooses', () => {
    // Which of the two the object gets hangs on its name, which is not followed: each is read where an object has it.
    const sorter = [
      'String chosen; Boolean wide; String rim;',
      "public Sorter(String name) { chosen = name; wide = name.startsWith('S'); rim = wide ? 'Red__c' : 'Brim__c'; }",
      RUNS,
    ];
    const tone = toneOf(
      "static void warm() { new Sorter('Swatch__c').run(); }",
      "static void edge() { new Sorter('Tile__c').run(); }",
    );
    expect(namedBy(sorter, { Tone: tone })).toEqual({ warm: SWATCH, edge: TILE_BRIM });
  });

  it('are sorted so where a list of the class holds the field for every object, as code gives it that is handed one', () => {
    const reel = [
      'public class Reel {',
      'String chosen; List<String> fields = new List<String>();',
      'public Reel of(String name) { chosen = name; return this; }',
      'public Reel add(String name) { fields.add(name); return this; }',
      "public void run() { Database.query('SELECT Id, ' + String.join(fields, ',') + ' FROM ' + chosen); }",
      '}',
    ];
    const fill = "void fill(Reel some) { some.add('Red__c'); }";
    const edge = "static void edge() { new Reel().of('Tile__c').add('Brim__c').run(); }";
    const go = (given: string): string =>
      `void go() { Reel reel = new Reel().of('Swatch__c')${given}; fill(reel); reel.run(); }`;
    expect(namedBy([fill, go(''), edge], { Reel: reel })).toEqual({ go: SWATCH, edge: TILE_BRIM });
    expect(namedBy([fill, go(".add('Blue__c')"), edge], { Reel: reel })).toEqual({ go: BOTH, edge: TILE_BRIM });
    // A field that the place itself gives the object is read of it, whatever else the list holds.
    expect(namedBy([fill, go(".add('Crest__c')"), edge], { Reel: reel })).toEqual({
      go: ['none.crest', ...SWATCH],
      edge: TILE_BRIM,
    });
  });

  it('are read, each field once, where a place gives its object the fields that shared code gives every object too', () => {
    // A field that a place gives and the shared code gives as well is one text for the loop that reads the list: nine
    // of them, with a field of each object, stay within what is followed.
    const reel = [
      'public class Reel {',
      'String chosen; List<String> fields = new List<String>();',
      'public Reel of(String name) { chosen = name; return this; }',
      'public Reel add(String name) { fields.add(name); return this; }',
      'public void run() {',
      'List<String> spare = new List<String>();',
      'for (String name : fields) { spare.add(name); }',
      "Database.query('SELECT ' + String.join(spare, ', ') + ' FROM ' + chosen);",
      '}',
      '}',
    ];
    const nine = ['Id', 'Name', 'CreatedDate', 'CreatedById', 'LastModifiedDate', 'LastModifiedById'].concat(
      'SystemModstamp',
      'IsDeleted',
      'OwnerId',
    );
    const adds = nine.map((name) => `.add('${name}')`).join('');
    const fill = `void fill(Reel some) { some${adds}; }`;
    const go = `void go() { Reel reel = new Reel().of('Swatch__c').add('Red__c')${adds}; fill(reel); reel.run(); }`;
    const edge = "void edge() { Reel reel = new Reel().of('Tile__c').add('Brim__c'); fill(reel); reel.run(); }";
    // `''` is the fields that every object has, which the helper does not name. Nothing is `possible`: no text was cut.
    expect(namedBy([fill, go, edge], { Reel: reel })).toEqual({
      go: ['', 'swatch', 'swatch.red'],
      edge: ['', 'tile', 'tile.brim'],
    });
  });
});

describe('the field of the share object of a custom object, beside the field of another share object', () => {
  it('is read of the share object alone, which can have it, where a class names both by the name of an object', () => {
    const source = new ApexSource();
    source.object('Swatch__c', '<label>Label</label>');
    const sorter = [
      'public class Sorter {',
      'String chosen; Boolean wide; String rim;',
      "public Sorter(String name) { chosen = name; wide = chosen.endsWith('__c'); rim = wide ? 'ParentId' : chosen + 'Id'; }",
      "void run() { SObject made = (SObject) Type.forName((wide ? chosen.removeEnd('c') : chosen) + 'Share').newInstance(); made.put(rim, null); }",
      "static void warm() { new Sorter('Swatch__c').run(); }",
      "static void edge() { new Sorter('User').run(); }",
      '}',
      '',
    ];
    source.apexClass('Sorter', sorter.join('\n'));
    const { components, issues } = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
    const named = components
      .flatMap(({ references }) => references)
      .filter(({ attrs }) => attrs?.['via'] === 'text')
      .map(({ to, toNameRaw }) => to ?? `none ${toNameRaw}`);
    // `ParentId` is of `Swatch__Share`, of which the snapshot holds no file, and not of `UserShare`.
    expect([...new Set(named.filter((one) => /parentid/i.test(one)))]).toEqual(['none ParentId']);
    expect(named).toContain('CustomField:usershare.userid');
    expect(issues.filter(({ details }) => JSON.stringify(details ?? {}).includes('ParentId'))).toEqual([]);
  });
});

describe('what the members of a snapshot give the objects of a class, each its own', () => {
  it('is handed on again where a later member gives a text that the class holds already', () => {
    const sorter = [
      'public String chosen;',
      "static void run() { Sorter some = Hue.tally(); Database.query('SELECT Id FROM ' + some.chosen); }",
      "static void warm() { Sorter made = new Sorter(); made.chosen = 'Swatch__c'; }",
    ];
    const hue = [
      'public class Hue {',
      "public static Sorter tally() { Sorter theirs = Tone.one(); Sorter some = new Sorter(); for (String name : new String[]{ 'x' }) { some.chosen = theirs.chosen; } return some; }",
      '}',
    ];
    const tone = toneOf(
      "public static Sorter one() { Sorter made = new Sorter(); for (String name : new String[]{ 'x' }) { made.chosen = 'Swatch__c'; } return made; }",
    );
    expect(namedBy(sorter, { Hue: hue, Tone: tone })['run']).toEqual(['swatch']);
  });

  it('is what one arm of a condition gives it or what it held before, where a call in the arm gives it something', () => {
    const start = "Hue hue = new Hue(); hue.chosen = 'Swatch__c'; hue.rim = 'Red__c';";
    const hue = hueOf(["public Hue tally() { chosen = 'Tile__c'; return this; }"]);
    const EITHER = ['none.red', 'swatch', 'swatch.red', 'tile'];
    const arms = [
      'Hue some = wide ? hue.tally() : hue;',
      'Boolean narrowed = wide && hue.tally() != null;',
      // In the condition of an `if` as well, and behind `||` and `??`.
      'if (wide || hue.tally() != null) { System.debug(wide); }',
      'if (!(wide && hue.tally() != null)) { System.debug(wide); }',
      'Hue some = other ?? hue.tally();',
    ];
    for (const choice of arms) {
      const member = `public void run(Boolean wide, Hue other) { ${start} ${choice} ${QUERY_OF_HUE} }`;
      expect(namedBy([member], { Hue: hue })['run']).toEqual(EITHER);
    }
    // An arm that gives the variable itself is such a way too.
    const gives = `public void run(Boolean wide) { ${start} String name = wide ? (hue.chosen = 'Tile__c') : null; ${QUERY_OF_HUE} }`;
    expect(namedBy([gives], { Hue: hue })['run']).toEqual(EITHER);
  });

  it('is both of what one arm gives it or both of what it held, where the condition is on a parameter', () => {
    const start = "Hue hue = new Hue(); hue.chosen = 'Swatch__c'; hue.rim = 'Red__c';";
    const hue = hueOf([
      "public Hue tally() { chosen = 'Tile__c'; return this; }",
      "public Hue brim() { rim = 'Brim__c'; return this; }",
    ]);
    const arms = [
      'Hue some = wide ? hue.tally().brim() : hue;',
      'Boolean narrowed = wide && hue.tally().brim() != null;',
      'if (wide || hue.tally().brim() != null) { System.debug(wide); }',
    ];
    for (const choice of arms) {
      const member = `public void run(Boolean wide) { ${start} ${choice} ${QUERY_OF_HUE} }`;
      expect(namedBy([member], { Hue: hue })['run']).toEqual(EACH_OF_BOTH);
    }
  });

  it('is what the arm that runs gives it, where a call says which one runs', () => {
    const given = (condition: string, wide: string): string[] | undefined => {
      const make = `static String make(Boolean wide) { String text = 'Swatch__c'; ${condition} return text; }`;
      const member = `public void run() { Database.query('SELECT Id FROM ' + make(${wide})); }`;
      return namedBy([make, member])['run'];
    };
    const arms = {
      "Boolean other = wide && (text = 'Tile__c') != null;": ['tile', 'swatch'],
      "Boolean other = wide || (text = 'Tile__c') != null;": ['swatch', 'tile'],
      "String other = wide ? (text = 'Tile__c') : null;": ['tile', 'swatch'],
      "String other = wide ? null : (text = 'Tile__c');": ['swatch', 'tile'],
    };
    for (const [condition, [whereTrue, whereFalse]] of Object.entries(arms)) {
      expect(given(condition, 'true')).toEqual([whereTrue]);
      expect(given(condition, 'false')).toEqual([whereFalse]);
    }
  });

  it('is a text with a part that is not known where the member adds to what a variable of the object holds', () => {
    const member = `public void run() { Hue hue = new Hue(); hue.chosen = 'Swatch__c'; hue.rim = 'Red__c'; hue.rim += ' != null AND Blue__c'; ${QUERY_OF_HUE} }`;
    const tone = toneOf("static void edge() { Hue made = new Hue(); made.chosen = 'Tile__c'; made.rim = 'Brim__c'; }");
    // What is added is not followed: the query reads a field that is not known, and nothing of another object.
    expect(namedBy([member], { Hue: hueOf([]), Tone: tone })['run']).toEqual(['swatch', 'swatch.?', 'swatch.red']);
  });
});

describe('a text that more places give the objects of a class than a text says of', () => {
  it('is read with the field that each place gives beside it', () => {
    const sorter = ['public String chosen; public String rim;', RUNS];
    const place = (method: string, name: string, field: string): string =>
      `static void ${method}() { Sorter made = new Sorter(); made.chosen = '${name}'; made.rim = '${field}'; made.run(); }`;
    const places = Array.from({ length: 260 }, (_, index) => place(`anyOf${String(index)}`, 'Swatch__c', 'Red__c'));
    const named = namedBy(sorter, { Tone: toneOf(...places, place('edge', 'Tile__c', 'Brim__c')) });
    // Each place says what it reads. The class adds nothing, though it no longer knows every place that gives a text.
    expect(Object.keys(named)).toHaveLength(261);
    expect(named).toMatchObject({ edge: ['tile', 'tile.brim'], anyof0: SWATCH, anyof259: SWATCH });
    expect(named['run']).toBeUndefined();
  });
});

describe('a variable of a class that more places give a text than a list of a class takes', () => {
  it('is read with the first of them where the object is not known, and a warning says that the others are not followed', () => {
    const places = Array.from(
      { length: 4100 },
      (_, index) =>
        `static Sorter anyOf${String(index)}() { Sorter made = new Sorter(); made.chosen = 'Spot_${String(index)}__c'; return made; }`,
    );
    const sorter = ['public String chosen;', "public void run() { Database.query('SELECT Id FROM ' + chosen); }"];
    const some = 'static void some(Sorter made) { made.run(); }';
    const named = namedBy(sorter, { Tone: toneOf(...places, some) })['run'] ?? [];
    expect(named).toContain('none.spot_0');
    expect(named).toContain('! ?');
    expect(named).toHaveLength(16);
  });
});

describe('an object that a variable of a class holds, which a member gives what it holds', () => {
  const PICK =
    "public static Hue pick() { Hue made = new Hue(); made.chosen = 'Tile__c'; made.rim = 'Brim__c'; return made; }";
  const run = (between: string, ...more: string[]): string[] | undefined => {
    const member = `public void run() { hue = new Hue(); hue.chosen = 'Swatch__c'; hue.rim = 'Red__c'; ${between} ${QUERY_OF_HUE} }`;
    return namedBy(['Hue hue;', member, ...more], { Hue: hueOf([]), Tone: toneOf(PICK) })['run'];
  };

  it('is followed as the member gives it: what another member gives an object of its own is not of it', () => {
    expect(run('')).toEqual(['swatch', 'swatch.red']);
  });

  it('is any that the class holds once the code gives the variable of another object of the class a value', () => {
    expect(run('Sorter some = new Sorter(); some.hue = Tone.pick();')).toEqual(EACH_OF_BOTH);
  });

  it('is any that the class holds after a call of a method that can give the variable another object', () => {
    expect(run('swap();', 'void swap() { hue = Tone.pick(); }')).toEqual(EACH_OF_BOTH);
  });
});

describe('a name that a loop makes with its counter, in a text that starts in one of several ways', () => {
  const numbers = (count: number): string[] => Array.from({ length: count }, (_, index) => String(index + 1));
  /** What a query names whose condition starts in one of `ways` ways and gets a part in each of `rounds` rounds. */
  const named = (ways: number, rounds: number): string[] | undefined => {
    const fields = [...numbers(ways).map((one) => `Hem_${one}__c`), ...numbers(rounds).map((one) => `Tile_${one}__c`)];
    const starts = numbers(ways)
      .slice(1)
      .map((one) => `if (UserInfo.getName() == '${one}') { rim = 'Hem_${one}__c = 1'; }`);
    const run = [
      "static void run() { String rim = 'Hem_1__c = 1';",
      ...starts,
      `for (Integer i = 1; i <= ${String(rounds)}; i++) { rim += ' AND Tile_' + i + '__c = 1'; }`,
      "Database.query('SELECT Id FROM Swatch__c WHERE ' + rim); }",
    ].join(' ');
    return namedByText(reader, [run], undefined, {}, {}, { Swatch__c: fields })['run'];
  };
  const all = (ways: number, rounds: number): string[] =>
    [
      'swatch',
      ...numbers(ways).map((one) => `swatch.hem_${one}`),
      ...numbers(rounds).map((one) => `swatch.tile_${one}`),
    ].sort();

  it('is read with each way to start while the ways and the numbers make no more texts than are followed', () => {
    expect(named(2, 3)).toEqual(all(2, 3));
    expect(named(2, 8)).toEqual(all(2, 8));
  });

  it('says that a field is not known where they make more: no name is lost in silence', () => {
    expect(named(4, 5)).toContain('swatch.?');
    expect(named(9, 2)).toContain('swatch.?');
  });
});
