/**
 * What the rounds of a loop make of one text or one list (decision record 0232): what a round adds is added to what the
 * variable held before the loop and to what the loop gives it, and never to what an earlier round made by adding.
 */
import { describe, expect, it } from 'vitest';
import { anew, besides, grown, Rounds } from '../src/extraction/apex-loops.ts';
import {
  appended,
  asItem,
  type Condition,
  holeText,
  isCutShort,
  joined,
  known,
  literalText,
  MOST_TEXTS,
  OTHERS,
  OWN,
  paramList,
  separated,
  type Text,
  type Texts,
  under,
} from '../src/extraction/apex-texts.ts';

/** Conditions on the first parameter of a method: it is `warm`, and it is not. */
const WARM: Condition = { param: 0, is: true, values: ['warm'], folded: false };
const COLD: Condition = { ...WARM, is: false };

let column = 0;
/** A literal text of the code, each at a place of its own. */
const text = (value: string): Text => {
  column += 100;
  return literalText({ line: 1, column }, value);
};
const texts = (...values: string[]): Texts => values.map(text);
const words = (all: Texts | undefined): (string | undefined)[] | undefined => all?.map((one) => known(one) ?? '?');
/** What a statement adds after the text of the variable. */
const adds = (...values: string[]): Texts => joined([OWN], texts(...values));

describe('what a loop makes besides what is known', () => {
  /** Whether `text` says nothing that `kept` do not say. */
  const isSaid = (kept: Texts, one: Text, isList = false): boolean =>
    besides(kept, [one], isList).length === kept.length;

  it('is a text with a name that no other has, or one of another object', () => {
    const kept = texts('SELECT Red__c, Blue__c FROM Swatch__c', 'SELECT Id FROM Account');
    expect(isSaid(kept, text('SELECT Blue__c FROM Swatch__c'))).toBe(true);
    expect(isSaid(kept, text('select  RED__C from swatch__c'))).toBe(true);
    expect(isSaid(kept, text('SELECT Green__c FROM Swatch__c'))).toBe(false);
    expect(isSaid(kept, text('SELECT Red__c FROM Account'))).toBe(false);
    expect(isSaid(kept, text('SELECT Red__c'))).toBe(false);
    // A path is one name, and so is a name with a part that is not known.
    expect(isSaid(kept, text('SELECT Swatch__c.Red__c FROM Swatch__c'))).toBe(false);
    expect(isSaid(kept, [...text('SELECT Red'), ...holeText(undefined, 'text'), ...text(' FROM Swatch__c')])).toBe(
      false,
    );
  });

  it('is a text that has more words of a query, or that is one where the others are none', () => {
    expect(isSaid(texts('SELECT Red__c FROM Swatch__c'), text('SELECT Red__c FROM Swatch__c ORDER BY Red__c'))).toBe(
      false,
    );
    expect(isSaid(texts('SELECT Id WHERE (Red__c = 1'), text('SELECT Id WHERE (Red__c = 1)'))).toBe(false);
    expect(isSaid(texts('SELECT , Red__c'), text('SELECT Red__c'))).toBe(false);
    expect(isSaid(texts('SELECT Red__c'), text('SELECT , Red__c'))).toBe(true);
    // One starts with a word of the language or a sign, and the other with a name.
    expect(isSaid(texts('Red__c DESC'), text('DESC Red__c'))).toBe(false);
    // What starts with a comma, `AND` or `OR` stands after another part, as the name alone can.
    expect(isSaid(texts('Red__c'), text(', Red__c'))).toBe(true);
    expect(isSaid(texts(', Red__c'), text('Red__c'))).toBe(false);
    expect(isSaid(texts(' WHERE Red__c = 1'), text(' AND Red__c = 1'))).toBe(true);
    // A text without a name, a query in a query and a search are only said by themselves.
    expect(isSaid(texts('SELECT Red__c'), text('SELECT '))).toBe(false);
    const inner = 'SELECT Id, (SELECT Id FROM Lines__r) FROM Swatch__c';
    expect(isSaid(texts(`${inner} LIMIT 1`), text(inner))).toBe(false);
    expect(
      isSaid(texts('FIND :a IN ALL FIELDS RETURNING Contact(Id), Account'), text('FIND :a RETURNING Account')),
    ).toBe(false);
  });

  it('is a text that a word of another one stands for something else in, or that runs another way', () => {
    expect(isSaid(texts("SELECT Id WHERE Name = 'Red__c'"), text('SELECT Red__c'))).toBe(false);
    expect(isSaid(texts('SELECT Id WHERE Name = :Red__c'), text('SELECT Red__c'))).toBe(false);
    expect(isSaid(texts('SELECT Name Red__c'), text('SELECT Red__c'))).toBe(false);
    expect(isSaid(texts('SELECT Name, COUNT(Id) Red__c'), text('SELECT COUNT(Red__c)'))).toBe(false);
    // The words in quotes, and the name of a variable, count as they are written.
    expect(isSaid(texts("SELECT Red__c, Id WHERE Id = 'A'"), text("SELECT Red__c WHERE Id = 'A'"))).toBe(true);
    expect(isSaid(texts("SELECT Red__c, Id WHERE Id = 'A'"), text("SELECT Red__c WHERE Id = 'a'"))).toBe(false);
    // The access a query runs with, and rows of another type, both ways.
    const [plain, user] = ['SELECT Red__c, Id FROM Swatch__c', 'SELECT Red__c, Id FROM Swatch__c WITH USER_MODE'];
    expect(isSaid(texts(user), text('SELECT Id FROM Swatch__c'))).toBe(false);
    expect(isSaid(texts(plain), text('SELECT Id FROM Swatch__c WITH USER_MODE'))).toBe(false);
    expect(isSaid(texts(user), text('SELECT Id FROM Swatch__c with user_mode'))).toBe(true);
    expect(isSaid(texts('SELECT COUNT(Id), Red__c FROM Swatch__c'), text('SELECT Red__c FROM Swatch__c'))).toBe(false);
  });

  it('is a text that can be a key or an address, unless it is one of them', () => {
    expect(isSaid(texts('dark, red'), text('red'))).toBe(false);
    expect(isSaid(texts('red'), text('RED'))).toBe(false);
    expect(isSaid(texts('dark/red, blue'), text('dark/red'))).toBe(false);
    expect(isSaid(texts('dark/red, blue'), text('red, blue'))).toBe(false);
    for (const same of ['red', 'dark/red']) expect(isSaid(texts(same), text(same))).toBe(true);
    expect(isSaid(under(texts('red'), [WARM]), text('red'))).toBe(false);
    // More names than one are a part of a query.
    expect(isSaid(texts('dark, red, blue'), text('red, BLUE'))).toBe(true);
    // The items of a list are names apart.
    const list = separated([paramList(0, undefined)], [[]]);
    expect(list).toHaveLength(1);
  });

  it('is a text that a call makes under fewer conditions, or whatever a parameter is', () => {
    const [red, warm] = [texts('SELECT Red__c'), under(texts('SELECT Red__c'), [WARM])];
    expect(isSaid(red, warm[0] ?? [])).toBe(true);
    expect(isSaid(warm, red[0] ?? [])).toBe(false);
    expect(isSaid(warm, under(texts('SELECT Red__c'), [COLD])[0] ?? [])).toBe(false);
    // The same text of the code under both conditions is one that holds whatever the parameter is.
    const [same = []] = texts('Red__c');
    expect(besides(under([same], [WARM]), under([same], [COLD]), false)).toEqual([same]);
    // A call can give a list that makes no query of the first text.
    const withList: Texts = joined(texts('SELECT Red__c, '), separated([paramList(0)], texts(', ')));
    expect(isSaid(withList, text('SELECT Red__c'))).toBe(false);
  });

  it('is told of lists by their names, whatever item is the first, and leaves what is not known at the end', () => {
    const list = (...names: string[]): Texts =>
      names.reduce<Texts>((all, name) => appended(all, asItem(texts(name))), [[]]);
    const kept = list('Red__c', 'Blue__c');
    expect(isSaid(kept, list('Blue__c')[0] ?? [], true)).toBe(true);
    expect(isSaid(kept, list('Green__c')[0] ?? [], true)).toBe(false);
    expect(isSaid(list('SELECT Id', 'Red__c'), list('Red__c')[0] ?? [], true)).toBe(true);
    const cut = besides([...texts('Red__c'), OTHERS], texts('Blue__c'), false);
    expect(words(cut)).toEqual(['Red__c', 'Blue__c', '?']);
    expect(isCutShort(cut)).toBe(true);
  });
});

describe('what an assignment makes of a text', () => {
  it('is each text with each part, in the order of the parts, in the first round', () => {
    expect(words(grown(texts('SELECT Id', ''), adds(', Red__c', ', Blue__c'), undefined, false))).toEqual([
      'SELECT Id, Red__c',
      'SELECT Id, Blue__c',
      ', Red__c',
      ', Blue__c',
    ]);
    // `text = text == '' ? name : text + ', ' + name`.
    const both: Texts = [...texts('Red__c'), ...adds(', Red__c')];
    expect(words(grown(texts('Id'), both, undefined, false))).toEqual(['Red__c', 'Id, Red__c']);
    // The text can stand anywhere in what it is given, more than once too.
    const [comma = []] = texts(', ');
    expect(
      words(grown(texts('Id'), [[...text('Red__c'), ...comma, ...OWN, ...comma, ...OWN]], undefined, false)),
    ).toEqual(['Red__c, Id, Id']);
  });

  it('is in a later round as many texts as hold every name that the variable does not hold already', () => {
    const given = texts('SELECT Id', 'SELECT Red__c', 'SELECT Blue__c');
    const parts = adds(', Red__c', ', Blue__c', ', Green__c');
    expect(words(grown(given, parts, [], false))).toEqual([
      'SELECT Id, Red__c',
      'SELECT Red__c, Blue__c',
      'SELECT Blue__c, Green__c',
    ]);
    // `SELECT Blue__c` is gone once something is added to it: only what the rounds before made still holds its names.
    expect(words(grown(given, parts, texts('SELECT Id, Red__c, Green__c'), false))).toEqual(['SELECT Red__c, Blue__c']);
    // They stand in the order of the texts and then of the parts, whichever was chosen first.
    expect(words(grown(texts('SELECT Id', 'Id'), adds(', Red__c', ', Blue__c'), [], false))).toEqual([
      'SELECT Id, Red__c',
      'SELECT Id, Blue__c',
      'Id, Red__c',
      'Id, Blue__c',
    ]);
    // What is cut short already is made as it is.
    expect(grown([...given, OTHERS], parts, [], false)).toHaveLength(12);
  });

  it('is one text of each kind where a later round makes nothing new, for what is added to it next', () => {
    const given = [...under(texts('SELECT Id', 'SELECT Red__c'), [WARM]), ...under(texts('SELECT Id'), [COLD])];
    const kept = texts('SELECT Id, Red__c, Blue__c');
    expect(words(grown(given, adds(', Red__c', ', Blue__c'), kept, false))).toEqual([
      'SELECT Id, Red__c',
      'SELECT Id, Red__c',
    ]);
  });

  it('is so too where it is made of the texts of other variables, and then the shortest of a kind stands', () => {
    const kept = texts('SELECT Id, Red__c');
    expect(words(anew(texts('SELECT Red__c', 'SELECT Id, Blue__c', 'SELECT Id'), kept, false))).toEqual([
      'SELECT Id, Blue__c',
    ]);
    const [comma, id, red] = texts(', ', 'SELECT Id', 'Red__c');
    const long: Text = [...(id ?? []), ...(comma ?? []), ...(red ?? [])];
    expect(anew([long, id ?? []], kept, false)).toEqual([id]);
    const cut: Texts = [...texts('SELECT Id', 'SELECT Red__c'), OTHERS];
    expect(anew(cut, kept, false)).toBe(cut);
  });

  it('is made under the conditions of the text and of the part, where they can hold at once', () => {
    const own: Texts = [...under(texts('SELECT Id'), [WARM]), ...under(texts('SELECT Red__c'), [COLD])];
    const parts = joined([OWN], under(texts(', Blue__c'), [WARM]));
    expect(words(grown(own, parts, undefined, false))).toEqual(['SELECT Id, Blue__c']);
    expect(words(grown(own, parts, [], false))).toEqual(['SELECT Id, Blue__c']);
    const front: Texts = under([[...text('Blue__c, '), ...OWN]], [WARM]);
    expect(
      words(grown([...under(texts('Id'), [WARM]), ...under(texts('Red__c'), [COLD])], front, undefined, false)),
    ).toEqual(['Blue__c, Id']);
  });
});

describe('the rounds of a loop', () => {
  it('start with what it was before and what the loop gives it, beside what the rounds made by adding', () => {
    const start = texts('');
    const one = new Rounds(start, false);
    const [given = [], added = []] = texts('SELECT Id', ', Red__c');
    one.grew(start, [added]);
    expect(one.after([given, added, ...start])).toBe('given');
    expect(one.next(false)).toEqual({ own: [...start, given], kept: [added] });
    const second = joined([given], [added]);
    one.grew([given], second);
    expect(one.after([given, added, ...second])).toBe('added');
    expect(one.next(false).kept).toEqual([added, ...second]);
    expect(one.after([given, ...second])).toBeUndefined();
    // What the loop gives it is added to in a later round, also where what it added says the same.
    expect(one.after(texts('SELECT Id, Red__c'))).toBe('given');
    expect(one.next(false).own).toHaveLength(3);
    expect(words(one.ends([given, ...second]))).toEqual([
      'SELECT Id',
      ', Red__c',
      '',
      'SELECT Id, Red__c',
      'SELECT Id, Red__c',
    ]);
  });

  it('are no more where they only make again what is known, before the loop or in a loop around it', () => {
    const start = texts('SELECT Id');
    const same = new Rounds(start, false);
    expect(same.after(start)).toBeUndefined();
    const added = joined(start, texts(', Red__c'));
    const inner = new Rounds(start, false, added);
    inner.grew(start, added);
    expect(inner.after(added)).toBeUndefined();
    expect(inner.next(false).kept).toEqual(added);
    // What it adds says no more where only the signs differ, and what it gives in its place is another text then.
    const signs = joined(start, texts(', Red__c '));
    const again = new Rounds(start, false, added);
    again.grew(start, signs);
    expect(again.after(signs)).toBeUndefined();
    expect(new Rounds(start, false, added).after(signs)).toBe('given');
  });

  it('start with the comma alone where nothing else is new', () => {
    const start = texts('');
    const comma = new Rounds(start, false);
    const [sign = []] = texts(', ');
    // The body can run not at all, and leaves what it was.
    comma.after([sign, ...start]);
    expect(comma.isBare()).toBe(true);
    expect(comma.next(true).own).toEqual([sign]);
    expect(comma.next(false).own).toEqual([...start, sign]);
    const name = new Rounds(start, false);
    name.after(texts('Red__c'));
    expect(name.isBare()).toBe(false);
    expect(new Rounds(undefined, false).isBare()).toBe(false);
    expect(new Rounds(start, true).isBare()).toBe(false);
    const grew = new Rounds(start, false);
    grew.grew(start, [sign]);
    grew.after([sign]);
    expect(grew.isBare()).toBe(false);
  });

  it('know nothing of what one of them leaves that is not known', () => {
    const text = new Rounds(texts('SELECT Id'), false);
    expect(text.after(undefined)).toBe('given');
    expect(text.after(undefined)).toBeUndefined();
    expect(text.next(false)).toEqual({ own: undefined, kept: [] });
    expect(words(text.ends(texts('SELECT Red__c')))).toEqual(['SELECT Red__c', '?']);
    const list = new Rounds([[]], true);
    list.after(undefined);
    list.after(texts('Red__c'));
    expect(list.ends(texts('Red__c'))).toBeUndefined();
    // What it is before the loop is not known, and what the loop gives it is.
    const start = new Rounds(undefined, false);
    start.after(texts('Red__c'));
    expect(words(start.next(false).own)).toEqual(['?', 'Red__c']);
  });

  it('leave a part that is not known where several of them make one name of what they add', () => {
    /** What the variable is after one round, and what a later one makes of it. */
    const tied = (part: Text): (string | undefined)[][] => {
      const start = texts('Id');
      const rounds = new Rounds(start, false);
      const made = grown(start, [part], undefined, false);
      rounds.grew(start, made, [part]);
      rounds.after(made);
      return [words(rounds.ends(made)) ?? [], words(grown(start, [part], made, false)) ?? []];
    };
    for (const after of ['Owner.', '.Name', 'dark_', '_red', 'dark:', 'dark-', '#1', '|', '~x'])
      expect(tied([...OWN, ...text(after)])).toEqual([
        [`Id${after}`, '?'],
        [`Id${after}`, '?'],
      ]);
    for (const front of ['Owner.', '.', 'dark_', '_'])
      expect(tied([...text(front), ...OWN])).toEqual([
        [`${front}Id`, '?'],
        [`${front}Id`, '?'],
      ]);
    // Nothing of the kind stands between two parts of a query, in a variable that it binds, or in the path of an address.
    for (const after of [', Red__c', ' AND Red__c = 1', ' = :', ':red', '/red', '&red=1', ' - ', 'Owner.Name'])
      expect(tied([...OWN, ...text(after)])).toEqual([[`Id${after}`], [`Id${after}`]]);
    // Nor is a text that takes the place of the other one tied to it, or an item of a list.
    expect(tied(text('Owner.'))).toEqual([['Owner.'], ['Owner.']]);
    const list = new Rounds([[]], true);
    const items = joined([OWN], texts('Owner.'));
    list.grew([[]], texts('Owner.'), items);
    expect(words(list.ends(texts('Owner.')))).toEqual(['Owner.']);
  });

  it('start under the conditions of the way that goes on, and add nothing to what one of them added so', () => {
    const start = texts('Id');
    const rounds = new Rounds(start, false);
    const [made, given] = [texts('Id, Red__c'), texts('Blue__c')];
    rounds.grew(start, made);
    expect(rounds.after([...made, ...given], [COLD])).toBe('given');
    const { own, kept } = rounds.next(false);
    expect([own, kept]).toEqual([[...start, ...under(given, [COLD])], under(made, [COLD])]);
  });

  it('leave one round as it is, and of more than are followed the first and what stands for the others', () => {
    const start = texts('SELECT Id');
    const one = new Rounds(start, false);
    const many = joined(start, texts(...Array.from({ length: MOST_TEXTS }, (_, index) => `, Tint${String(index)}__c`)));
    one.grew(start, many);
    one.after(many);
    expect(one.ends(many)).toBe(many);
    one.after(texts('SELECT Red__c'));
    const left = one.ends(texts('SELECT Red__c')) ?? [];
    expect(left).toHaveLength(MOST_TEXTS);
    expect(isCutShort(left)).toBe(true);
  });
});
