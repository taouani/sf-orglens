/**
 * What a variable of a class holds that only the code of its class fills: a list or a set of texts, or a map of texts
 * to such lists (decision record 0235).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const fieldsRead = (members: readonly string[], more?: Readonly<Record<string, readonly string[]>>) =>
  fieldsReadBy(reader, members, more);

const MAP = 'Map<String, List<String>>';
/** A method that reads the field of each name of a list. */
/** The names of texts that the members refer to and that nothing in the snapshot defines. */
const notFound = (members: readonly string[]): string[] =>
  analysisOf(reader, members).components.flatMap(({ references }) =>
    references.flatMap(({ to, toNameRaw, attrs }) => (to === null && attrs?.['via'] === 'text' ? [toNameRaw] : [])),
  );

const read = (name: string, list: string): string => `void ${name}(Swatch__c s) { for (String f : ${list}) s.get(f); }`;
/** A method that reads the fields of a list in a query. */
const query = (name: string, list: string): string =>
  `void ${name}() { Database.query('SELECT ' + String.join(${list}, ', ') + ' FROM Swatch__c'); }`;

describe('a list or a set that a variable of a class holds', () => {
  it('holds what the declaration, the constructor, a block and any method of the class put in it', () => {
    expect(
      fieldsRead([
        "List<String> given = new List<String>{ 'Red__c', 'Blue__c' };",
        'List<String> made;',
        'Set<String> several = new Set<String>();',
        'static final List<String> FIXED = new List<String>();',
        'String[] row = new String[]{};',
        "static { FIXED.add('Green__c'); }",
        "{ several.add('Grey__c'); }",
        'public Sorter() {',
        '    this.made = new List<String>();',
        "    this.made.add('Red__c');",
        "    several.add('Red__c');",
        '}',
        "void more() { made.addAll(new Set<String>{ 'Blue__c' }); row.add('Grey__c'); }",
        read('ofgiven', 'given'),
        read('ofmade', 'made'),
        read('ofthis', 'this.made'),
        read('ofseveral', 'several'),
        read('offixed', 'FIXED'),
        read('byclass', 'Sorter.FIXED'),
        read('ofrow', 'row'),
        query('asked', 'made'),
      ]),
    ).toEqual({
      ofgiven: ['blue', 'red'],
      ofmade: ['blue', 'red'],
      ofthis: ['blue', 'red'],
      ofseveral: ['grey', 'red'],
      offixed: ['green'],
      byclass: ['green'],
      ofrow: ['grey'],
      asked: ['blue', 'red'],
    });
  });

  it('holds what the calls of a method give it, of a static variable also from another file, and what they choose', () => {
    expect(
      fieldsRead(
        [
          'List<String> all = new List<String>();',
          'List<String> some = new List<String>();',
          'Set<String> copied;',
          'List<String> other = new List<String>();',
          'public void take(String name) { all.add(name); }',
          'List<String> chosen = new List<String>();',
          "public void pick(String kind) { if (kind == 'warm') chosen.add('Red__c'); else chosen.add('Blue__c'); }",
          'static List<String> shared = new List<String>();',
          'public static void share(String name) { shared.add(name); }',
          'void hand(String name) { onward(name); }',
          "void onward(String name) { some.add(name + '__c'); }",
          'void copy(List<String> names) { copied = new Set<String>(names); copied.addAll(names); }',
          "void choose(String kind) { if (kind == 'warm') other.add('Red__c'); else other.add('Blue__c'); }",
          "void go() { take('Red__c'); share('Red__c'); hand('Green'); copy(new List<String>{ 'Grey__c' }); choose('warm'); }",
          read('ofall', 'all'),
          read('ofshared', 'shared'),
          read('ofsome', 'some'),
          read('ofcopied', 'copied'),
          read('ofother', 'other'),
          read('ofchosen', 'chosen'),
        ],
        {
          Deeper: [
            'public class Deeper {',
            "    void go(Sorter one) { one.take('Blue__c'); one.pick('cold'); Sorter.share('Blue__c'); }",
            '}',
          ],
        },
      ),
    ).toEqual({
      // Another file gives it to an object that it is handed, which can be the one that reads it (decision record 0259).
      ofall: ['blue', 'red'],
      ofshared: ['blue', 'red'],
      ofsome: ['green'],
      ofcopied: ['grey'],
      ofother: ['red'],
      // Of what no call makes, no object holds anything.
      ofchosen: ['blue'],
    });
  });

  it('says that an item is not known where a call can give what the snapshot does not show', () => {
    expect(
      fieldsRead([
        "List<String> all = new List<String>{ 'Red__c' };",
        "List<String> free = new List<String>{ 'Red__c' };",
        // Nothing calls it, so code outside the snapshot may.
        'public void take(String name) { all.add(name); }',
        "void ofRecord(Swatch__c s) { free.add(s.Name); free.add('Blue__c'); }",
        'List<String> none = new List<String>();',
        read('ofall', 'all'),
        read('offree', 'free'),
        read('ofnone', 'none'),
      ]),
    ).toEqual({
      ofall: [NOT_KNOWN, 'red'],
      offree: [NOT_KNOWN, 'blue', 'red'],
      // A list that no code of the snapshot puts anything in: nothing would need to read it.
      ofnone: [NOT_KNOWN],
    });
  });

  it('says that an item is not known where it is made of a parameter that is no text', () => {
    expect(
      fieldsRead(
        [
          "List<String> all = new List<String>{ 'Grey__c' };",
          "List<String> made = new List<String>{ 'Grey__c' };",
          "List<String> late = new List<String>{ 'Grey__c' };",
          "static List<String> shared = new List<String>{ 'Grey__c' };",
          'public Sorter(Object name) { made.add(String.valueOf(name)); }',
          'void take(Object name) { all.add((String) name); }',
          'public static void share(Schema.SObjectField field) { shared.add(String.valueOf(field)); }',
          'void hand(Integer count) { onward(count); }',
          "void onward(Integer count) { late.add('Tone' + count + '__c'); }",
          "void go() { take('Red__c'); hand(3); }",
          read('ofall', 'all'),
          read('ofmade', 'made'),
          read('oflate', 'late'),
          read('ofshared', 'shared'),
        ],
        {
          Deeper: [
            'public class Deeper {',
            "    void go() { new Sorter('Red__c'); Sorter.share(Swatch__c.Blue__c); }",
            '}',
          ],
        },
      ),
    ).toEqual({
      ofall: [NOT_KNOWN, 'grey'],
      ofmade: [NOT_KNOWN, 'grey'],
      oflate: [NOT_KNOWN, 'grey'],
      ofshared: [NOT_KNOWN, 'grey'],
    });
  });

  it('holds an item as the code changes it, before it goes in and where it is read', () => {
    expect(
      fieldsRead([
        'List<String> all = new List<String>();',
        'List<String> upper = new List<String>();',
        "void take(String name) { all.add(name.removeEnd('_old').trim()); }",
        "void go() { take(' Red__c_old'); take('Blue__c'); }",
        'void copy() { for (String one : all) upper.add(one.toUpperCase()); }',
        read('ofall', 'all'),
        read('ofupper', 'upper'),
        "List<String> more = new List<String>{ 'Green__c_old', 'Old_Grey__c' };",
        "void cut(Swatch__c s) { for (String one : more) s.get(one.removeEnd('_old')); }",
        "void start(Swatch__c s) { for (String one : more) s.get(one.removeStart('Old_')); }",
        "void both(Swatch__c s) { for (String one : more) s.get(one.removeStart('Old_').removeEnd('_old')); }",
        "List<String> bare = new List<String>{ ' Green', 'Grey ' };",
        'List<String> whole = new List<String>();',
        "void build() { for (String one : bare) whole.add(one.trim() + '__c'); }",
        read('ofwhole', 'whole'),
        "void part(Swatch__c s) { for (String one : bare) s.get('Red__c' + one.trim().removeEnd('Grey').removeEnd('Green')); }",
      ]),
    ).toEqual({
      ofall: ['blue', 'red'],
      ofupper: ['blue', 'red'],
      ofwhole: ['green', 'grey'],
      part: ['red'],
      cut: ['green'],
      start: ['grey'],
      both: ['green', 'grey'],
    });
  });

  it('says that an item is not known where a change goes over into a part of it that is not', () => {
    const members = (read: string): string[] => [
      "List<String> all = new List<String>{ 'Red__c', UserInfo.getName() + 'c' };",
      read,
    ];
    for (const read of [
      "void go(Swatch__c s) { for (String one : all) s.get(one.removeEnd('__c') + '__c'); }",
      "void go(Swatch__c s) { for (String one : all) use(s, one); } void use(Swatch__c s, String name) { s.get(name.removeEnd('__c') + '__c'); }",
      "void go(Swatch__c s) { use(s, all); } void use(Swatch__c s, List<String> names) { for (String one : names) s.get(one.removeEnd('__c') + '__c'); }",
    ]) {
      expect([read, fieldsRead(members(read))]).toEqual([read, { go: [NOT_KNOWN, 'red'] }]);
    }
  });

  it('says that an item is not known where a changed item goes back into its own list', () => {
    expect(
      fieldsRead([
        "List<String> own = new List<String>{ 'Grey__c' };",
        "List<String> first = new List<String>{ 'Red__c' };",
        'List<String> second = new List<String>();',
        "void grow() { for (String one : own) own.add(one.removeEnd('_old')); }",
        'void there() { for (String one : first) second.add(one.toLowerCase()); }',
        'void back() { for (String one : second) first.add(one.toUpperCase()); }',
        read('ofown', 'own'),
        read('offirst', 'first'),
      ]),
    ).toEqual({ ofown: [NOT_KNOWN, 'grey'], offirst: [NOT_KNOWN, 'red'] });
  });

  it('holds what another variable holds, also where each is copied into the other', () => {
    expect(
      fieldsRead([
        "List<String> first = new List<String>{ 'Red__c' };",
        "Set<String> second = new Set<String>{ 'Blue__c' };",
        'Set<String> third;',
        'void mix() { first.addAll(second); second.addAll(first); third = new Set<String>(second); }',
        "void later() { third.add('Grey__c'); }",
        // What is made of the names of a list that it goes into again is not known.
        "List<String> grown = new List<String>{ 'Red__c' };",
        "void grow() { for (String name : grown) grown.add('x' + name); }",
        // A text of a list that holds the names of another.
        'List<String> texts = new List<String>();',
        "void write() { texts.add('SELECT ' + String.join(first, ',') + ' FROM Swatch__c'); }",
        read('offirst', 'first'),
        read('ofsecond', 'second'),
        read('ofthird', 'third'),
        read('ofgrown', 'grown'),
        'void run() { for (String text : texts) Database.query(text); }',
      ]),
    ).toEqual({
      offirst: ['blue', 'red'],
      ofsecond: ['blue', 'red'],
      ofthird: ['blue', 'grey', 'red'],
      ofgrown: [NOT_KNOWN, 'red'],
      run: ['blue', 'red'],
    });
  });

  it('holds what comes round through several variables, whichever of them is read', () => {
    const circle = [
      'List<String> first = new List<String>();',
      'List<String> second = new List<String>();',
      'List<String> third = new List<String>();',
      'void one() { first.addAll(second); }',
      'void two() { second.addAll(third); }',
      "void three() { third.addAll(first); third.add('Red__c'); }",
    ];
    for (const name of ['first', 'second', 'third']) {
      expect(fieldsRead([...circle, read('only', name)])).toEqual({ only: ['red'] });
    }
  });

  it('holds what a copy takes from a variable that nothing else reads, and that it is not known where that is not', () => {
    expect(
      fieldsRead([
        "Set<String> from = new Set<String>{ 'Red__c' };",
        'List<String> copy = new List<String>(from);',
        // A list that no code fills, and one that no code makes.
        'List<String> empty = new List<String>();',
        'List<String> never;',
        "List<String> ofempty = new List<String>{ 'Blue__c' };",
        "List<String> ofnever = new List<String>{ 'Grey__c' };",
        'void take() { ofempty.addAll(empty); ofnever.addAll(never); }',
        // A key that is not known opens every list of the map, also for a copy of one.
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Green__c' } };`,
        "void put(Swatch__c s) { lists.put(s.Name, new List<String>{ 'Red__c' }); }",
        "Set<String> oflist = new Set<String>(lists.get('a'));",
        read('copied', 'copy'),
        read('withempty', 'ofempty'),
        read('withnever', 'ofnever'),
        read('withlist', 'oflist'),
      ]),
    ).toEqual({
      copied: ['red'],
      withempty: [NOT_KNOWN, 'blue'],
      withnever: [NOT_KNOWN, 'grey'],
      withlist: [NOT_KNOWN, 'green'],
    });
  });

  it('is filled by its name with the class in front too, but not by that of a variable that hides the class', () => {
    expect(
      fieldsRead([
        'static List<String> all = new List<String>();',
        `static ${MAP} lists = new ${MAP}();`,
        'static List<String> filled = new List<String>();',
        "static void put() { Sorter.all.add('Red__c'); Sorter.lists.put('a', new List<String>{ 'Blue__c' }); }",
        "static void more() { Inner.names.addAll(Sorter.all); Inner.names.add('Grey__c'); fill(Sorter.filled); }",
        "static void fill(List<String> names) { names.add('Green__c'); }",
        'class Inner { static Set<String> names = new Set<String>(); }',
        read('ofall', 'all'),
        read('oflists', "Sorter.lists.get('a')"),
        read('ofinner', 'Inner.names'),
        read('offilled', 'filled'),
      ]),
    ).toEqual({ ofall: ['red'], oflists: ['blue'], ofinner: ['grey', 'red'], offilled: ['green'] });
    const hides = [
      'class Chest { List<String> held = new List<String>(); }',
      "List<String> held = new List<String>{ 'Red__c' };",
      "void put(Chest sorter) { sorter.held.add('Blue__c'); }",
      read('ofheld', 'held'),
    ];
    // The list of another object of that name: which one is not told apart, so neither is followed.
    expect(fieldsRead(hides)).toEqual({ ofheld: [NOT_KNOWN] });
    // What a method of a package does with the list it is given, no code of the snapshot shows.
    const handsOn = (variable: string, param: string): string[] => [
      'class Chest { public pack.Filler shared; }',
      'static List<String> shared = new List<String>();',
      "List<String> held = new List<String>{ 'Red__c' };",
      variable,
      `void put(${param}) { sorter.shared.addAll(held); }`,
      read('ofheld', 'held'),
    ];
    expect(fieldsRead(handsOn('', 'Chest sorter'))).toEqual({ ofheld: [NOT_KNOWN] });
    expect(fieldsRead(handsOn('Chest sorter;', ''))).toEqual({ ofheld: [NOT_KNOWN] });
  });

  it('holds nothing more after null, and what a method put in it before an exception left it', () => {
    expect(
      fieldsRead([
        'List<String> late = null;',
        `${MAP} lists = null;`,
        'List<String> left = new List<String>();',
        "void go() { late = new List<String>{ 'Red__c' }; }",
        `void key() { lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } }; }`,
        'void out() { late = null; this.lists = null; }',
        'void fill(List<String> names, Boolean more) {',
        "    names.add('Green__c');",
        "    if (more) { names.add('Blue__c'); throw new DmlException(); }",
        '}',
        'void run(Boolean more) { try { fill(left, more); } catch (Exception e) { } }',
        read('oflate', 'late'),
        read('ofkey', "lists.get('a')"),
        read('ofleft', 'left'),
      ]),
    ).toEqual({ oflate: ['red'], ofkey: ['red'], ofleft: ['blue', 'green'] });
  });

  it('is known whatever the order in which the code stands: a copy, a key, a name in parts', () => {
    expect(
      fieldsRead([
        read('ofcopy', 'copy'),
        'List<String> copy = new List<String>(other);',
        "List<String> other = new List<String>{ 'Red__c' };",
        read('ofkey', 'bykey'),
        "List<String> bykey = new List<String>(lists.get('c'));",
        `${MAP} lists = new ${MAP}();`,
        "Set<String> kinds = new Set<String>{ 'c' };",
        "void fill() { for (String kind : kinds) lists.put(kind, new List<String>{ 'Blue__c' }); }",
        read('ofparts', 'parts'),
        'List<String> parts = new List<String>();',
        "void part() { for (String one : stems) parts.add(one + '__c'); }",
        "List<String> stems = new List<String>{ 'Grey' };",
      ]),
    ).toEqual({ ofcopy: ['red'], ofkey: ['blue'], ofparts: ['grey'] });
  });

  it('says once what a query names of it: the method, and not its calls', () => {
    expect(
      fieldsRead([
        "List<String> all = new List<String>{ 'Red__c' };",
        "void ask(String more) { Database.query('SELECT ' + more + ', ' + String.join(all, ',') + ' FROM Swatch__c'); }",
        "void go() { ask('Blue__c'); }",
      ]),
    ).toEqual({ ask: ['red'], go: ['blue'] });
  });

  it('is not known in the value of a constant, and where methods that call each other fill it', () => {
    expect(
      fieldsRead([
        "static List<String> names = new List<String>{ 'Red__c' };",
        "static String text() { return 'SELECT ' + String.join(names, ',') + ' FROM Swatch__c'; }",
        'static final String TEXT = text();',
        'void constant() { Database.query(TEXT); }',
        'void called() { Database.query(text()); }',
        'static List<String> all = new List<String>();',
        'static void one(List<String> into, String name) { into.add(name); two(name); }',
        "static void two(String name) { if (name != 'Blue__c') one(all, 'Blue__c'); }",
        "void go() { one(all, 'Red__c'); }",
        read('ofall', 'all'),
      ]),
    ).toEqual({ constant: [NOT_KNOWN], called: ['red'], ofall: [NOT_KNOWN] });
  });

  it('keeps an item that a member takes out, since another member can run before', () => {
    expect(
      fieldsRead([
        "List<String> all = new List<String>{ 'Red__c' };",
        "Set<String> some = new Set<String>{ 'Green__c' };",
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Grey__c' } };`,
        "void empty(Set<String> names) { all.clear(); all.add('Blue__c'); all.sort(); all.remove(0); }",
        "void less(Set<String> names) { some.removeAll(names); some.retainAll(names); some.remove('Green__c'); }",
        "void none() { lists.remove('a'); lists.clear(); }",
        read('ofall', 'all'),
        read('ofsome', 'some'),
        read('oflists', "lists.get('a')"),
      ]),
    ).toEqual({ ofall: ['blue', 'red'], ofsome: ['green'], oflists: ['grey'] });
  });

  it('is read by code of another class, and by a method that only reads the list it is handed', () => {
    expect(
      fieldsRead(
        [
          "public List<String> all = new List<String>{ 'Red__c' };",
          "public static Set<String> some = new Set<String>{ 'Blue__c' };",
          'static void show(Swatch__c s, List<String> names) { for (String name : names) s.get(name); }',
          'void go(Swatch__c s) { show(s, all); }',
        ],
        {
          Deeper: [
            'public class Deeper {',
            '    void go(Sorter one, Swatch__c s) { for (String name : one.all) s.get(name); }',
            '    void two(Swatch__c s) { for (String name : Sorter.some) s.get(name); }',
            '}',
          ],
          // Its own variable of the same name says nothing of the other.
          Trunk: [
            'public class Trunk {',
            '    List<String> all = new List<String>();',
            "    List<String> mine() { this.all.add('Grey__c'); return all; }",
            '}',
          ],
        },
      ),
    ).toEqual({ go: ['red'], 'deeper.go': ['red'], 'deeper.two': ['blue'] });
  });

  it('names more items than a value has ways, in a query', () => {
    const fields = ['Red__c', 'Blue__c', 'Green__c', 'Grey__c'];
    const members = Array.from(
      { length: 40 },
      (_, index) =>
        `void put${String(index)}() { all.add('${fields[index % 4] ?? ''}'); all.add('F${String(index)}'); }`,
    );
    expect(fieldsRead(['List<String> all = new List<String>();', ...members, query('asked', 'all')])).toEqual({
      asked: ['blue', 'green', 'grey', 'red'],
    });
  });

  it('gives an item to put in front of the text a call gives, also where nothing is left of it', () => {
    const of = (items: string, name: string, given: string): Record<string, string[]> =>
      fieldsRead([
        `private List<String> kept = new List<String>{ ${items} };`,
        `void use(Swatch__c s, String p) { for (String one : kept) s.get(${name}); }`,
        `void go(Swatch__c s) { use(s, ${given}); }`,
      ]);
    expect(of("'', 'x_'", '(one + p).trim()', "'Red__c'")).toEqual({ go: ['red'] });
    expect(of("' '", '(one + p).trim()', "'Red__c'")).toEqual({ go: ['red'] });
    expect(of("''", '(one + p).trim()', "' Red__c'")).toEqual({ go: [NOT_KNOWN] });
    expect(
      fieldsRead([
        "private List<String> kept = new List<String>{ ' ', 'x' };",
        "void both(Swatch__c s) { for (String a : kept) for (String b : kept) s.get((a + b).trim() + 'Red__c'); }",
      ]),
    ).toEqual({ both: ['red'] });
    // An item of one variable made of two of another.
    expect(
      fieldsRead([
        "private List<String> kept = new List<String>{ ' ' };",
        'private List<String> made = new List<String>();',
        'void fill() { for (String a : kept) for (String b : kept) made.add((a + b).trim()); }',
        "void both(Swatch__c s) { for (String one : made) s.get(one.removeStart('x') + 'Red__c'); }",
      ]),
    ).toEqual({ both: ['red'] });
    // What the item lacks of an end is taken from the text of the call, and the call says so.
    expect(of("'', '_x'", "(p + one).removeEnd('_old')", "'Red__c_old'")).toEqual({ go: [NOT_KNOWN] });
    expect(of("'', '_x'", "('S.' + p + one).removeEnd('_old')", "'Red__c'")).toEqual({ go: [NOT_KNOWN] });
  });

  it('says that there are others where it holds more than are followed', () => {
    const many = (start: number, more: number): string =>
      `void put${String(start)}() { all.addAll(new List<String>{ ${Array.from({ length: more }, (_, at) => `'F${String(start + at)}'`).join(', ')} }); }`;
    const members = (more: number): string[] => [
      "List<String> all = new List<String>{ 'Red__c' };",
      ...[0, 1000, 2000].map((start) => many(start, more)),
      query('used', 'all'),
    ];
    expect(fieldsRead(members(600))).toEqual({ used: ['red'] });
    expect(fieldsRead(members(700))).toEqual({ used: [NOT_KNOWN, 'red'] });
  });
});

describe('a list of texts that has null among its items', () => {
  it('holds its other items, whether a member makes it or a class keeps it (decision record 0242)', () => {
    expect(
      fieldsRead([
        read('written', "new List<String>{ 'Red__c', null }"),
        read('cast', "new Set<String>{ (String) null, 'Red__c' }"),
        "void unset(Swatch__c s) { String none; for (String f : new List<String>{ none, 'Red__c' }) s.get(f); }",
        "void added(Swatch__c s) { List<String> own = new List<String>{ 'Red__c' }; own.add(null); own.add('Blue__c');",
        '    for (String f : own) if (f != null) s.get(f); }',
        "void all(Swatch__c s) { List<String> own = new List<String>{ 'Red__c' };",
        "    own.addAll(new List<String>{ null, 'Blue__c' }); for (String f : own) s.get(f); }",
        'void rounds(Swatch__c s) { Set<String> own = new Set<String>();',
        "    for (String f : new List<String>{ 'Red__c', null, 'Blue__c' }) own.add(f);",
        '    for (String f : own) s.get(f); }',
        `void ofmap(Swatch__c s) { ${MAP} own = new ${MAP}{ 'a' => new List<String>{ 'Red__c', null } };`,
        "    for (String f : own.get('a')) s.get(f); }",
        "List<String> kept = new List<String>{ null, 'Red__c' };",
        'void put() { kept.add(null); }',
        read('ofkept', 'kept'),
        `${MAP} lists = new ${MAP}();`,
        "void fill() { lists.put('a', new List<String>{ 'Green__c', null }); lists.get('a').add(null); }",
        read('oflists', "lists.get('a')"),
        query('ofquery', "new List<String>{ 'Red__c', null }"),
      ]),
    ).toEqual({
      written: ['red'],
      cast: ['red'],
      unset: ['red'],
      added: ['blue', 'red'],
      all: ['blue', 'red'],
      rounds: ['blue', 'red'],
      ofmap: ['red'],
      ofkept: ['red'],
      oflists: ['green'],
      ofquery: ['red'],
    });
  });

  it('still says that an item is not known, which is no null', () => {
    const items = "new List<String>{ 'Red__c', UserInfo.getName(), null }";
    const { written, joined } = fieldsRead([read('written', items), query('joined', items)]);
    expect(written).toEqual([NOT_KNOWN, 'red']);
    expect(joined).toContain(NOT_KNOWN);
  });

  it('gives a method its other items, and none where null is all it holds', () => {
    expect(
      fieldsRead([
        'void see(Swatch__c s, List<String> names) { for (String f : names) s.get(f); }',
        "void some(Swatch__c s) { see(s, new List<String>{ null, 'Red__c' }); }",
        'void none(Swatch__c s) { see(s, new List<String>{ null }); }',
        'void two(Swatch__c s, String a, String b) { for (String f : new List<String>{ a, b }) s.get(f); }',
        "void one(Swatch__c s) { two(s, null, 'Blue__c'); }",
      ]),
    ).toEqual({ some: ['red'], one: ['blue'] });
  });
});

describe('a text of a method that a call gives null for a part of (decision record 0242)', () => {
  it('names what stands beside the part, and nothing is said of the part', () => {
    const twoOf = (name: string, how: string): string =>
      `void ${name}(String a, String b) { Database.query('SELECT ' + ${how} + ' FROM Swatch__c'); }`;
    const members = [
      "void where(String f, String v) { Database.query('SELECT ' + f + ' FROM Swatch__c WHERE Blue__c = ' + v); }",
      "void ofvalue() { where('Red__c', null); }",
      'void on(String f, String v) { where(f, v); }',
      "void through() { on('Red__c', null); }",
      'void half(String f) { where(f, null); }',
      "void ofhalf() { half('Red__c'); }",
      "void maybe(String f, String v) { String text = 'SELECT ' + f + ' FROM Swatch__c';",
      "    if (v != null) text += ' WHERE ' + v.trim(); Database.query(text); }",
      "void ofcondition() { maybe('Red__c', null); }",
      "String made(String f, String v) { return 'SELECT ' + f + ' FROM Swatch__c LIMIT ' + v; }",
      "void ofmade() { Database.query(made('Red__c', null)); }",
      "String names(String f, String v) { return f + ', ' + v; }",
      "void ofcut() { Database.query('SELECT ' + names('Red__c', null).removeEnd(',') + ' FROM Swatch__c'); }",
      twoOf('beside', "a + ', ' + b"),
      "void ofbeside() { beside(null, 'Red__c'); }",
      twoOf('items', "String.join(new List<String>{ a, b }, ', ')"),
      "void ofitems() { items('Red__c', null); }",
      "void adds(List<String> names, String more) { names.add(more); Database.query('SELECT ' + String.join(names, ',')",
      "    + ' FROM Swatch__c'); }",
      "void ofadds() { adds(new List<String>{ 'Red__c' }, null); }",
      `void puts(String a, String b) { ${MAP} own = new ${MAP}(); own.put('x', new List<String>{ a, b });`,
      "    Database.query('SELECT ' + String.join(own.get('x'), ',') + ' FROM Swatch__c'); }",
      "void ofputs() { puts(null, 'Red__c'); }",
    ];
    expect(fieldsRead(members)).toEqual({
      where: ['blue'],
      ofvalue: ['red'],
      through: ['red'],
      ofhalf: ['red'],
      ofcondition: ['red'],
      ofmade: ['red'],
      ofcut: ['red'],
      ofbeside: ['red'],
      ofitems: ['red'],
      ofadds: ['red'],
      ofputs: ['red'],
    });
    expect(analysisOf(reader, members).issues).toEqual([]);
  });

  it('names nothing where the part is of a name or is the object, or where the text is no query', () => {
    const members = [
      "void part(String p, String f) { Database.query('SELECT ' + p + '__c, ' + f + ' FROM Swatch__c'); }",
      "void ofpart() { part(null, 'Red__c'); }",
      "void joint(String p, String f) { Database.query('SELECT ' + p + f + ' FROM Swatch__c'); }",
      "void ofjoint() { joint(null, 'Red__c'); }",
      'void over(String f) { joint(null, f); }',
      "void ofover() { over('Red__c'); }",
      "void named(Swatch__c s, String p) { s.get(p + '__c'); s.getSObject(p + '__r'); Type.forName(p + 'Sorter'); }",
      'void ofnamed(Swatch__c s) { named(s, null); }',
      "void object(String o, String f) { Database.query('SELECT ' + f + ' FROM ' + o); }",
      "void ofobject() { object(null, 'Red__c'); }",
      "void unsteady() { String text = 'SELECT Id FROM Swatch__c'; if (isOdd()) text = tail(null, ' = 1'); Database.query(text); }",
      'String tail(String name, String rest) { return name + rest; }',
      'void alone(String a, String b) { Database.query(a + b); }',
      'void ofalone() { alone(null, null); }',
      // Right behind a name, the word makes another name of it.
      "void ofbehind() { joint('Red__c', null); joint('Blue__c, Red__c', null); }",
      "void behind(String o, String more) { Database.query('SELECT Red__c FROM ' + o + more); }",
      "void ofobjects() { behind('Swatch__c', null); }",
      "void sorted(String f, String more) { Database.query('SELECT Id FROM Swatch__c ORDER BY Id, ' + f + more); }",
      "void ofsorted() { sorted('Red__c', null); }",
      "void path(String p, String f) { Database.query('SELECT ' + p + '__r.Name, ' + f + ' FROM Swatch__c'); }",
      "void ofpath() { path(null, 'Red__c'); }",
      "void search(String o) { Search.query('FIND {x} RETURNING ' + o + '(Id)'); }",
      'void ofsearch() { search(null); }',
      // Of an object that is none, no other part of the query is said not to be known.
      'void ofneither() { object(null, UserInfo.getName()); }',
    ];
    expect(fieldsRead(members)).toEqual({ ofpart: ['red'], ofbehind: ['blue'], ofpath: ['red'] });
    expect(notFound(members)).toEqual([]);
    expect(analysisOf(reader, members).issues).toEqual([]);
  });

  it('is made in the ways of the method that null leaves, and in no other', () => {
    /** What each of the calls names, `blue` and `green` standing for the way it takes. */
    const ways = (condition: string): string[] => {
      const members = [
        `void one(String f, String v, String b, String g) { String text; if (${condition}) text = b; else text = g;`,
        "    Database.query('SELECT ' + f + ', ' + text + ' FROM Swatch__c'); }",
        "void ofnull() { one('Red__c', null, 'Blue__c', 'Green__c'); }",
        "void ofempty() { one('Red__c', '', 'Blue__c', 'Green__c'); }",
        "void oftext() { one('Red__c', 'a', 'Blue__c', 'Green__c'); }",
      ];
      const { ofnull = [], ofempty = [], oftext = [] } = fieldsRead(members);
      return [ofnull, ofempty, oftext].map((names) => names.filter((name) => name !== 'red').join(' '));
    };
    expect(ways('v == null')).toEqual(['blue', 'green', 'green']);
    expect(ways('null == v')).toEqual(['blue', 'green', 'green']);
    expect(ways('v != null')).toEqual(['green', 'blue', 'blue']);
    expect(ways("v != null && v != ''")).toEqual(['green', 'green', 'blue']);
    expect(ways("v == null || v == ''")).toEqual(['blue', 'blue', 'green']);
    expect(ways('String.isEmpty(v)')).toEqual(['blue', 'blue', 'green']);
    expect(ways('String.isNotEmpty(v)')).toEqual(['green', 'green', 'blue']);
    // A text of white space is blank too: where the text is blank, nothing is ruled out.
    expect(ways('String.isBlank(v)')).toEqual(['blue', 'blue', 'blue green']);
    expect(ways('String.isNotBlank(v)')).toEqual(['green', 'green', 'blue green']);
    // Of a condition the analysis does not know, both ways are followed.
    expect(ways('isWanted(v)')).toEqual(['blue green', 'blue green', 'blue green']);
    expect(ways('Texts.isEmpty(v)')).toEqual(['blue green', 'blue green', 'blue green']);
  });

  it('loses no name of the way in which another value is null (decision record 0242)', () => {
    const whole = (text: string, value = 'value'): string =>
      `Database.query('SELECT ' + ${text} + ' FROM Swatch__c WHERE Grey__c = ' + ${value});`;
    const members = [
      "void own(String v) { String field = 'Red__c'; String value; if (v != null) { value = ':v'; field = 'Blue__c'; }",
      `    ${whole('field')} }`,
      "void not(String v) { String value; if (String.isNotBlank(v)) value = ':v'; String field = 'Red__c';",
      `    if (v == null) { field = 'Blue__c'; } ${whole('field')} }`,
      `void either(String v) { ${whole("(v == null ? 'Red__c' : 'Blue__c')", "(v == null ? null : ':v')")} }`,
      `void given(String f, String v) { String value; if (!String.isEmpty(v)) value = ':v'; ${whole('f')} }`,
      "void ofgiven() { given('Red__c', null); given('Blue__c', ''); }",
      "String quoted(String v) { if (v == null) return null; return ':v'; }",
      `void returned(String f, String v) { ${whole('f', 'quoted(v)')} }`,
      "void ofreturned() { returned('Red__c', null); }",
      `void flag(Boolean b, String f) { ${whole('f', "(b == null ? null : ':b')")} }`,
      "void offlag() { flag(null, 'Red__c'); }",
      "void apart(String v) { String o; String value; if (v != null) { value = ':v'; } else { o = 'Swatch__c'; }",
      "    Database.query('SELECT Red__c FROM ' + o + ' WHERE Grey__c = ' + value); }",
      "void items(Swatch__c s, String v) { for (String f : new List<String>{ v == null ? 'Red__c' : 'Blue__c',",
      "    v == null ? null : 'Green__c' }) s.get(f); }",
      "void adds(String f, String v) { List<String> names = new List<String>{ f }; String more; if (v != null) more = 'Id';",
      "    names.add(more); Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c'); }",
      "void ofadds() { adds('Red__c', null); }",
      `void unknown(String v) { String field = UserInfo.getName(); String value; if (v != null) { value = ':v'; field = 'Red__c'; }`,
      `    ${whole('field')} }`,
      // The way of a method that gives a text for null too is still chosen.
      "String chosen(String v) { return v == null ? 'Red__c' : 'Blue__c'; }",
      'void ofnull(Swatch__c s) { s.get(chosen(null)); }',
    ];
    expect(fieldsRead(members)).toEqual({
      own: ['blue', 'grey', 'red'],
      not: ['blue', 'grey', 'red'],
      either: ['blue', 'grey', 'red'],
      ...{ given: ['grey'], ofgiven: ['blue', 'red'] },
      ...{ returned: ['grey'], ofreturned: ['red'] },
      ...{ flag: ['grey'], offlag: ['red'] },
      apart: ['grey', 'red'],
      items: ['blue', 'green', 'red'],
      ofadds: ['red'],
      unknown: [NOT_KNOWN, 'grey', 'red'],
      ofnull: ['red'],
    });
  });

  it('still chooses by a text where a way gives null (decision record 0170)', () => {
    expect(
      fieldsRead([
        "static String nameOf(String kind) { if (kind == 'a') return 'Red__c'; if (kind == 'b') return 'Blue__c'; return null; }",
        "void returned(Swatch__c s) { s.get(nameOf('b')); }",
        "void chosen(Swatch__c s, String kind) { String name; if (kind == 'a') name = 'Red__c'; s.get(name); }",
        "void ofchosen(Swatch__c s) { chosen(s, 'b'); }",
        "static String either(String kind) { return kind == 'a' ? 'Red__c' : null; }",
        "void ofeither(Swatch__c s) { s.get(either('b')); }",
      ]),
    ).toEqual({ returned: ['blue'], chosen: ['red'] });
  });

  it('adds a name for each of many checks, and counts no way of them alone', () => {
    const names = ['Red__c', 'Blue__c', 'Green__c', 'Grey__c', 'Tint__c', 'Id'];
    const params = names.map((_, index) => `String p${String(index)}`).join(', ');
    const each = (check: (param: string, add: string) => string): string =>
      names.map((name, index) => check(`p${String(index)}`, `names.add('${name}');`)).join(' ');
    const members = [
      `void one(${params}) { List<String> names = new List<String>();`,
      `    ${each((param, add) => `if (${param} != null) ${add}`)}`,
      "    Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c'); }",
      `void other(${params}) { List<String> names = new List<String>();`,
      `    ${each((param, add) => `if (String.isBlank(${param})) { } else { ${add} }`)}`,
      "    Database.query('SELECT ' + String.join(names, ',') + ' FROM Swatch__c'); }",
    ];
    const all = ['blue', 'green', 'grey', 'red'];
    expect(fieldsRead(members)).toEqual({ one: all, other: all });
  });

  it('chooses for no more than 16 texts that a method hands on at one place', () => {
    const handed = (count: number): Record<string, string[]> =>
      fieldsRead([
        'void many(String f, String v) { if (v == null) return;',
        ...Array.from(
          { length: count },
          (_, index) => `    Database.query('SELECT ' + f + ' FROM Swatch__c LIMIT ${String(index + 1)}');`,
        ),
        '}',
        'void on(String f, String v) { many(f, v); }',
        "void go() { on('Red__c', null); }",
      ]);
    expect(handed(16)).toEqual({});
    // Of the others, a call is said to read what a method could read for another value.
    expect(handed(17)).toEqual({ go: ['red'] });
  });

  it('is a value of a switch, and of a flag', () => {
    const members = [
      'void one(String a, String b, String c, String v) { String text; switch on v { when null { text = a; }',
      "    when 'x' { text = b; } when else { text = c; } } Database.query('SELECT ' + text + ' FROM Swatch__c'); }",
      "void ofnull() { one('Red__c', 'Blue__c', 'Green__c', null); }",
      "void ofvalue() { one('Red__c', 'Blue__c', 'Green__c', 'x'); }",
      "void ofother() { one('Red__c', 'Blue__c', 'Green__c', 'y'); }",
      'void two(String a, String b, String c, Boolean v) { String text = v == null ? a : v ? b : c;',
      "    Database.query('SELECT ' + text + ' FROM Swatch__c'); }",
      "void noflag() { two('Red__c', 'Blue__c', 'Green__c', null); }",
      "void istrue() { two('Red__c', 'Blue__c', 'Green__c', true); }",
      "void isfalse() { two('Red__c', 'Blue__c', 'Green__c', false); }",
    ];
    expect(fieldsRead(members)).toEqual({
      ...{ ofnull: ['red'], ofvalue: ['blue'], ofother: ['green'] },
      ...{ noflag: ['red'], istrue: ['blue'], isfalse: ['green'] },
    });
  });

  it('names nothing where the code takes one name from the text', () => {
    const members = [
      'static String token(String prefix, String name) { return prefix + name; }',
      "void direct(Swatch__c s) { s.get(token(null, 'Red__c')); s.getSObject(token(null, 'Red__r')); }",
      "void object() { Schema.getGlobalDescribe().get(token(null, 'Swatch__c')); }",
      "void field() { Schema.SObjectType.Swatch__c.fields.getMap().get(token(null, 'Red__c')); }",
      "void both() { Schema.getGlobalDescribe().get(token(null, 'Swatch__c')).getDescribe().fields.getMap().get('Red__c');",
      "    Schema.getGlobalDescribe().get(UserInfo.getName() == null ? 'Swatch__c' : 'Tile__c').getDescribe().fields",
      "        .getMap().get(token(null, 'Red__c')); }",
      "void type() { Type.forName(token(null, 'Sorter')); }",
      // The word stays what it is where the text is handed on, changed or kept in a list.
      'static String outer(String name) { return token(null, name); }',
      "void on(Swatch__c s) { s.get(outer('Red__c')); }",
      "void cut(Swatch__c s) { s.get(token(null, 'Red__c').removeStart('nu')); }",
      "void joined(Swatch__c s) { s.get(String.join(new List<String>{ token(null, 'Red__c') }, ',')); }",
      'List<String> kept = new List<String>();',
      'void keep(String prefix, String name) { kept.add(prefix + name); }',
      "void fill() { keep(null, 'Red__c'); }",
      'void each(Swatch__c s) { for (String name : kept) s.get(name); }',
      "void set() { Schema.SObjectType.Swatch__c.fieldSets.getMap().get(token(null, 'Shown')); }",
      // Of a text of which more is not known, that is said.
      'void more(Swatch__c s) { s.get(token(null, UserInfo.getName())); }',
      "void inquery() { Database.query('SELECT ' + token(null, UserInfo.getName()) + '__c FROM Swatch__c'); }",
    ];
    expect(fieldsRead(members)).toEqual({ more: [NOT_KNOWN], inquery: [NOT_KNOWN] });
    // The snapshot of this test holds no such object, which `both` writes out.
    expect(notFound(members)).toEqual(['Tile__c']);
    expect(analysisOf(reader, members).issues).toEqual([]);
  });

  it('is an item that a list of the method does not get', () => {
    expect(
      fieldsRead([
        'List<String> parts = new List<String>();',
        'void add(String part) { parts.add(part); }',
        "void fill() { add('SELECT Red__c FROM Swatch__c WHERE Grey__c = 1'); add(null); add('ORDER BY Blue__c'); }",
        "void run() { Database.query(String.join(parts, ' ')); }",
      ]),
    ).toEqual({ run: ['blue', 'grey', 'red'] });
    // Beside more of the same item it is a part of the item, and the item before it stays as it is.
    expect(
      fieldsRead([
        "void two(Swatch__c s, String a, String b) { for (String f : new List<String>{ a, b + 'Blue__c' }) s.get(f); }",
        "void go(Swatch__c s) { two(s, 'Red__c', null); }",
      ]),
    ).toEqual({ go: ['red'] });
  });

  it('is a later value of a list of values, also where it is not known', () => {
    const members = [
      "void one(String f, String v) { Database.query('SELECT ' + f + ' FROM Swatch__c WHERE Blue__c IN (\\'a, (b\\', ' + v",
      "    + ')'); }",
      "void ofnull() { one('Red__c', null); }",
      "void ofname() { one('Green__c', UserInfo.getName()); }",
      "void two(String f, String v) { Database.query('SELECT ' + f + ' FROM Swatch__c WHERE Grey__c INCLUDES (\\'a\\', ' + v",
      "    + ') AND Blue__c EXCLUDES (\\'a\\', \\'b\\', ' + v + ')'); }",
      "void ofmore() { two('Red__c', null); }",
    ];
    expect(fieldsRead(members)).toEqual({
      ...{ one: ['blue'], ofnull: ['red'], ofname: ['green'] },
      ...{ two: ['blue', 'grey'], ofmore: ['red'] },
    });
  });

  it('is said with the text where that is no query for another reason', () => {
    const members = [
      "void list(String f, String v) { Database.query(f + ', Blue__c ' + v); }",
      "void oflist() { list('Red__c', null); }",
    ];
    expect(fieldsRead(members)).toEqual({});
    const said = analysisOf(reader, members).issues;
    expect(said.map(({ code, componentKey }) => [code, componentKey])).toEqual([
      ['PATH_NOT_FOLLOWED', 'ApexClass:sorter#method:oflist()'],
    ]);
    // Every character of the text is known, and it is said where it starts.
    expect(said.map(({ message }) => message)).toEqual([expect.not.stringContaining('only in part')]);
    expect(said.map(({ details }) => details?.['column'])).toEqual(["void oflist() { list('R".length]);
  });

  it('is said not to be known where another call gives a text that is not', () => {
    expect(
      fieldsRead([
        "void two(String a, String b) { Database.query('SELECT ' + a + ', ' + b + ' FROM Swatch__c'); }",
        "void none() { two(null, 'Red__c'); }",
        "void some() { two(UserInfo.getName(), 'Red__c'); }",
      ]),
    ).toEqual({ none: ['red'], some: [NOT_KNOWN, 'red'] });
  });

  it('is an argument of String.format as well', () => {
    const format = (value: string): string =>
      `String.format('SELECT {0}, {1}, Blue__c FROM Swatch__c WHERE Grey__c = {1}', new List<String>{ 'Red__c', ${value} })`;
    expect(
      fieldsRead([
        `void written() { Database.query(${format('null')}); }`,
        `void handed(String v) { Database.query(${format('v')}); }`,
        'void go() { handed(null); }',
      ]),
    ).toEqual({ written: ['blue', 'grey', 'red'], handed: ['blue', 'grey', 'red'] });
  });
});

describe('a map of texts to lists that a variable of a class holds', () => {
  it('holds the keys that another variable holds, and gives a call nothing for a key that no code gives a list', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        "Set<String> kinds = new Set<String>{ 'c', 'd' };",
        "void fill() { for (String kind : kinds) lists.put(kind, new List<String>{ 'Blue__c' }); }",
        read('ofc', "lists.get('c')"),
        'void use(Swatch__c s, String key) { for (String name : lists.get(key)) s.get(name); }',
        "void ofa(Swatch__c s) { use(s, 'a'); }",
        "void ofb(Swatch__c s) { use(s, 'b'); }",
        "void ask(String key) { Database.query('SELECT ' + String.join(lists.get(key), ',') + ' FROM Swatch__c'); }",
        "void queriesa() { ask('a'); }",
        "void queriesb() { ask('b'); }",
        // As of a map of the member, a key that the member writes itself and that gives no list is not said to be one.
        read('written', "lists.get('b')"),
      ]),
    ).toEqual({ ofa: ['red'], queriesa: ['red'], ofc: ['blue'], written: [NOT_KNOWN] });
  });

  it('holds under a key only what can go with it', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}();`,
        // Nothing calls it, and yet a kind that gives the one key does not give the other name.
        'void put(String kind) {',
        "    String key = kind == 'warm' ? 'a' : 'b';",
        "    String name = kind == 'warm' ? 'Red__c' : 'Blue__c';",
        '    lists.put(key, new List<String>{ name });',
        '}',
        read('ofa', "lists.get('a')"),
        read('ofb', "lists.get('b')"),
      ]),
    ).toEqual({ ofa: ['red'], ofb: ['blue'] });
    // No known call makes the method put a list there, so a call reads nothing by the key.
    expect(
      fieldsRead(
        [
          `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
          "public void stow(String kind) { if (kind == 'warm') lists.put('b', new List<String>{ 'Blue__c' }); }",
          'void use(Swatch__c s, String key) { for (String name : lists.get(key)) s.get(name); }',
          "void ofa(Swatch__c s) { use(s, 'a'); }",
          "void ofb(Swatch__c s) { use(s, 'b'); }",
        ],
        { Deeper: ['public class Deeper {', "    void go(Sorter one) { one.stow('cold'); }", '}'] },
      ),
    ).toEqual({ ofa: ['red'] });
    // Nothing that a key without a list would give is put into another list.
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Blue' } };`,
        "List<String> all = new List<String>{ 'Red__c' };",
        "void put() { for (String one : lists.get('b')) all.add(one + '__c'); }",
        read('ofall', 'all'),
      ]),
    ).toEqual({ ofall: ['red'] });
  });

  it('holds under each key what the members of the class put there', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>() };`,
        `static ${MAP} later;`,
        "void add() { lists.get('b').add('Blue__c'); lists.get('a').addAll(new List<String>{ 'Grey__c' }); }",
        "List<String> other = new List<String>{ 'Grey__c' };",
        "void copy() { lists.get('b').addAll(other); }",
        "void give() { lists.put('c', new List<String>{ 'Green__c' }); lists.put('d', new List<String>(lists.get('c'))); }",
        `static void start() { if (later == null) later = new ${MAP}(); later.put('a', new List<String>{ 'Blue__c' }); }`,
        read('ofa', "lists.get('a')"),
        read('ofb', "lists.get('b')"),
        read('ofother', 'other'),
        read('ofc', "this.lists.get('c')"),
        read('ofd', "lists.get('d')"),
        read('oflater', "later.get('a')"),
        query('asked', "lists.get('a')"),
      ]),
    ).toEqual({
      ofa: ['grey', 'red'],
      ofb: ['blue', 'grey'],
      ofother: ['grey'],
      ofc: ['green'],
      ofd: ['green'],
      oflater: ['blue'],
      asked: ['grey', 'red'],
    });
  });

  it('gives a method the list of the key that its call gives it', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>{ 'Blue__c' } };`,
        'void use(Swatch__c s, String key) { for (String name : lists.get(key)) s.get(name); }',
        "void go(Swatch__c s) { use(s, 'a'); }",
        "void ask(String key) { Database.query('SELECT ' + String.join(lists.get(key), ',') + ' FROM Swatch__c'); }",
        "void two() { ask('b'); }",
        // A key that is not known: any of the lists, or none.
        'void any(Swatch__c s) { use(s, s.Name); }',
        'void put(String key, String name) { lists.get(key).add(name); }',
        "void fill() { put('a', 'Grey__c'); }",
      ]),
    ).toEqual({ go: ['grey', 'red'], two: ['blue'], any: [NOT_KNOWN] });
  });

  it('gives it the lists that two maps hold under one key, also where the rounds of a loop hand them on', () => {
    expect(
      fieldsRead([
        `${MAP} warm = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        `${MAP} cold = new ${MAP}{ 'a' => new List<String>{ 'Blue__c' } };`,
        'void use(Swatch__c s, String key) {',
        "    String now = 'Grey__c'; String next = 'Grey__c'; String last = 'Grey__c';",
        '    for (String name : warm.get(key)) next = name;',
        '    for (String name : cold.get(key)) last = name;',
        '    for (Integer i = 0; i < 3; i++) { s.get(now); now = next; next = last; }',
        '}',
        "void go(Swatch__c s) { use(s, 'a'); }",
      ]),
    ).toEqual({ use: ['grey'], go: ['blue', 'red'] });
  });

  it('gives each way of a text the list of the key that the way is made for', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>{ 'Blue__c' } };`,
        'void ask(String key) {',
        "    String text = key == 'a'",
        "        ? 'SELECT ' + String.join(lists.get(key), ',') + ' FROM Swatch__c'",
        "        : 'SELECT Name, ' + String.join(lists.get(key), ',') + ' FROM Swatch__c';",
        '    Database.query(text);',
        '}',
        "void go(Boolean warm) { ask(warm ? 'a' : 'b'); }",
        "void show(String key) { Database.query('SELECT ' + String.join(lists.get(key), ',') + ' FROM Swatch__c'); }",
        "void one(Boolean warm) { show(warm ? 'a' : 'b'); }",
        'void two() { one(true); }',
      ]),
    ).toEqual({ go: ['blue', 'red'], one: ['red'] });
  });

  it('is filled by a method that it is handed to, with the names that records of custom metadata hold', () => {
    expect(
      fieldsRead([
        `${MAP} warm = new ${MAP}();`,
        `${MAP} cold = new ${MAP}();`,
        "public Sorter() { stow('warm', warm); stow('cold', cold); }",
        `static void stow(String hue, ${MAP} into) {`,
        '    for (Tint_Rule__mdt rule : rulesOf(hue)) {',
        '        if (!into.containsKey(rule.Of__c)) into.put(rule.Of__c, new List<String>());',
        '        into.get(rule.Of__c).add(rule.Aim__c);',
        '    }',
        '}',
        'static List<Tint_Rule__mdt> rulesOf(String hue) {',
        '    return [SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE Hue__c = :hue];',
        '}',
        read('ofwarm', "warm.get('Swatch__c')"),
        read('ofcold', "cold.get('Swatch__c')"),
        "void go() { ask('Swatch__c'); }",
        "void ask(String kind) { Database.query('SELECT ' + String.join(warm.get(kind), ',') + ' FROM ' + kind); }",
      ]),
    ).toEqual({ ofwarm: ['red'], ofcold: ['blue'], go: ['red'] });
  });

  it('holds under a key what is put there where the code changes the key', () => {
    expect(
      fieldsRead([
        `${MAP} lower = new ${MAP}();`,
        `${MAP} cut = new ${MAP}();`,
        `${MAP} helped = new ${MAP}();`,
        `${MAP} looped = new ${MAP}();`,
        "List<String> kinds = new List<String>{ 'Red', 'Grey' };",
        'void putLower(String key, String name) { lower.put(key.toLowerCase(), new List<String>{ name }); }',
        "void putCut(String key, String name) { cut.put(key.removeEnd('_old').removeStart('a.').trim(), new List<String>{ name }); }",
        'static String tidy(String key) { return key.trim().toUpperCase(); }',
        'void putHelped(String key, String name) { helped.put(tidy(key), new List<String>{ name }); }',
        "void putLooped() { for (String kind : kinds) looped.put(kind.toLowerCase(), new List<String>{ 'Grey__c' }); }",
        "void go() { putLower('Warm', 'Red__c'); putCut('a.warm _old', 'Blue__c'); putHelped(' warm', 'Green__c'); }",
        read('oflower', "lower.get('warm')"),
        read('ofcut', "cut.get('warm')"),
        read('ofhelped', "helped.get('WARM')"),
        read('oflooped', "looped.get('grey')"),
        // A key that the reading method changes itself is the one that its call gives, changed (decision record 0259).
        'void use(Swatch__c s, String key) { for (String f : lower.get(key.toLowerCase())) s.get(f); }',
        "void uses(Swatch__c s) { use(s, 'WARM'); }",
      ]),
    ).toEqual({ oflower: ['red'], ofcut: ['blue'], ofhelped: ['green'], oflooped: ['grey'], use: ['red'] });
  });

  it('says that an item is not known where the key is a parameter that is no text', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'warm' => new List<String>{ 'Grey__c' } };`,
        `static ${MAP} fixed = new ${MAP}{ 'warm' => new List<String>{ 'Red__c' } };`,
        "List<String> copied = new List<String>{ 'Blue__c' };",
        "void take(Object key) { lists.put((String) key, new List<String>{ 'Red__c' }); }",
        // Of the list of such a key too: the method that copies it does not know which one it is.
        'void copy(Object key) { copied.addAll(fixed.get((String) key)); }',
        "void go() { take('warm'); copy('warm'); }",
        read('ofwarm', "lists.get('warm')"),
        read('ofcopied', 'copied'),
      ]),
    ).toEqual({ ofwarm: [NOT_KNOWN, 'grey'], ofcopied: [NOT_KNOWN, 'blue'] });
  });

  it('says that an item is not known where a method makes the key of its parameter and hands it on', () => {
    const members = (key: string): string[] => [
      `static ${MAP} lists = new ${MAP}{ 'warm' => new List<String>{ 'Red__c' } };`,
      'void use(Swatch__c s, String key) { for (String f : lists.get(key)) s.get(f); }',
      `void hand(Swatch__c s, String key) { use(s, ${key}); }`,
      "void go(Swatch__c s) { hand(s, 'warm'); }",
    ];
    for (const key of ['key', "key + ''"]) expect([key, fieldsRead(members(key))]).toEqual([key, { go: ['red'] }]);
    for (const key of ['key.toLowerCase()', "'w' + key", "key.removeStart('x')"]) {
      expect([key, fieldsRead(members(key))]).toEqual([key, { hand: [NOT_KNOWN] }]);
    }
  });

  it('is not followed where the class puts a list under null', () => {
    const members = (key: string): string[] => [
      `${MAP} lists = new ${MAP}{ 'warm' => new List<String>{ 'Red__c' } };`,
      `void go() { lists.put(${key}, new List<String>{ 'Blue__c' }); }`,
      'void use(Swatch__c s, String key) { for (String f : lists.get(key)) s.get(f); }',
      'void uses(Swatch__c s) { use(s, null); }',
    ];
    expect(fieldsRead(members('null'))).toEqual({ use: [NOT_KNOWN] });
    // No text finds what stands under `null`, and nothing of another key is taken for it.
    expect(fieldsRead(members("'cold'"))).toEqual({});
    // What a map of the member itself holds is known up to there.
    expect(
      fieldsRead([
        'void go(Swatch__c s) {',
        `    ${MAP} lists = new ${MAP}{ 'warm' => new List<String>{ 'Red__c' } };`,
        "    for (String f : lists.get('warm')) s.get(f);",
        "    lists.put(null, new List<String>{ 'Blue__c' });",
        '}',
      ]),
    ).toEqual({ go: ['red'] });
  });

  it('says that an item is not known where something is put under a key that is not', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        `${MAP} given = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        "void put(Swatch__c s) { lists.put(s.Name, new List<String>{ 'Blue__c' }); }",
        `void all(${MAP} other) { given.putAll(other); }`,
        read('oflists', "lists.get('a')"),
        read('ofgiven', "given.get('a')"),
      ]),
    ).toEqual({ oflists: [NOT_KNOWN, 'red'], ofgiven: [NOT_KNOWN] });
  });
});

describe('a variable of a class that other code can fill', () => {
  it('is not followed where the class lets its list go', () => {
    expect(
      fieldsRead([
        "List<String> named = new List<String>{ 'Red__c' };",
        "void alias() { List<String> other = named; other.add('Blue__c'); }",
        "List<String> given = new List<String>{ 'Red__c' };",
        'List<String> gives() { return given; }',
        'List<String> taken;',
        'void take(List<String> names) { taken = names; }',
        "void go() { take(new List<String>{ 'Red__c' }); }",
        "List<String> kept = new List<String>{ 'Red__c' };",
        'Sorter(List<String> names) { taken = names; }',
        'Sorter other() { return new Sorter(kept); }',
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        "void list() { List<String> one = lists.get('a'); one.add('Blue__c'); }",
        `${MAP} removed = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        "void out() { List<String> one = removed.remove('a'); one.add('Blue__c'); removed.put('a', one); }",
        "List<String> changed = new List<String>{ 'Red__c' };",
        "void change() { changed[0] = 'Blue__c'; }",
        "List<String> other = new List<String>{ 'Red__c' };",
        'Sorter me() { return this; }',
        "void give() { me().other = new List<String>{ 'Blue__c' }; }",
        read('ofnamed', 'named'),
        read('ofgiven', 'given'),
        read('oftaken', 'taken'),
        read('ofkept', 'kept'),
        read('oflists', "lists.get('a')"),
        read('ofremoved', "removed.get('a')"),
        read('ofchanged', 'changed'),
        read('ofother', 'other'),
      ]),
    ).toEqual({
      ofnamed: [NOT_KNOWN],
      ofgiven: [NOT_KNOWN],
      oftaken: [NOT_KNOWN],
      ofkept: [NOT_KNOWN],
      oflists: [NOT_KNOWN],
      ofremoved: [NOT_KNOWN],
      ofchanged: [NOT_KNOWN],
      ofother: [NOT_KNOWN],
    });
  });

  it('is not followed where another file changes it, or a class that extends its class uses it', () => {
    const members = [
      "public List<String> open = new List<String>{ 'Red__c' };",
      "public static List<String> shared = new List<String>{ 'Red__c' };",
      "protected List<String> handed = new List<String>{ 'Red__c' };",
      "@TestVisible private List<String> tested = new List<String>{ 'Red__c' };",
      "private List<String> hidden = new List<String>{ 'Red__c' };",
      read('ofopen', 'open'),
      read('ofshared', 'shared'),
      read('ofhanded', 'handed'),
      read('oftested', 'tested'),
      read('ofhidden', 'hidden'),
    ];
    const known = {
      ofopen: ['red'],
      ofshared: ['red'],
      ofhanded: ['red'],
      oftested: ['red'],
      ofhidden: ['red'],
    };
    expect(fieldsRead(members)).toEqual(known);
    expect(
      fieldsRead(members, {
        Deeper: ['public class Deeper extends Sorter {', "    void go() { this.handed.add('Blue__c'); }", '}'],
        Trunk: [
          'public class Trunk {',
          "    void go(Sorter one) { one.open.add('Blue__c'); one.tested.clear(); }",
          "    static void two() { Sorter.shared = new List<String>{ 'Blue__c' }; }",
          // Only code of its own file sees a private variable: this one is of another class.
          "    void three(Chest one) { one.hidden.add('Blue__c'); }",
          '}',
        ],
        Chest: ['public class Chest { public List<String> hidden = new List<String>(); }'],
      }),
    ).toEqual({ ...known, ofopen: [NOT_KNOWN], ofshared: [NOT_KNOWN], ofhanded: [NOT_KNOWN], oftested: [NOT_KNOWN] });
    // Also of a class that extends one that extends it.
    expect(
      fieldsRead(members, {
        Straw: ['public virtual class Straw extends Sorter { }'],
        Husks: ['public class Husks extends Straw { void go(String name) { handed.add(name); } }'],
      }),
    ).toEqual({ ...known, ofhanded: [NOT_KNOWN] });
  });

  it('is not followed where it is global or offered by an annotation, also as a property', () => {
    expect(
      fieldsRead([
        "global List<String> held { get; set; } { held = new List<String>{ 'Red__c' }; }",
        "List<String> kept { get; set; } { kept = new List<String>{ 'Red__c' }; }",
        "global List<String> everywhere = new List<String>{ 'Red__c' };",
        "@AuraEnabled public List<String> offered = new List<String>{ 'Red__c' };",
        read('ofheld', 'held'),
        read('ofkept', 'kept'),
        read('ofeverywhere', 'everywhere'),
        read('ofoffered', 'offered'),
      ]),
    ).toEqual({ ofheld: [NOT_KNOWN], ofkept: ['red'], ofeverywhere: [NOT_KNOWN], ofoffered: [NOT_KNOWN] });
  });

  it('can hold more where JSON can make an object of its class', () => {
    expect(
      fieldsRead(
        [
          "List<String> all = new List<String>{ 'Red__c' };",
          "static List<String> shared = new List<String>{ 'Blue__c' };",
          read('ofall', 'all'),
          read('ofshared', 'shared'),
        ],
        {
          Deeper: [
            'public class Deeper {',
            '    List<Sorter> sorters;',
            '    static Deeper of(String body) { return (Deeper) JSON.deserialize(body, Deeper.class); }',
            '}',
          ],
        },
      ),
    ).toEqual({ ofall: [NOT_KNOWN, 'red'], ofshared: ['blue'] });
  });

  it('can hold more where a text names a class inside of another one for JSON to make', () => {
    /** Whether the class inside says of its own list that it can hold more. */
    const isOpen = (name: string): boolean =>
      analysisOf(reader, [
        'class Straw {',
        "    List<String> all = new List<String>{ 'Red__c' };",
        `    ${read('go', 'all')}`,
        '}',
        `static Object of(String body) { return JSON.deserialize(body, Type.forName('${name}')); }`,
      ]).components.some(
        ({ key, references }) =>
          key.includes('inner:straw/method:go(') && references.some(({ confidence }) => confidence === 'possible'),
      );
    expect(['Sorter.Straw', 'Sorter', 'Deeper.Straw'].filter(isOpen)).toEqual(['Sorter.Straw']);
  });

  it('can hold more where JSON makes an object of a class that extends its class, or that a text names', () => {
    const members = ["List<String> all = new List<String>{ 'Red__c' };", read('ofall', 'all')];
    const other = (method: string): Record<string, string[]> => ({
      Deeper: ['public class Deeper extends Sorter { }'],
      Straw: ['global class Straw {', `    ${method}`, '}'],
    });
    for (const [method, more] of [
      ['static Object of(String body) { return JSON.deserialize(body, Deeper.class); }', true],
      ["static Object of(String body) { return JSON.deserialize(body, Type.forName('Sorter')); }", true],
      ['static Object of(String body) { return JSON.deserialize(body, Type.forName(Sorter.class.getName())); }', true],
      ["static Object of(String body) { return JSON.deserialize(body, Type.forName('Deeper')); }", true],
      // Salesforce makes the parameters of these of a request.
      ['@RemoteAction global static void take(Sorter one) { }', true],
      ['@HttpPost global static void take(List<Deeper> several) { }', true],
      ...['Get', 'Put', 'Patch', 'Delete'].map(
        (one) => [`@Http${one} global static void take(Sorter one) { }`, true] as const,
      ),
      ['global static void take(Sorter one) { }', false],
      ['static Object of(String body) { return JSON.deserialize(body, Straw.class); }', false],
    ] as const) {
      expect([method, fieldsRead(members, other(method))]).toEqual([
        method,
        { ofall: more ? [NOT_KNOWN, 'red'] : ['red'] },
      ]);
    }
  });

  it('is not followed where a web service offers it', () => {
    expect(
      fieldsRead(["webservice List<String> offered = new List<String>{ 'Red__c' };", read('ofoffered', 'offered')]),
    ).toEqual({ ofoffered: [NOT_KNOWN] });
  });
});
