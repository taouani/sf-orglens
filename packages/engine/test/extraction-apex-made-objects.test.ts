/**
 * What the variables of an object hold for the member that makes the object, or that a call hands it (decision record
 * 0261): what that member gives them, and not what every object of the class is given.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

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

const EACH = ['swatch', 'swatch.red', 'tile', 'tile.blue'];

describe('the object of a query that a class takes from an object another class gives it', () => {
  const run = (one: string, keeps?: string): string[] | undefined =>
    namedBy(sorter(one, keeps), { Hue: HUE, Tone: TONE }, ALIKE)['run'];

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
  const named = (sorter: readonly string[], hue: readonly string[], method = 'run'): string[] | undefined =>
    namedByText(reader, sorter, undefined, COLD, { Hue: hueOf(hue), Tone: tone(method) }, ALIKE)[method];

  it.each(Object.entries(PAIRS_OF))('goes together as the record holds them, through %s', (way, hue) => {
    const made = way === 'a constructor' ? 'new Hue(name)' : 'Hue.get(name)';
    expect(named(members(made), hue)).toEqual(EACH);
    // A search is sorted as a query is.
    expect(named(members(made), hue, 'seek')).toEqual(EACH);
  });

  it('is sorted by the fields that the snapshot knows, where the other class keeps its objects in a map', () => {
    // Nothing ties an object that the map gives back to the name it was put under: each pair is kept whose field the
    // object has.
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
    const SORTED = ['swatch', 'swatch.red', 'tile', 'tile.brim'];
    for (const method of ['run', 'seek']) {
      const classes = { Hue: hueOf(kept), Tone: edge(method) };
      expect(namedByText(reader, members('Hue.get(name)'), undefined, {}, classes)[method]).toEqual(SORTED);
    }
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
    expect(namedByText(reader, given, undefined, COLD, { Hue: hueOf([get]), Tone: calls }, ALIKE)['run']).toEqual(EACH);
    const adds = members('Hue.get(name)', [
      "public Sorter andAlso(String name) { rim += ' != null AND ' + name; return this; }",
    ]);
    const later = [
      'public class Tone {',
      "static void warm() { new Sorter().one('Warm').andAlso('Blue__c').run(); }",
      "static void cold() { new Sorter().one('Cold').run(); }",
      '}',
    ];
    expect(namedByText(reader, adds, undefined, COLD, { Hue: hueOf([get]), Tone: later }, ALIKE)['run']).toEqual([
      'swatch',
      'swatch.blue',
      'swatch.red',
      'tile',
      'tile.blue',
    ]);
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
  const named = (chain: string, first = '', ending = ''): string[] | undefined => {
    const tone = [
      'public class Tone {',
      `static void mild(${first}) { new Sorter().one('Mild')${chain}.tally(); }`,
      "static void bare() { new Sorter().one('Bare').tally(); }",
      '}',
    ];
    return namedByText(reader, sorter(ending), undefined, RECORDS, { Hue: KEPT, Tone: tone })['tally'];
  };
  const OF_ITS_USE = ['swatch', 'swatch.blue', 'swatch.red', 'tile'];

  it('is not of the object of another use: that calls give both is no tie where several give the object', () => {
    // The call that names the condition names the record as well, but which object the map gives back is not known.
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
    expect(namedByText(reader, given, undefined, RECORDS, { Hue: KEPT, Tone: tone })['tally']).toEqual([
      'swatch',
      'swatch.blue',
      'tile',
      'tile.crest',
    ]);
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
      expect(namedByText(reader, sorter, undefined, COLD, classes, SAME)['run']).toEqual(HELD);
    }
  });

  it('does so for more records than pairs are put together each with each, and more places than a list holds items for', () => {
    const numbers = Array.from({ length: 40 }, (_, index) => String(index + 1));
    const objects = Object.fromEntries(numbers.map((one) => [`Spot_${one}__c`, [`Hem_${one}__c`]]));
    const records = Object.fromEntries(
      numbers.map((one) => [`Mild_${one}`, { Of__c: `Spot_${one}__c`, Aim__c: `Hem_${one}__c` }]),
    );
    const classes = { Hue: hue(WAYS['a query']), Tone: places(64) };
    const named = namedByText(reader, sorter, undefined, records, classes, { ...SAME, ...objects })['run'];
    // The two records that every test has, and the 40: no field beside an object of another record, and no warning.
    expect(named).toEqual(
      [
        'swatch',
        'swatch.red',
        'tile',
        'tile.brim',
        ...numbers.flatMap((one) => [`spot_${one}`, `spot_${one}.hem_${one}`]),
      ].sort(),
    );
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
