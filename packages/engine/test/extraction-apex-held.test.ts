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
        ],
        {
          Deeper: [
            'public class Deeper {',
            "    void go(Sorter one) { one.take('Blue__c'); Sorter.share('Blue__c'); }",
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
});

describe('a map of texts to lists that a variable of a class holds', () => {
  it('holds under each key what the members of the class put there', () => {
    expect(
      fieldsRead([
        `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>() };`,
        `static ${MAP} later;`,
        "void add() { lists.get('b').add('Blue__c'); lists.get('a').addAll(new List<String>{ 'Grey__c' }); }",
        "void give() { lists.put('c', new List<String>{ 'Green__c' }); lists.put('d', new List<String>(lists.get('c'))); }",
        `static void start() { if (later == null) later = new ${MAP}(); later.put('a', new List<String>{ 'Blue__c' }); }`,
        read('ofa', "lists.get('a')"),
        read('ofb', "lists.get('b')"),
        read('ofc', "this.lists.get('c')"),
        read('ofd', "lists.get('d')"),
        read('oflater', "later.get('a')"),
        query('asked', "lists.get('a')"),
      ]),
    ).toEqual({
      ofa: ['grey', 'red'],
      ofb: ['blue'],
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
        read('ofnamed', 'named'),
        read('ofgiven', 'given'),
        read('oftaken', 'taken'),
        read('ofkept', 'kept'),
        read('oflists', "lists.get('a')"),
        read('ofremoved', "removed.get('a')"),
        read('ofchanged', 'changed'),
      ]),
    ).toEqual({
      ofnamed: [NOT_KNOWN],
      ofgiven: [NOT_KNOWN],
      oftaken: [NOT_KNOWN],
      ofkept: [NOT_KNOWN],
      oflists: [NOT_KNOWN],
      ofremoved: [NOT_KNOWN],
      ofchanged: [NOT_KNOWN],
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
