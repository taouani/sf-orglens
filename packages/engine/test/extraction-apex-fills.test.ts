/**
 * A method that adds to a list, or to the lists of a map, that it is handed: what the caller holds after the call, and
 * what a method makes of a map it is handed (decision record 0231).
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
/** Reads the field of each name of a list. */
const each = (list: string): string => `for (String name : ${list}) s.get(name);`;
/** A method that declares a list `all`, does `body`, and reads the field of each name of the list. */
const list = (name: string, body: string, items = ''): string =>
  `void ${name}(Swatch__c s) { List<String> all = new List<String>{ ${items} }; ${body} ${each('all')} }`;
/** A method that declares a map `lists`, does `body`, and reads the field of each name of the list of `key`. */
const map = (name: string, body: string, key = "'a'"): string =>
  `void ${name}(Swatch__c s) { ${MAP} lists = new ${MAP}(); ${body} ${each(`lists.get(${key})`)} }`;
/** The form a class writes most: a method that puts a text in the list of a key, which it makes where there is none. */
const STOW = [
  `static void stow(${MAP} into, String key, String name) {`,
  '    if (!into.containsKey(key)) into.put(key, new List<String>());',
  '    into.get(key).add(name);',
  '}',
];

describe('a method that adds to a list it is handed', () => {
  it('leaves in the list of the caller what it adds, with what the call gives it', () => {
    expect(
      fieldsRead([
        "static void addRed(List<String> into) { into.add('Red__c'); }",
        'static void addThis(List<String> into, String name) { into.add(name); }',
        'static void addAllOf(List<String> into, List<String> names) { into.addAll(names); }',
        "static void addToSet(Set<String> into) { into.add('Grey__c'); }",
        list('own', 'addRed(all);'),
        list('besides', 'addRed(all);', "'Blue__c'"),
        list('given', "addThis(all, 'Green__c');"),
        list('twice', "addThis(all, 'Green__c'); addThis(all, 'Grey__c');"),
        list('more', "addAllOf(all, new List<String>{ 'Green__c', 'Grey__c' });"),
        // The names of a list the call gives beside one of the method's own.
        'static void addBoth(List<String> into, List<String> names) {',
        "    List<String> both = new List<String>{ 'Red__c' };",
        '    both.addAll(names);',
        '    into.addAll(both);',
        '}',
        // A list whose items are not known, beside one the caller knows.
        `void vague(Swatch__c s, List<String> names) { List<String> all = new List<String>{ 'Blue__c' }; addAllOf(all, names); ${each('all')} }`,
        list('abreast', "addBoth(all, new List<String>{ 'Green__c' });"),
        list('empty', 'addAllOf(all, new List<String>());', "'Blue__c'"),
        list('byclass', "Sorter.addThis(all, 'Blue__c');"),
        list('bythis', "this.lift(all, 'Blue__c');"),
        'void lift(List<String> into, String name) { into.add(name); }',
        `void set(Swatch__c s) { Set<String> all = new Set<String>(); addToSet(all); ${each('all')} }`,
        list('before', `${each('all')} all = new List<String>(); addRed(all);`, "'Blue__c'"),
      ]),
    ).toEqual({
      own: ['red'],
      besides: ['blue', 'red'],
      given: ['green'],
      twice: ['green', 'grey'],
      more: ['green', 'grey'],
      vague: [NOT_KNOWN, 'blue'],
      abreast: ['green', 'red'],
      empty: ['blue'],
      byclass: ['blue'],
      bythis: ['blue'],
      set: ['grey'],
      before: ['blue', 'red'],
    });
  });

  it('leaves what the way the call chooses adds, also where the method ends early', () => {
    expect(
      fieldsRead([
        'static void byKind(List<String> into, String kind) {',
        "    if (kind == 'warm') { into.add('Red__c'); return; }",
        "    into.add('Blue__c');",
        '}',
        'static void byFlag(List<String> into, Boolean warm) {',
        "    if (warm) into.add('Red__c'); else into.add('Blue__c');",
        '}',
        'static void orStop(List<String> into, Swatch__c s) {',
        "    into.add('Red__c');",
        "    if (s.Name == null) { into.add('Blue__c'); throw new AuraHandledException('x'); }",
        '}',
        'static void perhaps(List<String> into, Swatch__c s) {',
        "    if (s.Name == null) into.add('Blue__c');",
        '}',
        // Both ways end the method.
        'static void byWay(List<String> into, String kind) {',
        "    if (kind == 'warm') { into.add('Red__c'); return; }",
        "    else { into.add('Blue__c'); return; }",
        '}',
        list('oneway', "byWay(all, 'warm');"),
        list('otherway', "byWay(all, 'cold');"),
        // The calls of the method that hands its parameter on give one of the kinds only.
        `private void given(Swatch__c s, String kind) { List<String> all = new List<String>(); byKind(all, kind); ${each('all')} }`,
        "void gives(Swatch__c s) { given(s, 'warm'); }",
        list('warm', "byKind(all, 'warm');"),
        list('cold', "byKind(all, 'cold');"),
        list('lit', 'byFlag(all, true);'),
        list('unlit', 'byFlag(all, false);'),
        list('caught', 'try { orStop(all, s); } catch (Exception e) { System.debug(e); }'),
        list('maybe', 'perhaps(all, s);', "'Red__c'"),
        list('either', "byKind(all, s.Name == null ? 'warm' : 'cold');"),
      ]),
    ).toEqual({
      oneway: ['red'],
      otherway: ['blue'],
      given: ['red'],
      warm: ['red'],
      cold: ['blue'],
      lit: ['red'],
      unlit: ['blue'],
      caught: ['blue', 'red'],
      maybe: ['blue', 'red'],
      either: ['blue', 'red'],
    });
  });

  it('hands the list on, and says of its own reading what it added itself', () => {
    expect(
      fieldsRead([
        'static void outer(List<String> into, String name) { inner(into, name); }',
        "static void inner(List<String> into, String name) { into.add(name); into.add('Grey__c'); }",
        `static void readsToo(List<String> into, Swatch__c s) { into.add('Green__c'); ${each('into')} }`,
        // What the method adds after it read the list is not of what it read.
        `static void readsFirst(List<String> into, Swatch__c s, String name) { ${each('into')} into.add(name); }`,
        "void before(Swatch__c s) { List<String> all = new List<String>{ 'Blue__c' }; readsFirst(all, s, 'Red__c'); }",
        list('onward', "outer(all, 'Red__c');"),
        'void both(Swatch__c s) {',
        "    List<String> all = new List<String>{ 'Blue__c' };",
        '    readsToo(all, s);',
        '}',
      ]),
    ).toEqual({
      before: ['blue'],
      onward: ['grey', 'red'],
      // The name the method adds is its own to report, and the one the call gives the caller's.
      readstoo: ['green'],
      both: ['blue'],
    });
  });

  it('leaves in the list what any method can add that can run for the call', () => {
    expect(
      fieldsRead(
        [
          "public virtual void fill(List<String> into) { into.add('Red__c'); }",
          list('own', 'fill(all);'),
          // The types do not tell which of the two runs.
          "static void pick(List<String> into, Id one) { into.add('Green__c'); }",
          "static void pick(List<String> into, Swatch__c one) { into.add('Grey__c'); }",
          list('unsure', 'pick(all, null);'),
        ],
        {
          Deeper: [
            'public class Deeper extends Sorter {',
            "public override void fill(List<String> into) { into.add('Blue__c'); }",
            '}',
          ],
        },
      ),
    ).toEqual({ own: ['blue', 'red'], unsure: ['green', 'grey'] });
  });

  it('adds in each round of a loop, and leaves a list the round makes anew to the round', () => {
    expect(
      fieldsRead([
        'static void addThis(List<String> into, String name) { into.add(name); }',
        list('rounds', "for (String one : new List<String>{ 'Red__c', 'Blue__c' }) addThis(all, one);"),
        'void anew(Swatch__c s) {',
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        '        List<String> all = new List<String>();',
        '        addThis(all, one);',
        `        ${each('all')}`,
        '    }',
        '}',
        // A method that only reads the list leaves it as it is, and the later rounds with it.
        `static void show(Swatch__c s, List<String> of) { ${each('of')} }`,
        list(
          'shown',
          `for (Integer i = 0; i < 2; i++) { ${each('all')} show(s, all); } for (String one : new List<String>{ 'x', 'y' }) show(s, all);`,
          "'Grey__c'",
        ),
        // A later round reads what this one adds (decision record 0232).
        'void later(Swatch__c s) {',
        '    List<String> all = new List<String>();',
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        `        ${each('all')}`,
        '        addThis(all, one);',
        '    }',
        '}',
      ]),
    ).toEqual({ rounds: ['blue', 'red'], anew: ['blue', 'red'], shown: ['grey'], later: ['blue', 'red'] });
  });

  it('leaves what the rounds of a loop did before the one in which the method ends', () => {
    expect(
      fieldsRead([
        'static void until(List<String> into, Swatch__c s) {',
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        '        if (s.Name == one) return;',
        '        into.add(one);',
        '    }',
        "    into.add('Grey__c');",
        '}',
        // After the loop the key holds another list, so what the rounds put there shows only where one ends early.
        `static void untilOf(${MAP} into, String kind, Swatch__c s) {`,
        "    into.put('a', new List<String>());",
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        "        if (kind == 'none') return;",
        '        if (s.Name == one) return;',
        "        into.get('a').add(one);",
        '    }',
        "    into.put('a', new List<String>{ 'Grey__c' });",
        '}',
        list('go', 'until(all, s);'),
        map('of', "untilOf(lists, 'some', s);"),
        // A call of this kind ends the method in the first round, or after a loop that has none.
        map('none', "untilOf(lists, 'none', s);"),
      ]),
    ).toEqual({ go: ['blue', 'grey', 'red'], of: ['blue', 'grey', 'red'], none: ['grey'] });
  });

  it('is not followed where the method can change the list or keep it otherwise', () => {
    const lost = (method: readonly string[], call = 'fill(all);'): Record<string, string[]> =>
      fieldsRead(['static List<String> held;', ...method, list('go', `${call} System.debug(held);`, "'Grey__c'")]);
    const go = [NOT_KNOWN];
    expect(lost(["static void fill(List<String> into) { into.clear(); into.add('Red__c'); }"])).toEqual({ go });
    expect(lost(['static void fill(List<String> into) { into.remove(0); }'])).toEqual({ go });
    expect(lost(["static void fill(List<String> into) { into.add(0, 'Red__c'); }"])).toEqual({ go });
    expect(lost(["static void fill(List<String> into) { into.add('Red__c'); held = into; }"])).toEqual({ go });
    expect(lost(["static void fill(List<String> into) { into = new List<String>(); into.add('Red__c'); }"])).toEqual({
      go,
    });
    expect(lost(["static List<String> fill(List<String> into) { into.add('Red__c'); return into; }"])).toEqual({ go });
    expect(lost(["static void fill(List<String> into) { into.add('Red__c'); Elsewhere.show(into); }"])).toEqual({ go });
    // One list under two names.
    expect(
      lost(
        ["static void fill(List<String> one, List<String> two) { one.add('Red__c'); two.add('Blue__c'); }"],
        'fill(all, all);',
      ),
    ).toEqual({ go });
    // A method of the same name and number of arguments that keeps the list, which the types rule out.
    expect(
      lost(
        [
          "static void fill(List<String> into, Integer count) { into.add('Red__c'); }",
          'static void fill(List<String> into, String name) { held = into; }',
        ],
        'fill(all, 1);',
      ),
    ).toEqual({ go });
    // A call on a value of no class that is known here, and a constructor.
    expect(lost(["void fill(List<String> into) { into.add('Red__c'); }"], 'made().fill(all);')).toEqual({ go });
    expect(lost(["class Chest { Chest(List<String> into) { into.add('Red__c'); } }"], 'new Chest(all);')).toEqual({
      go,
    });
  });

  it('is followed where the method only shows the list (decision record 0258)', () => {
    const fill = "static void fill(List<String> into) { into.add('Red__c'); System.debug(LoggingLevel.INFO, into); }";
    expect(fieldsRead([fill, list('go', 'fill(all); System.debug(all);', "'Grey__c'")])).toEqual({
      go: ['grey', 'red'],
    });
  });

  it('is followed where the call is made on a value whose class the code says (decision record 0258)', () => {
    const fill = "Sorter fill(List<String> into) { into.add('Red__c'); return this; }";
    const calls = [
      'new Sorter().fill(all);',
      'Sorter one = new Sorter(); one.fill(all);',
      'made().fill(all);',
      'kept.fill(all);',
      'this.kept.fill(all);',
      '((Sorter) made()).fill(all);',
      'new Sorter().same().fill(all);',
    ];
    const more = ['Sorter kept;', 'static Sorter made() { return new Sorter(); }', 'Sorter same() { return this; }'];
    for (const call of calls) {
      const go = list('go', call, "'Grey__c'").replace('static ', '');
      expect(fieldsRead([fill, ...more, go]), call).toEqual({ go: ['grey', 'red'] });
    }
  });

  it('is followed where the call is a statement of its own', () => {
    const load = [
      `static Boolean load(${MAP} into) { into.put('a', new List<String>{ 'Blue__c' }); return true; }`,
      "static String give(List<String> into) { into.add('Blue__c'); return 'x'; }",
      `static void show(List<String> of, String more, Swatch__c s) { ${each('of')} }`,
    ];
    const start = "lists.put('a', new List<String>{ 'Red__c' });";
    expect(
      fieldsRead([
        ...load,
        map('go', `${start} load(lists);`),
        map('way', `${start} if (s.Name == null) load(lists);`),
        // The call can be one that does not run.
        map('either', `${start} Boolean ready = lists.containsKey('a') || load(lists);`),
        map('both', `${start} if (s.Name == null && load(lists)) System.debug('x');`),
        map('one', `${start} Boolean ready = s.Name == null ? true : load(lists);`),
        // It runs after the list was handed on, which then holds more.
        list('beside', 'show(all, give(all), s);', "'Red__c'"),
        list('value', 'String made = give(all);', "'Red__c'"),
      ]),
    ).toEqual({
      go: ['blue'],
      way: ['blue', 'red'],
      either: [NOT_KNOWN],
      both: [NOT_KNOWN],
      one: [NOT_KNOWN],
      beside: [NOT_KNOWN],
      value: [NOT_KNOWN],
    });
  });

  it('leaves in each list what the method makes of what the others held at the call', () => {
    expect(
      fieldsRead([
        `static void move(${MAP} source, List<String> into) {`,
        "    into.addAll(source.get('a'));",
        "    source.put('a', new List<String>{ 'Red__c' });",
        '}',
        map('left', "lists.put('a', new List<String>{ 'Blue__c' }); move(lists, new List<String>());"),
        `void moved(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Blue__c' } }; List<String> all = new List<String>(); move(lists, all); ${each('all')} }`,
        `void kept(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Blue__c' } }; List<String> all = new List<String>(); move(lists, all); ${each("lists.get('a')")} }`,
      ]),
    ).toEqual({ left: ['red'], moved: ['blue'], kept: ['red'] });
  });

  it('does not follow a list that calls double until it is very long', () => {
    // Each method calls the one before twice: the last would add more than a thousand million items.
    const doubled = Array.from({ length: 30 }, (_, index) =>
      index === 0
        ? "static void fill0(List<String> into) { into.add('Red__c'); }"
        : `static void fill${String(index)}(List<String> into) { fill${String(index - 1)}(into); fill${String(index - 1)}(into); }`,
    );
    expect(
      fieldsRead([
        ...doubled,
        list('few', 'fill5(all);'),
        list('many', 'fill29(all);'),
        `static void put(${MAP} into) { into.put('a', new List<String>()); more29(into); }`,
        ...doubled.map((line) =>
          line
            .replaceAll('fill', 'more')
            .replaceAll('List<String> into', `${MAP} into`)
            .replace('into.add', "into.get('a').add"),
        ),
        map('key', 'put(lists);'),
        map('fewer', "lists.put('a', new List<String>()); more5(lists);"),
      ]),
    ).toEqual({ few: ['red'], many: [NOT_KNOWN], key: [NOT_KNOWN], fewer: ['red'] });
  });

  it('is not followed among methods that call each other', () => {
    expect(
      fieldsRead([
        "static void odd(List<String> into, Integer left) { into.add('Red__c'); if (left > 0) even(into, left - 1); }",
        "static void even(List<String> into, Integer left) { into.add('Blue__c'); if (left > 0) odd(into, left - 1); }",
        "static void again(List<String> into, Integer left) { into.add('Red__c'); if (left > 0) again(into, left - 1); }",
        list('two', 'odd(all, 3);', "'Grey__c'"),
        list('one', 'again(all, 3);', "'Grey__c'"),
        // A method outside the circle that hands the list to it does not know what it leaves either.
        'static void enter(List<String> into) { odd(into, 1); }',
        list('outside', 'enter(all);', "'Grey__c'"),
        // Also where the circle hands another list on.
        "static void aside(List<String> into, String name) { into.add('Red__c'); back(name); }",
        'static void back(String name) { aside(new List<String>(), name); }',
        list('beyond', "aside(all, 'x');", "'Grey__c'"),
      ]),
    ).toEqual({ two: [NOT_KNOWN], one: [NOT_KNOWN], outside: [NOT_KNOWN], beyond: [NOT_KNOWN] });
  });

  it('says that an item is not known where the call gives a text that is not', () => {
    expect(
      fieldsRead([
        "static void addThis(List<String> into, String name) { into.add('Red__c'); into.add(name); }",
        list('go', 'addThis(all, s.Name);'),
      ]),
    ).toEqual({ go: [NOT_KNOWN, 'red'] });
  });
});

describe('an exception that leaves a method that is handed a list or a map', () => {
  /** Reads `body` in a `try` whose clause goes on. */
  const tried = (body: string, type = 'Exception'): string => `try { ${body} } catch (${type} e) { System.debug(e); }`;
  const FAIL = "throw new AuraHandledException('x');";
  const RED = "put('a', new List<String>{ 'Red__c' });";
  const BLUE = "put('a', new List<String>{ 'Blue__c' });";

  it('leaves what the method did by then to the code after the clause that takes it', () => {
    expect(
      fieldsRead([
        `static void one(${MAP} into, Swatch__c s) { into.${RED} if (s.Name == null) ${FAIL} }`,
        `static void two(${MAP} into, Swatch__c s) { one(into, s); into.${BLUE} }`,
        map('caught', tried('two(lists, s);')),
        // Where nothing takes it, the code after the call runs only where the method ended.
        map('loose', 'two(lists, s);'),
        // Any statement can fail, such as DML between two lists of one key.
        `static void between(${MAP} into, Swatch__c s) { into.${RED} insert s; into.${BLUE} }`,
        map('dml', tried('between(lists, s);')),
        // The call gives the kind that does not lead to the exception.
        `static void byKind(${MAP} into, String kind) { into.${BLUE} if (kind == 'x') { into.${RED} ${FAIL} } }`,
        map('kind', tried("byKind(lists, 'y');")),
        map('otherkind', tried("byKind(lists, 'x');")),
        `static void always(${MAP} into) { into.${RED} ${FAIL} }`,
        map('surely', tried('always(lists);')),
        `static void adds(List<String> into, Swatch__c s) { if (s.Name == null) { into.add('Red__c'); ${FAIL} } into.add('Blue__c'); }`,
        list('added', tried('adds(all, s);')),
        list('notadded', 'adds(all, s);'),
        // An exception that leaves the loop leaves the code after it too. One that a clause in the loop takes does not.
        `static void addOr(${MAP} into, Swatch__c s) { if (s.Name == null) { into.get('a').add('Red__c'); ${FAIL} } into.get('a').add('Green__c'); }`,
        `void inside(Swatch__c s) { ${MAP} lists = new ${MAP}(); ${tried(
          `for (Integer i = 0; i < 2; i++) { if (lists.containsKey('a')) addOr(lists, s); else lists.${BLUE} } ${each("lists.get('a')")}`,
        )} }`,
        `void taken(Swatch__c s) { ${MAP} lists = new ${MAP}(); for (Integer i = 0; i < 2; i++) { ${tried(
          `if (lists.containsKey('a')) addOr(lists, s); else lists.${BLUE}`,
        )} } ${each("lists.get('a')")} }`,
        // Of two lists, the method added to one by then.
        `static void apart(List<String> one, List<String> two, Swatch__c s) { if (s.Name == null) { one.add('Red__c'); ${FAIL} } two.add('Blue__c'); }`,
        list('first', tried('apart(all, new List<String>(), s);')),
        list('second', tried('apart(new List<String>(), all, s);')),
      ]),
    ).toEqual({
      caught: ['blue', 'red'],
      loose: ['blue'],
      dml: ['blue', 'red'],
      kind: ['blue'],
      otherkind: ['blue', 'red'],
      surely: ['red'],
      added: ['blue', 'red'],
      notadded: ['blue'],
      inside: ['blue', 'green'],
      taken: ['blue', 'green', 'red'],
      first: ['red'],
      second: ['blue'],
    });
  });

  it('goes on where a clause of the method does not take it, or throws it again', () => {
    const within = (type: string, clause: string): string[] => [
      `static void fill(${MAP} into, Swatch__c s) {`,
      `    try { into.${RED} insert s; into.${BLUE} } catch (${type} e) { ${clause} }`,
      '}',
      map('go', tried('fill(lists, s);')),
      map('loose', 'fill(lists, s);'),
    ];
    const went = { go: ['blue', 'red'], loose: ['blue'] };
    expect(fieldsRead(within('DmlException', `into.${BLUE}`))).toEqual(went);
    expect(fieldsRead(within('Exception', 'throw e;'))).toEqual(went);
    expect(
      fieldsRead([
        `static void fill(${MAP} into, Swatch__c s) {`,
        `    try { into.${RED} insert s; into.${BLUE} } finally { System.debug(s); }`,
        '}',
        map('go', tried('fill(lists, s);')),
        map('loose', 'fill(lists, s);'),
      ]),
    ).toEqual(went);
  });

  it('leaves what a statement inside another did, also in the method that takes it', () => {
    expect(
      fieldsRead([
        map('put', tried(`if (s.Name == null) { lists.${RED} insert s; lists.${BLUE} }`)),
        `static void one(${MAP} into) { into.${RED} }`,
        map('call', tried(`if (s.Name == null) { one(lists); insert s; lists.${BLUE} }`)),
        map('refilled', tried(`if (s.Name == null) { lists.${BLUE} insert s; one(lists); }`)),
        // The kind the call gives chooses whether the key gets another list.
        `static void byKind(${MAP} into, String kind) { if (kind == 'x') into.${BLUE} }`,
        map('chosen', tried(`if (s.Name == null) { lists.${RED} insert s; byKind(lists, 'x'); }`)),
        // The clause goes on with what was done under the kind the call gives, and nothing under another.
        `static void within(List<String> into, String kind) { try { if (kind == 'x') { into.add('Red__c'); ${FAIL} } into.add('Blue__c'); } catch (Exception e) { System.debug(e); } }`,
        list('ofx', "within(all, 'x');"),
        list('ofy', "within(all, 'y');"),
        list('stop', tried(`if (s.Name == null) { all.add('Red__c'); ${FAIL} } all.add('Blue__c');`)),
        list('assigned', tried("if (s.Name == null) { all.add('Red__c'); insert s; all = new List<String>(); }")),
        // A later round of a loop fails after what the rounds before it did.
        map(
          'round',
          `lists.put('a', new List<String>()); ${tried(
            `if (s.Name == null) { for (String one : new List<String>{ 'Red__c', 'Blue__c' }) { if (s.Name == one) ${FAIL} lists.get('a').add(one); } lists.put('a', new List<String>{ 'Grey__c' }); }`,
          )}`,
        ),
      ]),
    ).toEqual({
      put: ['blue', 'red'],
      call: ['blue', 'red'],
      refilled: ['blue', 'red'],
      chosen: ['blue', 'red'],
      ofx: ['blue', 'red'],
      ofy: ['blue'],
      stop: ['blue', 'red'],
      assigned: ['red'],
      round: ['blue', 'grey', 'red'],
    });
  });
});

describe('a try that a return leaves, or that has a block after finally', () => {
  const FAIL = "throw new AuraHandledException('x');";
  const DEBUG = 'catch (Exception e) { System.debug(e); }';
  const RED = "put('a', new List<String>{ 'Red__c' });";
  const BLUE = "put('a', new List<String>{ 'Blue__c' });";
  const GREY = "'Grey__c'";
  const text = (name: string, body: string): string =>
    `void ${name}(Swatch__c s) { String f = 'Grey__c'; ${body} s.get(f); }`;

  it('gives a clause what a statement did before a return, as a statement between them can fail', () => {
    expect(
      fieldsRead([
        "static void fill(List<String> into) { into.add('Red__c'); }",
        list('call', `try { if (s.Name == null) { fill(all); insert s; return; } } ${DEBUG}`, GREY),
        list('inline', `try { if (s.Name == null) { all.add('Red__c'); insert s; return; } } ${DEBUG}`, GREY),
        map('key', `try { if (s.Name == null) { lists.${RED} insert s; return; } lists.${BLUE} } ${DEBUG}`),
        text('text', `try { if (s.Name == null) { f = 'Blue__c'; insert s; return; } } ${DEBUG}`),
        // Each way of the block gives back.
        list(
          'ways',
          `try { if (s.Name == null) { all.add('Red__c'); insert s; return; } else { all.add('Blue__c'); insert s; return; } } ${DEBUG}`,
          GREY,
        ),
        // In a method that is handed the list and reads it.
        'static void within(List<String> into, Swatch__c s) {',
        `    try { if (s.Name == null) { into.add('Red__c'); insert s; return; } } ${DEBUG} ${each('into')}`,
        '}',
        `void hand(Swatch__c s) { List<String> all = new List<String>{ ${GREY} }; within(all, s); }`,
      ]),
    ).toEqual({
      call: ['grey', 'red'],
      inline: ['grey', 'red'],
      key: ['blue', 'red'],
      text: ['blue', 'grey'],
      ways: ['blue', 'grey', 'red'],
      within: ['red'],
      hand: ['grey'],
    });
  });

  it('gives a clause what a text was before a statement inside another gave it a new one', () => {
    expect(
      fieldsRead([
        text('nested', `try { if (s.Name == null) { f = 'Blue__c'; insert s; f = 'Green__c'; } } ${DEBUG}`),
        text('after', "if (s.Name == null) { f = 'Blue__c'; insert s; f = 'Green__c'; }"),
      ]),
    ).toEqual({ nested: ['blue', 'green', 'grey'], after: ['green', 'grey'] });
  });

  it('reads the block after finally from every way the statement can end', () => {
    const last = (body: string, then: string): string => `try { ${body} } finally { ${then} }`;
    const READ = each('all');
    const reads = (name: string, body: string): string =>
      `void ${name}(Swatch__c s) { List<String> all = new List<String>{ ${GREY} }; ${body} }`;
    expect(
      fieldsRead([
        reads('replaced', last("all.add('Red__c'); insert s; all = new List<String>{ 'Blue__c' };", READ)),
        reads('thrown', last(`if (s.Name == null) { all.add('Red__c'); ${FAIL} }`, READ)),
        reads('returned', last("if (s.Name == null) { all.add('Red__c'); return; }", READ)),
        reads('clause', `try { insert s; } catch (Exception e) { all.add('Red__c'); throw e; } finally { ${READ} }`),
        reads('taken', `try { insert s; } catch (Exception e) { all.add('Red__c'); } finally { ${READ} }`),
        // Where the block always ends the code, a condition after `finally` still has its two ways.
        reads('ended', last('return;', `if (s.Name == null) all.add('Red__c'); ${READ}`)),
      ]),
    ).toEqual({
      replaced: ['blue', 'grey', 'red'],
      thrown: ['grey', 'red'],
      returned: ['grey', 'red'],
      clause: ['grey', 'red'],
      taken: ['grey', 'red'],
      ended: ['grey', 'red'],
    });
  });

  it('goes on after finally with what the statement left where it ended, and with what the block did', () => {
    const last = (body: string, then: string): string => `try { ${body} } finally { ${then} }`;
    expect(
      fieldsRead([
        text('kept', last("f = 'Blue__c'; insert s; f = 'Green__c';", 'System.debug(s);')),
        text('changed', last("f = 'Blue__c'; insert s;", "f = 'Green__c';")),
        // A key that only an exception leaves is not there after the statement.
        map(
          'lacks',
          `${last(`if (s.Name == null) { lists.${RED} ${FAIL} }`, 'System.debug(s);')} lists.put('b', null);`,
        ),
        // An exception takes what the block did with it, and so does a `return`.
        list('thrown', `try { ${last(`all.add('Red__c'); ${FAIL}`, "all.add('Blue__c');")} } ${DEBUG}`, GREY),
        list('untouched', `try { ${last(`all.add('Red__c'); ${FAIL}`, 'System.debug(s);')} } ${DEBUG}`, GREY),
        list(
          'returned',
          `try { if (s.Name == null) { ${last('insert s; return;', "all.add('Blue__c');")} } } ${DEBUG}`,
          GREY,
        ),
        `static void fill(List<String> into) { ${last("into.add('Red__c'); return;", "into.add('Blue__c');")} }`,
        list('filled', 'fill(all);'),
        'static void either(List<String> into, Swatch__c s) {',
        `    if (s.Name == null) { ${last("into.add('Red__c'); return;", "into.add('Blue__c');")} } into.add('Green__c');`,
        '}',
        list('gaveback', 'either(all, s);'),
        // The code goes on only where the block does.
        text('quit', `if (s.Name == null) { ${last("f = 'Blue__c';", 'return;')} }`),
        'static void unless(List<String> into, Swatch__c s, String kind) {',
        `    ${last('insert s;', "if (kind == 'x') return;")} into.add('Red__c');`,
        '}',
        list('ofx', "unless(all, s, 'x');", GREY),
        list('ofy', "unless(all, s, 'y');", GREY),
      ]),
    ).toEqual({
      kept: ['green'],
      changed: ['green'],
      lacks: [NOT_KNOWN],
      thrown: ['blue', 'grey', 'red'],
      untouched: ['grey', 'red'],
      returned: ['blue', 'grey'],
      filled: ['blue', 'red'],
      gaveback: ['blue', 'green', 'red'],
      quit: ['grey'],
      ofx: ['grey'],
      ofy: ['grey', 'red'],
    });
  });

  it('finds in a later round of a loop what a method did before an exception that a clause takes', () => {
    const ADD_OR = `static void addOr(${MAP} into, Swatch__c s) { if (s.Name == null) { into.get('a').add('Red__c'); ${FAIL} } }`;
    const twice = (body: string): string => `for (Integer i = 0; i < 2; i++) { ${body} }`;
    const first = (of: string): string => `if (!${of}.containsKey('a')) ${of}.${BLUE}`;
    expect(
      fieldsRead([
        ADD_OR,
        map('around', twice(`try { addOr(lists, s); } ${DEBUG} ${first('lists')}`)),
        map('outside', `try { ${twice(`addOr(lists, s); ${first('lists')}`)} } ${DEBUG}`),
        `static void outer(${MAP} into, Swatch__c s) { ${twice(`try { addOr(into, s); } ${DEBUG} ${first('into')}`)} }`,
        map('handed', 'outer(lists, s);'),
      ]),
    ).toEqual({ around: ['blue', 'red'], outside: ['blue', 'red'], handed: ['blue', 'red'] });
  });

  it('leaves each name that is not known of a list where the code uses it, also behind a call that fills the list', () => {
    const analysis = analysisOf(reader, [
      "void fill(List<String> l) { l.add('Red__c'); }",
      'void use(List<String> names, Swatch__c s) {',
      '    fill(names);',
      '    for (String n : names) {',
      '        HttpRequest r = new HttpRequest();',
      "        r.setEndpoint('callout:' + n);",
      '        Type.forName(n);',
      "        Database.query('SELECT Id FROM ' + n);",
      '        s.get(n);',
      '    }',
      '}',
    ]);
    expect(analysis.issues.map(({ code }) => code)).toEqual(new Array(3).fill('PATH_NOT_FOLLOWED'));
    expect(analysis.issues.map(({ details }) => details?.['line'])).toEqual([7, 8, 9]);
    const possible = analysis.components.flatMap(({ references }) =>
      references.filter(({ to, confidence }) => to === 'CustomObject:swatch__c' && confidence === 'possible'),
    );
    expect(possible.map(({ location }) => location?.line)).toEqual([10]);
  });
});

describe('a method that adds to the lists of a map it is handed', () => {
  it('leaves in the map of the caller the list of each key, also of a key that the call gives', () => {
    expect(
      fieldsRead([
        ...STOW,
        `static void start(${MAP} into) {`,
        "    into.put('a', new List<String>());",
        "    into.get('a').add('Red__c');",
        "    into.put('b', new List<String>{ 'Blue__c' });",
        '}',
        `static void onward(${MAP} into, String name) { stow(into, 'a', name); }`,
        `static void refill(${MAP} into, String key) { into.put(key, new List<String>{ 'Grey__c' }); }`,
        map('first', 'start(lists);'),
        map('second', 'start(lists);', "'b'"),
        map('none', 'start(lists);', "'c'"),
        map('held', "stow(lists, 'a', 'Red__c'); stow(lists, 'b', 'Blue__c'); stow(lists, 'a', 'Green__c');"),
        map('other', "stow(lists, 'a', 'Red__c'); stow(lists, 'b', 'Blue__c');", "'b'"),
        map('deeper', "onward(lists, 'Green__c');"),
        map('replaced', "stow(lists, 'a', 'Red__c'); refill(lists, 'a');"),
        // A key that is one of two is given another list, or keeps the one it had.
        map('perchance', "stow(lists, 'a', 'Red__c'); refill(lists, s.Name == null ? 'a' : 'b');"),
        // The kind the call gives chooses the key.
        `static void sortInto(${MAP} into, String kind, String name) {`,
        "    String key = kind == 'x' ? 'a' : 'b';",
        '    stow(into, key, name);',
        '}',
        map('sorted', "sortInto(lists, 'x', 'Red__c'); sortInto(lists, 'y', 'Blue__c');"),
        map('nextto', "stow(lists, 'a', 'Red__c'); refill(lists, 'b');"),
      ]),
    ).toEqual({
      first: ['red'],
      second: ['blue'],
      none: [NOT_KNOWN],
      held: ['green', 'red'],
      other: ['blue'],
      deeper: ['green'],
      replaced: ['grey'],
      perchance: ['grey', 'red'],
      sorted: ['red'],
      nextto: ['red'],
    });
  });

  it('puts the names that records of custom metadata hold under the keys the records name', () => {
    // The form of a class that reads its fields by object from custom metadata: a method is handed the map and the kind
    // of the records, and a query gives the records of that kind (decision record 0230).
    expect(
      fieldsRead([
        'static List<Tint_Rule__mdt> rulesOf(String hue) {',
        '    return [SELECT Of__c, Aim__c FROM Tint_Rule__mdt WHERE Hue__c = :hue];',
        '}',
        `static void collect(${MAP} into, String hue) {`,
        '    for (Tint_Rule__mdt rule : rulesOf(hue)) {',
        '        if (!into.containsKey(rule.Of__c)) into.put(rule.Of__c, new List<String>());',
        '        into.get(rule.Of__c).add(rule.Aim__c);',
        '    }',
        '}',
        map('warm', "collect(lists, 'warm');", "'Swatch__c'"),
        map('cold', "collect(lists, 'cold');", "'Swatch__c'"),
        map('both', "collect(lists, 'warm'); collect(lists, 'cold');", "'Swatch__c'"),
        map('others', "collect(lists, 'warm');", "'Account'"),
      ]),
    ).toEqual({ warm: ['red'], cold: ['blue'], both: ['blue', 'red'], others: ['green'] });
  });

  it('adds to a list the map holds already, and does nothing with one it does not hold', () => {
    expect(
      fieldsRead([
        `static void addTo(${MAP} into, String name) { into.get('a').add(name); }`,
        map('there', "lists.put('a', new List<String>{ 'Blue__c' }); addTo(lists, 'Red__c');"),
        // `get` gives `null`, on which `add` ends the method.
        map('missing', "addTo(lists, 'Red__c');"),
        // Each way gives the key another list and ends the method.
        `static void eachWay(${MAP} into, Swatch__c s) {`,
        "    into.put('a', new List<String>{ 'Red__c' });",
        "    if (s.Name == null) { into.put('a', new List<String>{ 'Blue__c' }); return; }",
        "    else { into.put('a', new List<String>{ 'Green__c' }); return; }",
        '}',
        map('ways', 'eachWay(lists, s);'),
        // A round of a loop puts the list that the next round adds to.
        map(
          'rounds',
          "for (String one : new List<String>{ 'Red__c', 'Blue__c' }) { if (lists.containsKey('a')) addTo(lists, one); else lists.put('a', new List<String>{ 'Grey__c' }); }",
        ),
      ]),
    ).toEqual({
      ways: ['blue', 'green'],
      there: ['blue', 'red'],
      missing: [NOT_KNOWN],
      rounds: ['blue', 'grey', 'red'],
    });
  });

  it('adds in a later round to the list that an earlier round of the method gave a key', () => {
    expect(
      fieldsRead([
        // The first round gives the key a list, and the second adds to it.
        `static void late(${MAP} into, Swatch__c s) {`,
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        "        if (s.Name == null) into.get('a').add(one);",
        "        else into.put('a', new List<String>{ 'Grey__c' });",
        '    }',
        '}',
        // The list that the method gives the key before the loop, in a way the call can rule out.
        `static void lateKind(${MAP} into, Swatch__c s, String kind) {`,
        "    if (kind == 'x') into.put('a', new List<String>{ 'Green__c' });",
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        "        if (s.Name == null) into.get('a').add(one);",
        "        else into.put('a', new List<String>{ 'Grey__c' });",
        '    }',
        '}',
        map('kind', "lateKind(lists, s, 'y');"),
        // The same, where another method adds to the list.
        `static void addTo(${MAP} into, String name) { into.get('a').add(name); }`,
        `static void lateToo(${MAP} into, Swatch__c s) {`,
        "    for (String one : new List<String>{ 'Red__c', 'Blue__c' }) {",
        '        if (s.Name == null) addTo(into, one);',
        "        else into.put('a', new List<String>{ 'Grey__c' });",
        '    }',
        '}',
        map('own', 'late(lists, s);'),
        map('handed', 'lateToo(lists, s);'),
        map('besides', "lists.put('a', new List<String>{ 'Green__c' }); late(lists, s);"),
      ]),
    ).toEqual({
      own: ['blue', 'grey', 'red'],
      kind: ['blue', 'grey', 'red'],
      handed: ['blue', 'grey', 'red'],
      besides: ['blue', 'green', 'grey', 'red'],
    });
  });

  it('copies in a later round what the call added to the other key by then', () => {
    expect(
      fieldsRead([
        `static void copy(${MAP} into) {`,
        "    into.put('b', new List<String>());",
        "    for (String one : into.get('a')) into.get('b').add(one);",
        "    into.get('a').add('Red__c');",
        '}',
        map('once', "lists.put('a', new List<String>{ 'Blue__c' }); copy(lists);", "'b'"),
        map(
          'twice',
          "lists.put('a', new List<String>{ 'Blue__c' }); for (Integer i = 0; i < 2; i++) copy(lists);",
          "'b'",
        ),
      ]),
    ).toEqual({ once: ['blue'], twice: ['blue', 'red'] });
  });

  it('reads at each call what a method makes of the lists of a map it is handed', () => {
    expect(
      fieldsRead([
        ...STOW,
        `static void show(Swatch__c s, ${MAP} of, String key) { ${each('of.get(key)')} }`,
        `static void showA(Swatch__c s, ${MAP} of) { ${each("of.get('a')")} }`,
        `static List<SObject> load(${MAP} of) {`,
        "    return Database.query('SELECT ' + String.join(of.get('a'), ',') + ' FROM Swatch__c');",
        '}',
        `static void on(Swatch__c s, ${MAP} of) { show(s, of, 'b'); }`,
        'void go(Swatch__c s) {',
        `    ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>{ 'Blue__c' } };`,
        '    showA(s, lists);',
        '}',
        'void bykey(Swatch__c s) {',
        `    ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>{ 'Blue__c' } };`,
        "    show(s, lists, 'b');",
        '}',
        'void further(Swatch__c s) {',
        `    ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' }, 'b' => new List<String>{ 'Blue__c' } };`,
        '    on(s, lists);',
        '}',
        // A list that a later round of a loop around the call gives the key, or adds to.
        `void soon(Swatch__c s) { ${MAP} lists = new ${MAP}(); for (String one : new List<String>{ 'Red__c' }) { showA(s, lists); stow(lists, 'a', one); } }`,
        `void sooner(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Grey__c' } }; for (String one : new List<String>{ 'Red__c' }) { showA(s, lists); stow(lists, 'a', one); } }`,
        // What the method adds after it read the list is not of what it read.
        `static void readsFirst(${MAP} into, Swatch__c s, String name) { ${each("into.get('a')")} into.get('a').add(name); }`,
        `void before(Swatch__c s) { ${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Blue__c' } }; readsFirst(lists, s, 'Red__c'); }`,
        `void query() { ${MAP} lists = new ${MAP}(); stow(lists, 'a', 'Green__c'); load(lists); }`,
        `void unknown(Swatch__c s) { ${MAP} lists = new ${MAP}(); stow(lists, s.Name, 'Green__c'); showA(s, lists); }`,
      ]),
    ).toEqual({
      go: ['red'],
      bykey: ['blue'],
      further: ['blue'],
      before: ['blue'],
      query: ['green'],
      soon: ['red'],
      sooner: ['grey', 'red'],
      unknown: [NOT_KNOWN],
    });
  });

  it('knows no list of the map where a key is not known, or where a key of the call can be another key of the method', () => {
    expect(
      fieldsRead([
        ...STOW,
        `static void two(${MAP} into, String key) {`,
        "    into.put(key, new List<String>{ 'Red__c' });",
        "    into.put('a', new List<String>{ 'Blue__c' });",
        '}',
        `static void drop(${MAP} into) { into.remove('a'); }`,
        `static void keep(${MAP} into) { held = into; }`,
        `static ${MAP} held;`,
        map('unknown', "stow(lists, 'a', 'Red__c'); stow(lists, s.Name, 'Blue__c');"),
        `static void any(${MAP} into, Swatch__c s) {`,
        "    into.put('a', new List<String>{ 'Blue__c' });",
        "    into.put(s.Name, new List<String>{ 'Red__c' });",
        '}',
        map('within', 'any(lists, s);'),
        `${MAP} other;`,
        `void shared(Swatch__c s) {`,
        `    ${MAP} lists = other = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } };`,
        "    other.get('a').add('Blue__c');",
        `    ${each("lists.get('a')")}`,
        '}',
        map('either', "two(lists, 'a');"),
        map('dropped', "stow(lists, 'a', 'Red__c'); drop(lists);"),
        map('kept', "stow(lists, 'a', 'Red__c'); keep(lists);"),
        STOW.join('\n').replace('static void stow', 'void lift'),
        map('onvalue', "made().lift(lists, 'a', 'Red__c');"),
        map('onthis', "new Sorter().lift(lists, 'a', 'Red__c');"),
      ]),
    ).toEqual({
      unknown: [NOT_KNOWN],
      within: [NOT_KNOWN],
      shared: [NOT_KNOWN],
      either: [NOT_KNOWN],
      dropped: [NOT_KNOWN],
      kept: [NOT_KNOWN],
      onvalue: [NOT_KNOWN],
      // On a value whose class the code says (decision record 0258).
      onthis: ['red'],
    });
  });

  it('knows no list where the method asks for one key before a parameter gives a list to what can be the same key', () => {
    const go = (body: string, read: string): string[] => [
      ...STOW,
      `static void addTo(${MAP} into, String key) { into.get(key).add('Red__c'); }`,
      'private void go(Swatch__c s, String key, String other) {',
      `    ${MAP} lists = new ${MAP}();`,
      `    for (Integer i = 0; i < 2; i++) { ${body} }`,
      `    ${each(`lists.get(${read})`)}`,
      '}',
      "void start(Swatch__c s) { go(s, 'a', 'a'); }",
    ];
    const adds = (key: string, other: string): string =>
      `if (lists.get(${key}) != null) lists.get(${key}).add('Red__c'); else lists.put(${other}, new List<String>{ 'Blue__c' });`;
    const none = { go: [NOT_KNOWN] };
    expect(fieldsRead(go(adds("'a'", 'key'), 'key'))).toEqual(none);
    expect(fieldsRead(go(adds('key', "'a'"), "'a'"))).toEqual(none);
    expect(fieldsRead(go(adds('key', 'other'), 'other'))).toEqual(none);
    expect(fieldsRead(go("addTo(lists, 'a'); stow(lists, key, 'Blue__c');", 'key'))).toEqual(none);
    // One key alone is followed.
    expect(fieldsRead(go(adds('key', 'key'), 'key'))).toEqual({ go: ['blue', 'red'] });
  });

  it('leaves what any method can leave that can run for the call', () => {
    const run = (own: string, override: string): Record<string, string[]> =>
      fieldsRead(
        [
          `public virtual void fill(${MAP} into, Swatch__c s) { ${own} }`,
          map('go', "lists.put('a', new List<String>{ 'Blue__c' }); fill(lists, s);"),
        ],
        {
          Deeper: [
            'public class Deeper extends Sorter {',
            `    public override void fill(${MAP} into, Swatch__c s) { ${override} }`,
            '}',
          ],
        },
      );
    const put = (key: string, name: string): string => `into.put(${key}, new List<String>{ '${name}' });`;
    expect(run(put("'a'", 'Red__c'), put("'a'", 'Grey__c'))).toEqual({ go: ['blue', 'grey', 'red'] });
    // One that leaves the key as it is, and one that uses a key that is not known.
    expect(run(put("'a'", 'Red__c'), put("'b'", 'Grey__c'))).toEqual({ go: ['blue', 'red'] });
    expect(run(put("'a'", 'Red__c'), put('s.Name', 'Grey__c'))).toEqual({ go: [NOT_KNOWN] });
  });

  it('puts what each round of a loop adds beside what the round itself knows', () => {
    // The first round adds the name of one record, and the query of the second is of the object of another.
    expect(
      fieldsRead([
        ...STOW,
        'void go() {',
        `    ${MAP} lists = new ${MAP}();`,
        '    for (Tint_Rule__mdt rule : [SELECT Of__c, Aim__c FROM Tint_Rule__mdt]) {',
        "        stow(lists, 'a', rule.Aim__c);",
        "        Database.query('SELECT ' + String.join(lists.get('a'), ',') + ' FROM ' + rule.Of__c);",
        '    }',
        '}',
      ]),
    ).toEqual({ go: ['blue', 'green', 'red'] });
  });

  it('takes a key that a method hands on as the key its own calls give', () => {
    expect(
      fieldsRead([
        ...STOW,
        'private void on(Swatch__c s, String key) {',
        `    ${MAP} lists = new ${MAP}();`,
        "    stow(lists, key, 'Red__c');",
        `    ${each('lists.get(key)')}`,
        '}',
        "void go(Swatch__c s) { on(s, 'a'); }",
      ]),
    ).toEqual({ on: ['red'] });
  });
});
