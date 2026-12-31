/**
 * The keys of a map of texts to lists of texts, and the list that goes with each (decision record 0239).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { analyseSource } from '../src/extraction/analyse.ts';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { MOST_HELD } from '../src/extraction/apex-texts.ts';
import { namedByText } from './helpers/named-by-text.ts';
import { ApexSource } from './helpers/written-source.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const namedBy = (members: readonly string[]): Record<string, string[]> => namedByText(reader, members);

const MAP = 'Map<String, List<String>>';
/** A map of the names of two objects to the names of their fields, called `fields`. */
const FIELDS = `${MAP} fields = new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c', 'Blue__c' }, 'Tile__c' => new List<String>{ 'Brim__c' } };`;
/** A query of the fields that `map` holds of the object `name`. */
const query = (map = 'fields', name = 'name'): string =>
  `Database.query('SELECT ' + String.join(${map}.get(${name}), ', ') + ' FROM ' + ${name});`;
/** What a query of each object of `FIELDS` with its own fields names: no field that the other object lacks. */
const ALL = ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim'];

describe('a loop through the keys of a map', () => {
  it('gives the names of the keys, each with the list of that key', () => {
    expect(
      namedBy([
        FIELDS,
        `void ofvariable() { for (String name : fields.keySet()) { ${query()} } }`,
        `void ofthis() { for (String name : this.fields.keySet()) { ${query('this.fields')} } }`,
        `void ofmember() { ${FIELDS.replace('fields', 'own')} for (String name : own.keySet()) { ${query('own')} } }`,
        "void byeach() { for (String name : fields.keySet()) for (String one : fields.get(name)) Database.query('SELECT ' + one + ' FROM ' + name); }",
        'void byget(SObject record) { for (String name : fields.keySet()) { SObject one = Schema.getGlobalDescribe().get(name).newSObject(); } }',
      ]),
    ).toEqual({ ofvariable: ALL, ofthis: ALL, ofmember: ALL, byeach: ALL, byget: ['swatch', 'tile'] });
  });

  it('goes with its list whatever the round makes of the key before it asks for the list', () => {
    const loop = (body: string): string => `for (String name : fields.keySet()) { ${body} }`;
    const own = FIELDS.replace('fields', 'own');
    expect(
      namedBy([
        FIELDS,
        "String fieldsOf(String name) { return String.join(fields.get(name), ', '); }",
        `void alias() { ${loop(`String other = name; ${query('fields', 'other')}`)} }`,
        `void escaped() { ${loop("Database.query('SELECT ' + String.join(fields.get(name), ', ') + ' FROM ' + String.escapeSingleQuotes(name));")} }`,
        `void helped() { ${loop("Database.query('SELECT ' + fieldsOf(name) + ' FROM ' + name);")} }`,
        `void either(Boolean some) { ${loop("Database.query('SELECT ' + String.join(fields.get(some ? name : name), ', ') + ' FROM ' + name);")} }`,
        `void within() { ${loop(`${own} ${query('own')}`)} }`,
      ]),
    ).toEqual({ alias: ALL, escaped: ALL, helped: ALL, either: ALL, within: ALL });
  });

  it('gives them where the code uses the variable of the loop, wherever it puts them in the map', () => {
    const loop = `void go() { for (String name : own.keySet())\n${query('own')} }`;
    const own = `${MAP} own = new ${MAP}();`;
    const put = "own.put('Swatch__c', new List<String>{ 'Red__c' });";
    const column = String(query('own').lastIndexOf('name') + 1);
    const placeOf = (members: readonly string[]): string[] | undefined => namedByText(reader, members, 'place')['go'];
    expect(placeOf([own, `void load() { ${put} }`, loop])).toContain(`swatch at 5:${column}`);
    expect(placeOf([loop.replace('{', `{ ${own} ${put}`)])).toContain(`swatch at 3:${column}`);
  });

  it('gives them of a list or a set that the keys are copied into', () => {
    const go = (keys: string, name = 'name'): string => `for (String ${name} : ${keys}) { ${query('fields', name)} }`;
    expect(
      namedBy([
        FIELDS,
        'Set<String> others;',
        'List<String> ordered = new List<String>();',
        "Sorter() { others = new Set<String>(fields.keySet()); others.remove('Tile__c'); ordered.addAll(fields.keySet()); }",
        `void ofset() { ${go('others')} }`,
        `void oflist() { ${go('this.ordered')} }`,
        `void ofcopy() { List<String> names = new List<String>(fields.keySet()); ${go('names')} }`,
        `void ofown() { ${FIELDS.replace('fields', 'own')} Set<String> names = new Set<String>(own.keySet()); ${go('names')} }`,
        `void written() { ${go("new List<String>{ 'Tile__c', 'Swatch__c' }")} }`,
      ]),
      // A key that the code takes out again counts too, as any item does (decision record 0235).
    ).toEqual({ ofset: ALL, oflist: ALL, ofcopy: ALL, ofown: ALL, written: ALL });
  });

  it('gives them of the set that `keySet` gives, unless the map can be given another key after it', () => {
    const own = FIELDS.replace('fields', 'own');
    const loop = `for (String name : names) { ${query('own')} }`;
    const more = "own.put('Tile__c', new List<String>{ 'Crest__c' });";
    const { kept, after, handed, assigned, round, field, only, asked, copied, apart } = namedBy([
      'Set<String> names;',
      `void kept() { ${own} ${more} Set<String> names = own.keySet(); ${loop} }`,
      `void after() { ${own} Set<String> names = own.keySet(); ${more} ${loop} }`,
      `void handed() { ${own} Set<String> names = own.keySet(); more(own); ${loop} }`,
      `void assigned() { ${own} ${more} Set<String> names; names = own.keySet(); ${loop} }`,
      `void round() { ${own} Set<String> names = new Set<String>(own.keySet()); ${more} for (String name : own.keySet()) { ${query('own')} } }`,
      `void only() { ${own} for (String name : own.keySet()) { ${query('own')} } ${more} }`,
      `void asked() { ${own} if (own.keySet().size() > 1) ${more} for (String name : own.keySet()) { ${query('own')} } }`,
      `void apart(Boolean b) { ${own} if (b) { own.put('Pale__c', new List<String>{ 'Deep__c' }); } else { for (String name : own.keySet()) Schema.getGlobalDescribe().get(name); } }`,
      `void copied() { ${own} List<String> names = new List<String>(); ${more} names.addAll(own.keySet()); ${loop} }`,
      `void field() { ${own} ${more} this.names = own.keySet(); ${loop.replace('names', 'this.names')} }`,
      `void more(${MAP} into) { into.put('Tile__c', new List<String>{ 'Crest__c' }); }`,
    ]);
    const crest = ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.crest'];
    expect({ kept, round, only, asked, copied, apart }).toEqual({
      // The map holds no other key where the loop runs.
      apart: ['swatch', 'tile'],
      copied: crest,
      kept: crest,
      round: crest,
      only: ALL,
      asked: ['swatch', 'swatch.blue', 'swatch.red', 'tile', 'tile.brim', 'tile.crest'],
    });
    // The names of the fields are known, and the object is not.
    const some = ['! red, blue, crest'];
    expect({ after, handed, assigned, field }).toEqual({ after: some, handed: some, assigned: some, field: some });
  });

  it('gives each round the list or the text of its own key, where a call gives the keys', () => {
    const run = "void run() { use(new List<String>{ 'Tile__c', 'Swatch__c' }); }";
    const use = (map: string, what: string): string =>
      `void use(List<String> names) { ${map} for (String key : names) Database.query('SELECT ' + ${what} + ' FROM ' + key); }`;
    const lists = `${MAP} own = new ${MAP}{ 'Tile__c' => new List<String>{ 'Brim__c' } };`;
    // The round of the other key joins no list, and makes no query.
    expect(namedBy([use(lists, "String.join(own.get(key), ', ')"), run])).toEqual({
      run: ['tile', 'tile.brim'],
      use: ['! ?'],
    });
    const TEXTS = 'Map<String, String>';
    const texts = `${TEXTS} own = new ${TEXTS}{ 'Tile__c' => 'Brim__c', 'Swatch__c' => 'Red__c' };`;
    expect(namedBy([use(texts, 'own.get(key)'), run])).toEqual({
      run: ['swatch', 'swatch.red', 'tile', 'tile.brim'],
    });
  });

  it('gives those that any code of the class puts in the map', () => {
    expect(
      namedBy([
        `${MAP} fields = new ${MAP}();`,
        `${MAP} copied = new ${MAP}();`,
        "Sorter() { fields.put('Swatch__c', new List<String>()); add('Tile__c', 'Brim__c'); }",
        "void more() { fields.get('Swatch__c').add('Red__c'); }",
        'void add(String name, String field) { fields.put(name, new List<String>{ field }); }',
        'void copy() { for (String name : fields.keySet()) copied.put(name, new List<String>(fields.get(name))); }',
        `void go() { for (String name : fields.keySet()) { ${query()} } }`,
        `void ofcopied() { for (String name : copied.keySet()) { ${query('copied')} } }`,
      ]),
    ).toMatchObject({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('gives a copy of one list to two keys, and not to a third', () => {
    const lists =
      "'Swatch__c' => new List<String>(names), 'Tile__c' => new List<String>{ 'Brim__c' }, 'Swatch__c ' => new List<String>(names)";
    expect(
      namedBy([
        "List<String> names = new List<String>{ 'Red__c' };",
        `void go() { ${MAP} own = new ${MAP}{ ${lists} }; for (String name : own.keySet()) for (String one : own.get(name)) Database.query('SELECT ' + one + ' FROM ' + name); }`,
      ]),
    ).toEqual({ go: ['swatch', 'swatch.red', 'tile', 'tile.brim'] });
  });

  it('adds to the list of each key', () => {
    expect(
      namedBy([
        `void go() { ${FIELDS} for (String name : fields.keySet()) fields.get(name).add('Crest__c'); for (String name : fields.keySet()) { ${query()} } }`,
      ]),
    ).toEqual({ go: ['none.crest', ...ALL.slice(0, 4), 'tile.brim', 'tile.crest'] });
  });

  it('does not know them where one of them is not known, or is what a call gives', () => {
    const own = FIELDS.replace('fields', 'own');
    const loop = 'for (String name : own.keySet()) Schema.getGlobalDescribe().get(name);';
    expect(
      namedBy([
        `void lost() { ${own} own.put(UserInfo.getName(), new List<String>{ 'Red__c' }); ${loop} }`,
        `void use(String key) { ${MAP} own = new ${MAP}(); own.put(key, new List<String>{ 'Red__c' }); ${loop} }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ lost: ['! ?'], use: ['! ?'] });
  });

  it('does not know those of a map that a call gives, also where the method puts some in', () => {
    const { use = [], go } = namedBy([
      `void use(${MAP} some) { some.put('Swatch__c', new List<String>{ 'Red__c' }); for (String name : some.keySet()) { ${query('some')} } }`,
      `void go() { use(new ${MAP}{ 'Tile__c' => new List<String>{ 'Brim__c' } }); }`,
    ]);
    expect(use).toContain('! ?');
    expect(go).toBeUndefined();
  });

  it('says that others can be there where the code puts one in that is not known', () => {
    expect(
      namedBy([
        `${MAP} fields = new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c' } };`,
        "void put(SObject record) { fields.put(String.valueOf(record), new List<String>{ 'Blue__c' }); }",
        `void go() { for (String name : fields.keySet()) { ${query()} } }`,
      ])['go'],
    ).toEqual(['! ?', '! red', 'swatch', 'swatch.?', 'swatch.red']);
  });
});

describe('a key of which only some are known', () => {
  it('gives the lists of those, and says that others can be there', () => {
    const own = FIELDS.replace('fields', 'own');
    const many = Array.from(
      { length: MOST_HELD },
      (_, index) => `'Shade${String(index)}__c' => new List<String>{ 'Red__c' }`,
    );
    const {
      some,
      held,
      beyond = [],
    } = namedBy([
      FIELDS,
      `void held(Boolean b) { String name = b ? 'Swatch__c' : UserInfo.getName(); Database.query('SELECT ' + String.join(fields.get(name), ', ') + ' FROM Swatch__c'); }`,
      `void some(Boolean b) { ${own} String name = b ? 'Swatch__c' : UserInfo.getName(); Database.query('SELECT ' + String.join(own.get(name), ', ') + ' FROM Swatch__c'); }`,
      `void beyond() { ${MAP} own = new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c' }, ${many.join(', ')} }; for (String name : own.keySet()) { ${query('own')} } }`,
    ]);
    const each = ['swatch', 'swatch.?', 'swatch.blue', 'swatch.red'];
    expect({ some, held }).toEqual({ some: each, held: each });
    expect(beyond).toEqual(expect.arrayContaining(['! ?', 'swatch', 'swatch.red']));
  });

  it('does not know the lists of the map after one is added to that can be of any key', () => {
    const { of, other } = namedBy([
      `void of(Boolean b) { ${FIELDS} String name = b ? 'Swatch__c' : UserInfo.getName(); fields.get(name).add('Crest__c'); ${query('fields', "'Tile__c'")} }`,
      `void other(Boolean b) { ${FIELDS} String name = b ? 'Swatch__c' : 'Pale__c'; fields.get(name).add('Crest__c'); ${query('fields', "'Tile__c'")} }`,
    ]);
    expect({ of, other }).toEqual({ of: ['tile', 'tile.?'], other: ['tile', 'tile.brim'] });
  });
});

describe('a key that a call gives', () => {
  const USE = `void use(String name) { ${query()} }`;

  it('goes with the list of that key, and with no other', () => {
    expect(
      namedBy([
        FIELDS,
        'void go() { for (String name : fields.keySet()) use(name); }',
        "void bylist() { for (String name : new List<String>{ 'Swatch__c', 'Tile__c' }) use(name); }",
        USE,
      ]),
    ).toEqual({ go: ALL, bylist: ALL });
  });

  it('goes with it where the call gives the map too, or the list, or each item of the list', () => {
    const NAMES = "new List<String>{ 'Swatch__c', 'Tile__c' }";
    expect(
      namedBy([
        FIELDS,
        `void go() { ${FIELDS.replace('fields', 'own')} for (String name : ${NAMES}) use(name, own); }`,
        `void ofvariable() { for (String name : ${NAMES}) use(name, fields); }`,
        `void use(String name, ${MAP} map) { ${query('map')} }`,
        'void oflist() { for (String name : fields.keySet()) read(name, fields.get(name)); }',
        "void read(String name, List<String> some) { Database.query('SELECT ' + String.join(some, ', ') + ' FROM ' + name); }",
        'void ofeach() { for (String name : fields.keySet()) for (String one : fields.get(name)) see(name, one); }',
        "void see(String name, String one) { Database.query('SELECT ' + one + ' FROM ' + name); }",
      ]),
    ).toEqual({ go: ALL, ofvariable: ALL, oflist: ALL, ofeach: ALL });
  });

  it('goes with itself where the method uses it more than once', () => {
    expect(
      namedBy([
        "void go() { for (String one : new List<String>{ 'Red', 'Blue' }) use(one); }",
        "void use(String one) { Database.query('SELECT ' + one + 'And' + one + '__c FROM Swatch__c'); }",
        // So it is within the member that holds the loop, also of what the loop makes of the text.
        "void member() { for (String one : new List<String>{ 'Red', 'Blue' }) { String two = one; Database.query('SELECT ' + one + 'Or' + two.toLowerCase() + '__c FROM Swatch__c'); } }",
      ]),
    ).toEqual({
      go: ['none.blueandblue', 'none.redandred'],
      member: ['none.blueorblue', 'none.redorred', 'swatch'],
      use: ['swatch'],
    });
  });

  it('does so where the call gives one of two texts without a loop', () => {
    const either = "(new List<Integer>().isEmpty() ? 'Red' : 'Blue')";
    const { go, ends } = namedBy([
      `void go() { twice(${either}); }`,
      "void twice(String one) { Database.query('SELECT ' + one + 'And' + one + '__c FROM Swatch__c'); }",
      `void ends() { join(${either}, new List<String>{ 'Or', '__c' }); }`,
      "void join(String one, List<String> some) { Database.query('SELECT ' + one + String.join(some, one) + ' FROM Swatch__c'); }",
    ]);
    expect({ go, ends }).toEqual({
      go: ['none.blueandblue', 'none.redandred'],
      ends: ['none.blueorblue', 'none.redorred'],
    });
    expect(
      namedBy([
        FIELDS,
        `void go() { use(${either} == 'Red' ? 'Swatch__c' : 'Tile__c'); }`,
        `void use(String name) { ${query()} }`,
      ]),
    ).toEqual({ go: ALL });
  });

  it('is the key of its own list in each way of the method that asks which key it is', () => {
    const use = `void use(String name, ${MAP} some) { if (name == 'Swatch__c') { Database.query('SELECT ' + String.join(some.get(name), ', ') + ' FROM Swatch__c'); } else { Database.query('SELECT ' + String.join(some.get(name), ', ') + ' FROM Tile__c'); } }`;
    const go = "for (String name : new List<String>{ 'Swatch__c', 'Tile__c' })";
    const RESULT = ['swatch.blue', 'swatch.red', 'tile.brim'];
    expect(
      namedBy([
        FIELDS,
        use,
        `void go() { ${go} use(name, fields); }`,
        `void own() { ${FIELDS.replace('fields', 'own')} ${go} use(name, own); }`,
      ]),
    ).toEqual({ go: RESULT, own: RESULT, use: ['swatch', 'tile'] });
    // The same of a map of the class that the method takes itself.
    expect(namedBy([FIELDS, use.replaceAll('some.get', 'fields.get'), `void go() { ${go} use(name, null); }`])).toEqual(
      { go: RESULT, use: ['swatch', 'tile'] },
    );
  });

  it('goes with every text of another parameter that the method uses more than once', () => {
    const each = (name: string, ...items: string[]): string =>
      `for (String ${name} : new List<String>{ ${items.map((item) => `'${item}'`).join(', ')} })`;
    const { go, joined } = namedBy([
      `void go() { ${each('a', 'Red', 'Blue')} ${each('b', 'Deep', 'Pale')} use(a, b); }`,
      "void use(String a, String b) { Database.query('SELECT ' + a + b + '__c, Not' + a + b + '__c FROM Swatch__c'); }",
      `void joined() { ${each('a', 'Red', 'Blue')} join(a, new List<String>{ 'And', '__c' }); }`,
      "void join(String a, List<String> ends) { Database.query('SELECT ' + a + String.join(ends, a) + ' FROM Swatch__c'); }",
    ]);
    const made = [
      'bluedeep',
      'bluepale',
      'notbluedeep',
      'notbluepale',
      'notreddeep',
      'notredpale',
      'reddeep',
      'redpale',
    ];
    expect(go).toEqual(made.map((one) => `none.${one}`));
    expect(joined).toEqual(['none.blueandblue', 'none.redandred']);
  });

  it('goes with its list also where the method uses the list alone before', () => {
    const { go, own } = namedBy([
      FIELDS,
      "void go() { for (String name : new List<String>{ 'Swatch__c', 'Tile__c' }) use(name, fields); }",
      `void own() { ${FIELDS.replace('fields', 'own')} for (String name : new List<String>{ 'Swatch__c', 'Tile__c' }) use(name, own); }`,
      `void use(String name, ${MAP} some) { Database.query('SELECT ' + String.join(some.get(name), ', ') + ' FROM Swatch__c'); ${query('some')} }`,
    ]);
    // The first query reads the field of the other object from this one, as the code does.
    const each = ['none.brim', ...ALL];
    expect({ go, own }).toEqual({ go: each, own: each });
  });

  it('is told from the texts of another call of the same method', () => {
    const each = (name: string, ...items: string[]): string =>
      `for (String ${name} : new List<String>{ ${items.map((item) => `'${item}'`).join(', ')} })`;
    expect(
      namedBy([
        "String twice(String one) { return one + '__c, Not' + one + '__c'; }",
        `void go() { ${each('a', 'Red', 'Blue')} ${each('b', 'Red', 'Blue', 'Deep')} Database.query('SELECT ' + twice(a) + ', ' + twice(b) + ' FROM Swatch__c'); }`,
      ]),
    ).toEqual({
      go: ['none.deep', 'none.notblue', 'none.notdeep', 'none.notred', 'swatch', 'swatch.blue', 'swatch.red'],
    });
  });
});

describe('a text that no call can give a method', () => {
  const OWN = FIELDS.replace('fields', 'own');
  /** What a method names of a text it is not known to hold the fields of. */
  const NOT_KNOWN = ['swatch', 'swatch.?', 'tile', 'tile.?'];

  it('is said by the method, where it takes the list of a key it knows from a map that it is handed', () => {
    const use = (body: string): string => `void use(${MAP} map) { for (String name : fields.keySet()) { ${body} } }`;
    const go = `void go() { ${OWN} use(own); }`;
    for (const body of [
      query('map'),
      "for (String one : map.get(name)) Database.query('SELECT ' + one + ' FROM ' + name);",
      `if (map.containsKey(name)) { ${query('map')} }`,
    ]) {
      expect(namedBy([FIELDS, use(body), go]), body).toEqual({ use: NOT_KNOWN });
    }
    // So it is where nothing calls the method.
    expect(namedBy([FIELDS, use(query('map'))])).toEqual({ use: NOT_KNOWN });
    // What the method knows itself is named beside it.
    expect(
      namedBy([
        FIELDS,
        use(
          "Database.query('SELECT ' + String.join(fields.get(name), ', ') + ', ' + String.join(map.get(name), ', ') + ' FROM ' + name);",
        ),
        go,
      ]),
    ).toEqual({ use: [...ALL, 'swatch.?', 'tile.?'].sort() });
  });

  it('is said by the method, where it needs what a class keeps to make something of what it is handed', () => {
    const names = (name: string): string => `List<String> names = new List<String>{ '${name}' };`;
    const select = (what: string): string => `Database.query('SELECT ' + ${what} + ' FROM Swatch__c');`;
    const own = (list: string): string => `String.join(own.get(${list}), ', ')`;
    const each = (body: string): string => `for (String one : names) ${body}`;
    for (const [members, go] of [
      [[names('_x'), `void use(String text) { ${each(select('text.removeEnd(one)'))} }`], "'Red__c_x'"],
      [
        [names('Swatch__c'), `void use(${MAP} own) { ${each(select(own('one')))} }`],
        `new ${MAP}{ 'Swatch__c' => new List<String>{ 'Red__c' } }`,
      ],
      [
        [
          names('Swatch__c'),
          `void use(List<String> given) { ${MAP} own = new ${MAP}(); ${each('own.put(one, new List<String>(given));')} ${select(own("'Swatch__c'"))} }`,
        ],
        "new List<String>{ 'Red__c' }",
      ],
      [
        [
          names('Swatch__c'),
          `void use(String text) { ${MAP} own = new ${MAP}{ 'Swatch__c' => new List<String>{ text } }; ${each(select(own('one')))} }`,
        ],
        "'Red__c'",
      ],
    ] as const) {
      expect(namedBy([...members, `void go() { use(${go}); }`]), members[1]).toEqual(
        // The map of the last one holds under the key of the class what the call gives.
        go === "'Red__c'" ? { use: ['swatch'], go: ['swatch.red'] } : { use: ['swatch', 'swatch.?'] },
      );
    }
  });

  it('is said by the method beside a text that its calls give, of one query and of a method it hands both to', () => {
    const list = (what: string): string =>
      `Database.query('SELECT ' + String.join(${what}, ', ') + ' FROM Swatch__c');`;
    const each = (body: string): string => `for (String one : names) { ${body} }`;
    const members = [
      "List<String> names = new List<String>{ 'b' };",
      `void help(List<String> first, List<String> second) { ${list('first')} ${list('second')} }`,
      `void go() { ${MAP} own = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>{ 'Blue__c' } }; use(own, true); }`,
    ];
    const use = (body: string): string => `void use(${MAP} map, Boolean more) { ${body} }`;
    for (const body of [
      `${list("map.get('a')")} ${each(list('map.get(one)'))}`,
      each("help(map.get('a'), map.get(one));"),
      each("help(map.get(one), map.get('a'));"),
    ]) {
      const { go, use: said } = namedBy([...members, use(body)]);
      expect(go, body).toEqual(['swatch.red']);
      expect(said, body).toContain('swatch.?');
    }
    const either = use(each(`String key = more ? 'a' : one; ${list('map.get(key)')}`));
    expect(namedBy([...members, either])['use']).toEqual(['swatch', 'swatch.?']);
  });

  it('is said by the method where another use of what it calls takes the text from its calls', () => {
    const other = ['t.get(s);', "Database.query('SELECT Crest__c FROM Tile__c WHERE ' + s);", ''];
    for (const body of other) {
      const { use, far } = namedBy([
        FIELDS,
        "List<String> names = new List<String>{ 'a' };",
        `void help(Tile__c t, String s, ${MAP} m) {
           Database.query('SELECT ' + String.join(m.get(s), ', ') + ' FROM Swatch__c'); ${body} }`,
        `void between(Tile__c t, String s, ${MAP} m) { help(t, s, m); }`,
        'void use(String s) { for (String k : names) help(null, Math.random() < 0.5 ? s : k, fields); }',
        'void far(String s) { for (String k : names) between(null, Math.random() < 0.5 ? s : k, fields); }',
        "void go() { use('Swatch__c'); far('Swatch__c'); }",
      ]);
      expect(use, body).toContain('swatch.?');
      expect(far, body).toContain('swatch.?');
    }
    // Which object a describe is of can be known only where the method is reported. It is one use all the same.
    expect(
      namedBy([
        "List<String> objects = new List<String>{ 'Swatch__c' };",
        `void use(String field) {
           for (String name : objects) Schema.describeSObjects(new String[]{ name })[0].fields.getMap().get(field); }`,
        "void go() { use('Red__c'); }",
      ]),
    ).toEqual({ go: ['swatch.red'], use: ['swatch'] });
  });

  it('is said by the method where another use of what it calls leaves texts out', () => {
    const forms = Array.from({ length: 21 }, (_, at) => `more == ${String(at)} ? 'Pale${String(at)}__c' : `).join('');
    const { use } = namedBy([
      "List<String> names = new List<String>{ 'a' };",
      `void help(Tile__c t, String first, List<String> second) {
         t.get(first); Database.query('SELECT ' + String.join(second, ', ') + ' FROM Swatch__c'); }`,
      `void use(${MAP} map, Integer more) {
         String big = ${forms}'Pale__c'; for (String one : names) help(null, big, map.get(one)); }`,
      `void go() { ${OWN} use(own, 1); }`,
    ]);
    expect(use).toContain('swatch.?');
  });

  it('is not said again by a call that gives the end of a query over the keys of a map of the class', () => {
    const members = [`${MAP} fields = new ${MAP}{ 'Tile__c' => new List<String>{ 'Brim__c' } };`];
    const list = "String.join(fields.get(key), ', ')";
    const each = (body: string): string => `void use(String more) { for (String key : fields.keySet()) { ${body} } }`;
    const read = `Database.query('SELECT ' + ${list} + ' FROM ' + key + `;
    for (const [body, given, go, use = ['tile', 'tile.brim']] of [
      [`${read}' WHERE ' + more);`, 'Crest__c = 1', ['tile.crest']],
      [`${read}' WHERE ' + more);`, 'Id IN (SELECT Blue__c FROM Swatch__c)', ['swatch', 'swatch.blue']],
      [`${read}more);`, ' LIMIT 10', undefined],
      [`${read}more);`, '', undefined],
      ["read('SELECT ' + " + list + " + ' FROM ' + key + ' WHERE ' + more);", 'Crest__c = 1', ['tile.crest']],
      [
        `Search.query('FIND {a} IN ALL FIELDS RETURNING ' + key + '(' + ${list} + ' WHERE ' + more + ')');`,
        'Crest__c = 1',
        ['tile.crest'],
      ],
      [
        `fields.get(key); Database.query('SELECT ' + UserInfo.getName() + ' FROM Swatch__c WHERE ' + more);`,
        'Blue__c = 1',
        ['swatch.blue'],
        ['swatch', 'swatch.?'],
      ],
      [
        "fields.get(key); Database.query('SELECT Red__c FROM ' + (Math.random() < 0.5 ? 'Swatch__c' : more));",
        'Swatch__c',
        ['swatch'],
        ['swatch', 'swatch.red'],
      ],
    ] as const) {
      const called = body.startsWith('read') ? ['void read(String text) { Database.query(text); }'] : [];
      expect(namedBy([...members, ...called, each(body), `void go() { use('${given}'); }`]), body).toEqual({
        ...(go === undefined ? {} : { go }),
        use,
      });
    }
  });

  it('is said by the call where the keys of a map of the class are known only later', () => {
    const FROM = "' FROM ' + (Math.random() < 0.5 ? key : object)";
    const READ = `void read(String key, String object) { Database.query('SELECT ' + joined(key) + ${FROM}); }`;
    const members = [
      `${MAP} fields = new ${MAP}{ 'Tile__c' => new List<String>{ 'Brim__c' } };`,
      `${MAP} keys = new ${MAP}{ 'Tile__c' => new List<String>() };`,
      "void add() { keys.put('Swatch__c', new List<String>()); }",
      "String joined(String key) { return String.join(fields.get(key), ', '); }",
      "void go() { use('Swatch__c'); }",
    ];
    const use = (body: string): string => `void use(String object) { for (String key : keys.keySet()) { ${body} } }`;
    // The method gives the object the fields of another key, and says itself what it reads of that key.
    for (const body of [
      `Database.query('SELECT ' + String.join(fields.get(key), ', ') + ${FROM});`,
      `Database.query('SELECT ' + joined(key) + ${FROM});`,
      'read(key, object);',
      `${MAP} own = new ${MAP}{ 'Tile__c' => new List<String>{ 'Brim__c' } };
       Database.query('SELECT ' + String.join(own.get(key), ', ') + ${FROM});`,
    ]) {
      const called = body.startsWith('read') ? [READ] : [];
      expect(namedBy([...members, ...called, use(body)]), body).toEqual({
        // The fields of a map that the method makes are known when it is read.
        go: body.startsWith(MAP) ? ['none.brim', 'swatch'] : ['swatch', 'swatch.?'],
        use: ['tile', 'tile.brim'],
      });
    }
    // So it is where the call gives a part of the object, in a search, and by the call of a method between the two.
    const list = "String.join(fields.get(key), ', ')";
    const from = `Database.query('SELECT ' + ${list} + ' FROM ' + (Math.random() < 0.5 ? key : object + 'tch__c'));`;
    const search = `Search.query('FIND {a} IN ALL FIELDS RETURNING ' + (Math.random() < 0.5 ? key : object) + '(' + ${list} + ')');`;
    const between = (go: string): string[] => [
      ...members.slice(0, -1),
      'void other(String object) { use(object); }',
      `void go() { other('${go}'); }`,
    ];
    for (const [body, go] of [
      [from, 'Swa'],
      [from.replace(" + 'tch__c'", ''), 'Swatch__c'],
      [search, 'Swatch__c'],
    ] as const) {
      expect(namedBy([...between(go), use(body)]), body).toEqual({
        go: ['swatch', 'swatch.?'],
        use: ['tile', 'tile.brim'],
      });
    }
  });

  it('is not said twice where the calls give it', () => {
    expect(
      namedBy([
        FIELDS,
        `void use(${MAP} map) { ${OWN} for (String name : own.keySet()) { ${query('map')} } }`,
        `void go() { ${OWN} use(own); }`,
      ]),
    ).toEqual({ go: ['swatch.blue', 'swatch.red', 'tile.brim'], use: ['swatch', 'tile'] });
    // A key that is never known: the method says it of the object that the call gives too.
    expect(
      namedBy([
        FIELDS,
        `void use(String object) { Database.query('SELECT ' + String.join(fields.get('Pale' + UserInfo.getName()), ', ') +
          ' FROM ' + (Math.random() < 0.5 ? 'Swatch__c' : object)); }`,
        "void go() { use('Swatch__c'); }",
      ]),
    ).toEqual({ go: ['swatch'], use: ['! ?', 'swatch', 'swatch.?'] });
  });
});

describe('a list that a method makes of another one', () => {
  const OWN = FIELDS.replace('fields', 'own');
  const TILES = "Database.query('SELECT ' + String.join(own.get('Tile__c'), ', ') + ' FROM Tile__c');";
  const COPIED = ['none.blue', 'none.red', 'tile'];

  it('is that one, and not the list that its key had', () => {
    const copy = `void use(${MAP} map) { map.put('Tile__c', new List<String>(map.get('Swatch__c'))); }`;
    expect(
      namedBy([
        copy,
        `void go() { ${OWN} use(own); ${TILES} }`,
        `void often() { ${OWN} for (Integer i = 0; i < 3; i++) { use(own); ${TILES} } }`,
      ]),
    ).toEqual({ go: COPIED, often: COPIED });
    // A map that a class keeps can hold either.
    expect(namedBy([FIELDS, copy, `void go() { use(fields); ${TILES.replaceAll('own', 'fields')} }`])).toEqual({
      go: [...COPIED, 'tile.brim'],
    });
  });

  it('is that one, and not the list of the same key in another map that the method is handed', () => {
    const maps = Object.entries({ some: 'Red__c', other: 'Blue__c' })
      .map(([map, field]) => `${MAP} ${map} = new ${MAP}{ 'Swatch__c' => new List<String>{ '${field}' } };`)
      .join(' ');
    const see = query('other', "'Swatch__c'");
    const use = (end = ''): string =>
      `void use(${MAP} some, ${MAP} other) { other.put('Swatch__c', new List<String>(some.get('Swatch__c'))); ${end} }`;
    expect(namedBy([use(), `void go() { ${maps} use(some, other); ${see} }`])).toEqual({
      go: ['swatch', 'swatch.red'],
    });
    // It is that one where an exception leaves the method before it puts another list there.
    const stops =
      "if (new List<Integer>().isEmpty()) throw new NullPointerException(); other.put('Swatch__c', new List<String>{ 'Id' });";
    expect(
      namedBy([use(stops), `void go() { ${maps} try { use(some, other); } catch (Exception e) { ${see} } }`]),
    ).toEqual({ go: ['swatch', 'swatch.blue', 'swatch.red'] });
  });

  it('follows the list of its key where the method adds them', () => {
    expect(
      namedBy([
        `void use(${MAP} map) { map.get('Tile__c').addAll(map.get('Swatch__c')); }`,
        `void go() { ${OWN} use(own); ${TILES} }`,
      ]),
    ).toEqual({ go: [...COPIED, 'tile.brim'] });
  });
});

describe('a list or a set of keys that a method is handed', () => {
  it('has the method say what a map of the class holds for each of its items, which no call can give', () => {
    const use = (body: string): string =>
      `void use(List<String> names, Tile__c record) { for (String name : names) { ${body} } }`;
    const go = "void go() { use(new List<String>{ 'Tile__c' }, null); }";
    const each = 'for (String one : fields.get(name)) record.put(one, null);';
    expect(namedBy([FIELDS, go, use(each)])).toEqual({ use: ['tile.?'] });
    expect(namedBy([FIELDS, go, use(query('fields', "'Tile__c'").replace("get('Tile__c')", 'get(name)'))])).toEqual({
      use: ['tile', 'tile.?'],
    });
    // The method hands each item on to another one.
    expect(
      namedBy([FIELDS, go, use('low(name, record);'), `void low(String name, Tile__c record) { ${each} }`]),
    ).toEqual({ use: ['tile.?'] });
    expect(namedBy([FIELDS, go.replace('List', 'Set'), use(each).replace('List', 'Set')])).toEqual({ use: ['tile.?'] });
  });
});

describe('a key that a method is handed and hands on', () => {
  it('has the method say that it does not know the list which a map of its own holds for it', () => {
    const own = FIELDS.replace('fields', 'own');
    const go = "void go() { use('Tile__c'); }";
    const see = `void see(String name, ${MAP} some) { Database.query('SELECT ' + String.join(some.get(name), ', ') + ' FROM Tile__c'); }`;
    expect(namedBy([go, `void use(String name) { ${own} see(name, own); }`, see])).toEqual({
      see: ['tile'],
      use: ['tile.?'],
    });
    const put = `void use(String name) { ${MAP} own = new ${MAP}(); own.put(name, new List<String>{ 'Brim__c' }); see(name, own); }`;
    expect(namedBy([go, put, see])).toEqual({ see: ['tile'], use: ['tile.brim'] });
  });
});

describe('a list to which names are added in many ways', () => {
  /** Adds each name where a number is more than another one. */
  const more = (names: readonly string[], list = 'own'): string =>
    names.map((name, index) => `if (n > ${String(index)}) ${list}.add('${name}');`).join(' ');
  const ADDS = more(['Blue__c', 'Id', 'Name', 'CreatedDate', 'OwnerId']);
  const OWN = `List<String> own = new List<String>{ 'Red__c' }; ${ADDS}`;
  const select = (list: string): string =>
    `Database.query('SELECT ' + String.join(${list}, ', ') + ' FROM Swatch__c');`;
  const RED_AND_BLUE = ['swatch', 'swatch.blue', 'swatch.red'];
  /** What a method names, without the standard fields, of which no file is there. */
  const without = (named: Record<string, string[]>): Record<string, string[]> =>
    Object.fromEntries(Object.entries(named).map(([method, names]) => [method, names.filter((name) => name !== '')]));

  it('gives its names to a variable of the class', () => {
    expect(without(namedBy([`void go(Integer n) { ${OWN} ${select('own')} }`]))).toEqual({ go: RED_AND_BLUE });
    const kept = 'List<String> kept = new List<String>();';
    for (const puts of ['kept.addAll(own);', 'kept = new List<String>(own);', 'keep(own);']) {
      const { read } = without(
        namedBy([
          kept,
          'void keep(List<String> given) { kept.addAll(given); }',
          `void go(Integer n) { ${OWN} ${puts} }`,
          `void read() { ${select('kept')} }`,
        ]),
      );
      expect(read, puts).toEqual(expect.arrayContaining(RED_AND_BLUE));
    }
    expect(
      without(
        namedBy([
          `${MAP} kept = new ${MAP}();`,
          `void go(Integer n) { ${OWN} kept.put('Swatch__c', new List<String>(own)); }`,
          `void read() { for (String name : kept.keySet()) { ${query('kept')} } }`,
        ]),
      ),
    ).toEqual({ read: RED_AND_BLUE });
  });

  it('gives them where a method that is handed the list adds them', () => {
    expect(
      without(
        namedBy([
          `void fill(List<String> own, Integer n) { ${ADDS} }`,
          `void go(Integer n) { List<String> own = new List<String>{ 'Red__c' }; fill(own, n); ${select('own')} }`,
        ]),
      ),
    ).toEqual({ go: RED_AND_BLUE });
  });

  it('is no list of names where it holds the parts of a query', () => {
    const run = (first: string, parts: readonly string[], between: string): string[] | undefined =>
      without(
        namedBy([
          `void go(Integer n) { List<String> own = new List<String>{ '${first}' }; ${more(parts)} Database.query(String.join(own, '${between}')); }`,
        ]),
      )['go'];
    const ends = ["WHERE Name = \\'x\\'", 'ORDER BY Name', 'LIMIT 1'];
    expect(run('SELECT Id', ['FROM Swatch__c', 'FROM Tile__c', ...ends], ' ')).toEqual(['swatch', 'tile']);
    // The words of a query are no names either.
    expect(run('SELECT', ['Red__c', 'Blue__c', 'FROM', 'Swatch__c', 'Tile__c'], ' ')).toEqual(
      expect.arrayContaining(['swatch', 'swatch.blue', 'swatch.red', 'tile']),
    );
    expect(run('SELECT Id FROM', ['Swatch__c', 'Tile__c', ...ends], ' ')).toEqual(
      expect.arrayContaining(['swatch', 'tile']),
    );
    expect(
      run('SELECT Id', ['Red__c', 'Blue__c FROM Swatch__c', 'Name FROM Tile__c', 'Pale__c', 'Glow__c'], ', '),
    ).toEqual(expect.arrayContaining(['swatch', 'swatch.blue', 'swatch.red', 'tile']));
  });

  it('is a part that is not known where its names are put together with anything but a comma', () => {
    const run = (between: string): string[] | undefined =>
      without(
        namedBy([
          `void go(Integer n) { ${OWN} Database.query('SELECT Id FROM Swatch__c WHERE ' + String.join(own, '${between}')); }`,
        ]),
      )['go'];
    expect(run(' = null AND ')).toEqual(expect.arrayContaining(['swatch', 'swatch.?']));
    expect(run('')).toEqual(expect.arrayContaining(['swatch', 'swatch.?']));
  });
});

describe('a map of many keys', () => {
  /** A map of the names of `count` objects, each with the name of its field. */
  const many = (count: number): string =>
    `new ${MAP}{ ${Array.from({ length: count }, (_, i) => `'X${String(i)}__c' => new List<String>{ 'Y${String(i)}__c' }`).join(', ')} }`;
  /** Fills `map` with the names that the records of a custom metadata type hold. */
  const fill = (map: string): string =>
    `for (Tint_Rule__mdt rule : Tint_Rule__mdt.getAll().values()) { if (!${map}.containsKey(rule.Of__c)) ${map}.put(rule.Of__c, new List<String>()); ${map}.get(rule.Of__c).add(rule.Aim__c); }`;
  const each = (map: string, body = query(map)): string => `for (String name : ${map}.keySet()) { ${body} }`;

  /**
   * How many of `count` fields a class names with the object they are of, how many with another, and how many times it
   * says that something is not followed. A record of a custom metadata type names each field and its object, of which
   * each has `ofEach` fields.
   */
  const namedWith = (
    ofEach: number,
    count: number,
    ...members: readonly string[]
  ): readonly [number, number, number] => {
    const source = new ApexSource();
    source.object('Tint_Rule__mdt', '<label>Tint Rule</label>');
    for (const field of ['Of__c', 'Aim__c']) source.field('Tint_Rule__mdt', field, '<type>Text</type>');
    for (let i = 0; i < count; i++) {
      const [object, aim] = [`X${String(Math.floor(i / ofEach))}__c`, `Y${String(i)}__c`];
      if (i % ofEach === 0) source.object(object, '<label>Label</label>');
      source.field(object, aim, '<type>Text</type>');
      source.metadataRecord('Tint_Rule', `Rule${String(i)}`, { Of__c: object, Aim__c: aim });
    }
    source.apexClass('Sorter', ['public class Sorter {', ...members, '}', ''].join('\n'));
    const { components, issues } = analyseSource(source.tree, source.listed, { apex: reader, duplicates: [] });
    const [own, other] = [new Set<string>(), new Set<string>()];
    for (const { to, toNameRaw, attrs, confidence } of components.flatMap(({ references }) => references)) {
      if (attrs?.['via'] !== 'text' || confidence === 'possible') continue;
      if (to?.startsWith('CustomField:') === true) own.add(to);
      else if (to === null) other.add(toNameRaw);
    }
    return [own.size, other.size, issues.length];
  };
  /** The same of objects that have one field each. */
  const namedOf = (count: number, ...members: readonly string[]): readonly [number, number, number] =>
    namedWith(1, count, ...members);

  it('gives each key with its list, up to as many keys as the code writes and a text is followed with', () => {
    for (const count of [9, 17]) {
      expect(namedOf(count, `void go() { ${MAP} own = ${many(count)}; ${each('own')} }`)).toEqual([count, 0, 0]);
      // A loop that adds an item to each list makes two ways of each.
      const add = each('own', "own.get(name).add('Id');");
      expect(namedOf(count, `void go() { ${MAP} own = ${many(count)}; ${add} ${each('own')} }`)).toEqual([count, 0, 0]);
      expect(
        namedOf(
          count,
          `${MAP} own = ${many(count)};`,
          `void go() { ${each('own', `own.get(name).add('Id'); ${query('own')}`)} }`,
        ),
      ).toEqual([count, 0, 0]);
    }
  });

  it('says that it does not know the others beyond that, and gives no key the list of another', () => {
    const count = MOST_HELD + 1;
    const [own, other, said] = namedOf(count, `void go() { ${MAP} own = ${many(count)}; ${each('own')} }`);
    expect(own).toBeLessThan(count);
    expect([other, said > 0]).toEqual([0, true]);
  });

  it('gives each key with every name that the records which hold the key give its list', () => {
    expect(namedWith(3, 12, `void go() { ${MAP} own = new ${MAP}(); ${fill('own')} ${each('own')} }`)).toEqual([
      12, 0, 0,
    ]);
    const load = `void load() { ${fill('own')} }`;
    expect(namedWith(3, 12, `${MAP} own = new ${MAP}();`, load, `void go() { load(); ${each('own')} }`)).toEqual([
      12, 0, 0,
    ]);
  });

  it('gives each key that the records of a custom metadata type hold, however many they are', () => {
    for (const count of [9, 40]) {
      expect(namedOf(count, `void go() { ${MAP} own = new ${MAP}(); ${fill('own')} ${each('own')} }`)).toEqual([
        count,
        0,
        0,
      ]);
      expect(
        namedOf(
          count,
          `${MAP} own = new ${MAP}();`,
          `void load() { ${fill('own')} }`,
          `void go() { load(); ${each('own')} }`,
        ),
      ).toEqual([count, 0, 0]);
    }
  });
});
