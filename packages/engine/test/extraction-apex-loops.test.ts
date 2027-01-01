/**
 * What a text, a list or a map holds in a later round of a loop, and where `break` or `continue` leaves a round
 * (decision record 0232).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { analysisOf, fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const LIST = 'List<String>';
const MAP = `Map<String, ${LIST}>`;
/** Reads the field of each name of a list. */
const each = (list: string): string => `for (String name : ${list}) s.get(name);`;
const TWICE = 'for (Integer i = 0; i < 2; i++)';
const SOME = 's.Name == null';

/** The fields that each method reads by a name in a text: each does its code with the record `s`. */
const fieldsRead = (methods: Readonly<Record<string, string>>, ...more: readonly string[]): Record<string, string[]> =>
  fieldsReadBy(reader, [
    ...Object.entries(methods).map(([name, body]) => `void ${name}(Swatch__c s) { ${body} }`),
    ...more,
  ]);

describe('a later round of a loop', () => {
  it('finds the text that an earlier round gave a variable after it was read', () => {
    expect(
      fieldsRead({
        counted: `String f = 'Red__c'; ${TWICE} { s.get(f); f = 'Blue__c'; }`,
        asked: `String f = 'Red__c'; while (${SOME}) { s.get(f); f = 'Blue__c'; }`,
        condition: `String f = 'Red__c'; while (s.get(f) != null) f = 'Blue__c';`,
        once: `String f = 'Red__c'; do { s.get(f); f = 'Blue__c'; } while (${SOME});`,
        update: `for (String f = 'Red__c'; ${SOME}; f = 'Blue__c') s.get(f);`,
        // A round that never ends has no later one.
        ends: `String f = 'Red__c'; do { s.get(f); f = 'Blue__c'; return; } while (${SOME});`,
        // The item of the round before.
        before: `String f = 'Grey__c'; for (String one : new List<String>{ 'Red__c', 'Blue__c' }) { s.get(f); f = one; }`,
        // A value that the start does not know, and none at all.
        unknown: `String f = s.Name; ${TWICE} { s.get(f); f = 'Blue__c'; }`,
        after: `String f = s.Name; String g; do { g = f; f = 'Blue__c'; } while (${SOME}); s.get(g);`,
        none: `String f; ${TWICE} { if (f != null) s.get(f); f = 'Blue__c'; }`,
        // A later round of the loop around the one that reads it.
        nested: `String f = 'Red__c'; ${TWICE} { for (String one : new List<String>{ 'x' }) { s.get(f); } f = 'Blue__c'; }`,
      }),
    ).toEqual({
      counted: ['blue', 'red'],
      asked: ['blue', 'red'],
      condition: ['blue', 'red'],
      once: ['blue', 'red'],
      update: ['blue', 'red'],
      ends: ['red'],
      before: ['blue', 'grey', 'red'],
      unknown: [NOT_KNOWN, 'blue'],
      after: [NOT_KNOWN, 'blue'],
      none: ['blue'],
      nested: ['blue', 'red'],
    });
  });

  it('finds what goes round through several variables, however a round adds to one of them', () => {
    const read = (q: string): string => `Database.query('SELECT ' + ${q} + ' FROM Swatch__c');`;
    const start = `String f = 'Red__c'; String g = 'Blue__c'; String h = 'Green__c'; ${TWICE}`;
    expect(
      fieldsRead({
        copies: `${start} { if (${SOME}) f = g; g = h; s.get(f); if (${SOME}) h = f; f = 'Grey__c'; }`,
        added: `${start} { if (${SOME}) f = g; g = h; s.get(f); if (${SOME}) h = f + ''; f = 'Grey__c'; }`,
        // What a round adds to one is what the other one is given in the next.
        given: `String q = 'Id'; String had; for (String f : new List<String>{ 'Red__c', 'Blue__c' }) { had = q; ${read('had')} q = had + ', ' + f; }`,
        inner: `String q = 'Id'; for (String f : new List<String>{ 'Red__c', 'Blue__c' }) { String had = q; ${read('had')} q = had + ', ' + f; }`,
        // The text of the two is longer in each round.
        longer: `String q = 'Id'; String had = 'Id'; ${TWICE} { for (String f : new List<String>{ 'Red__c', 'Blue__c' }) { ${read('had')} had = q; q = had + ', ' + had + ', ' + f; } }`,
      }),
    ).toEqual({
      copies: [NOT_KNOWN, 'blue', 'green', 'grey', 'red'],
      added: [NOT_KNOWN, 'blue', 'green', 'grey', 'red'],
      given: ['blue', 'red'],
      inner: ['blue', 'red'],
      longer: ['blue', 'red'],
    });
    // Only the code after the loop reads the variable.
    const after = "for (String f : new List<String>{ 'Red__c', 'Blue__c' })";
    expect(
      fieldsRead({
        turned: `${start} { f = g; g = h; h = f; } s.get(f);`,
        put: `${start} { f = g; g = h; h = f + ''; } s.get(f);`,
        before: `String q = 'Id'; String had = 'Id'; ${after} { had = q; q = had + ', ' + f; } ${read('had')}`,
        own: `String q = 'Id'; ${after} { String had = q; q = had + ', ' + f; } ${read('q')}`,
        // The text of one goes into the other through a variable that each round declares.
        beside: `String q = 'Id'; String had = 'Id'; ${after} { String one = q; had = one + ', Grey__c'; q = one + ', ' + f; one = had; } ${read('had')}`,
      }),
    ).toEqual({
      turned: ['blue', 'green', 'red'],
      put: ['blue', 'green', 'red'],
      before: ['blue', 'red'],
      own: ['blue', 'red'],
      beside: ['blue', 'grey', 'red'],
    });
  });

  it('keeps nothing of a variable that each round makes anew', () => {
    expect(
      fieldsRead(
        {
          text: `${TWICE} { String f = 'Red__c'; s.get(f); f = 'Blue__c'; }`,
          list: `${TWICE} { List<String> all = new List<String>{ 'Red__c' }; ${each('all')} all.add('Blue__c'); }`,
          given: `String f = 'Grey__c'; ${TWICE} { f = 'Red__c'; s.get(f); f = 'Blue__c'; }`,
          // Nor of what the round before added to it.
          added: `String q = 'Id'; ${TWICE} { q = 'Red__c'; Database.query('SELECT ' + q + ' FROM Swatch__c'); q += ', Blue__c'; }`,
          put: `${MAP} lists = new ${MAP}(); ${TWICE} { lists.put('a', new List<String>{ 'Red__c' }); ${each("lists.get('a')")} lists.get('a').add('Blue__c'); }`,
          called: `${MAP} lists = new ${MAP}(); ${TWICE} { start(lists); ${each("lists.get('a')")} lists.get('a').add('Blue__c'); }`,
        },
        `static void start(${MAP} into) { into.put('a', new List<String>{ 'Red__c' }); }`,
      ),
    ).toEqual({
      text: ['red'],
      list: ['red'],
      given: ['red'],
      added: ['red'],
      put: ['red'],
      called: ['red'],
    });
  });

  it('finds what the rounds before it left one after the other, as far as they are read', () => {
    const chain = (length: number, last: string): string => {
      const names = Array.from({ length }, (_, index) => `v${String(index)}`);
      const hand = names.slice(1).map((name, index) => `v${String(index)} = ${name};`);
      return `${names.map((name) => `String ${name} = 'Red__c';`).join(' ')} for (Integer i = 0; i < 9; i++) { s.get(v0); ${hand.join(' ')} v${String(length - 1)} = '${last}'; }`;
    };
    expect(
      fieldsRead({
        one: chain(1, 'Blue__c'),
        two: chain(2, 'Blue__c'),
        three: chain(3, 'Blue__c'),
      }),
    ).toEqual({
      one: ['blue', 'red'],
      two: ['blue', 'red'],
      // The last round that is read finds the name, and does not know that no later one finds more.
      three: [NOT_KNOWN, 'blue', 'red'],
    });
    // The name reaches the variable that is read after more rounds than are read: the text is also one not known, too
    // where only the last variable of the row is another one in each round that is read.
    const row = (type: string, none: string, take: (from: string) => string, last: string, read: string): string => {
      const names = ['a', 'b', 'c', 'd'];
      const hand = names.slice(1).map((name, index) => `${names[index] ?? ''} = ${take(name)};`);
      return `${names.map((name) => `${type} ${name} = ${none};`).join(' ')} for (Integer i = 0; i < 9; i++) { ${read} ${hand.join(' ')} d = ${last}; }`;
    };
    const list = 'new List<String>()';
    const four = ['a', 'b', 'c', 'd'].map((name) => `List<String> ${name} = ${list};`).join(' ');
    expect(
      fieldsRead({
        many: chain(6, 'Blue__c'),
        texts: row('String', 'null', (name) => name, "'Blue__c'", 'if (a != null) s.get(a);'),
        lists: row(
          'List<String>',
          list,
          (name) => `new List<String>(${name})`,
          "new List<String>{ 'Blue__c' }",
          each('a'),
        ),
        added: `${four} for (Integer i = 0; i < 9; i++) { ${each('a')} a.addAll(b); b.addAll(c); c.addAll(d); d.add('Blue__c'); }`,
      }),
    ).toEqual({
      many: [NOT_KNOWN, 'red'],
      texts: [NOT_KNOWN],
      lists: [NOT_KNOWN],
      added: [NOT_KNOWN],
    });
    expect(
      fieldsRead(
        {
          called: `${four} for (Integer i = 0; i < 9; i++) { ${each('a')} addAllTo(a, b); addAllTo(b, c); addAllTo(c, d); d.add('Blue__c'); }`,
        },
        'static void addAllTo(List<String> into, List<String> more) { into.addAll(more); }',
      ),
    ).toEqual({ called: [NOT_KNOWN] });
    // What a query binds goes into what it gives: a round after those that are read can choose another record.
    expect(
      fieldsRead({
        bound: `String f = 'Red__c'; String a = 'warm'; String b = 'warm'; String c = 'warm'; for (Integer i = 0; i < 9; i++) { s.get(f); f = [SELECT Aim__c FROM Tint_Rule__mdt WHERE Of__c = 'Swatch__c' AND Hue__c = :a LIMIT 1].Aim__c; a = b; b = c; c = 'cold'; }`,
      }),
    ).toEqual({ bound: [NOT_KNOWN, 'red'] });
  });

  it('finds in a list and in a map what the rounds before it added', () => {
    const query = (names: string): string =>
      `Database.query('SELECT ' + String.join(${names}, ',') + ' FROM Swatch__c');`;
    expect(
      fieldsRead(
        {
          joined: `List<String> all = new List<String>{ 'Red__c' }; ${TWICE} { ${query('all')} all.add('Blue__c'); }`,
          called: `List<String> all = new List<String>{ 'Red__c' }; ${TWICE} { ${query('all')} addThis(all, 'Blue__c'); }`,
          handed: `List<String> all = new List<String>{ 'Red__c' }; ${TWICE} { show(s, all); all.add('Blue__c'); }`,
          key: `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } }; ${TWICE} { ${each("lists.get('a')")} lists.get('a').add('Blue__c'); }`,
          put: `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } }; ${TWICE} { ${each("lists.get('a')")} lists.put('a', new List<String>{ 'Blue__c' }); }`,
          copied: `List<String> all = new List<String>{ 'Red__c' }; List<String> more = new List<String>(); ${TWICE} { ${each('more')} more.addAll(all); all.add('Blue__c'); }`,
          // One that is not known before the loop, and none at all.
          unknown: `List<String> all = names(); ${TWICE} { ${each('all')} all = new List<String>{ 'Blue__c' }; }`,
          none: `List<String> all = null; ${TWICE} { if (all != null) ${each('all')} all = new List<String>{ 'Blue__c' }; }`,
          // A list the loop gives a variable between two rounds.
          swapped: `List<String> all = new List<String>{ 'Red__c' }; ${TWICE} { if (${SOME}) all.add('Blue__c'); else all = new List<String>{ 'Green__c' }; } ${each('all')}`,
        },
        'static void addThis(List<String> into, String name) { into.add(name); }',
        `static void show(Swatch__c s, List<String> of) { ${each('of')} }`,
        'static List<String> names() { return Elsewhere.names(); }',
      ),
    ).toEqual({
      unknown: [NOT_KNOWN, 'blue'],
      none: [NOT_KNOWN, 'blue'],
      joined: ['blue', 'red'],
      called: ['blue', 'red'],
      handed: ['blue', 'red'],
      key: ['blue', 'red'],
      put: ['blue', 'red'],
      copied: ['blue', 'red'],
      swapped: ['blue', 'green', 'red'],
    });
  });

  it('runs only where the round before it does not end the method', () => {
    const run = `static void run(Swatch__c s, String kind, String f, String g) { do { s.get(f); if (kind != 'more') return; f = g; } while (${SOME}); }`;
    expect(
      fieldsRead(
        {
          more: "run(s, 'more', 'Red__c', 'Blue__c');",
          once: "run(s, 'one', 'Red__c', 'Blue__c');",
        },
        run,
      ),
    ).toEqual({ more: ['blue', 'red'], once: ['red'] });
  });

  it('starts a method that ends in a loop with what the rounds before left', () => {
    expect(
      fieldsRead(
        {
          go: `List<String> all = new List<String>(); fill(all, s); ${each('all')}`,
        },
        `static void fill(List<String> into, Swatch__c s) { String f = 'Red__c'; ${TWICE} { into.add(f); if (${SOME}) return; f = 'Blue__c'; } }`,
      ),
    ).toEqual({ go: ['blue', 'red'] });
  });
});

describe('a query text that a loop builds', () => {
  const items = (count: number): string =>
    `new List<String>{ ${['Red__c', 'Blue__c', 'Green__c', 'Grey__c', 'Aim__c', 'Of__c', 'Hue__c', 'Low__c', 'High__c']
      .slice(0, count)
      .map((name) => `'${name}'`)
      .join(', ')} }`;
  const FROM = "Database.query(q + ' FROM Swatch__c');";
  const FOUR = ['blue', 'green', 'grey', 'red'];

  it('is as exact as with one round, where a later one only puts a comma before the names', () => {
    expect(
      fieldsRead({
        // The variable that holds the comma is another text in a later round, and names nothing.
        comma: `String q = 'SELECT '; String comma = ''; for (String f : ${items(9)}) { q += comma + f; comma = ', '; } ${FROM}`,
        empty: `String q = ''; String comma = ''; for (String f : ${items(9)}) { q = q + comma + f; comma = ','; } Database.query('SELECT ' + q + ' FROM Swatch__c');`,
        first: `String q; for (String f : ${items(6)}) { if (q == null) q = 'SELECT ' + f; else q += ', ' + f; } ${FROM}`,
        blank: `String q; for (String f : ${items(6)}) { if (String.isBlank(q)) q = 'SELECT ' + f; else q += ', ' + f; } ${FROM}`,
        ways: `String q = ''; for (String f : ${items(6)}) q = q == '' ? 'SELECT ' + f : q + ', ' + f; ${FROM}`,
        start: `String q = ''; for (String f : ${items(6)}) q = (q == '' ? 'SELECT ' : q + ', ') + f; ${FROM}`,
        end: `String q = 'SELECT '; for (String f : ${items(6)}) q = q + f + ','; q = q.removeEnd(','); ${FROM}`,
      }),
    ).toEqual({
      comma: FOUR,
      empty: FOUR,
      first: FOUR,
      blank: FOUR,
      ways: FOUR,
      start: FOUR,
      end: FOUR,
    });
  });

  it('holds what each round adds to what the rounds before gave it', () => {
    expect(
      fieldsRead({
        // The name of the second way stands in a query only after a round that took the first.
        ways: `String q; ${TWICE} { if (i == 0) q = 'SELECT Red__c'; else q += ', Blue__c'; } ${FROM}`,
        // What a round adds is another text in a later round.
        by: `String q = 'SELECT Id'; String more = ', Red__c'; ${TWICE} { ${FROM} q += more; more = ', Blue__c'; }`,
        sum: `String q = 'SELECT Id'; String more = ', Red__c'; ${TWICE} { ${FROM} q = q + more; more = ', Blue__c'; }`,
        // A part of what the text was: of the name, and of the text with the name as it was.
        part: `String f = 'NotRed__c'; ${TWICE} { s.get(f); f = f.removeStart('Not'); }`,
        whole: `String f = 'Red__c DESC'; ${TWICE} { s.get(f); f = f.removeEnd(' DESC'); }`,
        // The start of the query is given after the first name was added.
        late: `String q = ''; String start = ''; String more = ', Red__c'; ${TWICE} { q += more; Database.query(start + q + ' FROM Swatch__c'); start = 'SELECT Id'; more = ', Blue__c'; }`,
        both: `String f = 'Red__c DESC'; ${TWICE} { s.get(f); if (${SOME}) f += ' '; else f = f.removeEnd(' DESC'); }`,
        // The value of the assignment is what the variable holds after it.
        value: `String q = 'SELECT Id'; ${TWICE} { Database.query((q = q + ', Red__c') + ' FROM Swatch__c'); }`,
      }),
    ).toEqual({
      value: ['red'],
      late: ['blue', 'red'],
      ways: ['blue', 'red'],
      by: ['blue', 'red'],
      sum: ['blue', 'red'],
      part: ['red'],
      whole: [NOT_KNOWN, 'red'],
      both: [NOT_KNOWN, 'red'],
    });
  });

  it('holds what a round adds after what the loop gave it, and after what it was before the loop', () => {
    expect(
      fieldsRead({
        // The text of a later round is one that no name stood in, and then each name follows it.
        given: `String q; for (String f : ${items(4)}) { if (q == null) q = 'SELECT Id'; else q += ', ' + f; } ${FROM}`,
        counted: `String q = null; for (Integer i = 0; i < 9; i++) { if (i == 0) q = 'SELECT Id'; else if (i == 1) q += ', Red__c'; else q += ', Blue__c'; } ${FROM}`,
        ternary: `String q = ''; for (String f : ${items(4)}) q = q == '' ? 'SELECT Id' : q + ', ' + f; ${FROM}`,
        reversed: `String q = ''; for (String f : ${items(4)}) q = q != '' ? q + ', ' + f : 'SELECT Id'; ${FROM}`,
        // Through another variable, a method of the text and the methods of `String`.
        other: `String q = 'SELECT Id'; for (String f : ${items(4)}) { String had = q; q = had + ', ' + f; } ${FROM}`,
        front: `String q = 'Id'; for (String f : ${items(4)}) { q = f + ', ' + q; } Database.query('SELECT ' + q + ' FROM Swatch__c');`,
        trimmed: `String q = 'SELECT Id'; for (String f : ${items(4)}) { q = (q + ', ' + f + ' ').trim(); } ${FROM}`,
        format: `String q = 'SELECT Id'; for (String f : ${items(4)}) { q = String.format('{0}, {1}', new List<String>{ q, f }); } ${FROM}`,
        // The comma is a statement of its own, before a name or after it.
        before: `String q = 'SELECT '; for (String f : ${items(4)}) { if (q != 'SELECT ') q += ', '; q += f; } ${FROM}`,
        after: `String q = 'SELECT '; for (String f : ${items(4)}) { q += f; q += ', '; } q = q.removeEnd(', '); ${FROM}`,
        // The text is empty before the loop, and stands after a name in the query, or after `SELECT`.
        leading: `String q = ''; for (String f : ${items(4)}) { q += ', '; q += f; } Database.query('SELECT Id' + q + ' FROM Swatch__c');`,
        left: `String f = 'Red__c'; String q = ''; ${TWICE} { if (${SOME}) { q += ', '; q += f; break; } } Database.query('SELECT Id' + q + ' FROM Swatch__c');`,
        lone: `String q = ''; for (String f : ${items(4)}) { if (q != '') q += ', '; q += f; } Database.query('SELECT ' + q + ' FROM Swatch__c');`,
        filters: `String q = 'SELECT Id FROM Swatch__c'; Integer n = 0; for (String f : ${items(4)}) { q += n > 0 ? ' AND ' : ' WHERE '; q += f + ' = null'; n++; } Database.query(q);`,
        ors: `String q = 'SELECT Id FROM Swatch__c WHERE ('; for (String f : ${items(4)}) { q += f + ' = null OR '; } q = q.removeEnd(' OR ') + ')'; Database.query(q);`,
      }),
    ).toEqual({
      given: FOUR,
      counted: ['blue', 'red'],
      ternary: FOUR,
      reversed: FOUR,
      other: FOUR,
      front: FOUR,
      trimmed: FOUR,
      format: FOUR,
      before: FOUR,
      after: FOUR,
      leading: FOUR,
      left: ['red'],
      lone: FOUR,
      filters: FOUR,
      ors: FOUR,
    });
  });

  it('is not put together of what two rounds add, and says so', () => {
    const list = (...parts: string[]): string => `new List<String>{ ${parts.map((part) => `'${part}'`).join(', ')} }`;
    const PIECES = list('SELECT Id', ' FROM Swatch__c', ' ORDER BY Red__c');
    const query = 'Database.query(q);';
    const ways = {
      pieces: `String q = ''; for (String p : ${PIECES}) q += p; ${query}`,
      fused: `String q = ''; for (String p : ${list('SELECT Red', '__c', ' FROM Swatch__c')}) q += p; ${query}`,
      // `AND` and not `WHERE` before the name of the later rounds.
      where: `String q = 'SELECT Id FROM Swatch__c'; ${TWICE} { ${query} if (i == 0) q += ' WHERE Blue__c != null'; else q += ' AND Red__c = null'; }`,
    };
    expect(fieldsRead(ways)).toEqual({
      pieces: [NOT_KNOWN],
      fused: [NOT_KNOWN],
      where: ['blue'],
    });
    for (const body of Object.values(ways)) {
      const { issues } = analysisOf(reader, [`void go(Swatch__c s) { ${body} }`]);
      expect(issues.map(({ code }) => code)).toContain('PATH_NOT_FOLLOWED');
    }
    // What two rounds add to a list, with `add` or by a method, is in one list after the loop (decision record 0259).
    const added = (add: string): string =>
      `List<String> all = new List<String>(); for (String p : ${list('SELECT Red__c', 'FROM Swatch__c')}) ${add} Database.query(String.join(all, ' '));`;
    expect(
      fieldsRead(
        { list: added('all.add(p);'), called: added('addThis(all, p);') },
        'static void addThis(List<String> into, String name) { into.add(name); }',
      ),
    ).toEqual({ list: ['red'], called: ['red'] });
    // Two names without anything between them are no name.
    expect(
      fieldsRead({
        names: `String q = 'SELECT '; for (String f : ${items(2)}) q += f; ${FROM}`,
      }),
    ).toEqual({
      names: ['blue', 'red'],
    });
  });

  it('does not grow from round to round, however the rounds add to it', () => {
    const inTwo = (body: string): string => `${TWICE} { for (String f : ${items(4)}) { ${body} } }`;
    const last = "Database.query('SELECT Id' + q + ' FROM Swatch__c');";
    // Each of these doubles the text in a round. What a round adds that holds the text itself is not followed further,
    // and two variables that grow by each other are read as far as the rounds go.
    expect(
      fieldsRead({
        itself: `String q = ''; ${inTwo("q += q + ', ' + f;")} ${last}`,
        both: `String q = ''; String w = ''; ${inTwo("w += q + ', ' + f; q += w;")} ${last}`,
        either: `String q = ''; ${inTwo(`q = q + ', ' + f + (${SOME} ? q : '');`)} ${last}`,
        list: `List<String> all = new List<String>(); ${inTwo("all.add(f); all.add(String.join(all, ', '));")} Database.query('SELECT ' + String.join(all, ', ') + ' FROM Swatch__c');`,
      }),
    ).toEqual({
      itself: FOUR,
      both: FOUR,
      either: FOUR,
      list: FOUR,
    });
  });

  it('is followed so as a list of its parts too, after each list that the loop gives in its place', () => {
    const joined = "Database.query(String.join(p, ' '));";
    expect(
      fieldsRead({
        added: `List<String> p = new List<String>{ 'SELECT Red__c' }; for (Integer i = 0; i < 3; i++) { if (${SOME}) p = new List<String>{ 'SELECT Blue__c' }; if (i == 2) p.add('FROM Swatch__c'); } ${joined}`,
        else: `List<String> p = new List<String>{ 'SELECT Red__c' }; for (Integer i = 0; i < 3; i++) { if (i == 2) p.add('FROM Swatch__c'); else if (${SOME}) p = new List<String>{ 'SELECT Blue__c' }; } ${joined}`,
        given: `List<String> p = new List<String>{ 'SELECT Red__c', 'FROM Swatch__c' }; ${TWICE} { ${joined} p = new List<String>{ 'SELECT Blue__c', 'FROM Swatch__c' }; }`,
        path: `List<String> p = new List<String>{ 'Red__c' }; ${TWICE} { Database.query('SELECT ' + String.join(p, '.') + ' FROM Swatch__c'); p = new List<String>{ 'Owner', 'Name' }; }`,
      }),
    ).toEqual({
      added: ['blue', 'red'],
      else: ['blue', 'red'],
      given: ['blue', 'red'],
      path: ['red'],
    });
  });

  it('is read whole where a part before a dot is not known, as the relationship of a path', () => {
    const items = "new List<String>{ 'Red__c', 'Owner.Name' }";
    const add = `for (String f : ${items}) { String part = f; if (${SOME}) part = by + '.' + f; all.add(part + ' = null'); }`;
    expect(
      fieldsRead({
        path: `String by = s.Name.replace('__c', '__r'); List<String> all = new List<String>(); ${add} Database.query('SELECT Id FROM Swatch__c WHERE ' + String.join(all, ' AND '));`,
      }),
    ).toEqual({ path: [NOT_KNOWN, 'red'] });
  });

  it('is followed in the loops around the statement that declares the variable, and not in that one', () => {
    // Each round of the outer loop makes another text: the two clauses of the end are never in one.
    const end = `if (${SOME}) q += ' ORDER BY Blue__c'; else q += ' ORDER BY Green__c DESC';`;
    expect(
      fieldsRead({
        fresh: `for (Integer i = 0; i < 9; i++) { String q = 'SELECT Id'; for (String f : ${items(9)}) { q += ', ' + f; } q += ' FROM Swatch__c'; ${end} Database.query(q); }`,
      }),
    ).toEqual({ fresh: FOUR });
    // A text of more ways than are followed is cut short, and a loop around the declaration changes nothing.
    const two = (one: string, other: string): string => `if (${SOME}) q += '${one}'; else q += '${other}';`;
    const clauses = [
      two(' WHERE Red__c = null', ' WHERE Blue__c = null'),
      two(' ORDER BY Green__c', ' ORDER BY Id'),
      two(' LIMIT 1', ' LIMIT 2'),
      two(' OFFSET 1', ' OFFSET 2'),
      two(' FOR VIEW', ' FOR REFERENCE'),
    ].join(' ');
    const ways = `String q = 'SELECT Id FROM Swatch__c'; ${clauses} Database.query(q);`;
    const said = (body: string): string[] =>
      analysisOf(reader, [`void go(Swatch__c s) { ${body} }`]).issues.map(({ message }) => message);
    expect(said(ways)).toHaveLength(1);
    expect(said(`${TWICE} { ${ways} }`)).toEqual(said(ways));
  });

  it('leaves out what a way adds that returns, and keeps what one adds that goes on with the next round', () => {
    const add = (sign: string, leave: string): string => `if (${SOME}) { q += '${sign}' + f; ${leave}; }`;
    const twice = (leave: string): string => `${add(', ', leave)} ${add(',', leave)}`;
    expect(
      fieldsRead({
        returned: `String q = 'SELECT Id'; ${TWICE} { if (${SOME}) { q += ', Red__c'; return; } q += ', Blue__c'; } ${FROM}`,
        continued: `String q = 'SELECT Id'; for (String f : ${items(4)}) { ${twice('continue')} } ${FROM}`,
        caught: `String q = 'SELECT Id'; for (String f : ${items(4)}) { try { ${twice('throw new DmlException()')} } catch (DmlException e) { } } ${FROM}`,
      }),
    ).toEqual({ returned: ['blue'], continued: FOUR, caught: FOUR });
  });

  it('holds the parts after a text that a round gives, and the word of a condition that stands in none of them', () => {
    const some = (...names: string[]): string =>
      names.map((name) => `if (s.Name == '${name}') q += ', ${name}__c';`).join(' ');
    const ways = {
      given: `String q = 'SELECT Id'; ${TWICE} { if (${SOME}) q = 'SELECT Hue__c'; ${some('Red', 'Blue')} } ${FROM}`,
      and: `String q = 'SELECT Id'; ${some('Red', 'Blue')} q += ' FROM Swatch__c'; ${TWICE} { if (i == 0) q += ' WHERE '; else q += ' AND '; q += 'Grey__c = null'; } Database.query(q);`,
    };
    expect(fieldsRead(ways)).toEqual({
      given: ['blue', 'red'],
      and: ['blue', 'grey', 'red'],
    });
    for (const body of Object.values(ways)) {
      expect(analysisOf(reader, [`void go(Swatch__c s) { ${body} }`]).issues).toEqual([]);
    }
  });

  it('is followed with every name of a list, however many ways the names make of it', () => {
    const others = ['Aim__c', 'Of__c', 'Hue__c', 'Low__c', 'High__c', 'Id'].map((name) => `'${name}'`).join(', ');
    expect(
      fieldsRead({
        lone: `String q = ''; for (String f : ${items(9)}) { if (q != '') q += ', '; q += f; } Database.query('SELECT ' + q + ' FROM Swatch__c');`,
        // The name in each part is another one in a later round.
        part: `String q; String by = 'Red__c'; for (String f : new List<String>{ ${others} }) { if (q == null) q = 'SELECT ' + by + ', ' + f; else q += ', ' + f; by = 'Blue__c'; } ${FROM}`,
        cut: `String q = 'SELECT Id'; String by = 'Red__c'; for (String f : ${items(9)}) { q += ', ' + by + ', ' + f; by = 'Blue__c'; } ${FROM}`,
      }),
    ).toEqual({
      lone: FOUR,
      part: ['blue', 'red'],
      cut: FOUR,
    });
  });

  it('says so where a condition on a parameter is one of more than parts are put together under', () => {
    const run = (part: (kind: string) => string): Record<string, string[]> => {
      const kinds = Array.from({ length: 20 }, (_, index) => part(`kind == 'k${String(index)}'`));
      const body = `String q = 'SELECT Id'; ${TWICE} { ${kinds.join(' ')} } ${FROM}`;
      return fieldsReadBy(reader, [`void go() { run('k19'); }`, `static void run(String kind) { ${body} }`]);
    };
    expect(run((kind) => `q += ${kind} ? ', Red__c' : ', Blue__c';`)).toEqual({ run: [NOT_KNOWN, 'blue', 'red'] });
    // Parts that the text can be without are all in one text (decision record 0255).
    expect(run((kind) => `if (${kind}) q += ', Red__c';`)).toEqual({ run: ['red'] });
  });

  it('warns where a text that is no query holds a name that no other text of the query holds', () => {
    const at = (body: string): string[] =>
      analysisOf(reader, [`void go(Swatch__c s) { ${body} }`]).issues.map(({ code, message }) => `${code} ${message}`);
    const NOT_READ =
      'PATH_NOT_FOLLOWED classes/Sorter.cls, line 2: the text of the query could not be read as a query, so what it reads was not followed.';
    // The code adds the parts in the order of the numbers, and not in that of the statements.
    const steps = (last: string): string =>
      `String q = 'SELECT Id FROM Swatch__c'; for (Integer i = 0; i < 9; i++) { if (i > 0) q += '${last}'; else q += ' LIMIT 5'; } Database.query(q);`;
    expect(at(steps(' OFFSET 5 LIMIT 5 Red__c'))).toEqual([NOT_READ]);
    // Words of the language, texts in quotes and names of a text that is read say nothing more.
    expect(at(steps(' AND NOT Id LIMIT'))).toEqual([]);
    expect(at(steps(" LIMIT LIMIT \\'Red__c\\'"))).toEqual([]);
    // Nor does what stands for a part that is not known.
    expect(at(steps(" LIMIT ' + s.Name + '__c LIMIT"))).toEqual([]);
  });

  it('is read as it is where a part of it is an empty text in a later round', () => {
    const analysis = analysisOf(reader, [
      `void go() { String mode = ' WITH USER_MODE'; ${TWICE} { Database.query('SELECT Red__c FROM Swatch__c' + mode); mode = ''; } }`,
    ]);
    const modes = analysis.components
      .flatMap((component) => component.references)
      .flatMap((one) => (one.to === 'CustomField:swatch__c.red__c' ? [one.attrs?.['runs']] : []));
    expect(modes).toEqual(['user', undefined]);
    expect(
      fieldsRead({
        path: `String of = 'Owner.'; ${TWICE} { Database.query('SELECT ' + of + 'Red__c FROM Swatch__c'); of = ''; }`,
      }),
    ).toEqual({ path: ['red'] });
  });
});

describe('a text that a loop makes', () => {
  const NAMES = "new List<String>{ ' Red__c', 'Blue__c ' }";
  const query = (q: string): string => `Database.query(${q} + ' FROM Swatch__c');`;

  it('is changed as the code changes it, in each round', () => {
    expect(
      fieldsRead({
        // A name with a white space in front, or after it, is another one.
        trimmed: `String f; for (String one : ${NAMES}) { f = one; f = f.trim(); s.get(f); }`,
        both: `String f = ''; for (String one : ${NAMES}) { f = (one + f).trim(); s.get(f); f = ''; }`,
        // The text of the variable is the pattern, and an item of the pattern.
        pattern: `String q = 'SELECT Id{0} FROM Swatch__c'; for (String f : new List<String>{ 'Red__c', 'Blue__c' }) { q = String.format(q, new List<String>{ ', ' + f + '{0}' }); } Database.query(String.format(q, new List<String>{ '' }));`,
        item: `String q = 'SELECT Id'; for (String f : new List<String>{ 'Red__c', 'Blue__c' }) { q = String.format('{0}, {1}', new List<String>{ q, f }); } ${query('q')}`,
      }),
    ).toEqual({
      trimmed: ['blue', 'red'],
      both: ['blue', 'red'],
      pattern: ['blue', 'red'],
      item: ['blue', 'red'],
    });
  });

  it('is changed again in each round, as far as the rounds are read, and is then not known (decision record 0237)', () => {
    const TWO = "String p = 'Red__c_x_x';";
    const LONG = "String p = 'Red__c_x_x_x_x_x';";
    expect(
      fieldsRead({
        whiles: `${TWO} while (p.endsWith('_x')) p = p.removeEnd('_x'); s.get(p);`,
        counted: `${TWO} ${TWICE} { p = p.removeEnd('_x'); } s.get(p);`,
        read: `${TWO} for (Integer i = 0; i < 3; i++) { s.get(p); p = p.removeEnd('_x'); }`,
        does: `${TWO} do { p = p.removeEnd('_x'); } while (p.endsWith('_x')); s.get(p);`,
        chosen: `${TWO} ${TWICE} { p = p.endsWith('_x') ? p.removeEnd('_x') : p; } s.get(p);`,
        leaves: `${TWO} while (true) { if (p.endsWith('_x')) p = (String) p.removeEnd('_x'); else break; } s.get(p);`,
        nested: `${TWO} ${TWICE} { ${TWICE} p = p.removeEnd('_x'); } s.get(p);`,
        // Through another variable, which each round declares, and where another one keeps what each round made.
        through: `${TWO} ${TWICE} { String t = p.removeEnd('_x'); p = t; } s.get(p);`,
        noted: `${TWO} String log = ''; ${TWICE} { p = p.removeEnd('_x'); log = log + p + ','; } s.get(p);`,
        kept: `${TWO} ${LIST} all = new ${LIST}(); ${TWICE} { p = p.removeEnd('_x'); all.add(p); } ${each('all')}`,
        escaped: `${TWO} ${TWICE} { p = String.escapeSingleQuotes(p).removeEnd('_x'); } s.get(p);`,
        // What another variable puts in its place, which is on no way round.
        outside: `String p = 'Blue__c'; String k = 'Red__c_x'; while (${SOME}) { if (s.Id != null) p = k + '_x'; p = p.removeEnd('_x'); } s.get(p);`,
        // What more rounds make than are read.
        more: `${LONG} while (p.endsWith('_x')) p = p.removeEnd('_x'); s.get(p);`,
        // What changes nothing more is as it was after one round.
        same: `String p = ' Red__c'; ${TWICE} p = p.trim().toLowerCase(); s.get(p);`,
      }),
    ).toEqual({
      ...{ whiles: ['red'], counted: ['red'], read: ['red'], does: ['red'], chosen: ['red'], leaves: ['red'] },
      ...{
        nested: ['red'],
        escaped: ['red'],
        outside: ['blue', 'red'],
        through: ['red'],
        noted: ['red'],
        kept: ['red'],
        more: [NOT_KNOWN],
        same: [NOT_KNOWN, 'red'],
      },
    });
  });

  it('is changed again where only signs are taken away, or a word that is no name', () => {
    expect(
      fieldsRead({
        commas: `String p = 'Red__c, Blue__c,,'; while (p.endsWith(',')) p = p.removeEnd(','); ${query("'SELECT ' + p")}`,
        inside: `String p = 'Red__c, Blue__c,,'; ${TWICE} { ${TWICE} p = p.removeEnd(','); } ${query("'SELECT ' + p")}`,
        words: `String p = 'Red__c_x DESC DESC'; ${TWICE} p = p.removeEnd(' DESC'); s.get(p.removeEnd('_x'));`,
      }),
    ).toEqual({ commas: ['blue', 'red'], inside: ['blue', 'red'], words: [NOT_KNOWN, 'red'] });
  });

  it('is changed again where the other way of a condition puts a text together of other variables', () => {
    const TWO = "String p = 'Red__c_x_x'; String k = 'Blue__c';";
    const read = (way: string): string => `${TWO} ${TWICE} { p = ${way}; } s.get(p);`;
    expect(
      fieldsRead({
        joined: read("s.Id == null ? p.removeEnd('_x') : k + ''"),
        first: read("s.Id == null ? k + '' : p.removeEnd('_x')"),
        whole: read("(s.Id == null ? k + '_x_x' : p).removeEnd('_x')"),
        list: read(`s.Id == null ? p.removeEnd('_x') : String.join(new ${LIST}{ k, '' }, '')`),
        format: read(`s.Id == null ? p.removeEnd('_x') : String.format('{0}', new ${LIST}{ k })`),
      }),
    ).toEqual({
      ...{ joined: ['blue', 'red'], first: ['blue', 'red'], whole: ['blue', 'red'] },
      ...{ list: ['blue', 'red'], format: ['blue', 'red'] },
    });
  });

  it('is changed so where a call gives it too, and the method says that more rounds can change it further', () => {
    const ends = "while (p.endsWith('_x')) p = p.removeEnd('_x');";
    expect(
      fieldsReadBy(reader, [
        `void use(Swatch__c s, String p) { ${ends} s.get(p); }`,
        "void go(Swatch__c s) { use(s, 'Red__c_x_x'); }",
        `void ask(String p) { ${TWICE} { p = p.trim(); } Database.query(p); }`,
        "void put() { ask(' SELECT Blue__c FROM Swatch__c '); }",
      ]),
    ).toEqual({ use: [NOT_KNOWN], go: ['red'], put: ['blue'] });
  });

  it('is put together as before where a round changes it and adds to it', () => {
    const names = `new List<String>{ ${['Red__c', 'Blue__c', 'Green__c', 'Grey__c', 'Name', 'Id', 'OwnerId', 'CreatedById'].map((name) => `'${name}'`).join(', ')} }`;
    const all = ['blue', 'green', 'grey', 'red'];
    expect(
      fieldsRead({
        after: `String q = 'SELECT Id'; for (String f : ${names}) { q += ', ' + f + ' '; q = q.trim(); } ${query('q')}`,
        before: `String q = 'SELECT Id'; for (String f : ${names}) { q = q.removeEnd(','); q += ', ' + f + ','; } ${query("q.removeEnd(',')")}`,
        through: `String q = 'SELECT Id'; for (String f : ${names}) { String t = q.trim(); q = t + ', ' + f + ' '; } ${query('q')}`,
        cast: `String q = 'SELECT Id'; for (String f : ${names}) q = ((String) q) + ', ' + f; ${query('q')}`,
        trimmed: `String q = 'SELECT Id'; for (String f : ${names}) q = q.trim() + ', ' + f; ${query('q')}`,
        escaped: `String q = 'SELECT Id'; for (String f : ${names}) q = String.escapeSingleQuotes(q) + ', ' + f; ${query('q')}`,
        chosen: `String q; for (String f : ${names}) q = (q != null ? q : 'Id') + ', ' + f; ${query("'SELECT ' + q")}`,
        other: `String q; for (String f : ${names}) q = (q == null ? 'Id' : q) + ', ' + f; ${query("'SELECT ' + q")}`,
        listed: `String q = 'SELECT Id'; for (String f : ${names}) q = String.join(new ${LIST}{ q, f }, ', '); ${query('q')}`,
        pattern: `String q = 'SELECT Id{0}'; for (String f : ${names}) q = String.format(q, new ${LIST}{ ', ' + f + '{0}' }); ${query("q.removeEnd('{0}')")}`,
      }),
    ).toEqual({
      ...{ after: all, before: all, through: all },
      ...{ cast: all, trimmed: all, escaped: all, chosen: all, other: all, listed: all, pattern: all },
    });
    // What two rounds make one name of is said to be not known once, and not where each of them puts its part too.
    const two = "new List<String>{ 'Red__c', 'Blue__c' }";
    const analysis = analysisOf(reader, [
      `void go(Swatch__c s) { String k = ''; for (String f : ${two}) { k += f; k += '_'; k = k.removeEnd('_'); s.get(k); } }`,
    ]);
    const made = analysis.components.flatMap(({ references }) => references);
    expect(made.filter(({ confidence }) => confidence === 'possible')).toHaveLength(1);
  });

  it('is used where a query or a search in brackets binds what the code makes of it', () => {
    const round = (body: string): string => `String f = 'Red__c'; ${TWICE} { ${body} f = 'Blue__c'; }`;
    expect(
      fieldsRead(
        {
          bound: round('List<Account> all = [SELECT Id FROM Account WHERE Name = :(String) s.get(f)];'),
          below: round(
            'List<Account> all = [SELECT Id FROM Account WHERE Id IN (SELECT AccountId FROM Contact WHERE Name = :nameOf(s, f))];',
          ),
          inside: round(
            'List<Contact> all = [SELECT Id FROM Contact WHERE AccountId IN :[SELECT Id FROM Account WHERE Name = :(String) s.get(f)]];',
          ),
          through: round('for (Account one : [SELECT Id FROM Account WHERE Name = :nameOf(s, f)]) one.Name = null;'),
          found: round('List<List<SObject>> all = [FIND :nameOf(s, f) RETURNING Account(Id)];'),
          // The last round that is read starts with a text that is not known, also where it goes through such a bind.
          far: `String f = 'Red__c'; ${['a', 'b', 'c', 'd'].map((name) => `String ${name} = 'Red__c';`).join(' ')} for (Integer i = 0; i < 9; i++) { s.get(f); f = nameOf(s, a); a = b; b = c; c = d; d = 'Blue__c'; }`,
        },
        'static String nameOf(Swatch__c s, String f) { return (String) s.get(f); }',
      ),
    ).toEqual({
      bound: ['blue', 'red'],
      below: ['blue', 'red'],
      inside: ['blue', 'red'],
      through: ['blue', 'red'],
      found: ['blue', 'red'],
      far: [NOT_KNOWN, 'red'],
    });
  });

  it('is told from another one by what a word of it is, not by the word alone', () => {
    /** Three rounds: the second reads `second`, and the third a query of `Red__c`. */
    const third = (second: string): string =>
      `String q = 'SELECT Id FROM Swatch__c'; String next = '${second}'; for (Integer i = 0; i < 3; i++) { Database.query(q); q = next; next = 'SELECT Red__c FROM Swatch__c'; }`;
    /** The same with the keys of a map. */
    const key = (first: string, second: string, last: string): string =>
      `${MAP} lists = new ${MAP}{ '${first}' => new List<String>{ 'Red__c' }, '${second}' => new List<String>{ 'Green__c' }, '${last}' => new List<String>{ 'Blue__c' } }; String key = '${first}'; String next = '${second}'; for (Integer i = 0; i < 3; i++) { ${each('lists.get(key)')} key = next; next = '${last}'; }`;
    expect(
      fieldsRead({
        quoted: third("SELECT Id FROM Swatch__c WHERE Name = \\'Red__c\\'"),
        variable: third('SELECT Id FROM Swatch__c WHERE Name = :Red__c'),
        second: third('SELECT COUNT(Id) Red__c FROM Swatch__c'),
        alias: third('SELECT Name Red__c FROM Swatch__c GROUP BY Name'),
        spaced: key('warm', 'dark red', 'red'),
        large: key('warm', 'RED', 'red'),
        signs: key('warm', 'dark/red', 'red'),
        comma: key('warm', 'dark,red', 'red'),
      }),
    ).toEqual({
      quoted: ['red'],
      variable: ['red'],
      second: ['red'],
      alias: ['red'],
      spaced: ['blue', 'green', 'red'],
      large: ['blue', 'green', 'red'],
      signs: ['blue', 'green', 'red'],
      comma: ['blue', 'green', 'red'],
    });
  });

  it('is told from another one by the access its query runs with', () => {
    const analysis = analysisOf(reader, [
      `void go() { String q = 'SELECT Red__c FROM Swatch__c WITH USER_MODE'; ${TWICE} { Database.query(q); q = 'SELECT Red__c FROM Swatch__c'; } }`,
    ]);
    const read = analysis.components
      .flatMap((component) => component.references)
      .filter((reference) => reference.to === 'CustomField:swatch__c.red__c');
    expect(read.map((reference) => reference.attrs?.['runs']).sort()).toEqual(['user', undefined]);
  });

  it('is not known where several rounds make one name of what they add', () => {
    const PARTS = "for (String one : new List<String>{ 'a', 'b' })";
    const lists = `${MAP} lists = new ${MAP}{ 'a.' => new List<String>{ 'Red__c' }, 'a.b.' => new List<String>{ 'Blue__c' } };`;
    expect(
      fieldsRead({
        key: `${lists} String key = ''; ${PARTS} { key += one + '.'; if (lists.containsKey(key)) ${each('lists.get(key)')} }`,
        // Only the code after the loop uses it.
        after: `${lists} String key = ''; ${PARTS} { key += one + '.'; } ${each('lists.get(key)')}`,
        path: `String path = ''; ${PARTS} { path += 'Owner.'; } ${query("'SELECT ' + path + 'Red__c'")}`,
        start: `String q = 'SELECT '; ${PARTS} { q += 'Owner.'; } ${query("q + 'Red__c'")}`,
        // What stands between two names of a query makes no name of them.
        comma: `String q = 'SELECT Id'; ${PARTS} { q += ', Red__c'; } ${query('q')}`,
        both: `String q = 'SELECT Id'; ${PARTS} { q += ', Owner.Name'; } ${query("q + ', Red__c'")}`,
      }),
    ).toEqual({
      key: [NOT_KNOWN, 'red'],
      after: [NOT_KNOWN, 'red'],
      path: [NOT_KNOWN, 'red'],
      start: [NOT_KNOWN, 'red'],
      comma: ['red'],
      both: ['red'],
    });
    // The path that each round starts anew holds the fields on the way.
    const front = analysisOf(reader, [
      `void go() { String path = 'Name'; ${TWICE} { ${query("'SELECT ' + path")} path = 'Owner.' + path; } }`,
    ]);
    const to = front.components.flatMap((component) =>
      component.references.map((reference) => `${reference.to ?? ''} ${reference.confidence}`),
    );
    expect(to).toContain('CustomField:swatch__c.ownerid probable');
    expect(to).toContain('CustomObject:user possible');
  });

  it('gives a warning where only a query that cannot be read holds the name', () => {
    const analysis = analysisOf(reader, [
      `void go(Swatch__c s) { String q = 'SELECT Id FROM Swatch__c'; for (Integer i = 0; i < 3; i++) { if (i != 1) Database.query(q); if (i == 0) q += ' WHERE'; else q += ' Red__c = null'; } }`,
      `void end(Swatch__c s) { String q = 'SELECT Id'; for (Integer i = 0; i < 3; i++) { if (i != 1) ${query('q')} if (i == 0) q += ', Red__c)'; else q = q.removeEnd(')'); } }`,
    ]);
    expect(analysis.issues.map((issue) => `${issue.code} ${/line \d+/.exec(issue.message)?.[0] ?? ''}`)).toEqual([
      'PATH_NOT_FOLLOWED line 2',
      'PATH_NOT_FOLLOWED line 3',
    ]);
  });
});

describe('a call in a later round of a loop', () => {
  it('is read once for all the rounds, however many methods with a loop call each other', () => {
    const chain = Array.from({ length: 16 }, (_, index) => {
      const next = `m${String(index + 1)}`;
      return `static void m${String(index)}(Swatch__c s, String f, String g) { ${TWICE} { ${next}(s, f, g); f = g; g = 'Blue__c'; } }`;
    });
    expect(
      fieldsRead(
        { go: "m0(s, 'Red__c', 'Green__c');" },
        ...chain,
        'static void m16(Swatch__c s, String f, String g) { s.get(f); }',
      )['go'],
    ).toEqual(['green', 'red']);
  });

  it('is given what the same call gave back in the round before', () => {
    const LOOP = "String f = 'Red__c'; while (f != null) { f = readAndNext(s, f); }";
    const next = (body: string): string => `static String readAndNext(Swatch__c s, String f) { ${body} }`;
    expect(fieldsRead({ go: LOOP }, next("s.get(f); return 'Blue__c';"))).toEqual({ go: ['blue', 'red'] });
    expect(
      fieldsRead(
        { go: LOOP },
        next("s.get(f); if (f == 'Red__c') return 'Blue__c'; if (f == 'Blue__c') return 'Green__c'; return null;"),
      ),
    ).toEqual({ go: ['blue', 'green', 'red'] });
    // What the method names itself is its own, and is said there alone.
    expect(
      fieldsRead({ go: LOOP }, next("Database.query('SELECT Grey__c, ' + f + ' FROM Swatch__c'); return 'Blue__c';"))[
        'go'
      ],
    ).toEqual(['blue', 'red']);
  });

  it('reads the object that the same call gave back', () => {
    const analysis = analysisOf(reader, [
      `void go() { String of = 'Swatch__c'; ${TWICE} { of = queryAndParent(of); } }`,
      `static String queryAndParent(String of) { Database.query('SELECT Id FROM ' + of); return 'Contact'; }`,
    ]);
    const read = analysis.components
      .filter(({ key }) => key.includes('#method:go('))
      .flatMap(({ references }) => references.map(({ to }) => to))
      .filter((to) => to?.startsWith('CustomObject:') === true);
    expect([...new Set(read)].sort()).toEqual(['CustomObject:contact', 'CustomObject:swatch__c']);
  });
});

describe('a round that a break or a continue leaves', () => {
  it('leaves what it gave a variable by then', () => {
    expect(
      fieldsRead({
        stops: `String f = 'Red__c'; ${TWICE} { if (${SOME}) { f = 'Blue__c'; break; } f = 'Grey__c'; } s.get(f);`,
        goes: `String f = 'Red__c'; ${TWICE} { if (${SOME}) { f = 'Blue__c'; continue; } f = 'Grey__c'; } s.get(f);`,
        // The next round finds what `continue` leaves, and none finds what `break` leaves.
        next: `String f = 'Red__c'; ${TWICE} { s.get(f); if (${SOME}) { f = 'Blue__c'; continue; } f = 'Grey__c'; }`,
        last: `String f = 'Red__c'; ${TWICE} { s.get(f); if (${SOME}) { f = 'Blue__c'; break; } f = 'Grey__c'; }`,
        added: `List<String> all = new List<String>(); ${TWICE} { all = new List<String>{ 'Blue__c' }; if (${SOME}) break; all = new List<String>{ 'Red__c' }; } ${each('all')}`,
        // The part of a `for` that runs after each round runs after one that `continue` leaves.
        update: `String f = 'Red__c'; for (Integer i = 0; i < 2; f = 'Green__c') { if (${SOME}) { f = 'Blue__c'; continue; } } s.get(f);`,
        once: `String f = 'Red__c'; do { f = 'Blue__c'; if (${SOME}) break; f = 'Grey__c'; } while (${SOME}); s.get(f);`,
        // Of a list that is gone through, and of a condition that holds without end.
        items: `String f = 'Red__c'; for (String one : new List<String>{ 'Blue__c', 'Grey__c' }) { f = one; break; } s.get(f);`,
        endless: `String f = 'Red__c'; while (true) { f = 'Blue__c'; if (${SOME}) break; f = 'Grey__c'; } s.get(f);`,
        // A key that only the way of the `break` gives a list says nothing of a later round.
        key: `${MAP} lists = new ${MAP}{ 'a' => new List<String>{ 'Red__c' } }; ${TWICE} { if (${SOME}) { lists.put('b', new List<String>{ 'Blue__c' }); break; } ${each("lists.get('a')")} lists.get('a').add('Green__c'); }`,
      }),
    ).toEqual({
      stops: ['blue', 'grey', 'red'],
      goes: ['blue', 'grey', 'red'],
      next: ['blue', 'grey', 'red'],
      last: ['grey', 'red'],
      added: ['blue', 'red'],
      update: ['green', 'red'],
      once: ['blue', 'grey'],
      items: ['blue', 'grey', 'red'],
      endless: ['blue', 'grey', 'red'],
      key: ['green', 'red'],
    });
  });

  it('leaves what a round gave that starts with an empty text, where the next ones start with a comma', () => {
    const start = "String f = 'Id'; String front = '';";
    const made = "f = front + 'Red__c'; front = ', ';";
    expect(
      fieldsRead({
        thrown: `${start} try { ${TWICE} { ${made} insert s; f = 'Id'; } } catch (DmlException e) { s.get(f); }`,
        ended: `${start} String none = 'Id'; ${TWICE} { ${made} if (${SOME}) break; f = none; } s.get(f);`,
      }),
    ).toEqual({ thrown: [NOT_KNOWN, 'red'], ended: [NOT_KNOWN, 'red'] });
  });

  it('starts a later round of a do loop under the condition that no break had', () => {
    expect(
      fieldsRead(
        { go: "run(s, 'a', 'Red__c', 'Blue__c');", other: "run(s, 'b', 'Red__c', 'Blue__c');" },
        `static void run(Swatch__c s, String kind, String f, String g) { do { s.get(f); if (kind == 'a') break; f = g; } while (${SOME}); }`,
        `static void add(String kind, String q) { do { Database.query('SELECT ' + q + ' FROM Swatch__c'); if (kind == 'a') break; q += ', Green__c'; } while (true); }`,
        `static void added() { add('a', 'Red__c'); add('b', 'Blue__c'); }`,
      ),
    ).toEqual({ go: ['red'], other: ['blue', 'red'], add: ['green'], added: ['blue', 'red'] });
  });

  it('leaves an exception what the rounds before added too', () => {
    const add = `q += more; if (${SOME}) throw new DmlException(); more = ', Blue__c';`;
    expect(
      fieldsRead({
        thrown: `String q = 'Id'; String more = ', Red__c'; try { if (${SOME}) { ${TWICE} { ${add} } return; } } catch (DmlException e) { Database.query('SELECT ' + q + ' FROM Swatch__c'); }`,
      }),
    ).toEqual({ thrown: ['blue', 'red'] });
  });

  it('leaves the loop that it stands in, and no other', () => {
    expect(
      fieldsRead({
        inner: `String f = 'Red__c'; ${TWICE} { for (Integer j = 0; j < 2; j++) { f = 'Blue__c'; break; } f = 'Grey__c'; } s.get(f);`,
        after: `String f = 'Red__c'; ${TWICE} { while (${SOME}) { f = 'Blue__c'; break; } s.get(f); f = 'Grey__c'; break; }`,
      }),
    ).toEqual({ inner: ['grey', 'red'], after: ['blue', 'red'] });
  });

  it('runs the block after finally on its way, and no clause', () => {
    expect(
      fieldsRead({
        clause: `String f = 'Red__c'; ${TWICE} { try { f = 'Blue__c'; break; } catch (DmlException e) { f = 'Grey__c'; } } s.get(f);`,
        finally: `String f = 'Red__c'; ${TWICE} { try { f = 'Blue__c'; continue; } finally { s.get(f); f = 'Green__c'; } } s.get(f);`,
        taken: `String f = 'Red__c'; ${TWICE} { try { insert s; } catch (DmlException e) { f = 'Blue__c'; continue; } f = 'Grey__c'; } s.get(f);`,
      }),
    ).toEqual({
      clause: ['blue', 'grey', 'red'],
      finally: ['blue', 'green', 'red'],
      taken: ['blue', 'grey', 'red'],
    });
  });

  it('leaves the texts of the way of the method that the call chooses', () => {
    expect(
      fieldsRead(
        {
          warm: "List<String> all = new List<String>(); fill(all, 'warm'); for (String f : all) s.get(f);",
          cold: "List<String> all = new List<String>(); fill(all, 'cold'); for (String f : all) s.get(f);",
        },
        `static void fill(List<String> into, String kind) { ${TWICE} { if (kind == 'warm') { into.add('Red__c'); break; } into.add('Blue__c'); } }`,
      ),
    ).toEqual({ warm: ['red'], cold: ['blue'] });
  });
});
