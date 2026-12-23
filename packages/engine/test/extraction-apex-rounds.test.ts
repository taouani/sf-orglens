/**
 * What the rounds of a loop make of one text or one list (decision record 0232): the parts that the loop adds are put
 * together once, after what it starts with.
 */
import { describe, expect, it } from 'vitest';
import { type Added, Rounds, takeBack } from '../src/extraction/apex-loops.ts';
import {
  appended,
  asItem,
  type Condition,
  conditionsOf,
  joined,
  known,
  literalText,
  MOST_TEXTS,
  separated,
  type Text,
  type Texts,
  under,
  wordsOf,
} from '../src/extraction/apex-texts.ts';

/** A condition on the first parameter of a method: it is `warm`. */
const WARM: Condition = { param: 0, is: true, values: ['warm'], folded: false };

let column = 0;
/** A literal text of the code, each at a place of its own. */
const text = (value: string): Text => {
  column += 100;
  return literalText({ line: 1, column }, value);
};
const texts = (...values: string[]): Texts => values.map(text);
const words = (all: Texts | undefined): (string | undefined)[] | undefined => all?.map((one) => known(one) ?? '?');

/** A loop that adds each of `parts`, in this order, to a text in every round, with what it is then. */
function rounds(start: Texts | undefined, ...parts: Texts[]): { one: Rounds; run: (from: Texts) => Texts } {
  const one = new Rounds(start, false, 0, []);
  const run = (from: Texts): Texts => parts.reduce((held, part) => Rounds.grown([one], held, part, [], joined), from);
  return { one, run };
}

describe('the words of a text', () => {
  it('are its names and paths, each with its places, its parts that are not known and its conditions', () => {
    const path = text('Own__r.Red__c');
    const field = text('Red__c');
    expect(wordsOf(path)).toHaveLength(1);
    expect(wordsOf([...text('SELECT '), ...path, ...text(', '), ...field])).toEqual([
      expect.stringContaining('S'),
      ...wordsOf(path),
      ...wordsOf(field),
    ]);
    expect(wordsOf(text('Red__c'))).not.toEqual(wordsOf(field));
    const [one = []] = under([field], [WARM]);
    expect(wordsOf(one)).not.toEqual(wordsOf(field));
  });
});

describe('the rounds of a loop that adds to a text', () => {
  it('put each part after the start once, and give no more in a later round', () => {
    const start = texts('SELECT Id');
    const { one, run } = rounds(start, texts(', Red__c', ', Blue__c'));
    const first = run(start);
    expect(words(first)).toEqual(['SELECT Id, Red__c', 'SELECT Id, Blue__c']);
    expect(one.after(first)).toBe(true);
    const next = one.next() ?? [];
    // The parts put together stand first, and the ways after them.
    expect(words(next)).toEqual(['SELECT Id, Red__c, Blue__c', 'SELECT Id', 'SELECT Id, Red__c', 'SELECT Id, Blue__c']);
    // The second round adds the same parts to texts that it started with: they stay as they are.
    const second = run(next);
    expect(second).toEqual(next);
    expect(one.after(second)).toBe(false);
    expect(words(one.ends(second))).toEqual(words(next));
  });

  it('put a part after a separator where two words would be one, and leave it out where the loop adds none', () => {
    const start = texts('SELECT Id');
    const apart = rounds(start, texts(', '), texts('Red__c', 'Blue__c', 'Aim__c'));
    apart.one.after(apart.run(start));
    expect(words(apart.one.next())).toContain('SELECT Id, Red__c, Blue__c, Aim__c');
    // An `AND` stands between two conditions, in whichever order the code adds it, and not beside `WHERE` or at the end.
    const filter = texts('SELECT Id FROM Swatch__c');
    const conditions = texts('Red__c = 1', 'Blue__c = 1');
    for (const [first, second] of [
      [' WHERE ', ' AND '],
      [' AND ', ' WHERE '],
    ] as const) {
      const both = rounds(filter, texts(first), texts(second), conditions);
      both.one.after(both.run(filter));
      expect(words(both.one.next())).toContain('SELECT Id FROM Swatch__c WHERE Red__c = 1 AND Blue__c = 1');
    }
    const last = rounds(filter, texts(' WHERE ('), conditions, texts(' OR '), texts(')'));
    last.one.after(last.run(filter));
    expect(words(last.one.next())).toContain('SELECT Id FROM Swatch__c WHERE (Red__c = 1 OR Blue__c = 1)');
    // The comma that the code adds to an empty text stands there, and one that it adds only later does not.
    const empty = texts('');
    const leading = rounds(empty, texts(', '), texts('Red__c', 'Blue__c'));
    leading.one.after(leading.run(empty));
    expect(words(leading.one.next())?.[0]).toBe(', Red__c, Blue__c');
    // A later round starts with the empty text again, and adds a part to it that the code adds after the comma.
    leading.one.after(leading.run(leading.one.next() ?? []));
    expect(words(leading.one.next())).not.toContain('Red__c, Blue__c');
    const later = rounds(empty, texts('', ', '), texts('Red__c', 'Blue__c'));
    later.one.after(later.run(empty));
    expect(words(later.one.next())).toEqual(expect.arrayContaining([', Red__c, Blue__c', 'Red__c, Blue__c']));
    const bare = rounds(empty, texts(', '));
    bare.one.after(bare.run(empty));
    expect(words(bare.one.next())).toEqual([', ']);
    const fused = rounds(texts('SELECT '), texts('Red__c', 'Blue__c'));
    fused.one.after(fused.run(texts('SELECT ')));
    expect(words(fused.one.next())?.filter((one) => one?.includes('__c') === true && one.includes('__cB'))).toEqual([]);
  });

  it('leaves out a text that starts as no query, where what is put together holds every word of it', () => {
    const start = texts('SELECT ');
    const { one, run } = rounds(start, texts('Red__c', ', Red__c', ', Blue__c'));
    const left = run(start);
    one.after(left);
    expect(words(one.ends(left))?.filter((way) => way?.startsWith('SELECT ,'))).toEqual([]);
    const other = new Rounds(start, false, 0, []);
    const given = texts('SELECT , Red__c');
    other.after(given);
    expect(words(other.ends(given))).toEqual(['SELECT , Red__c']);
  });

  it('starts with what a query starts with, wherever the code adds it', () => {
    const { one, run } = rounds(texts(''), texts(', Red__c'), texts('SELECT Id'));
    one.after(run(texts('')));
    expect(words(one.next())).toContain('SELECT Id, Red__c');
  });

  it('are texts of their own under each condition on a parameter, and of a start the loop gives', () => {
    const cold: Condition = { ...WARM, is: false };
    const start = texts('SELECT Id');
    const one = new Rounds(start, false, 0, []);
    const [red, blue] = [texts(', Red__c'), texts(', Blue__c')];
    const left = [...under(Rounds.grown([one], start, red, [WARM], joined), [WARM])];
    left.push(...under(Rounds.grown([one], start, blue, [cold], joined), [cold]));
    one.after([...left, ...texts('SELECT Name')]);
    const next = one.next() ?? [];
    expect(words(next)?.filter((way) => way?.includes('Red') === true && way.includes('Blue'))).toEqual([]);
    expect(words(next)).toContain('SELECT Name, Red__c');
    expect(
      next.filter((way) => known(way)?.includes('Red') === true).every((way) => conditionsOf(way).length === 1),
    ).toBe(true);
  });

  it('stand for more ways than are followed, with a word of each, and only then', () => {
    const start = texts('SELECT Id', 'SELECT Name', 'SELECT Aim__c');
    const few = texts(...Array.from({ length: MOST_TEXTS / 4 }, (_, index) => `, F${String(index)}__c`));
    const many = [...few, ...texts(...Array.from({ length: MOST_TEXTS / 4 }, (_, index) => `, G${String(index)}__c`))];
    expect(words(rounds(start, few).run(start))).toHaveLength(start.length * few.length);
    const made = rounds(start, many).run(start);
    expect(made.length).toBeLessThan(MOST_TEXTS);
    for (const from of start) {
      expect(words(made)).toContain(`${String(known(from))}${many.map((part) => String(known(part))).join('')}`);
    }
    // Some of the ways stay beside them, and no part that is not known.
    expect(words(made)).toContain('SELECT Id, F0__c');
    expect(words(made)).not.toContain('?');
    // A part that is not known, which stands for others already, stays.
    const cut = joined(start, joined(many, texts('')));
    expect(words(rounds(start, texts(', ')).run(cut))).toContain('?');
  });

  it('starts a later round with what the round before gave a text that names nothing', () => {
    // A comma that is an empty text in the first round alone.
    const comma = new Rounds(texts(''), false, 0, []);
    expect(comma.after(texts(', '))).toBe(true);
    expect(words(comma.next())).toEqual([', ']);
    expect(words(comma.ends(texts(', ')))).toEqual([', ', ', ']);
    // A name is one that the text can still hold.
    const start = texts('Red__c');
    const name = new Rounds(start, false, 0, []);
    name.after(texts(''));
    expect(words(name.next())).toEqual(['Red__c', '']);
  });

  it('is not known once a round leaves it so, and says so once', () => {
    const one = new Rounds(texts('Red__c'), false, 0, []);
    expect(one.after(undefined)).toBe(true);
    expect(one.next()).toBeUndefined();
    expect(one.after(undefined)).toBe(false);
    expect(one.ends(undefined)).toBeUndefined();
    // A text that was not known before is a part that is not known, and one that is `null` is an empty text to `+`.
    expect(words(new Rounds(undefined, false, 0, []).next())).toEqual(['?']);
    const { one: none, run } = rounds([], texts('SELECT Id'), texts(', Red__c'));
    none.after(run([]));
    expect(words(none.next())).toContain('SELECT Id, Red__c');
  });

  it('takes back what a way adds that leaves the loop', () => {
    const added: Added = [];
    const start = texts('SELECT Id');
    const one = new Rounds(start, false, 0, added);
    Rounds.grown([one], start, texts(', Red__c'), [], joined);
    const count = added.length;
    const blue = texts(', Blue__c');
    Rounds.grown([one], start, blue, [], joined);
    takeBack(added, count);
    one.after(start);
    expect(words(one.next())).toEqual(['SELECT Id, Red__c', 'SELECT Id']);
    // Another way that stays adds it again.
    Rounds.grown([one], start, blue, [], joined);
    expect(added).toHaveLength(2);
  });
});

describe('the rounds of a loop that adds to a list', () => {
  /** The items of each way of a list, with a comma between two. */
  const names = (list: Texts | undefined): (string | undefined)[] | undefined =>
    list?.map((way) => known(separated([way], [literalText({ line: 2, column: 1 }, ',')])[0] ?? []));

  it('make one list with each item once, whatever the order and the number', () => {
    const start: Texts = [[]];
    const one = new Rounds(start, true, 0, []);
    const [red, blue] = [texts('Red__c'), texts('Blue__c')];
    const add = (list: Texts, item: Texts): Texts => Rounds.grown([one], list, asItem(item), [], joined);
    const left = [...add(start, red), ...add(add(start, blue), red)];
    expect(one.after(left)).toBe(true);
    expect(names(one.next())).toContain('Red__c,Blue__c');
    const next = one.next() ?? [];
    expect(add(next, blue)).toEqual(next);
    expect(names(add(next, texts('Grey__c')))).toContain('Red__c,Blue__c,Grey__c');
  });

  it('is one list where it can be more ways than are followed', () => {
    const start: Texts = [[]];
    const one = new Rounds(start, true, 0, []);
    const items = Array.from({ length: 3 * MOST_TEXTS }, (_, index) => `F${String(index)}__c`);
    const left = items.flatMap((item) => Rounds.grown([one], start, asItem(texts(item)), [], joined));
    one.after(left);
    expect(names(one.ends(left))).toEqual([items.join(','), '']);
  });

  it('keeps a list that the loop gives in its place, with what it adds after it', () => {
    const start = appended([[]], texts('Red__c'));
    const one = new Rounds(start, true, 0, []);
    const given = appended([[]], texts('Blue__c'));
    one.after([...given, ...Rounds.grown([one], start, asItem(texts('Grey__c')), [], joined)]);
    expect(names(one.next())).toEqual(['Red__c,Grey__c', 'Red__c', 'Blue__c,Grey__c', 'Blue__c']);
    // A list that is not known before the loop is not followed in it.
    const lost = new Rounds(undefined, true, 0, []);
    expect(lost.after(undefined)).toBe(false);
    expect(lost.next()).toBeUndefined();
  });
});
