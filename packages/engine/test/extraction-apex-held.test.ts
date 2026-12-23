/**
 * What a variable of a class holds that only the code of its class fills: a list or a set of texts, or a map of texts
 * to such lists (decision record 0235).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const fieldsRead = (members: readonly string[], more?: Readonly<Record<string, readonly string[]>>) =>
  fieldsReadBy(reader, members, more);

const MAP = 'Map<String, List<String>>';
/** A method that reads the field of each name of a list. */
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
      // Another file gives it to an object of its own, which can be another one than the object that reads it.
      ofall: ['(a field that is not known)', 'red'],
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
        'Sorter(List<String> names) { }',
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

  it('is not followed where it is a property, global or offered by an annotation', () => {
    expect(
      fieldsRead([
        "List<String> held { get; set; } { held = new List<String>{ 'Red__c' }; }",
        "global List<String> everywhere = new List<String>{ 'Red__c' };",
        "@AuraEnabled public List<String> offered = new List<String>{ 'Red__c' };",
        read('ofheld', 'held'),
        read('ofeverywhere', 'everywhere'),
        read('ofoffered', 'offered'),
      ]),
    ).toEqual({ ofheld: [NOT_KNOWN], ofeverywhere: [NOT_KNOWN], ofoffered: [NOT_KNOWN] });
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
});
