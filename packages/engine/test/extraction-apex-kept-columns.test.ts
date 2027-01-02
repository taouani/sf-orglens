/**
 * The columns of a query that the records of a custom metadata type hold, and that helpers put together (decision record
 * 0264): a field whose name the calls give, records asked for with a list of one text, a map of the records by their
 * column, and the text that a helper makes of its keys.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { namedByText } from './helpers/named-by-text.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

type Records = Readonly<Record<string, Readonly<Record<string, string | null>>>>;

const OBJECTS = { Swatch__c: ['Red__c', 'Blue__c', 'Hue__c'], Tile__c: ['Brim__c', 'Crest__c'] };

/**
 * What the methods of `Sorter` name of the two objects, and not what they name of the settings. A method that leaves a
 * warning is among them, with `! ?`.
 */
const named = (members: readonly string[], records: Records = {}): Record<string, string[]> => {
  const all = Object.entries(namedByText(reader, members, undefined, records, {}, OBJECTS));
  const ofThem = all.map(([method, what]) => [method, what.filter((one) => one !== '')] as const);
  return Object.fromEntries(ofThem.filter(([, what]) => what.length > 0));
};

/** The settings of an object, by the column that the field `asked` of each holds. */
const rims = (where = '= :name', asked = 'rule.get(asked)'): string =>
  [
    'static Map<String, Tint_Rule__mdt> rims(String name, String asked) {',
    'Map<String, Tint_Rule__mdt> tones = new Map<String, Tint_Rule__mdt>();',
    `for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt WHERE Of__c ${where}]) {`,
    `String rim = String.valueOf(${asked}); if (!tones.containsKey(rim)) { tones.put(rim, rule); } }`,
    'return tones; }',
  ].join(' ');

/** A query of the columns that a helper makes of the keys of the map it is handed. */
const fills = (body = 'brims.add(rim);', columns = "String.join(brims, ', ')"): readonly string[] => [
  `static String columnsIn(Map<String, Tint_Rule__mdt> tones) { List<String> brims = new List<String>(); ` +
    `for (String rim : tones.keySet()) { Tint_Rule__mdt rule = tones.get(rim); ${body} } return ${columns}; }`,
  'static void begin(String name, String asked) { ' +
    "Database.query('SELECT ' + columnsIn(rims(name, asked)) + ' FROM ' + name); }",
];

/** The same where the helper makes the whole query, with the end that the call gives, or the columns alone. */
const withTail = (body: string): readonly string[] => [
  (fills(body, "rimless ? String.join(brims, ', ') : 'SELECT ' + String.join(brims, ', ') + tail")[0] ?? '').replace(
    'tones) {',
    'tones, String tail, Boolean rimless) {',
  ),
  [
    'static void begin(String name, String asked, String tail) {',
    "Map<String, Tint_Rule__mdt> tones = rims(name, asked); if (tail == null) { tail = ' FROM ' + name; }",
    'Database.query(columnsIn(tones, tail, false)); }',
  ].join(' '),
];
const tailed = (name: string): string => `begin('${name}', 'Aim__c', ' FROM ${name}');`;

/** What a setting says of the text that the code adds for its column: an alias, a label with a text of its own, or none. */
const glossOf = (place: number): { readonly Gloss__c: string; readonly Coat__c: string } => ({
  Gloss__c: ['a', 'b', 'd', 'd', 'd'][place % 5] ?? 'd',
  Coat__c: `coat${String(place)}`,
});

const SWATCH = "static void go() { begin('Swatch__c', 'Aim__c'); }";
const TILE = "static void other() { begin('Tile__c', 'Aim__c'); }";
const BOTH = { go: ['swatch', 'swatch.red'], other: ['tile', 'tile.brim'] };

describe('a field of a record of a custom metadata type whose name the calls give', () => {
  it('holds what the field that each call names holds', () => {
    const uses = [SWATCH, "static void other() { begin('Swatch__c', 'Gloss__c'); }"];
    expect(named([rims(), ...fills(), ...uses])).toEqual({
      go: ['swatch', 'swatch.red'],
      other: ['swatch', 'swatch.blue'],
    });
  });

  it('holds nothing known for a call that names a field that the records lack', () => {
    const uses = [SWATCH, "static void other(String asked) { begin('Swatch__c', asked); }"];
    const all = named([rims(), ...fills(), ...uses]);
    expect(all).toMatchObject({ go: ['swatch', 'swatch.red'] });
    expect(all['other']).toContain('swatch.?');
  });
});

describe('the records that a query asks for with a list of one text', () => {
  it.each([
    ['in the query', [rims('IN :new List<String>{ name }')]],
    [
      'that one method hands another',
      [
        rims().replace(/\[SELECT.*:name\]/, 'swatches(name)'),
        'static List<Tint_Rule__mdt> swatches(String name) { return swatches(new List<String>{ name }); }',
        'static List<Tint_Rule__mdt> swatches(List<String> names) { ' +
          'return [SELECT Of__c, Aim__c, Coat__c FROM Tint_Rule__mdt WHERE Of__c IN :names]; }',
      ],
    ],
  ])('are those of the text, %s', (_, helpers) => {
    expect(named([...helpers, ...fills(), SWATCH, TILE])).toEqual(BOTH);
  });
});

describe('the records that a query asks for with none of a list of one text', () => {
  it('are those of any other text', () => {
    const begin = (names: string): string =>
      'static void begin(String name) { for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt ' +
      `WHERE Of__c NOT IN :new List<String>{ ${names} }]) ` +
      "{ Database.query('SELECT ' + rule.Aim__c + ' FROM ' + rule.Of__c); } }";
    const others = (uses: readonly string[], names = 'name'): Record<string, string[]> =>
      named([begin(names), ...uses]);
    const [go, other] = ["static void go() { begin('Swatch__c'); }", "static void other() { begin('Tile__c'); }"];
    expect(others([go])).toEqual({ begin: BOTH.other });
    // Together the two calls ask for the records of both.
    expect(others([go, other])).toEqual({ begin: [...BOTH.go, ...BOTH.other] });
    // A list of two texts leaves the records of both out.
    expect(others([go], "'Tile__c', 'Stray__c'")).toEqual({ begin: BOTH.go });
  });
});

describe('a query whose select list holds nothing', () => {
  const none = (use: string): string =>
    `static void other() { ${use.replaceAll('ONLY', "' FROM Tile__c WHERE Crest__c = null'")} }`;
  const more = (columns: string): readonly string[] => [
    rims(),
    fills()[0] ?? '',
    "static void begin(String name, String tail) { Database.query('SELECT ' + " + columns + " + ' ' + tail); }",
  ];
  const columns = "columnsIn(rims(name, 'Aim__c'))";

  it.each([
    ['in a helper that the call gives the rest of the query', more(columns), "begin('Stray__c', ONLY);"],
    ['in place', more(columns), "Database.query('SELECT ' + columnsIn(rims('Stray__c', 'Aim__c')) + ONLY);"],
  ])('names the rest of it, and a field that is not known, %s', (_, helpers, use) => {
    const go = "static void go() { begin('Swatch__c', ' FROM Swatch__c'); }";
    expect(named([...helpers, go, none(use)])).toEqual({
      go: ['swatch', 'swatch.red'],
      other: ['tile', 'tile.?', 'tile.crest'],
    });
  });

  it('adds nothing beside a text that is read, and is none where a text in the query looks like one', () => {
    const chosen =
      "static void go(Boolean wide) { List<String> brims = new List<String>(); if (wide) { brims.add('Red__c'); } " +
      "Database.query('SELECT ' + String.join(brims, ', ') + ' FROM Swatch__c'); }";
    expect(named([chosen])).toEqual({ go: ['swatch', 'swatch.red'] });
    const quoted =
      "static void go() { Database.query('SELECT Id FROM Swatch__c WHERE Red__c = \\'select from\\' AND'); }";
    expect(named([quoted])).toEqual({ go: ['! ?', 'swatch.?'] });
  });
});

describe('the columns that a helper makes of the keys of a map it is handed', () => {
  const sorter = (body: string, columns?: string): readonly string[] => [rims(), ...fills(body, columns), SWATCH, TILE];

  it('name each key where the code writes it more than once into a text', () => {
    expect(named(sorter("brims.add('toLabel(' + rim + ') ' + rim + 'Spare');"))).toEqual(BOTH);
  });

  it('are as many as the map holds, also where the code adds more for each, or for some', () => {
    const more = "brims.add(rim); if (rule.Coat__c != null) { brims.add('toLabel(' + rim + ') spare'); }";
    expect(named(sorter(more))).toEqual(BOTH);
  });

  it('are none where the map holds nothing, and then no separator is left of them', () => {
    const more = "brims.add(rim); brims.add('toLabel(' + rim + ') spare');";
    const columns = "(brims.isEmpty() ? '' : String.join(brims, ', ') + ', ') + 'Id'";
    const none = "static void other() { begin('Stray__c', 'Aim__c'); }";
    const all = named([rims(), ...fills(more, columns), SWATCH, none]);
    // No file holds the object, and nothing else of the query is lost.
    expect(all).toEqual({ go: ['swatch', 'swatch.red'], other: ['none.stray'] });
  });

  it('are read whole where the records choose what is added, and another call asks for the columns alone', () => {
    const more =
      "brims.add(rim); if (rule.Coat__c == 'a') { brims.add('convertCurrency(' + rim + ') ' + rim + 'Spare'); } " +
      "else if (rule.Gloss__c == 'b') { brims.add('toLabel(' + rim + ')' + rule.Coat__c + 'Spare'); }";
    const uses = [`static void go() { ${tailed('Swatch__c')} }`, `static void other() { ${tailed('Tile__c')} }`];
    const all = named([rims(), ...withTail(more), ...uses], {
      Mild: { Of__c: 'Swatch__c', Aim__c: 'Blue__c', Coat__c: 'd', Gloss__c: 'd' },
      Bare: { Of__c: 'Swatch__c', Aim__c: 'Hue__c', Coat__c: 'e', Gloss__c: 'b' },
    });
    expect(all).toEqual({ go: ['swatch', 'swatch.blue', 'swatch.hue', 'swatch.red'], other: BOTH.other });
  });

  it('name a path whose alias the code would make a path too', () => {
    const records = { Mild: { Of__c: 'Swatch__c', Aim__c: 'Owner.Name' } };
    const body = "brims.add(rim); brims.add('toLabel(' + rim + ') ' + rim + 'Spare');";
    expect(named(sorter(body), records)).toMatchObject({ go: ['swatch', 'swatch.red'] });
  });

  it('go with the object of each call, of more objects than a value has forms, each with another number of them', () => {
    const many = Array.from({ length: 18 }, (_, place) => ({
      spot: `Spot_${String(place)}`,
      hems: Array.from({ length: place + 1 }, (_hem, index) => `Hem_${String(place)}_${String(index)}`),
    }));
    // One column of each object has an alias, and the one after it a label with a text of its own.
    const glosses: Readonly<Record<number, string>> = { 1: 'a', 2: 'b' };
    const records = Object.fromEntries(
      many.flatMap(({ spot, hems }) =>
        hems.map((hem, index) => [
          `Mild_${hem}`,
          { Of__c: `${spot}__c`, Aim__c: `${hem}__c`, Gloss__c: glosses[index] ?? 'd', Coat__c: hem.toLowerCase() },
        ]),
      ),
    );
    const body =
      "brims.add(rim); if (rule.Gloss__c == 'a') { brims.add('convertCurrency(' + rim + ') ' + rim + 'Spare'); } " +
      "else if (rule.Gloss__c == 'b') { brims.add('toLabel(' + rim + ')' + rule.Coat__c + 'Spare'); }";
    const objects = Object.fromEntries(many.map(({ spot, hems }) => [`${spot}__c`, hems.map((hem) => `${hem}__c`)]));
    const uses = many.map(({ spot }, place) => `static void go${String(place)}() { ${tailed(`${spot}__c`)} }`);
    const all = namedByText(reader, [rims(), ...withTail(body), ...uses], undefined, records, {}, objects);
    many.forEach(({ spot, hems }, place) => {
      const of = spot.toLowerCase();
      const columns = hems.map((hem) => `${of}.${hem.toLowerCase()}`);
      const named = all[`go${String(place)}`]?.filter((one) => one !== '');
      expect(named?.sort(), spot).toEqual([of, ...columns].sort());
    });
  });
});

describe('what a helper makes of a key of a map and of the record under it', () => {
  /** The settings of `Swatch__c` whose two fields make a name only together, and the two names. */
  const warmAndCold = {
    Warm: { Of__c: 'Swatch__c', Aim__c: 'Hue', Coat__c: '__c' },
    Cold: { Of__c: 'Swatch__c', Aim__c: 'Red', Coat__c: '_Spare__c' },
  };
  const go = "static void go() { begin('Swatch__c', 'Aim__c'); }";

  it.each([
    ['of a helper that is handed the map', [rims(), ...fills('brims.add(rim + rule.Coat__c);'), go]],
    ['that asks for the record in place', [rims(), ...fills('brims.add(rim + tones.get(rim).Coat__c);'), go]],
    [
      'of the method that fills the map',
      [
        rims('= :name', 'rule.Aim__c').replace(
          'return tones; }',
          fills('brims.add(rim + rule.Coat__c);')[0]?.replace(/^.*?\{ /, '') ?? '',
        ),
        "static void go() { Database.query('SELECT ' + rims('Swatch__c', 'Aim__c') + ' FROM Swatch__c'); }",
      ].map((member) => member.replace('static Map<String, Tint_Rule__mdt> rims', 'static String rims')),
    ],
  ])('goes together, in the loop %s', (_, members) => {
    // No other pair is made: `Red__c` is a field of the object, and is not named. No file defines the other field.
    expect(named(members, warmAndCold)['go']).toEqual(['none.red_spare', 'swatch', 'swatch.hue']);
  });

  it('is known for the settings of each object, however many each bring a text of their own', () => {
    const many = Array.from({ length: 60 }, (_, place) => ({ of: place % 20, hem: `Hem_${String(place)}` }));
    const others = many.map(({ of, hem }) => [
      `Mild_${hem}`,
      { Of__c: `Spot_${String(of)}__c`, Aim__c: `${hem}__c`, Coat__c: `${hem} spare`, Gloss__c: 'd' },
    ]);
    const records: Records = {
      ...(Object.fromEntries(others) as Records),
      Mild: { Of__c: 'Swatch__c', Aim__c: 'Blue__c', Coat__c: 'd', Gloss__c: 'd' },
      Bare: { Of__c: 'Swatch__c', Aim__c: 'Hue__c', Coat__c: 'e', Gloss__c: 'd' },
    };
    const body = "brims.add(rim); brims.add('toLabel(' + rim + ')' + rule.Coat__c + 'Spare');";
    expect(named([rims(), ...fills(body), SWATCH, TILE], records)).toEqual({
      go: ['swatch', 'swatch.blue', 'swatch.hue', 'swatch.red'],
      other: BOTH.other,
    });
  });
});

describe('a condition on the record that a map holds under a key', () => {
  const records = {
    Mild: { Of__c: 'Swatch__c', Aim__c: 'Blue__c', Gloss__c: 'b' },
    Bare: { Of__c: 'Swatch__c', Aim__c: 'Hue__c', Gloss__c: 'd' },
    Cold: { Of__c: 'Tile__c', Aim__c: 'Crest__c', Gloss__c: 'd' },
  };
  const spare = (condition: string, otherwise = ''): string =>
    `brims.add(rim); if (${condition}) { brims.add('Spare_' + rim); }${otherwise}`;
  const inPlace = (body: string): readonly string[] => [
    rims('= :name', 'rule.Aim__c')
      .replace('Map<String, Tint_Rule__mdt> rims', 'String rims')
      .replace('return tones; }', fills(body)[0]?.replace(/^.*?\{ /, '') ?? ''),
    "static void go() { Database.query('SELECT ' + rims('Swatch__c', 'Aim__c') + ' FROM Swatch__c'); }",
    "static void other() { Database.query('SELECT ' + rims('Tile__c', 'Aim__c') + ' FROM Tile__c'); }",
  ];
  const handed = (body: string): readonly string[] => [rims(), ...fills(body), SWATCH, TILE];
  const only = ['none.spare_blue', 'swatch', 'swatch.blue', 'swatch.hue', 'swatch.red'];

  it.each([
    ['of a variable, in the method that fills the map', inPlace(spare("rule.Gloss__c == 'b'"))],
    ['of a variable, in a helper that is handed the map', handed(spare("rule.Gloss__c == 'b'"))],
    ['of the record that `get` gives', handed(spare("tones.get(rim).Gloss__c == 'b'"))],
  ])('leaves out the keys of the records that it does not hold for, %s', (_, members) => {
    // No record of `Tile__c` meets it, and what the code adds there is added for none.
    expect(named(members, records)).toEqual({ go: only, other: ['tile', 'tile.brim', 'tile.crest'] });
  });

  it('leaves out the keys of the others where it does not hold', () => {
    const body = spare("rule.Gloss__c == 'd'", " else { brims.add('Pale_' + rim); }");
    const all = named(handed(body), records);
    // The setting of the snapshot that holds no gloss is none of `d`.
    expect(all['go']?.filter((one) => one.startsWith('none.'))).toEqual([
      'none.pale_blue',
      'none.pale_red',
      'none.spare_hue',
    ]);
  });

  it('leaves a search whole where nothing is added behind the columns', () => {
    const members = [
      rims(),
      ...fills("brims.add(rim); if (rule.Gloss__c == 'b') { brims.add('toLabel(' + rim + ')' + rule.Coat__c); }"),
      "static void other(String tail) { String brims = columnsIn(rims('Tile__c', 'Aim__c')); " +
        "Search.query('FIND \\'' + tail + '\\' RETURNING Tile__c (' + brims + ' WHERE Crest__c != null)'); }",
    ];
    // A setting of the other object holds a column of this one, with a label.
    const more = { ...records, Mild: { Of__c: 'Swatch__c', Aim__c: 'Brim__c', Coat__c: 'spare', Gloss__c: 'b' } };
    expect(named(members, more)['other']).toEqual(['tile', 'tile.brim', 'tile.crest']);
  });

  it('keeps every column of a query of three such lists, whose settings hold the columns of each other', () => {
    const hems = Array.from({ length: 30 }, (_, place) => `Hem_${String(place)}__c`);
    // Each object holds some of them, with an alias or a label for a few, and the files mix those of all objects.
    const groups = ['Swatch__c', 'Edge_a', 'Edge_b', 'Bare_a', 'Bare_b', 'Stray_a', 'Stray_b', 'Stray_c', 'Stray_d'];
    const settings = groups.flatMap((of, group) =>
      hems.flatMap((hem, place) =>
        (place * 7 + group * 5) % 6 > 1
          ? []
          : [
              [
                `Mild_${String(1000 + (((group * 60 + place) * 17) % 113))}_${String(group)}`,
                { Of__c: of, Aim__c: hem, ...glossOf(group * 3 + place) },
              ] as const,
            ],
      ),
    );
    const begin =
      'static String begin(String name, User tone, Boolean wide) { ' +
      "String brims = columnsIn(rims(name, 'Aim__c')); String rim = ''; " +
      "if (String.isNotEmpty(tone.Department)) { rim = columnsIn(rims('Edge_' + tone.Department, 'Aim__c')); } " +
      "String tail = columnsIn(rims('Bare_' + tone.DefaultCurrencyIsoCode, 'Aim__c')); " +
      "brims += String.isNotEmpty(rim) ? ', ' + rim : ' '; brims += String.isNotEmpty(tail) ? ', ' + tail : ' '; " +
      "String text = 'SELECT ' + brims + ' FROM Swatch__c WHERE Red__c = null'; " +
      "if (wide) { text += ' AND Blue__c = null'; } if (tone.IsActive) { text += ' AND Hue__c = null'; } return text; }";
    const body =
      "brims.add(rim); if (rule.Gloss__c == 'a') { brims.add('convertCurrency(' + rim + ') ' + rim + 'Spare'); } " +
      "else if (rule.Gloss__c == 'b') { brims.add('toLabel(' + rim + ')' + rule.Coat__c + 'Spare'); }";
    const all = namedByText(
      reader,
      [
        rims(),
        fills(body)[0] ?? '',
        begin,
        "static void go(User tone) { Database.query(begin('Swatch__c', tone, false)); }",
      ],
      undefined,
      Object.fromEntries(settings),
      {},
      { ...OBJECTS, Swatch__c: [...OBJECTS.Swatch__c, ...hems] },
    );
    const asked = settings.filter(([, { Of__c: of }]) => !of.startsWith('Stray')).map(([, { Aim__c: hem }]) => hem);
    const columns = [...new Set([...asked, 'Red__c', 'Hue__c'])].map(
      (one) => `swatch.${one.toLowerCase().slice(0, -3)}`,
    );
    expect(all['go']).toEqual(['swatch', ...columns].sort());
  });
});

describe('the columns that a method adds to a list of each object it is handed', () => {
  it('are of the object of each use, also those that no file defines', () => {
    const reel = [
      'public class Reel {',
      'String object; List<String> rims = new List<String>();',
      'public Reel of(String name) { object = name; return this; }',
      'public Reel add(String name) { rims.add(name); return this; }',
      'public void run() { List<String> brims = new List<String>(); for (String rim : rims) { brims.add(rim); }',
      "Database.query('SELECT ' + String.join(brims, ', ') + ' FROM ' + object); }",
      '}',
    ];
    const more = ".add('Name').add('Hem_1__c').add('Hem_2__c')";
    const use = (method: string, object: string, own: string): string =>
      `void ${method}() { Reel reel = new Reel().of('${object}').add('${own}'); spread(reel); reel.run(); }`;
    const members = [
      `void spread(Reel some) { some${more}; }`,
      use('go', 'Swatch__c', 'Red__c'),
      use('other', 'Tile__c', 'Brim__c'),
    ];
    const all = namedByText(reader, members, undefined, {}, { Reel: reel }, OBJECTS);
    const ofThem = Object.entries(all).map(([method, what]) => [method, what.filter((one) => one !== '')] as const);
    expect(Object.fromEntries(ofThem.filter(([, what]) => what.length > 0))).toEqual({
      go: ['none.hem_1', 'none.hem_2', 'swatch', 'swatch.red'],
      other: ['none.hem_1', 'none.hem_2', 'tile', 'tile.brim'],
    });
  });
});

describe('a path as the name of one field', () => {
  it('names none, as no map of fields holds it', () => {
    const body = "Schema.SObjectType.Swatch__c.fields.getMap().get(name); new Swatch__c().get('Red__c');";
    const sorter = [`static void begin(String name) { ${body} }`, "static void go() { begin('Stray__r.Brim__c'); }"];
    expect(named(sorter)).toEqual({ begin: ['swatch.red'] });
    expect(named([...sorter, "static void other() { begin('Blue__c'); }"])).toEqual({
      begin: ['swatch.red'],
      other: ['swatch.blue'],
    });
  });
});
