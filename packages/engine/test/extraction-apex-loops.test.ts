/**
 * What a text, a list or a map holds in a later round of a loop, and where `break` or `continue` leaves a round
 * (decision record 0232).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadApexReader } from '../src/extraction/apex-reader.ts';
import type { ApexReader } from '../src/extraction/apex-syntax.ts';
import { fieldsReadBy, NOT_KNOWN } from './helpers/fields-read.ts';

let reader: ApexReader;
beforeAll(async () => {
  reader = await loadApexReader();
});

const MAP = 'Map<String, List<String>>';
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
        // The way of an earlier round that the method chooses does not hold in a later one.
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

  it('keeps nothing of a variable that each round makes anew', () => {
    expect(
      fieldsRead({
        text: `${TWICE} { String f = 'Red__c'; s.get(f); f = 'Blue__c'; }`,
        list: `${TWICE} { List<String> all = new List<String>{ 'Red__c' }; ${each('all')} all.add('Blue__c'); }`,
        given: `String f = 'Grey__c'; ${TWICE} { f = 'Red__c'; s.get(f); f = 'Blue__c'; }`,
      }),
    ).toEqual({ text: ['red'], list: ['red'], given: ['red'] });
  });

  it('finds what the rounds before it left one after the other, as far as they are read', () => {
    const chain = (length: number, last: string): string => {
      const names = Array.from({ length }, (_, index) => `v${String(index)}`);
      const hand = names.slice(1).map((name, index) => `v${String(index)} = ${name};`);
      return `${names.map((name) => `String ${name} = 'Red__c';`).join(' ')} for (Integer i = 0; i < 9; i++) { s.get(v0); ${hand.join(' ')} v${String(length - 1)} = '${last}'; }`;
    };
    expect(fieldsRead({ one: chain(1, 'Blue__c'), two: chain(2, 'Blue__c') })).toEqual({
      one: ['blue', 'red'],
      two: ['blue', 'red'],
    });
    // The name reaches the variable that is read after more rounds than are read: the text is also one not known.
    expect(fieldsRead({ many: chain(6, 'Blue__c') })).toEqual({ many: [NOT_KNOWN, 'red'] });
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
          // A list the loop gives a variable between two rounds.
          swapped: `List<String> all = new List<String>{ 'Red__c' }; ${TWICE} { if (${SOME}) all.add('Blue__c'); else all = new List<String>{ 'Green__c' }; } ${each('all')}`,
        },
        'static void addThis(List<String> into, String name) { into.add(name); }',
        `static void show(Swatch__c s, List<String> of) { ${each('of')} }`,
      ),
    ).toEqual({
      joined: ['blue', 'red'],
      called: ['blue', 'red'],
      handed: ['blue', 'red'],
      key: ['blue', 'red'],
      put: ['blue', 'red'],
      copied: ['blue', 'red'],
      swapped: ['blue', 'green', 'red'],
    });
  });

  it('starts a method that ends in a loop with what the rounds before left', () => {
    expect(
      fieldsRead(
        { go: `List<String> all = new List<String>(); fill(all, s); ${each('all')}` },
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

  it('is as exact as with one round, where a later one only puts a comma or the names of two rounds together', () => {
    expect(
      fieldsRead({
        // The variable that holds the comma is another text in a later round, and names nothing.
        comma: `String q = 'SELECT '; String comma = ''; for (String f : ${items(9)}) { q += comma + f; comma = ', '; } ${FROM}`,
        first: `String q; for (String f : ${items(6)}) { if (q == null) q = 'SELECT ' + f; else q += ', ' + f; } ${FROM}`,
        blank: `String q; for (String f : ${items(6)}) { if (String.isBlank(q)) q = 'SELECT ' + f; else q += ', ' + f; } ${FROM}`,
        ways: `String q = ''; for (String f : ${items(6)}) q = q == '' ? 'SELECT ' + f : q + ', ' + f; ${FROM}`,
        start: `String q = ''; for (String f : ${items(6)}) q = (q == '' ? 'SELECT ' : q + ', ') + f; ${FROM}`,
        end: `String q = 'SELECT '; for (String f : ${items(6)}) q = q + f + ','; q = q.removeEnd(','); ${FROM}`,
      }),
    ).toEqual({ comma: FOUR, first: FOUR, blank: FOUR, ways: FOUR, start: FOUR, end: FOUR });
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
        both: `String f = 'Red__c DESC'; ${TWICE} { s.get(f); if (${SOME}) f += ' '; else f = f.removeEnd(' DESC'); }`,
      }),
    ).toEqual({
      ways: ['blue', 'red'],
      by: ['blue', 'red'],
      sum: ['blue', 'red'],
      part: ['red'],
      whole: [NOT_KNOWN, 'red'],
      both: [NOT_KNOWN, 'red'],
    });
  });

  it('is also a text that is not known where the rounds can make more texts than are followed', () => {
    const more = ['Red', 'Blue', 'Green', 'Grey', 'Aim'].map((name) => `if (s.Name == '${name}') q += ', ${name}__c';`);
    const others = ['Aim__c', 'Of__c', 'Hue__c', 'Low__c', 'High__c', 'Id'].map((name) => `'${name}'`).join(', ');
    const read = fieldsRead({
      many: `String q = 'SELECT Id'; ${TWICE} { ${FROM} ${more.join(' ')} }`,
      // The first round is not enough where a part of the text is another one in a later round.
      part: `String q; String by = 'Red__c'; for (String f : new List<String>{ ${others} }) { if (q == null) q = 'SELECT ' + by + ', ' + f; else q += ', ' + f; by = 'Blue__c'; } ${FROM}`,
    });
    expect(read['many']).toContain(NOT_KNOWN);
    expect(read['part']).toContain(NOT_KNOWN);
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
    });
  });

  it('leaves the loop that it stands in, and no other', () => {
    expect(
      fieldsRead({
        inner: `String f = 'Red__c'; ${TWICE} { ${TWICE.replaceAll('i', 'j').replace('jnteger', 'integer')} { f = 'Blue__c'; break; } f = 'Grey__c'; } s.get(f);`,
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
