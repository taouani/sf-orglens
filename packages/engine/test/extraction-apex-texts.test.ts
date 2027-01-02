/**
 * The texts that the resolver of Apex follows (decision record 0090): pieces of characters, each with its place,
 * and parts that are not known.
 */
import { describe, expect, it } from 'vitest';
import {
  appended,
  appendedAll,
  argList,
  argText,
  canHold,
  changedAs,
  composed,
  conditionsOf,
  credentialIn,
  distinct,
  either,
  formatted,
  heldText,
  holePlaces,
  holeText,
  itemsOf,
  noneText,
  NO_TEXT,
  joined,
  known,
  listOf,
  literalText,
  looksOf,
  ByText,
  loosened,
  madeAt,
  madeTogether,
  madeWith,
  MOST_HELD,
  MOST_PIECES,
  MOST_TEXTS,
  nameIn,
  movedTo,
  OF_NO_RECORD,
  ofEveryRound,
  OWN,
  ownIn,
  paramList,
  piecesByWord,
  piecesWith,
  plus,
  placed as placedAt,
  separated,
  under,
  usedAt,
  withAField,
  wordText,
  type Change,
  type Condition,
  type Text,
  type Texts,
} from '../src/extraction/apex-texts.ts';

/** Each character of the characters a text knows with its column, and a part that is not known as `?`. */
const placed = (text: Text): string =>
  text
    .map((piece) => {
      if (piece.k === 'hole') return `?${String(piece.at?.line)}:${String(piece.at?.column)}`;
      return Array.from({ length: piece.text.length }, (_, index) => piece.text.charAt(index))
        .map((char, index) => `${char}${String(piece.columns?.[index] ?? piece.at?.column)}`)
        .join(' ');
    })
    .join(' | ');

describe('a text of Apex', () => {
  it('is the text of a literal, each character at its column, with the escapes of Apex read', () => {
    // The quote stands at column 10: the first character at 11.
    const text = literalText({ line: 3, column: 10 }, String.raw`a\'b\nA`);
    expect(known(text)).toBe("a'b\nA");
    expect(placed(text)).toBe("a11 '12 b14 \n15 A17");
    expect(literalText({ line: 1, column: 1 }, '')).toEqual([]);
    expect(placed(wordText({ line: 2, column: 5 }, '42'))).toBe('45 26');
    // `\u0041` is one character, at the column of its backslash.
    expect(placed(literalText({ line: 1, column: 0 }, String.raw`x\u0041y`))).toBe('x1 A2 y8');
  });

  it('is joined to another, as each of several texts, up to a number of them', () => {
    const a = literalText({ line: 1, column: 1 }, 'a');
    const b = literalText({ line: 1, column: 5 }, 'b');
    expect(joined([a, b], [b]).map(known)).toEqual(['ab', 'bb']);
    expect(distinct([a, a, b]).map(known)).toEqual(['a', 'b']);
    const many = Array.from({ length: MOST_TEXTS + 1 }, (_, index) =>
      literalText({ line: 1, column: 1 }, String(index)),
    );
    // Of more, the first are kept, and a text that is not known stands for the others where the value is used.
    expect(distinct(many).map(placed)).toEqual([...many.slice(0, MOST_TEXTS - 1).map(placed), '?undefined:undefined']);
    expect(distinct(many.slice(1))).toHaveLength(MOST_TEXTS);
    expect(joined(many, many)).toHaveLength(MOST_TEXTS);
  });

  it('is an item of a list that `String.join` puts together with the others (decision record 0180)', () => {
    const at = { line: 3, column: 10 };
    const amount = literalText({ line: 1, column: 20 }, 'Amount__c');
    const empty = literalText({ line: 1, column: 40 }, '');
    const comma = [literalText({ line: 3, column: 30 }, ', ')];
    // A list of no item gives an empty text, and one of an empty item too, but two items are one text more apart.
    expect(separated([[]], comma).map(known)).toEqual(['']);
    expect(separated(appended([[]], [empty]), comma).map(known)).toEqual(['']);
    expect(separated(appended(appended([[]], [empty]), [amount]), comma).map(known)).toEqual([', Amount__c']);
    expect(separated(appended(appended([[]], [amount]), [empty]), comma).map(known)).toEqual(['Amount__c, ']);
    // An item that is one of two texts makes the list one of two lists, and the items of another list follow.
    const two = appended(appended([[]], [amount]), [amount, empty]);
    expect(separated(appendedAll(two, two), comma).map(known)).toEqual([
      'Amount__c, Amount__c, Amount__c, Amount__c',
      'Amount__c, Amount__c, Amount__c, ',
      'Amount__c, , Amount__c, Amount__c',
      'Amount__c, , Amount__c, ',
    ]);
    // A list that stands for the lists that are not followed is one item that is not known.
    const shown = (text: Text): string => text.map((piece) => (piece.k === 'hole' ? '?' : piece.text)).join('');
    expect(separated(appendedAll(appended([[]], [amount]), [holeText(undefined, 'text')]), comma).map(shown)).toEqual([
      'Amount__c, ?',
    ]);
    // The characters of a literal of the member keep their columns (a literal at column 20 starts with its quote), the
    // rest stand where the joined text enters another text, and so does a part that is not known that is no parameter.
    const ofConstant = loosened([amount], true);
    const unknown = loosened([holeText({ line: 2, column: 5 }, 'text')]);
    const list = appended(appended(appended([[]], loosened([amount])), ofConstant), unknown);
    expect(placedAt(separated(list, comma), at).map(placed)).toEqual([
      'A21 m22 o23 u24 n25 t26 _27 _28 c29 | ,31  32 | A10 m10 o10 u10 n10 t10 _10 _10 c10 | ,31  32 | ?3:10',
    ]);
  });

  it('is a list a parameter is, which a call fills with its items or with what `String.join` makes of it (decision record 0219)', () => {
    const at = { line: 9, column: 4 };
    const amount = literalText({ line: 9, column: 20 }, 'Amount__c');
    const status = literalText({ line: 9, column: 40 }, 'Status__c');
    const name = literalText({ line: 2, column: 30 }, 'Name');
    const comma = [literalText({ line: 3, column: 30 }, ', ')];
    const given = appended(appended([[]], [amount]), [status]);
    const shown = (text: Text): string => text.map((piece) => (piece.k === 'hole' ? '?' : piece.text)).join('');
    // A loop goes through each item of a list, and a list with no item gives the variable of the loop nothing.
    expect(itemsOf(given).map(known)).toEqual(['Amount__c', 'Status__c']);
    expect(itemsOf([[]])).toEqual([]);
    // The list a parameter is gives, at a call, each item of the list the call gives, or what `String.join` makes of
    // it, also with items the method adds.
    expect(usedAt(itemsOf([paramList(0)]), at, [given]).map(known)).toEqual(['Amount__c', 'Status__c']);
    expect(usedAt(separated([paramList(0)], comma), at, [given]).map(known)).toEqual(['Amount__c, Status__c']);
    expect(usedAt(separated(appended([paramList(0)], [name]), comma), at, [given]).map(known)).toEqual([
      'Amount__c, Status__c, Name',
    ]);
    expect(usedAt(separated(appended([paramList(0)], [name]), comma), at, [[[]]]).map(known)).toEqual([', Name']);
    // A call that gives nothing for it leaves a part that is not known, at the call.
    expect(usedAt(separated([paramList(0)], comma), at).map(placed)).toEqual(['?9:4']);
    // Where the member is reported, the list is a parameter its calls may give, as a text of the parameter is.
    expect(separated([argList(0)], comma).map(shown)).toEqual(['?']);
    expect(itemsOf([argList(1)])).toEqual([argText('text', 1)]);
  });

  it('says where the text of a variable stands in what it is given (decision record 0232)', () => {
    const red = literalText({ line: 1, column: 1 }, 'Red__c');
    expect(ownIn(red)).toBeUndefined();
    const place = { line: 1, column: 20 };
    const [own] = placedAt([[...OWN, ...red]], place);
    expect(ownIn(own ?? [])).toMatchObject({ at: place });
    // It is no part that is not known.
    expect(holePlaces([own ?? []])).toEqual({ args: [], held: [], others: [] });
  });

  it('stands at the argument where a call gives what the same call gave back (decision record 0232)', () => {
    const [call, arg] = [
      { line: 4, column: 8 },
      { line: 4, column: 20 },
    ];
    const own = literalText({ line: 2, column: 1 }, 'Red__c');
    const back: Text = [...wordText(call, 'Blue__c'), ...holeText(call, 'text')];
    const [moved, kept] = movedTo([back, own], call, arg);
    expect(moved?.map(({ at }) => at)).toEqual([arg, arg]);
    expect(kept).toEqual(own);
    // Where nothing stands at the call, or the argument has no place, the texts are the same ones.
    const texts = [own];
    expect(movedTo(texts, call, arg)).toBe(texts);
    expect(movedTo([back], call, undefined)).toEqual([back]);
  });

  it('stands where a member uses it, when it is a constant or what a method gives, with what the call gives', () => {
    const template: Text = [...literalText({ line: 1, column: 1 }, 'SELECT '), ...holeText(undefined, 'text', 0)];
    const at = { line: 9, column: 4 };
    const given = literalText({ line: 9, column: 20 }, 'Id');
    expect(usedAt([template], at, [[given]]).map(placed)).toEqual(['S4 E4 L4 E4 C4 T4  4 | I21 d22']);
    // A parameter the call gives nothing for is not known, and stands at the call.
    expect(usedAt([template], at).map(placed)).toEqual(['S4 E4 L4 E4 C4 T4  4 | ?9:4']);
  });

  it('is made under a condition that is added, also a piece that was not made under it before', () => {
    // Decision record 0261: a piece of a text that stands for others says which conditions of the text are not its own.
    const paint: Condition = { param: 0, is: true, values: ['Paint'], folded: false };
    const floor: Condition = { param: 1, is: true, values: ['Floor'], folded: false };
    const gloss: Condition = { param: 2, is: true, values: ['Gloss'], folded: false };
    const folded: Text = literalText({ line: 1, column: 1 }, 'Red__c').map((piece) => ({
      ...piece,
      under: [paint, floor],
      apart: [paint, floor],
    }));
    const apartOf = (texts: Texts): unknown => texts.map((text) => text.map((piece) => piece.apart));
    expect(apartOf(under([folded], [paint]))).toEqual([[[floor]]]);
    expect(apartOf(under([folded], [paint, floor]))).toEqual([[[]]]);
    // A condition that the piece was not told apart from leaves the list as it is.
    expect(apartOf(under([folded], [gloss]))).toEqual([[[paint, floor]]]);
  });

  it('remembers the conditions on parameters it is made under, and is not made where they rule each other out', () => {
    // Decision record 0170. `is`: the parameter is one of the values; `folded`: the case of the letters does not count.
    const of = (param: number, is: boolean, values: string[], folded = true): Condition => ({
      param,
      is,
      values,
      folded,
    });
    const text = (chars: string): Text => literalText({ line: 1, column: 1 }, chars);
    const [field] = under([text('Status__c')], [of(0, true, ['Invoice__c'])]);
    expect(field?.every((piece) => piece.under?.length === 1)).toBe(true);
    // An empty text has no piece that could keep a condition, and is made under any.
    expect(under([[]], [of(0, true, ['Invoice__c'])])).toEqual([[]]);
    expect(under([text('a')], [])).toEqual([text('a')]);

    expect(canHold([of(0, true, ['Account']), of(0, false, ['Account'])])).toBe(false);
    expect(canHold([of(0, true, ['Account']), of(0, true, ['Contact'])])).toBe(false);
    expect(canHold([of(0, true, ['Account', 'Contact']), of(0, false, ['account'])])).toBe(true);
    expect(canHold([of(0, true, ['Account']), of(1, false, ['Account'])])).toBe(true);
    expect(canHold([of(0, false, ['Account']), of(0, false, ['Contact'])])).toBe(true);
    // The case counts only where every comparison counts it: `equals` of 'Account' and `!equals` of 'ACCOUNT' can both
    // hold where the parameter is 'Account', and `==` of 'Account' with `!equals` of 'ACCOUNT' too.
    expect(canHold([of(0, true, ['Account'], false), of(0, false, ['ACCOUNT'], false)])).toBe(true);
    expect(canHold([of(0, true, ['Account'], false), of(0, false, ['Account'], false)])).toBe(false);
    expect(canHold([of(0, true, ['Account']), of(0, false, ['Account'], false)])).toBe(true);
    expect(canHold([of(0, true, ['Account'], false), of(0, false, ['ACCOUNT'])])).toBe(false);

    // A text of one way joined to a text of another that rules it out is not made.
    const account = under([text('Account')], [of(0, true, ['A'])]);
    const contact = under([text('Contact')], [of(0, false, ['A'])]);
    const name = under([text('Name')], [of(0, true, ['A'])]);
    expect(joined([...account, ...contact], name).map(known)).toEqual(['AccountName']);
    // Two ways that make the same text: it is made under the conditions both have.
    const [both] = distinct([
      ...under([text('x')], [of(0, true, ['A']), of(1, true, ['B'])]),
      ...under([text('x')], [of(1, true, ['B'])]),
    ]);
    expect(both === undefined ? [] : conditionsOf(both)).toEqual([of(1, true, ['B'])]);
    expect(distinct([...account, ...under([text('Account')], [of(0, false, ['A'])])])).toEqual([text('Account')]);
    // The first of more texts than are followed keep their conditions (decision record 0255).
    const many = Array.from({ length: MOST_TEXTS + 1 }, (_, index) =>
      under([text(String(index))], [of(0, true, ['A'])]),
    ).flat();
    expect(distinct(many).map(conditionsOf)).toEqual([
      ...Array.from({ length: MOST_TEXTS - 1 }, () => [of(0, true, ['A'])]),
      [],
    ]);
  });

  it('is made of two ways where the parameter is one that either way takes', () => {
    // Decision record 0239.
    const text = literalText({ line: 1, column: 1 }, 'x');
    const is = (...values: string[]): Condition => ({ param: 0, is: true, values, folded: true });
    const not = (...values: string[]): Condition => ({ param: 0, is: false, values, folded: true });
    const other: Condition = { param: 1, is: true, values: ['b'], folded: true };
    const either = (a: Condition[], b: Condition[]): Condition[] =>
      distinct([...under([text], a), ...under([text], b)]).flatMap(conditionsOf);
    expect(either([is('a')], [is('B', 'a')])).toEqual([is('a', 'b')]);
    expect(either([is('a')], [not('A', 'b')])).toEqual([not('b')]);
    expect(either([not('a', 'b')], [is('a')])).toEqual([not('b')]);
    expect(either([not('a', 'b')], [not('b', 'c')])).toEqual([not('b')]);
    expect(either([not('a')], [not('b')])).toEqual([]);
    expect(either([is('a')], [not('a')])).toEqual([]);
    // What the conditions of one way leave together.
    expect(either([not('a'), not('b')], [is('a'), other])).toEqual([not('b')]);
    expect(either([is('a', 'b'), not('a')], [is('c')])).toEqual([is('b', 'c')]);
    expect(either([is('a', 'b'), is('b', 'c')], [is('d')])).toEqual([is('b', 'd')]);
    expect(either([not('b'), is('a', 'b')], [is('c')])).toEqual([is('a', 'c')]);
    expect(either([other, is('a')], [other, is('b')])).toEqual([other, is('a', 'b')]);
    // A parameter that only one way has a condition on can be any, and so can one whose conditions are of two kinds.
    expect(either([is('a')], [other])).toEqual([]);
    expect(either([is('a')], [{ ...is('b'), folded: false }])).toEqual([]);
    expect(either([is('a'), { ...is('c'), folded: false }], [is('b')])).toEqual([]);
    expect(either([{ ...is('a'), record: true }], [is('b')])).toEqual([]);
    expect(either([{ ...is('a'), record: true }], [{ ...is('b'), record: true }])).toEqual([
      { ...is('a', 'b'), record: true },
    ]);
    const asked = (value: string): Condition => ({ ...is(value), asked: true });
    expect(either([asked('a')], [asked('b')])).toEqual([]);
    expect(either([is('c'), asked('a')], [is('b')])).toEqual([]);
    // The case counts where each of the conditions counts it.
    const exact = (value: string): Condition => ({ ...is(value), folded: false });
    expect(either([exact('a')], [exact('A')])).toEqual([{ ...is('a', 'A'), folded: false }]);
  });

  it('is made at a call only where the texts the call gives let its conditions hold', () => {
    const at = { line: 9, column: 4 };
    const text = (chars: string): Text => literalText({ line: 1, column: 1 }, chars);
    const invoice: Condition = { param: 0, is: true, values: ['Invoice__c'], folded: true };
    const other: Condition = { param: 0, is: false, values: ['Invoice__c'], folded: true };
    const template = [
      ...under([[...text('SELECT Status__c FROM '), ...holeText(undefined, 'text', 0)]], [invoice]),
      ...under([[...text('SELECT Name FROM '), ...holeText(undefined, 'text', 0)]], [other]),
    ];
    const given = (...names: string[]): Text[] => names.map((one) => literalText({ line: 9, column: 20 }, one));
    // An argument whose texts are every text it can be, as a literal.
    const sure = ['whole'] as const;
    expect(usedAt(template, at, [given('INVOICE__C')], sure).map(known)).toEqual(['SELECT Status__c FROM INVOICE__C']);
    expect(usedAt(template, at, [given('Account')], sure).map(known)).toEqual(['SELECT Name FROM Account']);
    // Of several texts, each way takes those it can be made with.
    expect(usedAt(template, at, [given('Invoice__c', 'Account')], sure).map(known)).toEqual([
      'SELECT Status__c FROM Invoice__c',
      'SELECT Name FROM Account',
    ]);
    // `null` is none of the values. Apex puts the word in the place of the parameter (decision record 0242).
    expect(usedAt(template, at, [[]], sure)).toEqual([
      [{ k: 'chars', text: 'SELECT Name FROM ', at }, ...noneText(at)],
    ]);
    // It is no text on its own.
    const alone = holeText(undefined, 'text', 0);
    expect(usedAt([alone], at, [[]], sure)).toEqual([]);
    const both = [alone, [...text('No. '), ...alone], [...text('No. '), ...paramList(1)]];
    expect(usedAt(both, at, [[], []], sure).map(known)).toEqual(['No. null']);
    expect(usedAt(under([text('Name')], [other]), at, [[]], sure).map(known)).toEqual(['Name']);
    // A comparison of the method with `null` chooses between its ways, and a text is never it.
    const isNull: Condition = { param: 0, is: true, values: [NO_TEXT], folded: true };
    const byNull = [...under([text('Name')], [isNull]), ...under([text('Phone')], [{ ...isNull, is: false }])];
    expect(usedAt(byNull, at, [[]], sure).map(known)).toEqual(['Name']);
    expect(usedAt(byNull, at, [given('null')], sure).map(known)).toEqual(['Phone']);
    expect(usedAt(byNull, at, [[]]).map(known)).toEqual(['Name', 'Phone']);
    expect(usedAt(byNull, at, [given('null')]).map(known)).toEqual(['Name', 'Phone']);
    // An argument that can be a text it does not show, as a variable that can be `null`, rules no way out: a way none of
    // its texts fits is made with a text that is not known.
    const loose = usedAt(template, at, [given('Account')]);
    expect(loose.map(known)).toEqual([undefined, 'SELECT Name FROM Account']);
    expect(usedAt(under([text('Status__c')], [invoice]), at, [[]]).map(known)).toEqual(['Status__c']);
    // A text the call does not know, or gives nothing for, lets every way be made, and the conditions go.
    const unknown = usedAt(template, at, [[holeText(at, 'text')]], sure);
    expect(unknown).toHaveLength(2);
    expect(usedAt(template, at).flatMap(conditionsOf)).toEqual([]);
    // A parameter of the caller handed on as it is: the conditions are on it, for the calls of the caller.
    const asItIs = ['handed'] as const;
    const handed = usedAt(template, at, [[holeText(undefined, 'text', 2)]], asItIs);
    expect(handed.map(conditionsOf)).toEqual([[{ ...invoice, param: 2 }], [{ ...other, param: 2 }]]);
    const reported = usedAt(template, at, [[argText('text', 1)]], asItIs);
    expect(reported.map(conditionsOf)[0]?.[0]).toEqual({ ...invoice, param: 1 });
    // An argument that can be `null` too has the text of the parameter alone, and is not the parameter: the conditions
    // go (decision record 0230).
    expect(usedAt(template, at, [[holeText(undefined, 'text', 2)]]).flatMap(conditionsOf)).toEqual([]);
    // A parameter that a method of a text changed is no longer the parameter: the conditions go.
    const lower = changedAs([holeText(undefined, 'text', 2)], ['lower']);
    expect(usedAt(template, at, [lower], asItIs).flatMap(conditionsOf)).toEqual([]);
  });

  it('goes with the fields of the record it is a field of, where a variable that holds one record gives it', () => {
    // Decision record 0171: the field of one record is not put together with the field of another.
    const at = { line: 9, column: 4 };
    const of = (variable: number, ...records: string[]): Condition => ({
      param: variable,
      record: true,
      is: true,
      values: records,
      folded: true,
    });
    const field = heldText('Status__c', at, [of(3, 'Invoice_Status', 'Stale_Status')]);
    const other = heldText('Quantity__c', at, [of(3, 'Line_Quantity')]);
    const object = heldText('Invoice__c', at, [of(3, 'INVOICE_STATUS')]);
    expect(joined([field, other], [object]).map(known)).toEqual(['Status__cInvoice__c']);
    // A condition on a record is not one on the parameter of the same number, and one on another variable says nothing
    // of this one.
    expect(canHold([of(0, 'Invoice_Status'), { param: 0, is: true, values: ['Line_Quantity'], folded: true }])).toBe(
      true,
    );
    expect(canHold([of(3, 'Invoice_Status'), of(4, 'Line_Quantity')])).toBe(true);
    expect(canHold([of(3, 'Invoice_Status'), of(3, 'Line_Quantity')])).toBe(false);
    // A call has no variable of the method: what it gives back was made of one record, and goes with any other text.
    const gives = joined([field], [object]);
    expect(usedAt(gives, at, [], []).flatMap(conditionsOf)).toEqual([]);
    expect(usedAt(gives, at, [[literalText(at, 'Line_Quantity')]], ['whole']).map(known)).toEqual([
      'Status__cInvoice__c',
    ]);
    // Also where the number of the variable is that of a parameter the call gives a text that the record rules out.
    expect(
      usedAt(
        [heldText('Status__c', at, [of(0, 'Invoice_Status')])],
        at,
        [[literalText(at, 'Line_Quantity')]],
        ['whole'],
      ).map(known),
    ).toEqual(['Status__c']);
    // A loop gives its variables another record at each round: a text that leaves it goes with any text, and the
    // conditions on a variable declared before the loop stay.
    const before = heldText('Invoice__c', at, [of(2, 'Invoice_Status')]);
    const left = ofEveryRound([field, other, before], 3);
    expect(left.map(conditionsOf)).toEqual([[], [], [of(2, 'Invoice_Status')]]);
    expect(joined(left.slice(0, 2), [object]).map(known)).toEqual(['Status__cInvoice__c', 'Quantity__cInvoice__c']);
    expect(ofEveryRound([before], 3)).toEqual([before]);
    const named: Condition = { param: 4, is: true, values: ['Invoice__c'], folded: true };
    expect(ofEveryRound([heldText('Status__c', at, [named, of(4, 'Invoice_Status')])], 3).map(conditionsOf)).toEqual([
      [named],
    ]);
    // Two texts that are the same once the loop is left are one.
    expect(ofEveryRound([field, heldText('Status__c', at, [of(3, 'Elsewhere')])], 3)).toEqual([
      heldText('Status__c', at),
    ]);
  });

  describe('of the texts that metadata holds (decision record 0220)', () => {
    const at = { line: 9, column: 4 };
    const call = { line: 2, column: 7 };
    const of = (variable: number, ...records: string[]): Condition => ({
      param: variable,
      record: true,
      is: true,
      values: records,
      folded: true,
    });
    const when = (value: string, param = 0): Condition => ({ param, is: true, values: [value], folded: true });
    /** The texts that `count` records hold in a field, each made under the condition that `variable` holds its record. */
    const held = (count: number, name: string, variable?: number): Text[] =>
      Array.from({ length: count }, (_, index) =>
        heldText(
          `${name}${String(index)}__c`,
          at,
          variable === undefined ? undefined : [of(variable, `Lamp${String(index)}`)],
        ),
      );
    const literals = (count: number): Text[] =>
      Array.from({ length: count }, (_, index) => literalText({ line: 1, column: 1 }, `L${String(index)}`));
    /** `count` texts of each of `forms` forms: what the records hold, after a literal that the form has alone. */
    const formsOf = (forms: number, count: number, name: string): Text[] =>
      numbered(forms, String).flatMap((form) =>
        held(count, name).map((one): Text => [...literalText({ line: 1, column: 1 }, form), ...one]),
      );
    /** A text as it reads, with `?` where a part is not known. */
    const read = (text: Text): string => text.map((piece) => (piece.k === 'hole' ? '?' : piece.text)).join('');
    /** Each text of one value with each text of another, where the conditions of the two can hold at once. */
    const eachWithEach = (first: readonly Text[], second: readonly Text[]): Text[] =>
      first
        .flatMap((one) => second.map((other): Text => [...one, ...other]))
        .filter((text) => canHold(conditionsOf(text)));
    const numbered = (count: number, name: (index: number) => string): string[] =>
      Array.from({ length: count }, (_, index) => name(index));
    const unknown = '?undefined:undefined';

    it('counts the texts of one form once among the texts of a value', () => {
      const fields = held(40, 'Glow', 3);
      // The texts of 40 records are of one form: each is kept, with its condition.
      expect(distinct(fields)).toEqual(fields);
      // So are they with what the code writes around them.
      const [select, from] = [
        literalText({ line: 9, column: 20 }, 'SELECT '),
        literalText({ line: 9, column: 40 }, ' FROM Account'),
      ];
      const query = joined(joined([select], fields), [from]);
      expect(query).toEqual(fields.map((one) => [...select, ...one, ...from]));
      expect(query).toHaveLength(40);
      expect(known(query[39] ?? [])).toBe('SELECT Glow39__c FROM Account');
      expect(conditionsOf(query[39] ?? [])).toEqual([of(3, 'Lamp39')]);
      // A text that holds no such characters is alone of its form: 15 of them and the 40 are 16 forms, which are kept.
      expect(distinct([...literals(MOST_TEXTS - 1), ...fields])).toHaveLength(MOST_TEXTS - 1 + 40);
      // Of 17 forms the first 15 are kept, and a text that is not known stands for the others. What is kept has its
      // conditions, on a variable (decision record 0239) and on a parameter (decision record 0255).
      const asked = literals(MOST_TEXTS).map((text, index): Text => {
        const [first, ...more] = text;
        return first === undefined ? text : [{ ...first, under: [when(`Case${String(index)}`)] }, ...more];
      });
      const cut = distinct([...fields, ...asked]);
      expect(cut).toHaveLength(40 + MOST_TEXTS - 2 + 1);
      expect(cut.flatMap(conditionsOf)).toEqual([...fields, ...asked.slice(0, MOST_TEXTS - 2)].flatMap(conditionsOf));
      expect(cut.slice(0, 40).map(known)).toEqual(fields.map(known));
      expect(placed(cut.at(-1) ?? [])).toBe(unknown);
      // Of more texts of one form than are followed, the first are kept, in the same way.
      const most = distinct(held(MOST_HELD + 5, 'Glow', 3));
      expect(most).toHaveLength(MOST_HELD + 1);
      expect(most.flatMap(conditionsOf)).toEqual(held(MOST_HELD, 'Glow', 3).flatMap(conditionsOf));
      expect(known(most[MOST_HELD - 1] ?? [])).toBe(`Glow${String(MOST_HELD - 1)}__c`);
      expect(placed(most.at(-1) ?? [])).toBe(unknown);
      expect(distinct([...most])).toEqual(most);
      // What metadata holds at two places is of two forms, also among many texts: as many of each as are followed.
      const places = [
        ...held(600, 'Glow'),
        ...Array.from({ length: 600 }, (_, index) => heldText(`Taper${String(index)}__c`, { line: 12, column: 4 })),
      ];
      expect(distinct(places)).toEqual(places);
    });

    it('counts what is made of the names of a list as one form however many they are (decision record 0264)', () => {
      const word = (text: string): Text => literalText({ line: 9, column: 4 }, text);
      const name = held(1, 'Glow', 3).flat();
      /** Each of 20 texts says the pieces some times before the name of a field and the others after it. */
      const each = (pieces: readonly Text[]): Text[] => {
        const said = (times: number): Text => Array.from({ length: times }, () => pieces.flat()).flat();
        return Array.from({ length: 20 }, (_, count) => [...said(count + 1), ...name, ...said(20 - count)]);
      };
      // What stands around a name, with the name in it, is said again for each name.
      const made = each([word(', '), word('toLabel('), name, word(') '), word('Spare')]);
      expect(distinct(made)).toEqual(made);
      // What only the code writes is another text each time it is said again, and each is alone of its form.
      expect(distinct(each([word(', '), word('Spare')]))).toHaveLength(MOST_TEXTS);
    });

    it('does not read again a value that was told apart', () => {
      const most = distinct(held(40, 'Glow', 3));
      expect(distinct(most)).toBe(most);
      // A value that every way of a branch leaves as it was is that value.
      expect(either([most, most])).toBe(most);
      expect(either([most, [...most]])).toEqual(most);
    });

    it('puts two fields of one record together by record, beyond as many pairs as are held each against each', () => {
      // A text goes with the texts that the same record gives, as each with each gives them (decision record 0171),
      // under the same conditions.
      const homes = Array.from({ length: 20 }, (_, index) =>
        heldText(`Hob${String(index)}__c`, at, [of(3, ...[0, 20, 40].map((start) => `lamp${String(start + index)}`))]),
      );
      const lamps = held(60, 'Glow', 3);
      expect(lamps.length * homes.length).toBeGreaterThan(MOST_HELD);
      expect(eachWithEach(lamps, homes)).toHaveLength(60);
      expect(joined(lamps, homes)).toEqual(eachWithEach(lamps, homes));
      expect(known(joined(lamps, homes)[45] ?? [])).toBe('Glow45__cHob5__c');
      // Two texts that one record gives in one value go both with the text it gives in the other.
      const twice = [...held(60, 'Tally', 3), ...held(60, 'Taper', 3)];
      expect(eachWithEach(lamps, twice)).toHaveLength(120);
      expect(joined(lamps, twice)).toEqual(eachWithEach(lamps, twice));
      // A text that two conditions on the variable leave one record for goes with the texts of that record alone.
      const narrowed = Array.from({ length: 60 }, (_, index): Text => [
        ...heldText(`Glow${String(index)}__c`, at, [of(3, `Lamp${String(index)}`, `Lamp${String(index + 1)}`)]),
        ...heldText(`Hob${String(index)}__c`, at, [of(3, `Lamp${String(index + 1)}`, `Lamp${String(index + 2)}`)]),
      ]);
      expect(eachWithEach(narrowed, twice)).toHaveLength(118);
      expect(joined(narrowed, twice)).toEqual(eachWithEach(narrowed, twice));
      expect(known(joined(narrowed, twice)[1] ?? [])).toBe('Glow0__cHob0__cTaper1__c');
      // A variable that only one of the two values has a condition on ties nothing, and rules nothing out.
      const beside = lamps.map((one): Text => [...one, ...heldText('Hob__c', at, [of(4, 'Main')])]);
      expect(joined(beside, twice)).toEqual(eachWithEach(beside, twice));
      expect(joined(beside, twice)).toHaveLength(120);
      // As many records as are followed give as many texts, and none stands for a pair left out: one record makes both.
      const whole = joined(held(MOST_HELD, 'Glow', 3), held(MOST_HELD, 'Tally', 3));
      expect(whole).toHaveLength(MOST_HELD);
      expect(known(whole.at(-1) ?? [])).toBe(`Glow${String(MOST_HELD - 1)}__cTally${String(MOST_HELD - 1)}__c`);
      // Texts of a record that holds no text of the other value go with none, as each with each gives none.
      expect(joined(held(40, 'Glow', 3), held(80, 'Tally', 3).slice(40))).toEqual([]);
    });

    it('puts a text beside what stands for the texts of the other value, where no record ties the two', () => {
      // What metadata holds in one value is not held against what it holds in the other, each with each, beyond as
      // many pairs: each text goes with what stands for the texts of the other value, a part that is not known where
      // the characters are held. So each text of either value is followed, beside a part that is not known.
      const comma = literalText({ line: 9, column: 30 }, ', ');
      const [glows, tallies] = [held(40, 'Glow'), held(40, 'Tally')];
      const both = joined(joined(glows, [comma]), tallies);
      expect(both.map(read)).toEqual([
        ...numbered(40, (index) => `Glow${String(index)}__c, ?`),
        ...numbered(40, (index) => `?, Tally${String(index)}__c`),
      ]);
      expect(placed(both[0] ?? [])).toBe('G4 l4 o4 w4 04 _4 _4 c4 | ,31  32 | ?9:4');
      expect(placed(both[40] ?? [])).toBe('?9:4 | ,31  32 | T4 a4 l4 l4 y4 04 _4 _4 c4');
      // As many pairs or fewer are made each with each, as before.
      expect(joined(held(30, 'Glow'), held(30, 'Tally'))).toHaveLength(900);
      // A text that is alone of its form goes with each text of the other value: no pair is left out.
      const variants = joined(held(300, 'Glow'), literals(5));
      expect(variants).toHaveLength(1_500);
      expect(variants.every((text) => known(text) !== undefined)).toBe(true);
      // None of two values of many texts is cut for the pairs: each text of both is followed.
      const wide = joined(held(600, 'Glow'), held(600, 'Tally'));
      expect(wide.map(read)).toEqual([
        ...numbered(600, (index) => `Glow${String(index)}__c?`),
        ...numbered(600, (index) => `?Tally${String(index)}__c`),
      ]);
      // Texts made under conditions on two variables are tied by no record: each goes under its own condition with
      // what stands for the others, which is under none on a variable that holds a record.
      const untied = joined(held(40, 'Glow', 3), held(40, 'Tally', 4));
      expect(untied).toHaveLength(80);
      expect(read(untied[39] ?? [])).toBe('Glow39__c?');
      expect(conditionsOf(untied[39] ?? [])).toEqual([of(3, 'Lamp39')]);
      expect(read(untied[40] ?? [])).toBe('?Tally0__c');
      expect(conditionsOf(untied[40] ?? [])).toEqual([of(4, 'Lamp0')]);
      // Of a value that holds texts a record ties and texts none does, the first go with the texts of their record,
      // and the others as texts that nothing ties.
      const mixed = joined(held(40, 'Glow', 3), [...held(20, 'Tally', 3), ...held(40, 'Tally').slice(20)]);
      expect(mixed.map(read)).toEqual([
        ...numbered(20, (index) => `Glow${String(index)}__cTally${String(index)}__c`),
        ...numbered(40, (index) => `Glow${String(index)}__c?`),
        ...numbered(20, (index) => `?Tally${String(index + 20)}__c`),
      ]);
      // The same with the two values the other way round: each text of the second goes beside what stands for the
      // texts of the first, of which only some are tied to it.
      const mirrored = joined([...held(20, 'Glow', 3), ...held(40, 'Glow').slice(20)], held(40, 'Tally', 3));
      expect(mirrored.map(read)).toEqual([
        ...numbered(20, (index) => `Glow${String(index)}__cTally${String(index)}__c`),
        ...numbered(20, (index) => `Glow${String(index + 20)}__c?`),
        ...numbered(40, (index) => `?Tally${String(index)}__c`),
      ]);
    });

    it('keeps on what stands for the texts of a form the conditions on parameters that each of them has', () => {
      // A text does not go with what its own condition rules out.
      const first = under(held(40, 'Glow'), [when('Invoice')]);
      expect(joined(first, under(held(40, 'Tally'), [when('Order')]))).toEqual([]);
      // Nor where each text of the other value has a further condition of its own, on one of many parameters.
      const further = held(40, 'Tally').flatMap((one, index) =>
        under([one], [when('Order'), when('x', 1 + (index % 17))]),
      );
      expect(joined(first, further)).toEqual([]);
      expect(joined(first, further)).toEqual(eachWithEach(first, further));
      // A condition that only some texts of a form have is not on what stands for them, also where the first text of
      // the form has it: a text goes beside what stands for the form once, though the condition would rule it out, and
      // what stands for its own form goes with the texts whose condition its own allows.
      const chosen = joined(first, [
        ...under(held(20, 'Tally'), [when('Order')]),
        ...under(held(40, 'Tally').slice(20), [when('Invoice')]),
      ]);
      expect(chosen.map(read)).toEqual([
        ...numbered(40, (index) => `Glow${String(index)}__c?`),
        ...numbered(20, (index) => `?Tally${String(index + 20)}__c`),
      ]);
      expect(chosen.map(conditionsOf)).toEqual(chosen.map(() => [when('Invoice')]));
      // Nor is a condition that the first text has alone.
      const alone = joined(first, [...under(held(1, 'Tally'), [when('Order')]), ...held(40, 'Tally').slice(1)]);
      expect(alone.map(read)).toEqual([
        ...numbered(40, (index) => `Glow${String(index)}__c?`),
        ...numbered(39, (index) => `?Tally${String(index + 1)}__c`),
      ]);
      // Texts that a record ties to each text of the other value go with those alone, whatever further conditions the
      // others have.
      const tied = held(40, 'Tally', 3).flatMap((one, index) => under([one], [when('x', 1 + (index % 17))]));
      expect(joined(held(40, 'Glow', 3), tied)).toEqual(eachWithEach(held(40, 'Glow', 3), tied));
      expect(joined(held(40, 'Glow', 3), tied)).toHaveLength(40);
    });

    it('ties the pairs by the variable that names the fewest records, where another names many for each text', () => {
      // Each text is made under a condition on a record of its own, and under one that names the same 300 places for
      // every text, as where the objects of a class are made at many places (decision record 0261): the pairs are
      // those of one record, and the places, which every pair shares, are not asked for each text.
      const places = of(4, ...numbered(300, (index) => `Nook${String(index)}`));
      const placed = (name: string): Texts => under(held(80, name, 3), [places]);
      expect(joined(placed('Glow'), placed('Tally')).map(read)).toEqual(
        numbered(80, (index) => `Glow${String(index)}__cTally${String(index)}__c`),
      );
    });

    it('makes the first of more pairs than are made, and puts each text beside what stands for the others', () => {
      // Texts that one record ties each to each, as two fields read beside a record that a variable holds throughout.
      const beside = (name: string): Text[] =>
        held(200, name).map((one): Text => [...heldText('Hob__c', at, [of(2, 'Main')]), ...one]);
      const throughout = joined(beside('Glow'), beside('Tally'));
      expect(throughout.map(read)).toEqual([
        ...numbered(
          MOST_HELD,
          (index) => `Hob__cGlow${String(Math.floor(index / 200))}__cHob__cTally${String(index % 200)}__c`,
        ),
        ...numbered(200, (index) => `Hob__cGlow${String(index)}__c??`),
        ...numbered(200, (index) => `??Hob__cTally${String(index)}__c`),
      ]);
      expect(conditionsOf(throughout[MOST_HELD] ?? [])).toEqual([of(2, 'Main')]);
      // Texts made under conditions that name many records each take more steps to tie than are taken: none is tied.
      const many = (name: string): Text[] =>
        Array.from({ length: 40 }, (_, index) =>
          heldText(`${name}${String(index)}__c`, at, [
            of(3, ...numbered(500, (record) => `Lamp${String(index * 500 + record)}`)),
          ]),
        );
      expect(joined(many('Glow'), many('Tally')).map(read)).toEqual([
        ...numbered(40, (index) => `Glow${String(index)}__c?`),
        ...numbered(40, (index) => `?Tally${String(index)}__c`),
      ]);
      // The steps can run out while the texts of the first value are read. Of as many texts as are followed on each
      // side, each under a condition that names 8 records of its own, the texts of the second value take half of the
      // steps, and a text of the first 16: the pairs of half of the texts are made, and since they are not all, each
      // text goes beside what stands for the others as well.
      const eight = (name: string): Text[] =>
        Array.from({ length: MOST_HELD }, (_, index) =>
          heldText(`${name}${String(index)}__c`, at, [
            of(3, ...numbered(8, (record) => `Lamp${String(index * 8 + record)}`)),
          ]),
        );
      expect(joined(eight('Glow'), eight('Tally')).map(read)).toEqual([
        ...numbered(MOST_HELD / 2, (index) => `Glow${String(index)}__cTally${String(index)}__c`),
        ...numbered(MOST_HELD, (index) => `Glow${String(index)}__c?`),
        ...numbered(MOST_HELD, (index) => `?Tally${String(index)}__c`),
      ]);
    });

    it('puts together each with each as many pairs as are held each against each, and no more', () => {
      const elsewhere = (count: number): Text[] =>
        Array.from({ length: count }, (_, index) => heldText(`Taper${String(index)}__c`, { line: 12, column: 4 }));
      // Texts of two forms in turn: what metadata holds at one place, and at another.
      const inTurn = held(32, 'Glow').map((one, index) => (index % 2 === 0 ? one : (elsewhere(32)[index] ?? one)));
      const tallies = held(32, 'Tally');
      // Two values of exactly as many pairs go each with each in the order of the first value, not by its forms.
      expect(inTurn.length * tallies.length).toBe(MOST_HELD);
      expect(joined(inTurn, tallies)).toEqual(eachWithEach(inTurn, tallies));
      expect(known(joined(inTurn, tallies)[32] ?? [])).toBe('Taper1__cTally0__c');
      // So do two forms of exactly as many pairs, in two values of more pairs.
      const more = [...held(32, 'Glow'), ...literals(1)];
      expect(joined(more, tallies)).toEqual(eachWithEach(more, tallies));
      expect(joined(more, tallies)).toHaveLength(MOST_HELD + 32);
      // A call that makes exactly as many texts makes them in the order of the texts of the method, not by its forms.
      const inTurnName = (index: number): string => `${index % 2 === 0 ? 'Glow' : 'Taper'}${String(index)}__c`;
      const once = inTurn.map((one): Text => [...one, ...holeText(undefined, 'text', 0)]);
      expect(usedAt(once, call, [tallies]).map(known)).toEqual(
        numbered(MOST_HELD, (index) => `${inTurnName(Math.floor(index / 32))}Tally${String(index % 32)}__c`),
      );
      // So does a form of the method that makes exactly as many, in a call that makes more: its texts take each text
      // of the argument in the order of the argument, not by the forms of the argument.
      const withAlone = [
        ...held(32, 'Glow').map((one): Text => [...one, ...holeText(undefined, 'text', 0)]),
        [...literalText({ line: 1, column: 1 }, 'Id,'), ...holeText(undefined, 'text', 0)],
      ];
      expect(usedAt(withAlone, call, [inTurn]).map(known)).toEqual([
        ...numbered(MOST_HELD, (index) => `Glow${String(Math.floor(index / 32))}__c${inTurnName(index % 32)}`),
        ...numbered(32, (index) => `Id,${inTurnName(index)}`),
      ]);
      // A call that makes more: a form of an argument that makes exactly as many pairs with the texts of a form of
      // the method goes with each of them, and nothing stands for it.
      const twice = held(32, 'Glow').map((one): Text => [
        ...one,
        ...holeText(undefined, 'text', 0),
        ...holeText(undefined, 'text', 1),
      ]);
      expect(usedAt(twice, call, [tallies, literals(2)]).map(known)).toEqual(
        numbered(
          2 * MOST_HELD,
          (index) =>
            `Glow${String(Math.floor(index / 64))}__cTally${String(Math.floor(index / 2) % 32)}__cL${String(index % 2)}`,
        ),
      );
    });

    it('cuts short what two values of many forms make together', () => {
      // The texts that two values of several forms make together are told apart as those of any value: of more forms
      // than are followed, the first are kept, and a text that is not known stands for the others.
      const some = joined(formsOf(5, 40, 'Glow'), formsOf(5, 40, 'Tally'));
      expect(some).toHaveLength((MOST_TEXTS - 1) * 40 + 1);
      expect(some.flatMap(conditionsOf)).toEqual([]);
      expect(read(some[0] ?? [])).toBe('0Glow0__c0?');
      expect(placed(some.at(-1) ?? [])).toBe(unknown);
      // Once more texts are made than a value is followed as, the forms that are left are not put together. That
      // bounds the work, and shows in no text here: of all the texts, the same first forms would be kept.
      const more = joined(formsOf(8, 300, 'Glow'), formsOf(8, 300, 'Tally'));
      expect(more).toHaveLength((MOST_TEXTS - 1) * 300 + 1);
      expect(read(more[0] ?? [])).toBe('0Glow0__c0?');
      expect(read(more.at(-2) ?? [])).toBe('0Glow299__c7?');
      expect(placed(more.at(-1) ?? [])).toBe(unknown);
    });

    it('cuts short a value whose texts hold more pieces than a value is followed with', () => {
      // A text is as long as the texts the code puts one after another. A long text after each of many makes texts
      // that hold more pieces in all than are followed: the first that hold as many are kept, with their conditions on
      // a variable, and a text that is not known stands for the others.
      const long: Text = numbered(1100, () => 'x').flatMap((word) => literalText(at, word));
      const kept = Math.floor(MOST_PIECES / (1 + long.length));
      expect(kept).toBeLessThan(MOST_HELD);
      const after = joined(held(MOST_HELD, 'Glow', 3), [long]);
      expect(after).toHaveLength(kept + 1);
      expect(after.flatMap(conditionsOf)).toEqual(held(kept, 'Glow', 3).flatMap(conditionsOf));
      expect(read(after[0] ?? [])).toBe(`Glow0__c${'x'.repeat(long.length)}`);
      expect(read(after.at(-2) ?? [])).toBe(`Glow${String(kept - 1)}__c${'x'.repeat(long.length)}`);
      expect(placed(after.at(-1) ?? [])).toBe(unknown);
      // The same of a long text before each of many, and of two long texts after each of fewer, each with each.
      const before = joined([long], held(MOST_HELD, 'Glow', 3));
      expect(before).toHaveLength(kept + 1);
      expect(read(before.at(-2) ?? [])).toBe(`${'x'.repeat(long.length)}Glow${String(kept - 1)}__c`);
      const other: Text = [...long.slice(1), ...literalText(at, 'y')];
      const each = joined(held(500, 'Glow'), [long, other]);
      expect(each).toHaveLength(kept + 1);
      expect(read(each[1] ?? [])).toBe(`Glow0__c${'x'.repeat(long.length - 1)}y`);
      expect(read(each.at(-2) ?? [])).toBe(
        `Glow${String(Math.floor((kept - 1) / 2))}__c${'x'.repeat(long.length - 1)}${kept % 2 === 0 ? 'y' : 'x'}`,
      );
      expect(placed(each.at(-1) ?? [])).toBe(unknown);
      // A value of fewer pieces is whole.
      expect(joined(held(kept, 'Glow'), [long])).toHaveLength(kept);
      // A value that holds as many pieces is cut wherever it is told apart, however it was made.
      const told = distinct(held(MOST_HELD, 'Glow', 3).map((one): Text => [...one, ...long]));
      expect(told).toHaveLength(kept + 1);
      expect(told.flatMap(conditionsOf)).toEqual(held(kept, 'Glow', 3).flatMap(conditionsOf));
      expect(known((told.at(-2) ?? []).slice(0, 1))).toBe(`Glow${String(kept - 1)}__c`);
      expect(placed(told.at(-1) ?? [])).toBe(unknown);
    });

    // One text can hold as many pieces as a value is followed with. Whether the texts made are too many is asked after
    // each of them, so that no more texts of that length are made than the first that are kept. The test ends within
    // its limit only so. It takes about 4 seconds, most of them to tell the long texts apart, and as many texts of
    // this length as the other value holds took 46 seconds to make and to cut, and 148 seconds at the call.
    it('makes no more texts than a value is followed with of a long text before each of many', () => {
      const long: Text = numbered(2 ** 17, () => 'x').flatMap((word) => literalText(at, word));
      const kept = Math.floor(MOST_PIECES / (1 + long.length));
      expect(kept).toBe(7);
      // The long text or a short one, so that the two values are put together by their forms.
      const first = either([[long], literals(1)]);
      const made = joined(first, held(MOST_HELD, 'Glow', 3));
      expect(made).toHaveLength(kept + 1);
      expect(made.flatMap(conditionsOf)).toEqual(held(kept, 'Glow', 3).flatMap(conditionsOf));
      expect(made.slice(0, kept).map((text) => text.length)).toEqual(
        numbered(kept, () => '').map(() => 1 + long.length),
      );
      expect(known((made.at(-2) ?? []).slice(-1))).toBe(`Glow${String(kept - 1)}__c`);
      expect(placed(made.at(-1) ?? [])).toBe(unknown);
      // The same at a call that gives the long text to a parameter of a method that gives back many texts of one form
      // and one of another, so that the texts of the method are read by their forms.
      const method = [
        ...held(MOST_HELD, 'Glow', 3).map((one): Text => [...one, ...holeText(undefined, 'text', 0)]),
        [...literalText({ line: 1, column: 1 }, 'Id,'), ...holeText(undefined, 'text', 0)],
      ];
      const called = usedAt(method, call, [[long]]);
      expect(called).toHaveLength(kept + 1);
      expect(called.slice(0, kept).map((text) => text.length)).toEqual(
        numbered(kept, () => '').map(() => 1 + long.length),
      );
      expect(known((called.at(-2) ?? []).slice(0, 1))).toBe(`Glow${String(kept - 1)}__c`);
      expect(placed(called.at(-1) ?? [])).toBe(unknown);
    }, 30_000);

    it('reads a call that gives many texts to a method that gives back many', () => {
      // What a method gives back is every text, where a member uses it.
      const given = usedAt(held(MOST_HELD, 'Glow', 3), call);
      expect(given).toHaveLength(MOST_HELD);
      expect(given.flatMap(conditionsOf)).toEqual([]);
      expect(placed(given[0] ?? [])).toMatch(/^G7 l7 /);
      // Each text of the method takes what stands for the texts of the argument, and what stands for the texts of the
      // method takes each text of the argument, once.
      const method = (count: number): Text[] =>
        held(count, 'Glow', 3).map((one): Text => [...one, ...holeText(undefined, 'text', 0)]);
      const called = usedAt(method(300), call, [held(300, 'Tally')]);
      expect(called.map(read)).toEqual([
        ...numbered(300, (index) => `Glow${String(index)}__c?`),
        ...numbered(300, (index) => `?Tally${String(index)}__c`),
      ]);
      expect(called.flatMap(conditionsOf)).toEqual([]);
      // Few texts for the parameter, or texts that are each alone of their form, go with each text of the method.
      expect(usedAt(method(300), call, [literals(3)]).map(known)).toEqual(
        numbered(900, (index) => `Glow${String(Math.floor(index / 3))}__cL${String(index % 3)}`),
      );
      const two = usedAt(method(600), call, [literals(2)]);
      expect(two).toHaveLength(1_200);
      expect(two.every((text) => known(text) !== undefined)).toBe(true);
      // A text of the method that is alone of its form takes each text of the argument, beside the others.
      const alone: Text = [...literalText({ line: 1, column: 1 }, 'Id,'), ...holeText(undefined, 'text', 0)];
      expect(usedAt([alone, ...method(300)], call, [held(300, 'Tally')]).map(read)).toEqual([
        ...numbered(300, (index) => `Id,Tally${String(index)}__c`),
        ...numbered(300, (index) => `Glow${String(index)}__c?`),
        ...numbered(300, (index) => `?Tally${String(index)}__c`),
      ]);
      // A way of the method that the call rules out is not made, nor is what stands for the texts of its form.
      const kinds = held(300, 'Glow', 3).map((one, index): readonly Text[] =>
        under([[...one, ...holeText(undefined, 'text', 1)]], [when(index < 150 ? 'Invoice' : 'Order')]),
      );
      const kind = (value: string): Text[] => [literalText(at, value)];
      const chosen = usedAt(kinds.flat(), call, [kind('Invoice'), held(300, 'Tally')], ['whole', undefined]);
      expect(chosen.map(read)).toEqual([
        ...numbered(150, (index) => `Glow${String(index)}__c?`),
        ...numbered(300, (index) => `?Tally${String(index)}__c`),
      ]);
      expect(usedAt(kinds.flat(), call, [kind('Account'), held(300, 'Tally')], ['whole', undefined])).toEqual([]);
      // Once more texts are made than a value is followed as, the value is cut short.
      const forms = formsOf(8, 300, 'Glow').map((one): Text => [...one, ...holeText(undefined, 'text', 0)]);
      const most = usedAt(forms, call, [formsOf(8, 300, 'Tally')]);
      expect(most).toHaveLength((MOST_TEXTS - 1) * 300 + 1);
      expect(read(most[0] ?? [])).toBe('0Glow0__c0?');
      expect(placed(most.at(-1) ?? [])).toBe(unknown);
    });

    it('keeps the texts of a list, and what `String.join` and a loop through the list make of them', () => {
      const comma = literalText({ line: 9, column: 30 }, ', ');
      const glows = held(40, 'Glow');
      const list = appended([[]], loosened(glows));
      expect(separated(list, [comma]).map(known)).toEqual(glows.map(known));
      expect(itemsOf(list).map(known)).toEqual(glows.map(known));
    });

    it('counts lists of such texts once, however many items of a form each holds (decision record 0239)', () => {
      const rounds: Texts[] = [[[]]];
      for (const glow of held(20, 'Glow')) rounds.push(appended(rounds.at(-1) ?? [], loosened([glow])));
      const lists = rounds
        .slice(1)
        .map((list) => under(list, [when(String(list[0]?.length))]))
        .flat();
      expect(lists).toHaveLength(20);
      expect(distinct([...literals(MOST_TEXTS - 1), ...lists])).toHaveLength(MOST_TEXTS - 1 + 20);
    });
  });

  describe('of a list that is more ways than are followed (decision record 0239)', () => {
    const word = (text: string): Text => literalText({ line: 9, column: 4 }, text);
    const inRound = (index: number): Condition => ({
      ...{ param: 5, record: true, is: true, folded: true },
      values: [`Round${String(index)}`],
    });
    const names = Array.from({ length: MOST_TEXTS }, (_, index) => `Glow${String(index)}__c`);
    const alone = names.flatMap((name, index) => under(appended([[]], [word(name)]), [inRound(index)]));
    /** The list of each round as a loop finds it, and with the item that the round adds to it. */
    const grownBy = (item: string): Texts =>
      distinct([...alone, ...alone.flatMap((list) => appended([list], [word(item)]))]);
    const grown = grownBy('Id');
    const shown = (texts: Texts): (string | undefined)[] => texts.map(known);

    it('leaves out a way of which another one holds every item', () => {
      const made = separated(grown, [word(', ')]);
      expect(shown(made)).toEqual(names.map((name) => `${name}, Id`));
      expect(made.map((text) => new Set(conditionsOf(text)).size)).toEqual(names.map(() => 1));
      expect(shown(itemsOf(grownBy(names[0] ?? '')))).toEqual(names);
      // An item that is added later is added to each, and what is left out is not counted among them.
      const more = distinct([...appended(grown, [word('Name')])]);
      expect(shown(separated(more, [word(', ')]))).toEqual(names.map((name) => `${name}, Id, Name`));
      // So it is of the list after the items of another one.
      expect(shown(separated(appendedAll([[word('Name')].flat()], grown), [word(', ')])).length).toBe(MOST_TEXTS);
    });

    it('says that a text is not known where the items are put together with nothing that parts two names', () => {
      for (const between of ['', '__c, ', ', Not', '.']) {
        const made = shown(separated(grown, [word(between)]));
        expect(made, between).toContain(`Glow3__c${between}Id`);
        expect(made.at(-1), between).toBeUndefined();
      }
      // One of two texts that can stand there parts them, and the other does not.
      expect(shown(separated(grown, [word(', '), word('')])).at(-1)).toBeUndefined();
      // Such a text is an item of another list that is not known.
      const nested = appended([[]], separated(grown, [word('')]));
      expect(shown(separated(nested, [word(', ')]))).toContain(undefined);
      expect(shown(itemsOf(nested))).toContain(undefined);
    });

    it('keeps a way that is made where the other one is not', () => {
      const elsewhere = names.flatMap((name, index) =>
        under(appended(appended([[]], [word(name)]), [word('Id')]), [inRound(index + 1)]),
      );
      expect(shown(separated(distinct([...alone, ...elsewhere]), [word(', ')])).at(-1)).toBeUndefined();
    });
  });

  it('is made under one of the values of either of two ways that make it, up to a number of them', () => {
    const cases = (count: number): string[] => Array.from({ length: count }, (_, index) => `case${String(index)}`);
    const of = (...values: string[]): Condition => ({ param: 0, is: true, values, folded: true });
    const made = (count: number): readonly Condition[] =>
      either(cases(count).map((value) => under([literalText({ line: 1, column: 1 }, 'Id')], [of(value)]))).flatMap(
        conditionsOf,
      );
    expect(made(3)).toEqual([of(...cases(3))]);
    expect(made(256)).toEqual([of(...cases(256))]);
    expect(made(257)).toEqual([]);
  });

  it('is the rest of a text that the code makes for no record, with what it writes after that (decision record 0264)', () => {
    const word = (text: string): Texts => [literalText({ line: 1, column: 1 }, text)];
    expect(plus(word('a'), word('b')).map(known)).toEqual(['ab']);
    const nothing = plus(word('SELECT '), OF_NO_RECORD);
    expect(nothing).toEqual([]);
    const rest = plus(plus(nothing, word(' FROM ')), word('Lamp__c'));
    expect(rest.map(known)).toEqual([' FROM Lamp__c']);
    // No way of the code makes it beside another text, as an item of a list.
    expect(rest.map((text) => canHold(conditionsOf(text)))).toEqual([false]);
    expect(plus(plus(nothing, word(' FROM ')), OF_NO_RECORD)).toEqual([]);
  });

  it('says at which places the objects are made that hold one of several texts, where each has a known place', () => {
    const of = (text: string, ...made: readonly Condition[]): Texts =>
      under([literalText({ line: 1, column: 1 }, text)], made);
    const first = of('a', madeAt(1, 'one'));
    expect(madeTogether([...first, ...of('b', madeAt(1, 'two'))])).toEqual([madeAt(1, 'one', 'two')]);
    // A text that any object of the class can hold says nothing of where the object is made.
    expect(madeTogether([...first, ...of('b')])).toEqual([]);
    expect(madeTogether([...first, ...of('b', madeAt(2, 'two'))])).toEqual([]);
    expect(madeTogether([])).toEqual([]);
    const many = Array.from({ length: 33 }, (_, index) => `place ${String(index)}`);
    expect(madeTogether([...first, ...of('b', madeAt(1, ...many))])).toEqual([]);
  });

  it('is changed as the methods of a text change it, and keeps the place of each character', () => {
    const text = literalText({ line: 1, column: 1 }, "  it's  ");
    const trim = ['trimmed-start', 'trimmed-end'] as const;
    const made = (of: Text, ...changes: Change[]): string => changedAs([of], changes).map(placed).join(' or ');
    expect(made(text, ...trim)).toBe("i4 t5 '6 s7");
    expect(made(text, ...trim, { end: "'s" })).toBe('i4 t5');
    expect(made(text, ...trim, { start: 'it' })).toBe("'6 s7");
    expect(changedAs([text], [{ end: 'no' }])[0]).toBe(text);
    expect(changedAs([[]], [{ end: 'no' }])).toEqual([[]]);
    expect(changedAs([[]], ['trimmed-end'])).toEqual([[]]);
    expect(made(text, ...trim, 'escaped')).toBe("i4 t5 | \\6 '6 | s7");
    expect(made(text, ...trim, 'upper')).toBe("I4 T5 '6 S7");
    // Across the pieces of a text put together: a piece of spaces only, and an end or a start in two pieces.
    const two: Text = [
      ...literalText({ line: 1, column: 1 }, ' '),
      ...literalText({ line: 2, column: 1 }, ' Name, '),
      ...literalText({ line: 3, column: 1 }, ', '),
    ];
    expect(made(two, ...trim)).toBe('N3 a4 m5 e6 ,7  8 | ,2');
    expect(made(two, { end: ', , ' })).toBe(' 2 |  2 N3 a4 m5 e6');
    expect(made(two, { start: '  Na' })).toBe('m5 e6 ,7  8 | ,2  3');
  });

  it('is changed where a call gives it, as the method that is given it changes it', () => {
    const at = { line: 7, column: 1 };
    const param = holeText(undefined, 'text', 0);
    const written = (text: string): Text => literalText(at, text);
    const gives = (of: Text, changes: Change[], text: string): (string | undefined)[] =>
      usedAt(changedAs([of], changes), at, [[written(text)]]).map(known);
    expect(gives(param, ['lower'], 'Red__c')).toEqual(['red__c']);
    expect(gives(param, ['trimmed-start', 'trimmed-end'], ' Red__c ')).toEqual(['Red__c']);
    expect(gives(param, ['escaped'], "a'b")).toEqual(["a\\'b"]);
    expect(gives(param, [{ end: 'x' }, { start: 'S.' }, 'upper'], 'S.Red__cx')).toEqual(['RED__C']);
    // One after the other: the other case after an end that was taken away, and the last case where nothing is between.
    expect(gives(param, ['upper', { end: 'C' }, 'lower'], 'Red__c')).toEqual(['red__']);
    expect(gives(param, ['upper', 'lower', 'upper', 'lower'], 'Red__c')).toEqual(['red__c']);
    expect(gives(param, ['lower', { end: 'x' }, 'lower'], 'Red__cX')).toEqual(['red__c']);
    expect(gives(param, ['escaped', 'escaped'], "a'b")).toEqual(["a\\\\'b"]);
    // Of one text that holds the parameter as it is and changed, each part is what it is.
    expect(gives([...param, ...(changedAs([param], ['lower'])[0] ?? [])], [], 'Ab')).toEqual(['Abab']);
    // Only what stands at the end or at the start is what is taken from there.
    expect(gives([...param, ...written('__c')], [{ end: '__c' }], 'Red__c')).toEqual(['Red__c']);
    expect(gives([...written('S.'), ...param], [{ end: '__c' }], 'Red__c')).toEqual(['S.Red']);
    expect(gives([...param, ...written(' ')], ['trimmed-end'], 'Red__c ')).toEqual(['Red__c']);
    // An end or a start that goes over into the part the call gives: what the code writes of it stays where the part
    // lacks the rest.
    const inTwo: Text = [...param, ...written('_old')];
    expect(gives(inTwo, [{ end: '__old' }], 'Red_')).toEqual(['Red']);
    expect(gives(inTwo, [{ end: '__old' }], 'Red')).toEqual(['Red_old']);
    expect(gives(inTwo, [{ end: '__old' }], '')).toEqual(['_old']);
    expect(gives([...written('S'), ...param], [{ start: 'S.' }], '.Red')).toEqual(['Red']);
    expect(gives([...written('S'), ...param], [{ start: 'S.' }], 'Red')).toEqual(['SRed']);
    expect(gives([...written('x_old'), ...param, ...written('d')], [{ end: '_old' }], '')).toEqual(['x_oldd']);
    // So where it goes over once more, into what the caller of the caller gives.
    const thrice = (text: string): (string | undefined)[] =>
      usedAt(usedAt(changedAs([inTwo], [{ end: '-__old' }]), at, [[[...param, ...written('_')]]]), at, [
        [written(text)],
      ]).map(known);
    expect(['Red-', 'Red'].flatMap(thrice)).toEqual(['Red', 'Red__old']);
    const twice = (text: string): (string | undefined)[] =>
      usedAt(
        usedAt(changedAs([[...written('S'), ...param]], [{ start: 'S.-' }]), at, [[[...written('.'), ...param]]]),
        at,
        [[written(text)]],
      ).map(known);
    expect(['-Red', 'Red'].flatMap(twice)).toEqual(['Red', 'S.Red']);
    // Into a part that no call gives, it is not known what is left of them.
    const other = holeText({ line: 3, column: 2 }, 'number');
    expect(changedAs([[...written('Red'), ...other, ...written('c')]], [{ end: '__c' }])).toEqual([
      [...written('Red'), ...holeText({ line: 3, column: 2 }, 'text')],
    ]);
    // A part that is changed again and again, as in a loop, is not known in the end, but where that changes nothing.
    expect(gives(param, new Array<Change>(9).fill('lower'), 'Red__c')).toEqual(['red__c']);
    const often = Array.from({ length: 9 }, (_, index) => ({ end: String(index) }));
    expect(gives(param, often.slice(1), 'Red__c')).toEqual(['Red__c']);
    expect(gives(param, often, 'Red__c')).toEqual([undefined]);
    // White space at the start and at the end is one change.
    const trimmed = often.slice(0, 4).flatMap((end): Change[] => ['trimmed-start', 'trimmed-end', end]);
    expect(gives(param, trimmed, ' Red__c ')).toEqual(['Red__c']);
    expect(gives(param, [...trimmed, 'trimmed-end'], ' Red__c ')).toEqual([undefined]);
    // A part that is not known is made under the conditions of what it stands for.
    const warm: Condition = { param: 1, is: true, values: ['warm'], folded: false };
    const changed = (changes: Change[]): Texts => changedAs(under([[...param, ...written('c')]], [warm]), changes);
    expect([often, [{ end: '__c' }], ['lower' as const]].map((changes) => changed(changes).map(conditionsOf))).toEqual([
      [[warm]],
      [[warm]],
      [[warm]],
    ]);
    expect(changedAs(under([[...param]], [warm]), often).map(conditionsOf)).toEqual([[warm]]);
    const [cut = []] = changedAs([[...written('Red_'), ...param]], [{ end: '_x' }]);
    expect(usedAt([cut], at, [under([written('x')], [warm])]).map(conditionsOf)).toEqual([[warm]]);
    // So is an empty text beside which there is no white space to take away.
    const second = holeText(undefined, 'text', 1);
    const both = usedAt(changedAs([[...second, ...param]], ['trimmed-end']), at, [
      under([written(' ')], [warm]),
      [written('Red')],
    ]);
    expect([both.map(known), both.map(conditionsOf)]).toEqual([['Red'], [[warm]]]);
  });

  it('leaves a mark of an empty text at the argument that gives it, also where two arguments give one text', () => {
    const at = { line: 7, column: 1 };
    const given = [literalText({ line: 5, column: 1 }, '_x')];
    const places = [
      { line: 7, column: 5 },
      { line: 7, column: 9 },
    ];
    const changed = changedAs(
      [0, 1].map((param) => holeText(undefined, 'text', param)),
      [{ end: '_x' }],
    );
    expect(usedAt(changed, at, [given, given], [], undefined, undefined, places)).toEqual(
      places.map((place) => [{ k: 'chars', text: '', at: place }]),
    );
  });

  it('is not known where a call gives less than a change takes away, and the rest can stand beside it', () => {
    const at = { line: 7, column: 1 };
    const param = holeText(undefined, 'text', 0);
    const written = (text: string): Text => literalText(at, text);
    const gives = (of: Text, change: Change, ...given: string[]): (string | undefined)[] =>
      given.flatMap((text) => usedAt(changedAs([of], [change]), at, [[written(text)]]).map(known));
    const behind = (text: string): Text => [...written(text), ...param];
    const before = (text: string): Text => [...param, ...written(text)];
    expect(gives(behind('Red_o'), { end: '_old' }, '', 'ld', 'old', 'x_old')).toEqual([
      ...[undefined, undefined, undefined],
      'Red_ox',
    ]);
    expect(gives(before('ld_Red'), { start: 'old_' }, '', 'o', 'old', 'old_x')).toEqual([
      ...[undefined, undefined, undefined],
      'xld_Red',
    ]);
    // Nothing beside the part starts what is taken away.
    expect(gives(behind('Red'), { end: '_old' }, '', 'old', '_old')).toEqual(['Red', 'Redold', 'Red']);
    expect(gives(before('Red'), { start: 'old_' }, '', 'old', 'old_')).toEqual(['Red', 'oldRed', 'Red']);
    expect(gives(behind('Red '), 'trimmed-end', '', ' ', 'x ')).toEqual([undefined, undefined, 'Red x']);
    expect(gives(before(' Red'), 'trimmed-start', '', ' ', ' x')).toEqual([undefined, undefined, 'x Red']);
    expect(gives(behind('Red'), 'trimmed-end', '', ' ')).toEqual(['Red', 'Red']);
    // Another part that is not known stands beside it, or behind characters that are less than what is taken away.
    const open = holeText({ line: 3, column: 2 }, 'text');
    const lastOf = (of: Text, change: Change, text: string): (string | undefined)[] =>
      usedAt(changedAs([of], [change]), at, [[written(text)]]).map((made) => known(made.slice(1)));
    expect(lastOf([...open, ...param], { end: '_old' }, 'ld')).toEqual([undefined]);
    expect(lastOf([...open, ...behind('o')], { end: '_old' }, 'ld')).toEqual([undefined]);
    expect(lastOf([...open, ...behind('x')], { end: '_old' }, 'ld')).toEqual(['xld']);
    expect(lastOf([...open, ...param], 'trimmed-end', ' ')).toEqual([undefined]);
    // The text that a call gives holds a parameter of the caller, which its own call gives.
    const twice = usedAt(changedAs([behind('Red_')], [{ end: '_old' }]), at, [[[...written('o'), ...param]]]);
    expect(usedAt(twice, at, [[written('ld')], [written('x')]]).map(known)).toEqual([undefined]);
    expect(usedAt(twice, at, [[written('x')]]).map(known)).toEqual(['Red_ox']);
  });

  it('stands at the argument where a change leaves nothing of it, or nothing that is known', () => {
    const at = { line: 7, column: 1 };
    const place = { line: 9, column: 4 };
    const param = holeText(undefined, 'text', 0);
    const made = (of: Text, given: Text): Texts => usedAt([of], at, [[given]], [], undefined, undefined, [place]);
    const [trimmed = []] = changedAs([param], ['trimmed-start', 'trimmed-end']);
    expect(made(trimmed, literalText({ line: 1, column: 1 }, ' '))).toEqual([[{ k: 'chars', text: '', at: place }]]);
    const [cut = []] = changedAs([[...literalText(at, 'Red_'), ...param]], [{ end: '_x' }]);
    expect(made(cut, literalText({ line: 1, column: 1 }, 'x')).map((text) => text.at(-1))).toEqual([
      { k: 'hole', at: place, of: 'text' },
    ]);
  });

  it('is not known where nothing is left of a part that is given without a place, and white space can have gone', () => {
    const at = { line: 7, column: 1 };
    const param = holeText(undefined, 'text', 0);
    const written: Text = [...param, ...param, ...literalText(at, 'Red')];
    const [cut = []] = changedAs(changedAs([written], ['trimmed-start', 'trimmed-end']), [{ end: ' Red' }]);
    // Java leaves `Red`: `trim` takes the white space that the end starts with.
    expect(usedAt([cut], at, [[literalText(at, ' ')]]).map(known)).toEqual([undefined]);
  });

  it('stands at the argument beside an item of a variable of which a change leaves nothing', () => {
    const at = { line: 7, column: 1 };
    const places = [
      { line: 9, column: 4 },
      { line: 9, column: 8 },
    ];
    const item: Text = [{ k: 'hole', at: undefined, of: 'text', variable: 3, spread: 'each' }];
    const texts = [0, 1].map((param): Text => [...item, ...holeText(undefined, 'text', param)]);
    const given = [[literalText({ line: 1, column: 1 }, ' Red')], [literalText({ line: 1, column: 1 }, ' Blue')]];
    const made = usedAt(changedAs(texts, ['trimmed-start']), at, given, [], undefined, () => [listOf([[]])], places);
    expect(made.map(([first]) => first)).toEqual(places.map((place) => ({ k: 'hole', at: place, of: 'text' })));
  });

  it('places a part that a branch does not know where the value enters a text', () => {
    const texts = [[...literalText({ line: 1, column: 1 }, 'a'), ...holeText(undefined, 'text')]];
    expect(placedAt(texts, { line: 5, column: 2 }).map(placed)).toEqual(['a2 | ?5:2']);
    // A part of a parameter is given by the call, and one that has a place keeps it.
    const kept = [[...holeText(undefined, 'text', 0), ...holeText({ line: 1, column: 1 }, 'text')]];
    expect(placedAt(kept, { line: 5, column: 2 })).toBe(kept);
  });

  it('is formatted as Java formats a message: two quotes are one, and one quote keeps what follows as it is', () => {
    const format = literalText({ line: 1, column: 1 }, "{0} = ''{1}'' '{2}' {3}");
    const items = [[literalText({ line: 2, column: 1 }, 'Name')], undefined];
    expect(formatted(format, items, { line: 2, column: 1 }).map(known)).toEqual([undefined]);
    const texts = formatted(format, items, { line: 2, column: 1 });
    expect(texts.map((text) => text.map((piece) => (piece.k === 'hole' ? '?' : piece.text)).join(''))).toEqual([
      "Name = '?' {2} ?",
    ]);
  });

  it('is a name where its characters are one name, and says where it is not known otherwise', () => {
    expect(nameIn(literalText({ line: 1, column: 1 }, 'Amount__c'))).toEqual({
      name: { text: 'Amount__c', at: { line: 1, column: 2 } },
    });
    expect(nameIn(literalText({ line: 1, column: 1 }, 'Account.Name'))).toEqual({ unknown: { line: 1, column: 2 } });
    expect(
      nameIn([...literalText({ line: 1, column: 1 }, 'ns__'), ...holeText({ line: 4, column: 8 }, 'text')]),
    ).toEqual({
      unknown: { line: 4, column: 8 },
    });
  });

  it('names a named credential where it is an address that begins with `callout:` (decision record 0097)', () => {
    const at = { line: 1, column: 1 };
    const said = (text: Text): unknown => {
      const found = credentialIn(text);
      if (found === null || 'unknown' in found) return found;
      return `${found.name.text} ${String(found.name.at?.line)}:${String(found.name.at?.column)}`;
    };
    const hole = holeText({ line: 4, column: 8 }, 'text');
    // The name ends at the first character that is none of a name, or with the text.
    expect(said(literalText(at, 'callout:Billing/v1'))).toBe('Billing 1:10');
    expect(said(literalText(at, 'callout:Billing'))).toBe('Billing 1:10');
    expect(said(literalText(at, 'CallOut:ns__Billing_2?x'))).toBe('ns__Billing_2 1:10');
    // In pieces: the scheme and the name can each be in several, and the name stands where its first character does.
    const pieces: Text = [
      ...literalText(at, 'call'),
      ...literalText({ line: 2, column: 1 }, 'out:'),
      ...literalText({ line: 3, column: 1 }, 'Bill'),
      ...literalText({ line: 5, column: 1 }, 'ing/'),
      ...hole,
    ];
    expect(said(pieces)).toBe('Billing 3:2');
    expect(said([...literalText(at, 'callout:B'), ...literalText({ line: 3, column: 1 }, '/x')])).toBe('B 1:10');
    // A value that is `null` says nothing of the name in front of it, and is none (decision record 0242).
    const none = noneText({ line: 4, column: 8 });
    expect(said([...literalText(at, 'callout:Billing/'), ...none])).toBe('Billing 1:10');
    expect(said([...literalText(at, 'callout:Billing'), ...none])).toBe('Billing 1:10');
    expect(said([...literalText(at, 'callout:'), ...none])).toBeNull();
    // A name that ends within a piece does not go on in the next.
    expect(said([...literalText(at, 'callout:Bill/'), ...literalText({ line: 3, column: 1 }, 'ing')])).toBe(
      'Bill 1:10',
    );
    // The pieces that hold a character of `callout:` or of the name, and no other, are given with it.
    const held = (text: Text): string | undefined => {
      const found = credentialIn(text);
      return found !== null && 'name' in found ? known(found.of) : undefined;
    };
    expect(held(pieces)).toBe('callout:Billing/');
    expect(held([...literalText(at, 'callout:'), ...literalText(at, 'B'), ...literalText(at, '/x')])).toBe('callout:B');
    // An empty piece, such as the mark of an empty text a call gives, is of the name before it starts, and not after.
    const empty: Text = [{ k: 'chars', text: '', at: { line: 9, column: 9 } }];
    const pieceCount = (text: Text): number | undefined => {
      const found = credentialIn(text);
      return found !== null && 'name' in found ? found.of.length : undefined;
    };
    expect(pieceCount([...empty, ...literalText(at, 'callout:B'), ...empty, ...literalText(at, '/x')])).toBe(2);
    expect(pieceCount([...literalText(at, 'callout:'), ...empty, ...literalText(at, 'B')])).toBe(3);
    expect(pieceCount([...literalText(at, 'callout:B'), ...empty, ...literalText(at, 'C/x')])).toBe(2);
    // An empty piece gives nothing else.
    expect(said([...empty, ...literalText(at, 'callout:'), ...empty, ...literalText(at, 'A')])).toBe('A 1:2');
    expect(said([...literalText(at, 'callout:B'), ...empty, ...literalText(at, 'C/x')])).toBe('BC 1:10');
    // What is not known after a name ends the name. Before one, and within the scheme, it is what is not known.
    expect(said([...literalText(at, 'callout:Bill'), ...hole, ...literalText(at, 'ing')])).toBe('Bill 1:10');
    expect(said([...literalText(at, 'callout:'), ...hole, ...literalText(at, '/x')])).toEqual({
      unknown: { line: 4, column: 8 },
    });
    expect(said([...literalText(at, 'call'), ...hole])).toEqual({ unknown: { line: 4, column: 8 } });
    expect(said(hole)).toEqual({ unknown: { line: 4, column: 8 } });
    expect(said(holeText(undefined, 'text'))).toEqual({ unknown: undefined });
    // A number, a date and a time are no part of `callout:` and start no name. A Boolean can start a name only.
    for (const of of ['number', 'date', 'datetime'] as const) {
      expect(said([...literalText(at, 'callout:'), ...holeText({ line: 4, column: 8 }, of)])).toBeNull();
      expect(said(holeText({ line: 4, column: 8 }, of))).toBeNull();
    }
    expect(said([...literalText(at, 'callout:'), ...holeText({ line: 4, column: 8 }, 'boolean')])).toEqual({
      unknown: { line: 4, column: 8 },
    });
    expect(said([...literalText(at, 'call'), ...holeText({ line: 4, column: 8 }, 'boolean')])).toBeNull();
    expect(said(holeText({ line: 4, column: 8 }, 'boolean'))).toBeNull();
    expect(said([...literalText(at, 'callout:B'), ...holeText({ line: 4, column: 8 }, 'number')])).toBe('B 1:10');
    // Another beginning names nothing, whatever follows, and nor does a scheme without a name behind it.
    expect(said([...literalText(at, 'https://'), ...hole])).toBeNull();
    expect(said([...literalText(at, 'cab'), ...hole])).toBeNull();
    expect(said(literalText(at, 'x callout:Billing'))).toBeNull();
    expect(said(literalText(at, 'callout:'))).toBeNull();
    expect(said(literalText(at, 'callout:/x'))).toBeNull();
    expect(said(literalText(at, 'callout: Billing'))).toBeNull();
    expect(said(literalText(at, 'callout:9x'))).toBeNull();
    expect(said(literalText(at, 'callout:_x'))).toBeNull();
    expect(said(literalText(at, 'callout'))).toBeNull();
    expect(said(literalText(at, 'call'))).toBeNull();
    expect(said([])).toBeNull();
  });

  it.each([
    // In the select list, as a field, and a condition after `WHERE`, or the field of one before an operator.
    ["SELECT ? FROM Invoice__c WHERE ? AND ? = 'x'", "SELECT h0 FROM Invoice__c WHERE h1 != null AND h2 = 'x'"],
    // A value after an operator, a list after `IN`, a number after `LIMIT`, and a text in quotes.
    [
      "SELECT Id FROM A WHERE B = ? AND C IN ? AND D = '?' LIMIT ?",
      "SELECT Id FROM A WHERE B = null AND C IN (null) AND D = 'x' LIMIT 0",
    ],
    // Part of a name, a direction of the order and `WITH`.
    [
      'SELECT Id FROM A WHERE ?__B__c > 0 WITH ? ORDER BY Name ?',
      'SELECT Id FROM A WHERE h0__B__c > 0 WITH SECURITY_ENFORCED ORDER BY Name ASC',
    ],
    // The start of a query, with or without its object, and the list of a function or of an object of a search.
    ['? FROM A', 'SELECT h0 FROM A'],
    ['? WHERE B = 1', 'SELECT h0 FROM h0x WHERE B = 1'],
    ['FIND ? RETURNING A(?)', "FIND 'x' RETURNING A(h1)"],
    // The braces of a search are a literal in quotes, as a search in brackets writes it, with a part in them.
    ['FIND {?} RETURNING A', "FIND 'x' RETURNING A"],
    ['FIND {Acme} IN ? FIELDS RETURNING A', "FIND 'xxxx' IN ALL FIELDS RETURNING A"],
    // More of the select list after a whole name, and nothing after the end of a query.
    ['SELECT Name? FROM A', 'SELECT Name, h0 FROM A'],
    ['SELECT Id FROM A?', 'SELECT Id FROM A'],
    ['SELECT Id FROM A WHERE B = 1 ?', 'SELECT Id FROM A WHERE B = 1 '],
    // A direction after the last of several fields of the order, a scope, a number of days and a bind.
    ['SELECT Id FROM A ORDER BY Name, CreatedDate ?', 'SELECT Id FROM A ORDER BY Name, CreatedDate ASC'],
    ['SELECT Id FROM A USING SCOPE ?', 'SELECT Id FROM A USING SCOPE Everything'],
    ['SELECT Id FROM A WHERE CreatedDate = LAST_N_DAYS:?', 'SELECT Id FROM A WHERE CreatedDate = LAST_N_DAYS:0'],
    ['SELECT Id FROM A WHERE Id IN :?', 'SELECT Id FROM A WHERE Id IN :h0'],
    // A value in the brackets of a list.
    ['SELECT Id FROM A WHERE B IN (?)', 'SELECT Id FROM A WHERE B IN (null)'],
    ["SELECT Id FROM A WHERE B IN ('a)', ?)", "SELECT Id FROM A WHERE B IN ('a)', null)"],
    ['SELECT Id FROM A WHERE B EXCLUDES (1, ?, ?)', 'SELECT Id FROM A WHERE B EXCLUDES (1, null, null)'],
    ['SELECT Id FROM A WHERE B IN (SELECT C, ? FROM D)', 'SELECT Id FROM A WHERE B IN (SELECT C, h0 FROM D)'],
  ])('is filled where it is not known, as what can stand there: %s', (written, filled) => {
    const text: Text = written
      .split('?')
      .flatMap((part, index) => [
        ...(index === 0 ? [] : holeText({ line: 1, column: index }, 'text')),
        ...literalText({ line: 1, column: 0 }, part),
      ]);
    expect(composed(text).source.replace(/zzOrgLensHole/g, 'h')).toBe(filled);
  });

  it('is read with a filler for a value that is null, as for a part that is not known', () => {
    const at = { line: 1, column: 1 };
    const none = noneText(at);
    const sourceOf = (...pieces: Text[]): string => composed(pieces.flat()).source.replace(/zzOrgLensHole/g, 'h');
    const start = literalText(at, 'SELECT Id FROM A WHERE ');
    expect(sourceOf(start, none)).toBe('SELECT Id FROM A WHERE h0 != null');
    expect(sourceOf(start, none, literalText(at, ' LIMIT 1'))).toBe('SELECT Id FROM A WHERE h0 != null LIMIT 1');
    expect(sourceOf(start, holeText(at, 'text'), none)).toBe('SELECT Id FROM A WHERE h0 != null');
    expect(sourceOf(start, literalText(at, "B = '"), none, literalText(at, "'"))).toBe(
      "SELECT Id FROM A WHERE B = 'x'",
    );
    expect(composed([...start, ...none]).filled.map((one) => one.none)).toEqual([true]);
  });

  it('is put on one line, each character with its place, and says which parts stand for a name', () => {
    const text: Text = [
      ...literalText({ line: 1, column: 1 }, 'SELECT\n'),
      ...holeText({ line: 2, column: 7 }, 'text'),
      ...literalText({ line: 3, column: 1 }, ' FROM A LIMIT '),
      ...holeText({ line: 4, column: 3 }, 'number'),
    ];
    const put = composed(text);
    expect(put.source).toBe('SELECT zzOrgLensHole0 FROM A LIMIT 0');
    expect(put.places[0]).toEqual({ line: 1, column: 2 });
    expect(put.places[7]).toEqual({ line: 2, column: 7 });
    const rest = { quoted: false, others: false, given: false, none: false };
    expect(put.filled).toEqual([
      { start: 7, end: 21, at: { line: 2, column: 7 }, named: true, ...rest },
      { start: 35, end: 36, at: { line: 4, column: 3 }, named: false, ...rest },
    ]);
  });

  it('fills a number in a name as a part of the name, and keeps a quote that a backslash escapes in a literal', () => {
    const name: Text = [
      ...literalText({ line: 1, column: 1 }, 'SELECT Field'),
      ...holeText({ line: 1, column: 20 }, 'number'),
      ...literalText({ line: 1, column: 30 }, '__c FROM A'),
    ];
    expect(composed(name).source).toBe('SELECT FieldzzOrgLensHole0__c FROM A');
    expect(composed(name).filled[0]?.named).toBe(true);
    const quote: Text = [
      ...literalText({ line: 1, column: 1 }, String.raw`SELECT Id FROM A WHERE B = 'it\\\'s `),
      ...holeText({ line: 1, column: 40 }, 'text'),
      ...literalText({ line: 1, column: 50 }, "'"),
    ];
    // The quote after the backslash does not end the literal, so the part is in it.
    expect(composed(quote).source).toBe("SELECT Id FROM A WHERE B = 'it\\'s x'");
    expect(composed(quote).filled[0]?.quoted).toBe(true);
  });

  it('reads a query that selects nothing with a field that is not known, and moves what stands behind it', () => {
    const rest: Text = [
      ...literalText({ line: 2, column: 1 }, ' FROM A WHERE '),
      ...holeText({ line: 3, column: 1 }, 'text').map((piece) => ({ ...piece, off: true as const })),
      ...literalText({ line: 4, column: 1 }, " AND B = 'select from' "),
      ...literalText({ line: 5, column: 1 }, 'LIMIT 1').map((piece) => ({
        ...piece,
        marks: [{ index: 0, at: { line: 5, column: 1 }, file: 'a' }],
      })),
    ];
    const before = composed([...literalText({ line: 1, column: 1 }, 'SELECT '), ...rest]);
    const put = withAField(before);
    expect(put.source).toBe("SELECT  zzOrgLensHole1 FROM A WHERE zzOrgLensHole0 != null AND B = 'select from' LIMIT 1");
    expect(put.filled.map(({ start, end }) => put.source.slice(start, end))).toEqual([
      'zzOrgLensHole0 != null',
      'zzOrgLensHole1',
    ]);
    // The field stands where the code writes what is before it, and everything else where it stood.
    const placeOf = (word: string): unknown => put.places[put.source.indexOf(word)];
    expect(put.places).toHaveLength(put.source.length);
    expect(put.filled[1]?.at).toEqual(placeOf(' zz'));
    expect(placeOf('LIMIT')).toEqual({ line: 5, column: 2 });
    expect([...put.marks.keys()]).toEqual([put.source.indexOf('LIMIT')]);
    expect(put.off.map(({ start, end }) => put.source.slice(start, end))).toEqual(['zzOrgLensHole0 != null']);
    expect(withAField(put)).toEqual(put);
  });

  it('finds the pieces that hold a name as a whole, in any case, one name at a time or by an index of the words', () => {
    const chars = (line: number, text: string): Text => literalText({ line, column: 1 }, text);
    const text: Text = [
      ...chars(1, 'SELECT Red__c, '),
      ...chars(2, 'Blue__c,red__c'),
      ...holeText({ line: 3, column: 1 }, 'text'),
      ...chars(4, 'Hem__r.Red__c, xRed__c'),
      ...chars(5, 'Hem__r.Name Red__cx'),
      ...chars(6, 'Red__c.Hem__r'),
    ];
    const piecesOf = piecesByWord(text);
    const linesOf = (pieces: Text): unknown[] => pieces.map((piece) => piece.at?.line);
    const expected = {
      RED__C: [1, 2, 4, 6],
      blue__c: [2],
      'hem__r.red__c': [4],
      'Hem__r.Name': [5],
    };
    for (const [name, lines] of Object.entries(expected)) {
      expect(linesOf(piecesWith(text, name)), name).toEqual(lines);
      expect(piecesOf(name), name).toEqual(piecesWith(text, name));
    }
    for (const name of ['Red', 'Hem__c', 'Hem__r.', '.Red__c', '__c', ''])
      expect(piecesOf(name), name).toEqual(piecesWith(text, name));
  });

  it('looks the same to the reader of a query whatever its fields are named, and not where anything else differs', () => {
    const when = (value: string, param = 0): Condition => ({ param, is: true, values: [value], folded: true });
    const parts: readonly (readonly Condition[])[] = [[when('a')], [when('b', 1)], [when('c', 2)]];
    const textOf = (before: string, ...added: readonly string[]): Text => [
      ...literalText({ line: 1, column: 1 }, before),
      ...added.flatMap((chars, index) => {
        const only = parts[index];
        const made = literalText({ line: index + 2, column: 1 }, chars);
        return only === undefined ? made : made.map((piece) => ({ ...piece, only }));
      }),
    ];
    const text = textOf('SELECT Id ', ', Red__c', ', CreatedDate', ', Hem__r.Name');
    const [red = [], created = [], hem = []] = parts;
    expect(looksOf(text, [red])).toBe(looksOf(text, [created]));
    expect(looksOf(text, [red, created])).toBe(looksOf(textOf('SELECT Id ', ', Blue__c', ', BrimOf'), [red, created]));
    expect(looksOf(text, [red])).not.toBe(looksOf(text, []));
    expect(looksOf(text, [red])).not.toBe(looksOf(text, [red, created]));
    expect(looksOf(text, [red])).not.toBe(looksOf(text, [hem]));
    // A word of a query, also in any case, a name without a sign that it is one, and a call stay what they are.
    for (const chars of [', frOM', ', frOM__c x', ', brim', ', brimOf(Id)', ', Red__c ', ' Red__c'])
      expect(looksOf(textOf('SELECT Id ', chars), [red]), chars).not.toBe(looksOf(text, [red]));
    // A part that is not known, by what it is of.
    const hole = (of: 'text' | 'number'): Text => holeText({ line: 1, column: 1 }, of);
    expect(looksOf(hole('text'), [])).toBe(looksOf(hole('text'), []));
    expect(looksOf(hole('text'), [])).not.toBe(looksOf(hole('number'), []));
  });

  it('finds what was worked out of a text by the whole of it, with its conditions and its parts', () => {
    const when = (value: string): Condition => ({ param: 0, is: true, values: [value], folded: true });
    const chars = (text: string, more: Partial<Text[number]> = {}): Text =>
      literalText({ line: 1, column: 1 }, text).map((piece) => ({ ...piece, ...more }) as Text[number]);
    /** A text made anew, of which the parts are shared as `parts` says. */
    const made = (...parts: readonly number[]): Text => {
      const lists = [[when('a')], [when('a')], [when('b')]];
      return [
        ...chars('SELECT Id'),
        ...parts.flatMap((part) => {
          const only = lists[part];
          return chars(', Red__c', only === undefined ? {} : { only });
        }),
      ];
    };
    const known = new ByText<number>(3);
    known.set(made(0, 1, 0), 1);
    expect(known.get(made(0, 1, 0))).toBe(1);
    expect(known.get(made(1, 0, 1))).toBe(1);
    // As many pieces of the same characters, whose parts are shared in another way, hold other conditions or none.
    for (const parts of [
      [0, 1, 1],
      [0, 0, 0],
      [0, 0, 1],
      [0, 2, 0],
      [0, 1, 9],
    ])
      expect(known.get(made(...parts))).toBe(undefined);
    const last = (more: Partial<Text[number]>): Text => [...made(0, 1), ...chars(', Red__c', more)];
    for (const more of [{ under: [when('a')] }, { apart: [when('a')] }, { round: true }, { off: true }] as const) {
      expect(known.get(last(more)), JSON.stringify(more)).toBe(undefined);
      const other = new ByText<number>(1);
      other.set(last(more), 2);
      expect(other.get(last(more)), JSON.stringify(more)).toBe(2);
      expect(other.get(last({})), JSON.stringify(more)).toBe(undefined);
    }
    // No more than asked for are kept.
    known.set(made(0), 2);
    known.set(made(0, 0), 3);
    expect(known.get(made(0, 1, 0))).toBe(1);
    known.set(made(0, 1), 4);
    expect([made(0, 1, 0), made(0), made(0, 0), made(0, 1)].map((text) => known.get(text))).toEqual([
      undefined,
      undefined,
      undefined,
      4,
    ]);
  });

  it('finds the parts that are made wherever another is', () => {
    const when = (value: string, param = 0): Condition => ({ param, is: true, values: [value], folded: true });
    const wide = [when('a')];
    const both = [when('a'), when('b', 1)];
    const other = [when('c', 2)];
    const parts = [wide, both, [], other];
    expect(madeWith(parts, both)).toEqual([wide, both]);
    expect(madeWith(parts, wide)).toEqual([wide]);
    expect(madeWith(parts, [when('b', 1), when('a')])).toEqual([wide, both]);
    expect(madeWith(parts, [])).toEqual([]);
  });
});
