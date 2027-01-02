/**
 * The texts that Apex builds, as the resolver of Apex follows them (decision record 0090): what the code knows of a
 * text, piece by piece, with the place of each character, so that a name in a text is reported where it stands.
 *
 * A text is characters the code knows and parts it does not know. The characters of a literal of the member that is
 * read stand each at its own column. The characters of a constant and of a text that a method gives back stand all
 * at the place where the member uses them, as the answer key has them, and nowhere until then. A part that is not
 * known stands where it enters the text. A value can be one of several texts, as a variable that a branch changes:
 * at most `MOST_TEXTS` of them are followed, and of a value of more, a text that is not known stands for the last.
 * Texts that differ only in the characters that metadata holds, as the texts the records of a custom metadata type hold
 * in one field, count once among them: `MOST_HELD` of them are followed, and the texts of a value hold `MOST_PIECES`
 * pieces in all at most (decision record 0220).
 */
import type { Pos } from './apex-syntax.ts';
import { isSo, splitBy, textOf, type PartOfText, type TextMethod } from './apex-text-methods.ts';
import { notesOn } from './noted.ts';

/**
 * What a part of a text that is not known is: a number, a Boolean, a date or a time make no name. `object` is the name
 * of the object of records that a call gives a method, where nothing says it (decision record 0257).
 */
export type HoleOf = 'number' | 'boolean' | 'date' | 'datetime' | 'text' | 'object';

/**
 * A condition on a parameter of the member that is read, under which a piece of a text is made (decision record 0170):
 * the parameter is one of `values`, or, where `is` is false, none of them. `folded` says that the case of the letters
 * does not count, as for `==` of Apex. A text can be made where every condition of its pieces holds at once.
 *
 * A condition can also be on a variable of the member that holds a record of a custom metadata type and is never
 * assigned again (`record`, decision record 0171): a text that a field of the record holds is made where the record is
 * one of those `values` names, which hold that text. So a text is not made of the field of one record and the field of
 * another.
 */
export interface Condition {
  /**
   * A query of the method compares a field with the parameter (decision record 0230). `values` are what the field holds
   * of the records that hold the text, and the parameter is one of them as a query takes two texts for one (`canEqual`).
   * Where `is` is false, `values` are the names of every record of the snapshot, and the text is one of a record that
   * the parameter names and the snapshot does not hold: it is made only where the parameter is known to be such a name.
   */
  readonly asked?: true;
  /**
   * The parameter is a list, and one of its items is one of `values` (decision record 0259): conditions on two items do
   * not rule each other out.
   */
  readonly ofItem?: true;
  /**
   * `values` are no texts that the parameter is, but what the code asks of its text (`isSo`, decision record 0259), as
   * `path.contains('.')` does.
   */
  readonly ofText?: true;
  /** The text is the value that a map holds under one of `values`, and which key the code asks for is not known. */
  readonly ofEntry?: true;
  /** The parameter, by its place in the list of parameters, or, where `record` is set, the number of the variable. */
  readonly param: number;
  /** The condition is on a variable that holds a record, which the resolver numbers, and not on a parameter. */
  readonly record?: true;
  readonly is: boolean;
  readonly values: readonly string[];
  readonly folded: boolean;
  /** Of a text that a variable of a class holds: `values` name the member that gives it to an object it is not of. */
  readonly putBy?: true;
  /** The variable of a class, by its number, holds the text: of a list, which holds several, that is no condition. */
  readonly ofHeld?: true;
}

/**
 * What the code reaches an object through whose variables it reads (decision record 0259), as a number, and for an object
 * that a member makes and hands to nothing, the member: what other members give such an object it does not hold. Of an
 * object that the member makes, `made` is the place of the `new`: an object made elsewhere is another one.
 */
export interface ObjectReached {
  readonly of: number;
  readonly by?: string;
  readonly made?: string;
  readonly isNew?: true;
  /**
   * The member that makes the object, or calls a method on its own object that does: what the object is given of the
   * variables of the object that the code runs on is of the one of this member.
   */
  readonly from?: string;
  /** The object that a call says that is, instead of `from`. */
  readonly on?: Pick<ObjectReached, 'of' | 'made'>;
  /** What the member gives a list of the object of its own parameters stands beside what the list holds. */
  readonly knowsParams?: true;
  /** The member that makes the object reads it: what its calls give the objects of each of them is not of this one. */
  readonly isMaker?: true;
}

/**
 * What stands among the values of a condition for `null`, which is no text (decision record 0242): `x == null` holds
 * where the parameter is it, and a comparison with a text does not. No text of Apex holds this character.
 */
export const NO_TEXT = '\u0000';

/**
 * A text of letters, digits and signs of ASCII as a comparison of a query can take it for another: without the case
 * and the white space around it, and with one space for any white space in it. Salesforce compares texts without the
 * case. Whether it tells two texts apart that differ only in white space is not known here, so they are not.
 */
export const loosely = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Whether every character of a text is of ASCII. How Salesforce compares any other character, such as a letter with a
 * mark, is not known here, so a text that holds one can be equal to any text.
 */
export const isPlain = (text: string): boolean => !/\P{ASCII}/u.test(text);

/** Whether a comparison of a query can take a text for one of some others. */
const canEqual = (text: string, others: readonly string[]): boolean =>
  !isPlain(text) || others.some((other) => !isPlain(other) || loosely(other) === loosely(text));

/** A word of a mode, as `USER_MODE` after `WITH`: which character starts it, and where the code writes that one. */
export interface Mark {
  readonly index: number;
  readonly at: Pos;
  readonly file: string;
  /** A method gives the word back: every character of it stands at the call (decision record 0259). */
  readonly given?: true;
}

/**
 * What a method of a text makes of it, where the text keeps its names: every character in lower or in upper case, a
 * backslash in front of each single quote, no white space at the start or the end, or no `start` or `end` there.
 */
export type Change =
  | 'lower'
  | 'upper'
  | 'escaped'
  | 'trimmed-start'
  | 'trimmed-end'
  | { readonly start: string }
  | { readonly end: string }
  /** A part of the text, or one with other characters (`apex-text-methods.ts`): nothing is told of a text not known whole. */
  | { readonly made: TextMethod }
  /**
   * `replace` with something that is not known (decision record 0263): of what stands between `open` and `close`, as
   * `{` and `}` of `text.replace('{' + key + '}', value)`, with both, and without `close` of `open` itself, nothing is
   * known any more.
   */
  | { readonly open: string; readonly close: string | undefined };

/** A change of a part of a text, made once the text of the part is known (`changedLater`). */
export interface Later {
  readonly change: Change;
  /**
   * The characters beside the part that are a piece of the start or the end to take away, as `old` of `_old` behind the
   * part: they stand there again where the part lacks the rest of it.
   */
  readonly back?: string;
  /**
   * Where the part is less than the change takes away, the change goes over into what stands beside the part. `taken`
   * says that a later change took that away as if this one had left it whole.
   */
  readonly over?: true | 'taken';
}

/**
 * Which texts a condition of the code rules out for a part that is not known yet, as `if (where != '')` and
 * `if (String.isNotBlank(where))` do: the empty text, or that and one of white space alone.
 */
export type Without = 'empty' | 'blank';

/** What the rounds of a loop make of an item: they change it, and put characters around it. */
interface Wrap {
  readonly without?: Without | undefined;
  readonly changed?: readonly Later[] | undefined;
  readonly before: Text;
  readonly after: Text;
  /** The item is the key of an entry of a map, and the map holds one of these records under it (`isOfValue`). */
  readonly values?: readonly string[] | undefined;
}

/** What the rounds of a loop make of an item: this, or of a key of a map what the record says that is under it. */
type Wraps = Wrap | readonly Wrap[];

/** How `split` makes a list of the text that a call gives: its pattern, and what the method changes in the text before. */
interface Cut {
  readonly by: string;
  readonly changed?: readonly Later[];
}

/**
 * What is taken of each entry of a map of texts that a list stands for (`entryOf`): its key or its value, of the entries
 * whose key can be `of` where that is known (decision record 0259). Where a call or a variable of a class says what the
 * key is, `at` holds the texts it can be, and the number of the condition that tells the entries apart (`valuesAt`).
 */
export interface Entry {
  readonly part: 'key' | 'value';
  readonly of?: string;
  readonly at?: { readonly keys: Texts; readonly subject: number };
  /** The values are records of custom metadata, each by its name (`isOfValue`). */
  readonly ofRecords?: true;
}

type Hole = Extract<Piece, { k: 'hole' }>;

type Piece = (
  | {
      readonly k: 'chars';
      readonly text: string;
      /** The place of the first character, and of every one where `columns` is not given. `undefined`: not used yet. */
      readonly at: Pos | undefined;
      /** The column of each character, where they stand each at its own, on the line of `at`. */
      readonly columns?: readonly number[];
      /** Characters that a field of a record of custom metadata holds (decision record 0093). */
      readonly held?: true;
      /**
       * Characters of an item of a list that a loop goes through (`itemsOf`, decision record 0259): a text that a round
       * makes of one item is of one form with those that other rounds make of the others.
       */
      readonly round?: true;
      /**
       * The word `null`, which Apex puts into a longer text for a value that is `null` (decision record 0242). A name
       * that holds it is no name of the org.
       */
      readonly none?: true;
      /**
       * Another member than the one that reads it gives it an object that code elsewhere makes, which can be another one
       * than that of the use (decision record 0263).
       */
      readonly byOther?: true;
      /**
       * The name of an object that the code writes as a type, as `new Invoice__c()`, and not in a text (decision record
       * 0257): what only a text names is `probable` (decision record 0157).
       */
      readonly ofType?: true;
      /**
       * The words of a mode among the characters, with the place in the code where the first character of each stands,
       * which a use of a text keeps where a call moves its characters (`marked`).
       */
      readonly marks?: readonly Mark[];
    }
  | {
      readonly k: 'hole';
      readonly at: Pos | undefined;
      /** The parameter of a method whose text it is: a call gives what stands there. */
      readonly param?: number;
      /**
       * The parameter of the member that is read, whose text it is, where it is read as it is called: the calls may
       * read what stands there (decision record 0091).
       */
      readonly arg?: number;
      /**
       * Beside `variable`, where the member is read as it is called: the calls of the member read what stands there, with
       * what the object holds that each is made on (decision record 0263).
       */
      readonly ofCalls?: true;
      /**
       * An item of a list of an object that a member gives it of what the calls of the member say: only the member itself
       * knows it, as its parameter (`ObjectReached.knowsParams`, decision record 0263).
       */
      readonly ofParams?: true;
      /**
       * What methods of a text such as `toLowerCase` or `removeEnd` make of the text that takes the place of the piece,
       * one after the other (decision record 0235). It is no longer the parameter as it is, so a condition on it is not
       * one on the parameter (decision record 0170).
       */
      readonly changed?: readonly Later[];
      /**
       * It stands before each item of a list of texts (`ITEM`, decision record 0180), and `String.join` puts the text
       * it is given between two of them. Anywhere else it is a part that is not known.
       */
      readonly item?: true;
      /** Beside `item`: where the item is in its list is not known, only that some code puts it there (`ofNoPlaces`). */
      readonly isSomewhere?: true;
      /**
       * Nothing is left of a part whose white space is taken away at its start, its end or both, and there may be more to
       * take away beside it, behind the part or in front of it (`trimmedBeside`).
       */
      readonly trims?: 'start' | 'end' | 'both';
      /** The text of the variable that a loop adds to (`OWN`, decision record 0232). No text of a variable holds it. */
      readonly own?: true;
      /** It stands for the texts of a value beyond the first of them (`OTHERS`, decision record 0233). */
      readonly others?: true;
      /**
       * It stands for the text of a variable of a class that no code gives one (decision record 0259): the variable is
       * `null`, and no text that holds it is one the code can run.
       */
      readonly nobody?: true;
      /** Of such a variable of one object (`nobody`): code gives other objects of the class a text (decision record 0263). */
      readonly ofOthers?: true;
      /** It stands for ways of a list whose items other ways of it hold as well (`FEWER`, decision record 0239). */
      readonly fewer?: true;
      /**
       * Of a parameter that is a list or a set of texts (decision record 0219): the list its call gives, with `ITEM`
       * before each item (`list`), each item of it (`each`), or the text that `String.join` makes of it with `between`
       * between two items.
       */
      readonly spread?: 'list' | 'each' | { readonly between: Texts };
      /** The call gives a text, of which `split` makes the list, by this pattern, once it was changed (record 0259). */
      readonly cut?: Cut;
      /** The list stands for a map of texts, and this for the keys or the values of its entries. */
      readonly entry?: Entry;
      /** The texts that a condition of the code rules out for the part (`notEmpty`). */
      readonly without?: Without;
      /** What a loop made of each item of the list, which it put into another (`ofRounds`), in this order. */
      readonly wraps?: readonly Wraps[];
      /** Beside `each`: the number of the variable of the loop that goes through the list. */
      readonly loop?: number;
      /** Beside `loop`: the round of the loop, as the way of the list and the place of the item in it (`byRound`). */
      readonly nth?: readonly [number, number];
      /**
       * Of a parameter that is a map of texts to lists of texts: the key whose list it is (decision record 0231). So of
       * a variable of a class (`variable`), where the key can be a parameter of the member as well.
       */
      readonly key?: string;
      /**
       * The list that a variable of a class holds, by the number of the variable, where a member is worked out for its
       * callers (decision record 0235): what it holds is known once every member that fills it was worked out.
       */
      readonly variable?: number;
      /**
       * Of a variable of another object than the one the code is of, what the code reaches that object through (decision
       * record 0259): the texts of two variables go together only where they are of one object.
       */
      readonly through?: ObjectReached;
      readonly of: HoleOf;
    }
) & {
  /** The conditions under which the piece is made, where it is made in a branch of a condition on a parameter. */
  readonly under?: readonly Condition[];
  /**
   * Of a text that stands for others (`folded`), the conditions of the text and of its part that this piece was not made
   * under before the texts became one. Such a text keeps one list of conditions for all its pieces, and what holds two
   * pieces of it together is asked of each alone (`isCrossed`, decision record 0261).
   */
  readonly apart?: readonly Condition[];
} & Part;

/**
 * Of a text that stands for others as well, which lack some of its parts (`folded`, decision record 0255): the text is
 * read as a whole, and a name that stands in a part that the code left out is not reported.
 */
interface Part {
  /**
   * The code can leave the part out, and makes it only under these conditions, as far as they are known. The pieces of
   * one part share the list, and no other part has it.
   */
  readonly only?: readonly Condition[];
  /** The text is made without the part: it keeps the text one that can be read, and names nothing. */
  readonly off?: true;
}

/** Whether a piece can be left out, or is. */
const partOf = ({ only, off }: Piece): Part => ({
  ...(only === undefined ? {} : { only }),
  ...(off === undefined ? {} : { off }),
});

/** What a piece keeps where another takes its place: the conditions it is made under, and whether it can be left out. */
const keptOf = (piece: Piece): Part & Pick<Piece, 'under' | 'apart'> => ({
  ...(piece.under === undefined ? {} : { under: piece.under }),
  ...(piece.apart === undefined ? {} : { apart: piece.apart }),
  ...partOf(piece),
});

/** A piece without what says whether the code left it out. */
function inWhole(piece: Piece): Piece {
  const { only, off, ...rest } = piece;
  return only === undefined && off === undefined ? piece : rest;
}

/** Whether a text stands for others that lack a part of it. */
export const isFolded = (text: Text): boolean => text.some((piece) => piece.only !== undefined || piece.off === true);

export type Text = readonly Piece[];
/** The texts a value can be. */
export type Texts = readonly Text[];

/**
 * The most texts a value is followed as. Texts of one form, which differ only in the characters that metadata holds
 * and in the conditions they are made under, count once (`formOf`, decision record 0220).
 */
export const MOST_TEXTS = 16;
/** The most texts of one form a value is followed as (decision records 0220 and 0266). */
export const MOST_HELD = 4096;
/**
 * The most pairs of texts that are put together each with each (`joined`), where each side is more than one text.
 * Beyond them, the texts that metadata holds on one side are not held against those of the other, each with each, and
 * of the pairs that a record ties as many are made (`paired`, decision record 0220).
 */
export const MOST_PAIRS = 1024;
/** The most texts that are made of two values, where one of them is one text, and where neither is. */
const mostOf = (isBesideOne: boolean): number => (isBesideOne ? MOST_HELD : MOST_PAIRS);
/**
 * The most steps that are taken to find the pairs of texts of two forms that a record ties (`tiedPairs`, decision
 * record 0220): a step for each record that a condition of a text names, and for each text that a record ties another
 * to.
 */
const MOST_STEPS = 16 * MOST_HELD;
/**
 * The most pieces the texts of a value hold in all (decision record 0220): 64 for each of as many texts as a value is
 * followed as. A text is as long as the texts the code puts one after another, and twice as long each time where code
 * puts a value after itself: of a value whose texts hold more, the first that hold as many are kept (`toldApart`).
 */
export const MOST_PIECES = 1024 * MOST_TEXTS * 64;

const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' };

/** The text of a literal, as `raw` writes it after the quote at `at`, each character at its column. */
export function literalText(at: Pos, raw: string): Text {
  let text = '';
  const columns: number[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const column = at.column + 1 + index;
    const char = raw.charAt(index);
    if (char === '\\' && index + 1 < raw.length) {
      const next = raw.charAt(index + 1);
      const hex = raw.slice(index + 2, index + 6);
      if (next === 'u' && /^[0-9a-f]{4}$/i.test(hex)) {
        text += String.fromCharCode(Number.parseInt(hex, 16));
        index += 5;
      } else {
        text += ESCAPES[next] ?? next;
        index += 1;
      }
    } else text += char;
    columns.push(column);
  }
  return text === '' ? [] : [{ k: 'chars', text, at: { line: at.line, column: at.column + 1 }, columns }];
}

/** The text of a word of the code, such as a number, each character at its column. */
export function wordText(at: Pos, word: string): Text {
  return [
    { k: 'chars', text: word, at, columns: Array.from({ length: word.length }, (_, index) => at.column + index) },
  ];
}

/** Whether the member that is read writes a text itself, each character of it: only these stand each at its own place. */
export const isWrittenHere = (text: Text): boolean =>
  text.length > 0 && text.every((piece) => piece.k === 'chars' && piece.columns !== undefined);

/** What stands in a longer text for a value that is `null` (`Piece.none`), at the place where the call gives it. */
export const noneText = (at: Pos | undefined): Text => [{ k: 'chars', text: 'null', at, none: true }];
const isNone = (piece: Piece): boolean => piece.k === 'chars' && piece.none === true;
/** Whether a text is the word alone. */
const isNull = (text: Text): boolean => text.length === 1 && text.some(isNone);

export const holeText = (at: Pos | undefined, of: HoleOf, param?: number): Text => [
  param === undefined ? { k: 'hole', at, of } : { k: 'hole', at, of, param },
];

/**
 * A text that metadata of the snapshot holds, such as the value of a field of a record of a custom metadata type: all
 * its characters stand at `at`, where the code reads it (decision record 0092).
 */
export const heldText = (text: string, at: Pos, conditions?: readonly Condition[]): Text => [
  conditions === undefined
    ? { k: 'chars', text, at, held: true }
    : { k: 'chars', text, at, held: true, under: conditions },
];

/**
 * The characters of a text that metadata holds, by the place where they stand (decision record 0093). They stand all at
 * one place, where the code reads the field that holds them or uses a constant or a method that gives them.
 */
export function heldPlaces(text: Text): ReadonlyMap<string, readonly string[]> {
  const held = new Map<string, string[]>();
  for (const piece of text) {
    if (piece.k !== 'chars' || piece.held === undefined || piece.at === undefined) continue;
    const key = `${String(piece.at.line)}:${String(piece.at.column)}`;
    held.set(key, [...(held.get(key) ?? []), piece.text]);
  }
  return held;
}

/**
 * Whether a text is one literal of the code of the member that is read, as the code writes it, each character at its
 * own column (decision record 0093).
 */
export const isLiteral = (text: Text): boolean =>
  text.length === 1 && text[0]?.k === 'chars' && text[0].columns !== undefined;

/** The text of a parameter of the member that is read, which its calls may give: a part not known yet. */
export const argText = (of: HoleOf, arg: number): Text => [{ k: 'hole', at: undefined, of, arg }];

/**
 * The list of texts a parameter of a method is, which its calls give (decision record 0219): where the member is worked
 * out for its calls (`param`), or where it is reported and its calls may give it (`arg`). Of a parameter that is a map,
 * the list of a key of it (decision record 0231).
 */
export const paramList = (param: number, key?: string): Text => [
  { k: 'hole', at: undefined, of: 'text', param, spread: 'list', ...(key === undefined ? {} : { key }) },
];
export const argList = (arg: number, key?: string): Text => [
  { k: 'hole', at: undefined, of: 'text', arg, spread: 'list', ...(key === undefined ? {} : { key }) },
];

/** The list that a variable of a class holds, or the list of a key of a map that it holds (`Piece.variable`). */
export const heldList = (variable: number, key?: string, through?: ObjectReached): Text => [
  {
    k: 'hole',
    at: undefined,
    of: 'text',
    variable,
    spread: 'list',
    ...(key === undefined ? {} : { key }),
    ...(through === undefined ? {} : { through }),
  },
];

/** The same of a variable of the object that the member is of, where its calls read what it holds (`Piece.ofCalls`). */
export const heldByCalls = (variable: number, key?: string): Text =>
  heldList(variable, key).map((piece) => ({ ...piece, ofCalls: true }));

/**
 * What the list of a variable of a class is where a text is used (decision record 0235), of the variable of a number and
 * of a key of it: `null` where the map holds no list of the key, and `undefined` where it is not known. `given` says
 * what the call gives a parameter, which the key can be.
 */
export type HeldLists = (
  variable: number,
  key: string | undefined,
  given: ArgOf,
  at: Pos | undefined,
  through?: ObjectReached,
) => Texts | null | undefined;

/**
 * Whether a list is the one that a call gives a parameter, or the one of a key of the map it gives, with or without items
 * after it. The list of another key or of another parameter, of which a method made the list, is not (decision record
 * 0239).
 */
export function startsAsGiven([first]: Text, param: number, key?: string): boolean {
  if (first?.k !== 'hole' || first.spread !== 'list' || first.cut !== undefined || first.entry !== undefined)
    return false;
  return first.param === param && first.key === key;
}

/**
 * What a call gives a parameter that is a map of texts to lists of texts (decision record 0231): the list of a key,
 * `null` where the map holds none, and `undefined` where it is not known.
 */
export type ListsGiven = (key: string, argOf?: ArgOf) => Texts | null | undefined;
/** What a call gives a parameter: the texts it can be, the list it is, or the lists of a map. */
export type Given = Texts | ListsGiven;
/** What a call gives a parameter, by its place in the list of parameters. */
export type ArgOf = (param: number) => Given | undefined;

/** The key of a map that is a parameter of the method that is read, as the call gives it (decision record 0231). */
export const keyOfParam = (param: number): string => `\u0000${String(param)}`;

/** The parameter that a key of a map is, or `undefined` for a key that the code knows. */
export const paramOfKey = (key: string): number | undefined =>
  key.startsWith('\u0000') ? Number(key.slice(1)) : undefined;

/**
 * What stands where the key of a list of a map does for the list of all the keys of the map, as `keySet()` gives it
 * (decision record 0239).
 */
export const EVERY_KEY = '\u0001';

/** The parameter that gives a part of a text what stands there, or the key of the list that does. */
const paramFor = ({ param, key }: Extract<Piece, { k: 'hole' }>): number | undefined =>
  param ?? (key === undefined ? undefined : paramOfKey(key));

/** The text that a key of a map is, which stands nowhere. */
export const keyText = (key: string): Text => {
  const param = paramOfKey(key);
  return param === undefined ? [{ k: 'chars', text: key, at: undefined }] : holeText(undefined, 'text', param);
};

/** Whether a text holds a parameter of a method, which a call gives, also as the key of a map (`Piece.variable`). */
export const holdsParam = (texts: Texts): boolean =>
  texts.some((text) =>
    text.some(
      (piece) =>
        piece.k === 'hole' &&
        (piece.param !== undefined ||
          (piece.variable !== undefined && piece.key !== undefined && paramOfKey(piece.key) !== undefined)),
    ),
  );

/**
 * The places where a parameter of the member that is read entered the texts (`argText`, `args`), those where a variable of
 * its object did that the calls of the member read (`held`, decision record 0263), and those where another part that is
 * not known did (`others`). Two parts can stand at one place, as where a variable is a parameter
 * on one way of a branch and not known on the other.
 */
export function holePlaces(texts: Texts): { readonly args: Pos[]; readonly held: Pos[]; readonly others: Pos[] } {
  const args: Pos[] = [];
  const held: Pos[] = [];
  const others: Pos[] = [];
  for (const text of texts) {
    for (const piece of text) {
      if (piece.k === 'hole' && piece.own !== true && piece.at !== undefined)
        (piece.arg !== undefined ? args : piece.variable !== undefined ? held : others).push(piece.at);
    }
  }
  return { args, held, others };
}

/** What stands for a variable of an object among the parameters that a use of a text leaves to the calls (`partsLeft`). */
export const leftAs = (variable: number): number => -1 - variable;

/**
 * The parameters that stand in the texts of a use, also in what stands between the items of a list and as the key of a
 * list, with the variables of classes that do (`leftAs`), and the places of the parts that nothing says.
 */
export function partsLeft(texts: Texts): { readonly params: ReadonlySet<number>; readonly unknown: readonly Pos[] } {
  const params = new Set<number>();
  const unknown: Pos[] = [];
  const visit = (text: Text): void => {
    for (const piece of text) {
      if (piece.k !== 'hole') continue;
      const param = piece.param ?? piece.arg ?? (piece.variable === undefined ? undefined : leftAs(piece.variable));
      if (param !== undefined) params.add(param);
      else if (piece.at !== undefined) unknown.push(piece.at);
      const key = piece.key === undefined ? undefined : paramOfKey(piece.key);
      if (key !== undefined) params.add(key);
      if (typeof piece.spread === 'object') piece.spread.between.forEach(visit);
      piece.entry?.at?.keys.forEach(visit);
    }
  };
  texts.forEach(visit);
  return { params, unknown };
}

/**
 * The place of the first part of a text that is not known, where it is a parameter of the member that is read and the
 * text holds another part that is not known and is no parameter, other than at `at`: what is said about the text
 * stands there, and the text is not known whatever a call gives.
 */
export function argBesideOther(text: Text, at?: Pos): Pos | undefined {
  const first = text.find((piece) => piece.k === 'hole');
  if (first?.k !== 'hole' || (first.arg ?? first.variable) === undefined || first.at === undefined) return undefined;
  const other = text.some(
    (piece) =>
      piece.k === 'hole' &&
      piece.arg === undefined &&
      piece.param === undefined &&
      piece.variable === undefined &&
      (at === undefined || piece.at === undefined || !samePlace(piece.at, at)),
  );
  return other ? first.at : undefined;
}

/** Whether two places are one, of which both or none is that of what an object holds that is made there (`Pos.ofNew`). */
export const samePlace = (a: Pos, b: Pos): boolean => a.line === b.line && a.column === b.column && a.ofNew === b.ofNew;

/** Texts that stand where an object is made, as what the object holds that is made there (`Pos.ofNew`). */
export const heldByNew = (texts: Texts, place: Pos): Texts =>
  texts.map((text) =>
    text.map((piece) =>
      piece.at?.line === place.line && piece.at.column === place.column ? { ...piece, at: place } : piece,
    ),
  );

/** Whether a text holds characters that stand somewhere other than `at`. */
export const charsBeside = (text: Text, at: Pos): boolean =>
  text.some((piece) => piece.k === 'chars' && piece.at !== undefined && !samePlace(piece.at, at));

/** A piece without a place yet, which stands where its text enters another (`placed`). */
const loose = (piece: Piece): boolean =>
  piece.at === undefined &&
  (piece.k === 'chars' ||
    (piece.param === undefined && (piece.variable === undefined || piece.ofCalls === true) && piece.item !== true));

/**
 * The texts of a value as they enter a text at `at`: a part that a way of a branch did not know, which has no place
 * yet, stands there, and so do the characters of an item of a list that are no literal of the member that is read
 * (decision record 0180).
 */
export function placed(texts: Texts, at: Pos | undefined): Texts {
  if (at === undefined || !texts.some((text) => text.some(loose))) return texts;
  const ofCalls: Pos = { ...at, ofCalls: true };
  const placeFor = (piece: Piece): Pos => (piece.k === 'hole' && piece.ofCalls === true ? ofCalls : at);
  return texts.map((text) => text.map((piece) => (loose(piece) ? { ...piece, at: placeFor(piece) } : piece)));
}

/**
 * The texts with those parameters only that `stands` says a call gives a text for: any other, as a number or an `Id`, is
 * a part that the member does not know, whatever a call gives (decision record 0234), and so is the list of a key that is
 * such a parameter.
 */
export function withParams(texts: Texts, stands: readonly boolean[]): Texts {
  return texts.map((text) =>
    text.map((piece) => {
      if (piece.k !== 'hole') return piece;
      const param = paramFor(piece);
      if (param === undefined || stands[param] === true) return piece;
      const { k, at, of } = piece;
      return { k, at, of, ...keptOf(piece) };
    }),
  );
}

const MODE_WORD = /user_mode|system_mode|security_enforced/gi;

/**
 * The texts of a query or a search as a use of a member of `file` keeps them for its calls: the words of a mode in them
 * keep where the member writes them, since every other character stands at the call that reads the use again (decision
 * record 0234). A word that a method the member calls wrote has its place already.
 */
export function marked(texts: Texts, file: string): Texts {
  return texts.map((text) => {
    // A word can be written in several pieces: each part that is not known stands for a character of no word.
    const starts: number[] = [];
    let source = '';
    for (const piece of text) {
      starts.push(source.length);
      source += piece.k === 'chars' ? piece.text : ' ';
    }
    const marks = new Map<number, Mark[]>();
    for (const { index } of source.matchAll(MODE_WORD)) {
      const of = starts.findLastIndex((start) => start <= index);
      const piece = text[of];
      if (piece?.k !== 'chars' || piece.marks !== undefined) continue;
      const within = index - (starts[of] ?? 0);
      const at = placeIn(piece, within);
      if (at === undefined) continue;
      const next = placeIn(piece, within + 1);
      const isGiven = next?.line === at.line && next.column === at.column;
      const mark = { index: within, at, file, ...(isGiven ? { given: true as const } : {}) };
      marks.set(of, [...(marks.get(of) ?? []), mark]);
    }
    if (marks.size === 0) return text;
    return text.map((piece, index) => {
      const of = marks.get(index);
      return piece.k !== 'chars' || of === undefined ? piece : { ...piece, marks: of };
    });
  });
}

/**
 * The texts that a call at `from` is given, whose argument stands at `to`: what stands at the call, as what the same
 * call gave back in an earlier round of a loop does, stands at the argument, and is not taken for what the method that
 * is called says itself (decision record 0232).
 */
export function movedTo(texts: Texts, from: Pos, to: Pos | undefined): Texts {
  const stands = ({ at }: Piece): boolean => at?.line === from.line && at.column === from.column;
  if (to === undefined || !texts.some((text) => text.some(stands))) return texts;
  return texts.map((text) => text.map((piece) => (stands(piece) ? { ...piece, at: to } : piece)));
}

/**
 * The texts of an item of a list as the list keeps them (decision record 0180): the characters of a literal of the
 * member that is read stay at their columns, and any other character, and a part that is not known that is no
 * parameter, loses its place, to stand where the text that `String.join` makes of the list enters another text.
 */
export function loosened(texts: Texts, all = false): Texts {
  const free = (piece: Piece): Piece => {
    if (piece.at === undefined) return piece;
    if (piece.k === 'hole') {
      return piece.param !== undefined || piece.arg !== undefined ? piece : { ...piece, at: undefined };
    }
    if (!all && piece.columns !== undefined) return piece;
    const { text, held, none } = piece;
    return {
      k: 'chars',
      text,
      at: undefined,
      ...(held === undefined ? {} : { held }),
      ...(none === undefined ? {} : { none }),
      ...keptOf(piece),
    };
  };
  return texts.map((text) => text.map(free));
}

/** What stands before each item of a list of texts (decision record 0180). */
const ITEM: Piece = { k: 'hole', at: undefined, of: 'text', item: true };
export const isItem = (piece: Piece | undefined): boolean => piece?.k === 'hole' && piece.item === true;
export const isSomewhere = (piece: Piece): boolean => piece.k === 'hole' && piece.isSomewhere === true;

/** The lists that `ofNoPlaces` gave, by the ones that it was given: a variable of a class is read at many places. */
const OF_NO_PLACES = notesOn<Texts, Texts>();

/**
 * A list that holds each item that any code adds to a variable of a class, each once, in an order that says nothing: the
 * items of two such lists do not go together by their places (decision record 0259).
 */
export function ofNoPlaces(list: Texts): Texts {
  const known = OF_NO_PLACES.get(list);
  if (known !== undefined) return known;
  const made = list.map((text) =>
    text.map((piece) => (isItem(piece) ? { ...piece, isSomewhere: true as const } : piece)),
  );
  OF_NO_PLACES.set(list, made);
  return made;
}

/**
 * A list of texts with `item` after its items (decision record 0180). A list is kept as one text each way it can be,
 * with `ITEM` before each of its items, so that an empty text is a list of no item and `[ITEM]` one of an empty item.
 */
export function appended(list: Texts, item: Texts): Texts {
  return joined(list, asItem(item));
}

/**
 * The texts of an item, each as a list that holds it alone. An item that is no text, as `null`, is none: the list keeps
 * its other items (decision record 0242).
 */
export const asItem = (item: Texts): Texts =>
  item.length === 0 ? [[]] : distinct(item).map((text): Text => [ITEM, ...text]);

/**
 * Stands for the ways of a list of names that are not kept since another way holds each of their names (`fullest`,
 * decision record 0239). What is made of each item, and a list of the names with a comma between them, names nothing that
 * the other way does not name. Anywhere else it is a part that is not known: of `Gre`, `y` and `en__c`, put together with
 * nothing between them, a way without the `y` names a field that the way with it does not.
 */
const FEWER: Text = [{ k: 'hole', at: undefined, of: 'text', fewer: true }];
const isFewer = (piece: Piece): boolean => piece.k === 'hole' && piece.fewer === true;

/**
 * A way of a list without what stands for ways whose items other ways hold as well, and `undefined` where it is nothing
 * else. What the code adds to such a way is in it, and no other way needs to hold it.
 */
export function besideOthers(way: Text): Text | undefined {
  if (!way.some(isFewer)) return way;
  const own = way.filter((piece) => !isFewer(piece));
  return own.length === 0 ? undefined : own;
}

/**
 * Whether an item of a list is a name, or a path of names as `Account.Name`, or what a function of a select list makes of
 * one, as `toLabel(Status) label`, and no other part of a query.
 */
function isColumn(item: Text): boolean {
  const text = known(item)?.trim();
  if (text === undefined || QUERY_WORDS.has(text.toLowerCase())) return false;
  return /^(?:[\w$]+(?:\.[\w$]+)*|[\w$]+\(\s*[\w$]+(?:\.[\w$]+)*\s*\)\s*[\w$]*)$/u.test(text);
}

/** Whether what stands between two items is a comma, whichever of its texts it is. */
const isComma = (between: Texts): boolean => between.length > 0 && between.every((text) => known(text)?.trim() === ',');

/**
 * A list of texts with the items of the list `more` after its own (decision record 0180). A text of `more` that holds
 * no item where it holds something, the part that is not known that stands for more ways than are followed
 * (`distinct`), is one item that is not known.
 */
export function appendedAll(list: Texts, more: Texts): Texts {
  return joined(list, asLists(more));
}

/** The ways of a list, each as it stands after the items of another list. */
export const asLists = (more: Texts): Texts => distinct(more).map(asItems);

/** A way of a list as it stands after the items of another list. */
const asItems = (text: Text): Text => (text.length === 0 || isItem(text[0]) ? text : [ITEM, ...text]);

/** What stands in the list of an object for the items that a member gives it of its parameters (`Piece.ofParams`). */
export const GIVEN_BY_PARAMS: Text = [{ k: 'hole', at: undefined, of: 'text', ofParams: true }];

/** A list without the items that stand for what a member gives it of its parameters (`GIVEN_BY_PARAMS`). */
function withoutParams(list: Texts): Texts {
  const isOfParams = (piece: Piece): boolean => piece.k === 'hole' && piece.ofParams === true;
  if (!list.some((way) => way.some(isOfParams))) return list;
  return distinct(
    list.map((way) => {
      const { before, items } = partsOf(way);
      return [...before, ...listOf(items.filter((item) => !item.some(isOfParams)))];
    }),
  );
}

/**
 * What a member gives a list of an object that it makes, as the member itself reads it (decision record 0263): `ways`
 * are those of one call, without who gives them and where the object is made. A call under a condition of the member can
 * give nothing. Where the member is reported (`isRead`), its parameters are what its calls may give (`argText`).
 */
export function givenOfParams(ways: Texts, isRead: boolean): Texts {
  const asRead = (piece: Piece): Piece => {
    if (!isRead || piece.k !== 'hole' || piece.param === undefined) return piece;
    const { param, ...rest } = piece;
    return { ...rest, arg: param };
  };
  const own = ways.map((way) => textWithout(way, isOfOneObject).map(asRead));
  return own.some((way) => conditionsOf(way).length > 0) ? distinct([...own, []]) : distinct(own);
}

/**
 * The ways of a text of an object, `own`, those that a member gives it itself (`givenOfParams`), and `rest`, those of the
 * class, as in `text = text == null ? more : text + more` (decision record 0263): where the variable `held` stands in
 * one of the member for what it held before, each other way does.
 */
export function givenAfter(own: readonly Texts[], rest: Texts, held: number): readonly Texts[] {
  const isItself = (piece: Piece): boolean => piece.k === 'hole' && piece.variable === held;
  const before = distinct([...own.flat(), ...rest].filter((way) => way.length > 0 && !way.some(isItself)));
  const after = own.map((ways) =>
    ways.flatMap((way) => (way.some(isItself) ? before.map((one) => replaced(way, isItself, one)) : [way])),
  );
  return after.flat().length > MOST_PAIRS ? own : after.map((ways) => distinct(ways));
}

/** A text in which another stands for the pieces that `isOne` names, with the conditions of each. */
const replaced = (text: Text, isOne: (piece: Piece) => boolean, by: Text): Text =>
  text.flatMap((piece) => {
    if (!isOne(piece)) return [piece];
    const conditions = piece.under ?? [];
    const [all = []] = conditions.length === 0 ? [by] : under([by], conditions);
    return piece.only === undefined ? all : all.map((one) => ({ ...one, ...partOf(piece) }));
  });

/**
 * A way of a list of texts: what stands before its first item, which is nothing, a part that is not known for the whole
 * list (`distinct`) or the list a parameter of the member is (`paramList`), and its items.
 */
function partsOf(text: Text): { readonly before: Piece[]; readonly items: Piece[][] } {
  const parts: Piece[][] = [[]];
  for (const piece of text) {
    if (isItem(piece)) parts.push([]);
    else parts.at(-1)?.push(piece);
  }
  const [before = [], ...items] = parts;
  return { before, items };
}

/** The keys of texts that were asked for. Nothing changes a text once it is made. */
const ITEM_KEYS = notesOn<Text, string>();
const TEXT_KEYS = notesOn<Text, string>();

/** What tells a text apart, with the conditions it is made under. */
export function itemKey(text: Text): string {
  const written = ITEM_KEYS.get(text);
  if (written !== undefined) return written;
  const key = JSON.stringify([textKey(text), conditionsOf(text).map(conditionKey).sort()]);
  ITEM_KEYS.set(text, key);
  return key;
}

/** What tells a text apart: its pieces, whatever the conditions it is made under. */
export function textKey(text: Text): string {
  const written = TEXT_KEYS.get(text);
  if (written !== undefined) return written;
  // As `JSON.stringify` writes the text without its conditions. Texts are made of the same pieces for the most part.
  const key = `[${text.map(pieceKey).join(',')}]`;
  TEXT_KEYS.set(text, key);
  return key;
}

/**
 * Stands for the text of a variable in what an assignment in a loop gives the variable, as in `text = text + part`
 * (decision record 0232), so that what the assignment adds is told from what the variable held.
 */
export const OWN: Text = [{ k: 'hole', at: undefined, of: 'text', own: true }];

/** Where the text of the variable stands first in a text that an assignment makes of it (`OWN`). */
export function ownIn(text: Text): { readonly at: Pos | undefined } | undefined {
  return text.find((piece) => piece.k === 'hole' && piece.own === true);
}

/** The words of a query or a search that name nothing. */
export const QUERY_WORDS: ReadonlySet<string> = new Set([
  ...['all', 'and', 'asc', 'by', 'desc', 'else', 'end', 'excludes', 'false', 'fields', 'find', 'first', 'for', 'from'],
  ...['group', 'having', 'in', 'includes', 'last', 'like', 'limit', 'not', 'null', 'nulls', 'offset', 'or', 'order'],
  ...['returning', 'rows', 'scope', 'security_enforced', 'select', 'system_mode', 'then', 'true', 'typeof', 'update'],
  ...['user_mode', 'using', 'when', 'where', 'with'],
]);

/**
 * A piece that stands before the items of a list, as it stands for what `how` makes of the list (decision record 0219):
 * the list a parameter is gives way to what a call makes of the list it gives, where the member is worked out for its
 * calls, and to the parameter as a text its calls may give, where the member is reported.
 */
function spreadAs(piece: Piece, how: 'each' | { readonly between: Texts }): Piece {
  if (piece.k !== 'hole') return piece;
  const { spread, ...rest } = piece;
  if (spread !== 'list') return piece;
  if (piece.param !== undefined || piece.variable !== undefined) return { ...rest, spread: how };
  const { wraps, ...hole } = rest;
  return wraps === undefined ? rest : hole;
}

/**
 * An item of a list that is the list a parameter is, as `addAll` of the parameter puts it among the items of another
 * list (`appendedAll`, decision record 0219), as it stands for what `how` makes of the list: an item of its own
 * otherwise.
 */
function spreadItem(item: Piece[], how: 'each' | { readonly between: Texts }): Piece[] {
  const [only, more] = item;
  return only?.k === 'hole' && only.spread === 'list' && more === undefined ? [spreadAs(only, how)] : item;
}

/** An empty text, which a condition can stand at. */
const EMPTY: Piece = { k: 'chars', text: '', at: undefined };

/**
 * Each text of `made` followed by each of `fill`, what `String.join` makes of a list where `piece` stands. What the code
 * adds to a list after the items of another stands behind it with the separator of the two (`separated`), which is none
 * where nothing stands behind it: `String.join` puts one between two items only.
 */
function joinedList(made: Texts, fill: Texts, piece: Piece): Texts {
  const between = piece.k === 'hole' && typeof piece.spread === 'object' ? piece.spread.between : [];
  const signs = new Set(between.flatMap((text) => known(text) ?? []));
  const isSign = (one: Piece | undefined): boolean => one?.k === 'chars' && one.text !== '' && signs.has(one.text);
  const isNothing = (text: Text): boolean => text.every((one) => one.k === 'chars' && one.text === '');
  if (signs.size === 0 || !fill.some(isNothing) || !made.some((text) => isSign(text.at(-1)))) return joined(made, fill);
  const isBare = (one: Piece): boolean =>
    one.k === 'chars' && one.text === '' && one.under === undefined && one.only === undefined;
  const without = made.map((text): Text => (isSign(text.at(-1)) ? text.slice(0, -1) : text));
  const ending = joined(without, fill.filter(isNothing)).map((text): Text => {
    const left = text.filter((one) => !isBare(one));
    return left.length === 0 ? [EMPTY] : left;
  });
  return distinct([
    ...joined(
      made,
      fill.filter((text) => !isNothing(text)),
    ),
    ...ending,
  ]);
}

/** The texts that `String.join` makes of a list of texts, with `between` between two items (decision record 0180). */
export function separated(list: Texts, between: Texts): Texts {
  const all: Text[] = [];
  const isList = isComma(between);
  const ways = distinct(list);
  // Of what the code adds to a way that others hold, most is in one of those others too.
  const isMany = isList && ways.length > 1 && ways.length <= MOST_LISTS;
  const left = isMany ? [...fullest(new Map(ways.map((text) => [itemKey(text), text])), textKey).values()] : ways;
  const inOne = isList ? waysInOne(left, between) : undefined;
  if (inOne !== undefined) all.push(inOne.text);
  for (const text of left) {
    if (inOne?.of.has(text) === true) continue;
    if (!isList && text.some(isFewer)) all.push(OTHERS);
    const own = besideOthers(text);
    if (own === undefined) continue;
    const { before, items } = partsOf(own);
    // The items a method adds to the list a parameter is follow the items the call gives, with `between` before the
    // first of them too, also where the call gives none: that puts `between` before a text, and no name changes. The
    // same holds of the items of a parameter that `addAll` put among the items of a list.
    const ofParam = before.some((piece) => piece.k === 'hole' && piece.spread === 'list');
    let made: Texts = [before.map((piece) => spreadAs(piece, { between }))];
    items.forEach((item, index) => {
      made = joined(index > 0 || ofParam ? joined(made, between) : made, [spreadItem(item, { between })]);
    });
    // The text of a list that holds nothing is empty, and is made under its conditions as any other.
    for (const one of made) all.push(one.length === 0 ? [EMPTY] : one);
  }
  return distinct(all);
}

/** The ways of a list that are one text (`waysInOne`), and that text. */
interface WaysInOne {
  readonly text: Text;
  readonly of: ReadonlySet<Text>;
}

/** A column of the ways of a list: the conditions of each way that holds it, and what it is itself under there. */
interface ColumnOfWays {
  readonly item: Text;
  readonly made: (readonly Condition[])[];
  readonly own: ReadonlySet<string>[];
}

/**
 * The ways of a list of columns as one text that names each column of them (decision record 0264): what settings hold
 * for each of several names makes a way of the list for each, and the texts of a query that holds three such lists would
 * be those of every choice of one way of each. A column that not every way holds is a part that the code can leave out
 * (`Part.only`), once for each set of conditions under which a way holds it, so that a call that rules out the ways of a
 * column leaves it out. The ways that hold nothing, or anything but columns, are none of them. Ways of one column each
 * stay as they are: each can be the name of one field.
 */
function waysInOne(ways: readonly Text[], between: Texts): WaysInOne | undefined {
  const [comma, more] = between;
  if (ways.length < 2 || comma === undefined || more !== undefined) return undefined;
  const of = new Set<Text>();
  const each: (readonly Condition[])[] = [];
  const columns = new Map<string, ColumnOfWays>();
  let isOfOne = true;
  for (const way of ways) {
    const conditions = conditionsOf(way);
    const { before, items } = partsOf(besideOthers(way) ?? []);
    if (before.length > 0 || items.length === 0 || !items.every(isColumn)) continue;
    if (isFolded(way) || !canHold(conditions)) continue;
    of.add(way);
    each.push(conditions);
    isOfOne &&= items.length === 1;
    for (const item of new Map(items.map((one) => [textKey(one), one])).values()) {
      const key = textKey(item);
      const column = columns.get(key) ?? { item, made: [], own: [] };
      column.made.push(conditions);
      column.own.push(new Set(conditionsOf(item).map(subjectOf)));
      columns.set(key, column);
    }
  }
  const [first, ...others] = each;
  if (of.size < 2 || first === undefined || isOfOne) return undefined;
  const both = others.reduce(eitherConditions, first);
  const shared = new Set(both.map(conditionKey));
  const parts = [...columns.values()].flatMap(({ item, made, own }) =>
    inFewerSets(made).map((conditions) => {
      const only = conditions.filter((condition) => !shared.has(conditionKey(condition)));
      const part: Part = made.length === each.length && only.length === 0 ? {} : { only };
      // What the column itself is made under in each way, the one text says of it too.
      const isOwn = (condition: Condition): boolean => own.every((of) => of.has(subjectOf(condition)));
      return { item, part, apart: [...both, ...only].filter((condition) => !isOwn(condition)) };
    }),
  );
  // A column that every way holds comes first: no text then begins with a comma.
  const ordered = [...parts.filter(({ part }) => !('only' in part)), ...parts.filter(({ part }) => 'only' in part)];
  const text = ordered.flatMap(({ item, part, apart }, index) =>
    [...(index === 0 ? [] : comma), ...item].map((piece): Piece => ({
      ...unconditioned(piece),
      ...(both.length === 0 ? {} : { under: both }),
      ...part,
      ...(apart.length === 0 ? {} : { apart }),
    })),
  );
  return { text, of };
}

/**
 * Sets of conditions as fewer that hold where one of them does, and nowhere else: of those that differ only in what they
 * ask of one parameter or variable, one that asks for what either does.
 */
function inFewerSets(sets: readonly (readonly Condition[])[]): readonly (readonly Condition[])[] {
  const keyOf = (conditions: readonly Condition[]): string => conditions.map(conditionKey).sort().join(' ');
  let left = new Map(sets.map((conditions) => [keyOf(conditions), conditions]));
  for (const subject of new Set(sets.flatMap((conditions) => conditions.map(subjectOf)))) {
    if (left.size < 2) break;
    const groups = new Map<string, { readonly rest: readonly Condition[]; readonly own: (readonly Condition[])[] }>();
    for (const conditions of left.values()) {
      const rest = conditions.filter((condition) => subjectOf(condition) !== subject);
      const group = groups.get(keyOf(rest)) ?? { rest, own: [] };
      group.own.push(conditions.filter((condition) => subjectOf(condition) === subject));
      groups.set(keyOf(rest), group);
    }
    const made = [...groups.values()].flatMap(({ rest, own }) => eachOrOne(own).map((one) => [...rest, ...one]));
    left = new Map(made.map((conditions) => [keyOf(conditions), conditions]));
  }
  return [...left.values()];
}

/** Sets of conditions that are on one parameter or variable as one that says what they say, where one does. */
function eachOrOne(sets: readonly (readonly Condition[])[]): readonly (readonly Condition[])[] {
  const [first, ...others] = sets;
  if (first === undefined || others.length === 0) return sets;
  if (sets.some((set) => set.length === 0)) return [[]];
  const [condition] = first;
  const asked = askedInEither(sets);
  if (asked !== undefined) return [[asked]];
  const all = sets.map(leftOf);
  const [one, ...more] = all;
  if (condition === undefined || one === undefined || condition.ofHeld === true) return sets;
  if (more.some((other) => other?.folded !== one.folded)) return sets;
  const left = more.reduce<Left>((made, other) => (other === undefined ? made : eitherLeft(made, other)), one);
  if (left.values.length > MOST_EITHER) return sets;
  if (!left.is && left.values.length === 0) return [[]];
  return [[{ param: condition.param, ...(condition.record === true ? { record: true } : {}), ...left }]];
}

/**
 * The texts the variable of a loop through a list of texts is given, one for each item of each way of the list
 * (decision record 0219), and one that is not known for a list of which nothing is known. A list with no item gives
 * none. `counter` is the number of the variable by which the code takes the item of a place (decision record 0259): each
 * goes with what the code takes by it from another list, where the places are known, here or where a call or a variable
 * of a class says what the list holds.
 */
export const itemsOf = (list: Texts, counter?: number): Texts => distinct(eachItem(list, ofRound, counter));

/** The items of a list, each as `held` gives it, and what the list holds that is not known item by item. */
function eachItem(list: Texts, held: (item: Text) => Text, counter?: number): Text[] {
  const all: Text[] = [];
  const isAt = counter !== undefined && list.every((text) => text[0]?.k === 'hole' && text[0].item && !isFolded(text));
  for (const text of distinct(list)) {
    const own = besideOthers(text);
    if (own === undefined) continue;
    const { before, items } = partsOf(own);
    if (before.length > 0) {
      const each = before.map((piece) => spreadAs(piece, 'each'));
      all.push(counter === undefined ? each : inLoopOf(each, counter));
    }
    items.forEach((item, place) => {
      const made = alone(spreadItem(item, 'each')).map(held);
      all.push(...(isAt ? under(made, [atPlace(counter, place)]) : made));
    });
  }
  return all;
}

/** The condition that a loop which counts is at a place of a list. */
const atPlace = (counter: number, place: number): Condition => ({
  ...{ param: counter, record: true, is: true, values: [String(place)], folded: false },
});

/**
 * The texts that a variable of a class can be, which are kept as a list (`HeldVariables`): what code puts there is one of
 * several texts, as at any other place, and no item of a loop.
 */
export const textsOfOne = (list: Texts): Texts => distinct(eachItem(list, (item) => item).map(ofNoRound));

function ofNoRound(item: Text): Text {
  if (!item.some(isRound)) return item;
  return item.map((piece) => {
    if (!isRound(piece)) return piece;
    const { under: conditions } = piece;
    return { ...unconditioned(piece), ...(conditions === undefined ? {} : { under: conditions }) };
  });
}

/** Whether a text holds an item of a list that a loop goes through. */
export const isOfRound = (text: Text): boolean => text.some((piece) => piece.k === 'chars' && piece.round === true);

/** What the variable of a loop, `subject`, holds in one round, where it is each item of a list (`Piece.loop`). */
export const inLoopOf = (text: Text, subject: number): Text =>
  text.map((piece) => (piece.k === 'hole' && piece.spread === 'each' ? { ...piece, loop: subject } : piece));

/** The number of the variable of a loop that a text is, as a round holds it and without a change (`inLoopOf`). */
export function loopOf([piece, more]: Text): number | undefined {
  if (more !== undefined || piece?.k !== 'hole' || piece.spread !== 'each' || piece.nth !== undefined) return undefined;
  const isChanged = [piece.changed, piece.cut, piece.wraps, piece.entry].some((change) => change !== undefined);
  return isChanged ? undefined : piece.loop;
}

/**
 * What can stand for a part of a text that is the variable of a loop, `items`, under the conditions of the text on that
 * variable (`Condition.record`): the list of a key that a round takes goes with that key alone (decision record 0259).
 */
function ofAskedRound(items: Texts, piece: Piece, text: Text): Texts {
  const loop = loopOf([piece]);
  if (loop === undefined || items.length < 2) return items;
  const asked = conditionsOf(text).filter((one) => one.record === true && one.param === loop);
  if (asked.length === 0) return items;
  return items.filter((item) => {
    const round = known(item);
    if (round === undefined) return true;
    return canHold([...asked, { param: loop, record: true, is: true, values: [round], folded: true }]);
  });
}

/** An item as the variable of a loop holds it in one round. */
export const ofRound = (item: Text): Text =>
  item.map((piece) => (piece.k === 'chars' && piece.round === undefined ? { ...piece, round: true } : piece));

/**
 * An item of a list as a text of its own: one that the code can leave out of the list is made under the conditions it is
 * in the list under, and one that it left out is none.
 */
function alone(item: Text): Texts {
  const [first] = item;
  if (first === undefined || !isFolded(item)) return [item];
  if (item.every((piece) => piece.off === true)) return [];
  const { only: conditions } = first;
  if (conditions === undefined || item.some((piece) => piece.only !== conditions)) return [item];
  return under([item.map(inWhole)], conditions);
}

/**
 * The ways of a list that the rounds of a loop leave, as one way that holds what each of them adds (decision record
 * 0259): `for (String name : names) fields.add(name)` puts the name of every round into the list. Two ways are one where
 * the list held the same items before the loop, one of `start`, and where they are made under the same conditions.
 */
export function inOneList(ways: Texts, start: Texts): Texts {
  if (ways.length < 2) return ways;
  const keysOf = (way: Text): readonly string[] => {
    const { before, items } = partsOf(way);
    return [before, ...items].map(textKey);
  };
  const begins = start.map(keysOf).sort((a, b) => b.length - a.length);
  const made = new Map<string, Text>();
  const added = new Map<string, Set<string>>();
  for (const way of ways) {
    const keys = keysOf(way);
    const begin = isOpenEnded(way) ? undefined : begins.find((all) => all.every((key, index) => key === keys[index]));
    const isMore = begin !== undefined && keys.length > begin.length;
    const group = isMore
      ? JSON.stringify([begin, strictest(conditionsOf(way)).map(conditionKey).sort()])
      : itemKey(way);
    const known = made.get(group);
    const seen = added.get(group) ?? new Set<string>();
    if (isMore) {
      const more = partsOf(way).items.filter((_, index) => {
        const key = keys[index + 1];
        return index + 1 >= begin.length && key !== undefined && !seen.has(key);
      });
      if (known !== undefined) made.set(group, [...known, ...listOf(more)]);
      for (const key of keys.slice(begin.length)) seen.add(key);
      added.set(group, seen);
    }
    if (known === undefined) made.set(group, way);
  }
  return made.size === ways.length ? ways : distinct([...made.values()].map(inOneItem));
}

/**
 * A way of a list in which what a loop makes of the keys of a map is one item, where the record under the key says what
 * the loop makes of it (`Wraps`, decision record 0264): the call gives all of them or none.
 */
function inOneItem(way: Text): Text {
  const wrapOf = (item: Text): { readonly of: Hole; readonly wrap: Wrap; readonly key: string } | undefined => {
    const [of, more] = item;
    if (more !== undefined || of?.k !== 'hole' || of.wraps === undefined) return undefined;
    const last = of.wraps.at(-1);
    if (last === undefined || !('before' in last) || last.values === undefined) return undefined;
    const rest = { ...of, wraps: of.wraps.slice(0, -1) };
    return { of: rest, wrap: last, key: itemKey([rest]) };
  };
  const { before, items } = partsOf(way);
  const made = new Map<string, { readonly item: Text; readonly of?: Hole; readonly wraps: Wrap[] }>();
  for (const [index, item] of items.entries()) {
    const one = wrapOf(item);
    const key = one === undefined ? String(index) : one.key;
    const known = made.get(key) ?? { item, ...(one === undefined ? {} : { of: one.of }), wraps: [] };
    if (one !== undefined) known.wraps.push(one.wrap);
    made.set(key, known);
  }
  if (made.size === items.length) return way;
  const all = [...made.values()].map(({ item, of, wraps }): Text =>
    of === undefined || wraps.length < 2 ? item : [{ ...of, wraps: [...(of.wraps ?? []), wraps] }],
  );
  return [...before, ...listOf(all)];
}

/**
 * Conditions without those that others of them imply: where a parameter is one of two names, and then the first of them,
 * it is the first. So two records of one title go together where a third, of another title, holds a name of one of them.
 */
function strictest(conditions: readonly Condition[]): readonly Condition[] {
  if (conditions.length < 2) return conditions;
  const isPlainOne = ({ is, ofItem, ofEntry, ofText, putBy }: Condition): boolean =>
    is && [ofItem, ofEntry, ofText, putBy].every((flag) => flag === undefined);
  const sets = conditions.map((one) => (isPlainOne(one) ? new Set(one.values.map(lower)) : undefined));
  const isLike = (a: Condition, b: Condition): boolean =>
    a.param === b.param &&
    a.record === b.record &&
    a.asked === b.asked &&
    a.ofHeld === b.ofHeld &&
    a.folded === b.folded;
  return conditions.filter((one, index) => {
    const own = sets[index];
    if (own === undefined) return true;
    return !conditions.some((other, at) => {
      const values = sets[at];
      if (at === index || values === undefined || !isLike(one, other)) return false;
      return (
        (values.size < own.size || (values.size === own.size && at < index)) && [...values].every((v) => own.has(v))
      );
    });
  });
}

/** Whether a way of a list stands for others, of which it does not say what they hold. */
const isOpenEnded = (way: Text): boolean =>
  way.some((piece) => piece.k === 'hole' && (piece.others === true || piece.fewer === true));

/**
 * What stands for a list in a text: the list, each of its items, or the text that `String.join` makes of it, once a loop
 * made of each item what it did (`Piece.wraps`).
 */
function spreadOf(
  text: Texts,
  { spread, cut, entry, wraps, loop, without }: Pick<Hole, 'spread' | 'cut' | 'entry' | 'wraps' | 'loop' | 'without'>,
): Texts {
  if (entry?.at !== undefined) return filledOf(valuesAt(text, entry.at.keys, entry.at.subject), without);
  const taken = entry === undefined ? text : entriesOf(text, entry, wraps?.some(isOfSome) === true ? 0 : loop);
  const given = cut === undefined ? taken : cutInto(madeLater(taken, cut.changed), cut.by);
  const list = wraps === undefined ? given : given.flatMap((way) => wrapped(way, wraps));
  if (spread === undefined) return filledOf(list, without);
  if (spread === 'list') return list;
  if (spread !== 'each') return separated(list, spread.between);
  return filledOf(loop === undefined ? textsOfOne(list) : itemsOf(list), without);
}

/**
 * The names that the texts of a type hold (decision record 0259): the item of `List<Invoice__c>`, and `Invoice__c` of
 * `Schema.Invoice__c`.
 */
export const ofNamedType = (texts: Texts): Texts =>
  texts.flatMap((text) => {
    const [first] = text;
    const [all = '', list] =
      (first?.k === 'chars' ? /^(?:((?:list|set)<))?(?:schema\.)?/i.exec(first.text) : null) ?? [];
    if (all === '') return [text];
    const start: Later = { change: { start: all } };
    return madeLater([text], list === undefined ? [start] : [start, { change: { end: '>' } }]);
  });

/** What stands between the key and the value of an entry of a map (`entryOf`), which no text of Apex holds. */
const MAPS_TO = '\u0001';

/**
 * An entry of a map of texts to texts, as one text for each way it can be: a map is followed as the list of its entries
 * (decision record 0259).
 */
export const entryOf = (key: Texts, value: Texts): Texts =>
  joined(joined(key, [[{ k: 'chars', text: MAPS_TO, at: undefined }]]), value);

/** The key and the value of an entry (`entryOf`), and nothing of a text that is no entry. */
function partsOfEntry(entry: Text): readonly [Text, Text] | undefined {
  const index = entry.findIndex((piece) => piece.k === 'chars' && piece.text === MAPS_TO);
  return index < 0 ? undefined : [entry.slice(0, index), entry.slice(index + 1)];
}

/** Whether a piece stands for the entries of a map that a call or a variable of a class gives. */
const isMapGiven = (piece: Piece | undefined): piece is Hole =>
  piece?.k === 'hole' && piece.spread === 'list' && piece.entry === undefined;

/** Whether a text of which parts are not known could be one that is known. */
export function couldBe(text: Text, whole: string): boolean {
  const one = known(text);
  if (one !== undefined) return one === whole;
  const parts = text.map((piece) => (piece.k === 'chars' ? piece.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '[^]*'));
  return new RegExp(`^${parts.join('')}$`).test(whole);
}

/**
 * The condition that the entry of a round of a loop through a map holds one of some records of custom metadata, by the
 * number of the variable of the loop (decision record 0264). Its own number is half a step after that one: it is on
 * nothing else, and is let go where the conditions on the variable are.
 */
export const isOfValue = (loop: number, values: readonly string[]): Condition => ({
  ...{ param: loop + 0.5, record: true, is: true, values, folded: true },
});

/** The number of the loop of whose round a text is the value of the entry, as `map.get(key)` gives it (`isOfValue`). */
export function roundOfValue([piece, more]: Text): number | undefined {
  if (more !== undefined || piece?.k !== 'hole' || piece.spread !== 'each' || piece.entry?.part !== 'value')
    return undefined;
  const isChanged = [piece.changed, piece.cut, piece.wraps, piece.entry.at].some((change) => change !== undefined);
  return isChanged ? undefined : piece.loop;
}

/**
 * The keys or the values of the entries of a map, as a list of each way that the map can be (`Entry`): of a key, under
 * the condition that says which record is under it, where the variable of a loop, `loop`, goes through the keys.
 */
export function entriesOf(map: Texts, entry: Entry, loop?: number): Texts {
  return distinct(
    map.map((way) => {
      const { before, items } = partsOf(way);
      const of = (item: Text): Text[] => {
        const [only, more] = item;
        if (more === undefined && isMapGiven(only)) return [[{ ...only, entry }]];
        const parts = partsOfEntry(item);
        if (parts === undefined) return [item];
        const [key, value] = parts;
        const name = known(key);
        if (entry.of !== undefined && name !== undefined && name !== entry.of) return [];
        const record = loop === undefined || entry.ofRecords !== true ? undefined : known(value);
        const conditions = conditionsOf(item);
        return under(
          [entry.part === 'key' ? key : value],
          record === undefined || loop === undefined ? conditions : [...conditions, isOfValue(loop, [record])],
        ).map((one): Text => one);
      };
      const start = before.map((piece): Piece => (isMapGiven(piece) ? { ...piece, entry } : piece));
      const all = new Map(items.flatMap(of).map((item) => [itemKey(item), item]));
      return [...start, ...listOf([...all.values()])];
    }),
  );
}

/**
 * What `get` gives of a map of texts for a key: of each entry whose key can be the key, its value. The value of a round
 * of a loop through the keys of the same map is that of the entry of the round, and where the key is not known, the value
 * is one of any entry, under the condition that says which (`Condition.ofEntry`), with the number `subject`, or on the
 * parameter or the variable of a loop that the key is. A key that the map does not hold gives `null`, as Apex does.
 */
export function valuesAt(map: Texts, keys: Texts, subject: number): Texts {
  const all: Text[] = [];
  const isRound = (key: Text): boolean =>
    key.length === 1 && key.every((piece) => piece.k === 'hole' && isKeyOf(piece));
  // What the map gives for a key that is not known is the same for each of them.
  const [told, others] = [[] as Text[], [] as Text[]];
  for (const key of keys)
    (known(key) !== undefined || handedOn([key]) !== undefined || isRound(key) ? told : others).push(key);
  const asked = [...told.map((key) => ({ keys: [key], under: conditionsOf(key) }))];
  if (others.length > 0) asked.push({ keys: others, under: [] });
  for (const { keys: some, under: conditions } of asked) {
    const [first = [], more] = some;
    const name = more === undefined ? known(first) : undefined;
    const param = more === undefined ? handedOn([first]) : undefined;
    const loop = more === undefined ? loopOf(first) : undefined;
    const [only] = first;
    const round = more === undefined && only?.k === 'hole' && isRound(first) ? only : undefined;
    const isGiven = some.some((key) =>
      key.some((piece) => piece.k === 'hole' && (piece.param ?? piece.variable) !== undefined),
    );
    const given = (piece: Hole): Text => {
      const isSame =
        round?.spread === 'each' &&
        round.loop !== undefined &&
        round.changed === undefined &&
        round.wraps === undefined &&
        round.param === piece.param &&
        round.variable === piece.variable &&
        round.key === piece.key;
      const at = isGiven && !isSame ? { at: { keys: some, subject } } : {};
      const entry: Entry = { part: 'value', ...(name === undefined ? at : { of: name }) };
      return [{ ...piece, spread: 'each', entry, ...(isSame ? { loop: round.loop } : {}) }];
    };
    for (const way of map) {
      const { before, items } = partsOf(way);
      const [start] = before;
      if (isMapGiven(start)) all.push(...under([given(start)], conditions));
      else if (start !== undefined) all.push([{ k: 'hole', at: undefined, of: 'text' }]);
      items.forEach((item, index) => {
        const [one, other] = item;
        if (other === undefined && isMapGiven(one)) {
          all.push(...under([given(one)], conditions));
          return;
        }
        const parts = partsOfEntry(item);
        // What stands for a map that is not known, as `putAll` gives one, can be of any key.
        const own = parts === undefined ? undefined : known(parts[0]);
        const value = parts === undefined ? item : parts[1];
        const sure = name !== undefined && own !== undefined;
        if (own !== undefined && !some.some((key) => couldBe(key, own))) return;
        const both = [...conditionsOf(item), ...conditions];
        const which: Condition =
          param !== undefined && own !== undefined
            ? { param, is: true, values: [own], folded: false, ofEntry: true }
            : loop !== undefined && own !== undefined
              ? { param: loop, record: true, is: true, values: [own], folded: true }
              : {
                  param: subject,
                  record: true,
                  is: true,
                  values: [own ?? String(index)],
                  folded: false,
                  ofEntry: true,
                };
        const made = under([value], sure ? both : [...both, which]);
        all.push(...made.filter((text) => canHold(conditionsOf(text))));
      });
    }
  }
  return all.length === 0 ? [noneText(undefined)] : distinct(all);
}

/** Whether a part of a text is the key of an entry of a map that a call or a variable of a class gives. */
const isKeyOf = (piece: Hole): boolean => piece.entry?.part === 'key';

/** Whether a value that a map gives is `null` (`noneText`). */
export const isNullText = (text: Text): boolean => isNull(text);

/** Whether a text is the value of an entry of a map of which the key is not known here (`valuesAt`). */
export const isOfSomeEntry = (text: Text): boolean => holdsOne(text, (condition) => condition.ofEntry === true);

/** Whether a text is one that a condition rules out, as far as that is known. */
function isWithout(text: Text, without: Without | undefined): boolean {
  const whole = without === undefined ? undefined : known(text);
  return whole !== undefined && (without === 'blank' ? whole.trim() : whole) === '';
}

/** Of several texts those that a condition does not rule out, and all of them where it rules out every one. */
function filledOf(texts: Texts, without: Without | undefined): Texts {
  if (without === undefined) return texts;
  const left = texts.filter((text) => !isWithout(text, without));
  return left.length === 0 ? texts : left;
}

/**
 * A text of a variable where a condition says that it is not empty, or that it is not blank: a part that a call or a
 * variable of a class gives remembers it until that is known (decision record 0259).
 */
export function notEmpty(text: Text, without: Without): Text {
  const [piece, more] = text;
  if (more !== undefined || piece?.k !== 'hole' || piece.changed !== undefined || piece.wraps !== undefined)
    return text;
  if (piece.param === undefined && piece.variable === undefined) return text;
  if (piece.spread !== undefined && piece.spread !== 'each') return text;
  return piece.without === without || piece.without === 'blank' ? text : [{ ...piece, without }];
}

/** In what a loop made of an item (`Wrap`): the item once more. */
const ITSELF: Piece = { k: 'hole', at: undefined, of: 'text', spread: 'each' };

/** Whether what a loop makes of a key of a map hangs on the record that is under it. */
const isOfSome = (wrap: Wraps): boolean => !('before' in wrap) || wrap.values !== undefined;

/** What a loop makes of the keys of a map, by the record that is under them (`isOfValue`). */
const BY_RECORD = new WeakMap<readonly Wrap[], ReadonlyMap<string, readonly Wrap[]>>();

function wrapsOf(wraps: Wraps, record: string | undefined): readonly Wrap[] {
  const all = 'before' in wraps ? [wraps] : wraps;
  if (record === undefined) return all;
  const made = new Map<string, Wrap[]>();
  const known = BY_RECORD.get(all) ?? made;
  if (known === made) {
    for (const wrap of all)
      for (const value of wrap.values ?? ['']) made.set(lower(value), [...(made.get(lower(value)) ?? []), wrap]);
    BY_RECORD.set(all, made);
  }
  return [...(known.get('') ?? []), ...(known.get(lower(record)) ?? [])];
}

/** A way of a list with what a loop makes of each of its items. */
function wrapped(way: Text, wraps: readonly Wraps[]): Texts {
  const isList = ([only, more]: Text): boolean =>
    only?.k === 'hole' && only.spread === 'list' && only.changed === undefined && more === undefined;
  const { before, items } = partsOf(way);
  const asWhole = (text: Text): Text =>
    text.map((piece) => (piece.k === 'hole' ? { ...piece, wraps: [...(piece.wraps ?? []), ...wraps] } : piece));
  const isUnder = ({ param, record }: Condition): boolean => record === true && param === isOfValue(0, []).param;
  const withWrap = (texts: Texts, wrap: Wrap, kept: ReturnType<typeof keptOf>): Texts =>
    madeLater(
      texts.filter((text) => !isWithout(text, wrap.without)),
      wrap.changed,
    ).map((text) => {
      // Where the loop writes the item more than once into the text, each is the same one.
      const filled = (pieces: Text): Text =>
        pieces.flatMap((piece) => (piece === ITSELF ? text : [{ ...piece, ...kept }]));
      return [...filled(wrap.before), ...text, ...filled(wrap.after)];
    });
  let made: Texts = [isList(before) ? asWhole(before) : before];
  for (const item of items) {
    if (isList(item)) {
      made = joined(made, [asItems(asWhole(item))]);
      continue;
    }
    const [record] = conditionsOf(item).find(isUnder)?.values ?? [];
    const own = record === undefined ? item : textWithout(item, isUnder);
    const [first] = own;
    const kept = first === undefined ? {} : keptOf(first);
    // What two records of one key make of it are two items.
    let all: readonly Texts[] = [[own]];
    for (const wrap of wraps)
      all = all.flatMap((texts) => wrapsOf(wrap, record).map((one) => withWrap(texts, one, kept)));
    for (const texts of all) if (texts.length > 0) made = joined(made, texts.map(asItems));
  }
  return made;
}

/** Whether a text holds the list of a variable of a class (`Piece.variable`). */
export const holdsVariable = (text: Text): boolean =>
  text.some((piece) => piece.k === 'hole' && piece.variable !== undefined);

/** Whether a text has a part that is not known, and that neither a call nor a variable of a class gives it. */
export const holdsGap = (text: Text): boolean =>
  text.some((piece) => piece.k === 'hole' && piece.param === undefined && piece.variable === undefined);

/** Whether nothing is known of a text, and neither a call nor a variable of a class gives it. */
export const isGapAlone = (text: Text): boolean => {
  const [piece, more] = text;
  if (more !== undefined || piece?.k !== 'hole' || piece.spread !== undefined || piece.changed !== undefined)
    return false;
  return (piece.param ?? piece.variable) === undefined && piece.others !== true && piece.nobody !== true;
};

/** The variables of classes that a text holds lists of. */
export const variablesIn = (text: Text): number[] =>
  text.flatMap((piece) => (piece.k === 'hole' && piece.variable !== undefined ? [piece.variable] : []));

/** The list of a variable of a class, and what methods of a text make of each of its items. */
export interface AloneVariable {
  readonly variable: number;
  readonly key: string | undefined;
  readonly changed: readonly Later[] | undefined;
  readonly through: ObjectReached | undefined;
}

/**
 * The list that an item, or what stands before the items, is as a whole: the list of a variable of a class, or each of
 * its items, with nothing beside it. So a list is copied into another, whatever it holds.
 */
export function variableAlone(text: Text): AloneVariable | undefined {
  const [piece, more] = text;
  if (more !== undefined || piece?.k !== 'hole' || piece.variable === undefined) return undefined;
  const { variable, key, spread, cut, entry, changed, wraps, through } = piece;
  if (wraps !== undefined || cut !== undefined || entry !== undefined) return undefined;
  return spread === 'list' || spread === 'each' ? { variable, key, changed, through } : undefined;
}

/** A way of a list, as what stands before its first item and its items (`partsOf`). */
export const listParts: (text: Text) => { readonly before: Text; readonly items: readonly Text[] } = partsOf;

/** A list that holds items, one after the other. */
export const listOf = (items: readonly Text[]): Text => items.flatMap((item) => [ITEM, ...item]);

/** A text with what the variables of classes hold where it holds their lists, and every other part as it is. */
export function withHeld(text: Text, heldLists: HeldLists): Texts {
  for (const loop of roundsIn(text)) {
    const parts = text.flatMap((piece) => (isRoundOf(piece, loop) ? [piece] : []));
    const lists = parts.map(({ variable, key, through }) =>
      variable === undefined ? undefined : heldLists(variable, key, () => undefined, undefined, through),
    );
    if (lists.includes(null)) return [];
    const [list] = lists;
    if (list === undefined || list === null) continue;
    const rounds = byRound(text, loop, isOfOnePlace(parts, lists) ? list : undefined);
    const less = rounds.length > 0 ? undefined : withoutEmpty(text, (piece) => isRoundOf(piece, loop));
    return (less === undefined ? rounds : [less]).flatMap((one) => withHeld(one, heldLists));
  }
  let made: Texts = [[]];
  for (const piece of text) {
    if (piece.k !== 'hole' || piece.variable === undefined) {
      made = made.map((start) => [...start, piece]);
      continue;
    }
    const list = heldLists(piece.variable, piece.key, () => undefined, undefined, piece.through);
    if (list === null) return [];
    const { entry } = piece;
    const asked =
      entry?.at === undefined
        ? piece
        : {
            ...piece,
            entry: { ...entry, at: { ...entry.at, keys: entry.at.keys.flatMap((key) => withHeld(key, heldLists)) } },
          };
    const { nth } = piece;
    const fill =
      list === undefined
        ? [holeText(undefined, piece.of)]
        : nth === undefined
          ? spreadOf(list, asked)
          : atRound(list, asked, nth);
    // What a variable holds is of no round of a loop any more: an item can be made of the items of its own list, and
    // would grow at every turn.
    const kept = piece.spread === 'each' ? distinct(ofAskedRound(fill, piece, text).map(ofNoRound)) : fill;
    // What stands in a part that the code can leave out is left out with it.
    const part = partOf(piece);
    if (kept.length === 0) {
      const less = withoutEmpty(text, (one) => one === piece);
      return less === undefined ? [] : withHeld(less, heldLists);
    }
    const ofPart =
      part.only === undefined && part.off === undefined
        ? kept
        : kept.map((one) => one.map((each) => ({ ...each, ...part })));
    made = joinedList(made, under(madeLater(ofPart, piece.changed), piece.under ?? []), piece);
  }
  return trimmedBeside(made);
}

/** The text of a variable of a class that no code gives one (`nobody`). */
export const GIVEN_BY_NONE: Text = [{ k: 'hole', at: undefined, of: 'text', nobody: true }];

/** The text of a variable of an object that no code gives one, where code gives one to others of its class. */
export const GIVEN_TO_OTHERS: Text = [{ k: 'hole', at: undefined, of: 'text', nobody: true, ofOthers: true }];

/** Whether a text is that of a variable of a class that no code gives one. */
export const isGivenByNone = ([only, more]: Text): boolean =>
  only?.k === 'hole' && only.nobody === true && more === undefined;

/**
 * Whether a name, or the object of one that stands before the name of a field (`BETWEEN`), is that of a variable of an
 * object that no code gives one, where code gives one to others of its class (`GIVEN_TO_OTHERS`): the code finds `null`
 * there, and names nothing (decision record 0263). Where no code is seen to give any of them one, something else does.
 */
export const isOfNothing = ([first, next]: Text): boolean =>
  first?.k === 'hole' &&
  first.ofOthers === true &&
  (next === undefined || (next.k === 'chars' && next.text.startsWith(BETWEEN)));

/** The sign that stands for what a member does not follow (`NOT_FOLLOWED`). No name of Apex holds it. */
const NOT_FOLLOWED_SIGN = '\uE000';

/**
 * What stands for the text of a variable of an object where a member does not follow what the variable holds (decision
 * record 0261): a way of the code that gave the variable something the member did not see leaves it.
 */
export const NOT_FOLLOWED: Texts = [[{ k: 'chars', text: NOT_FOLLOWED_SIGN, at: undefined }]];

/** Whether a member follows what a variable of an object holds: on no way was it left open, and no text is left out. */
export const isFollowed = (texts: Texts | undefined): texts is Texts =>
  texts !== undefined &&
  !texts.some((text) =>
    text.some((piece) => (piece.k === 'chars' ? piece.text === NOT_FOLLOWED_SIGN : piece.others === true)),
  );

/**
 * Of the texts of one value, those that hold no variable that no code gives a text (`nobody`), where some do not. A part
 * that can be left out (`Part.only`) and holds such a variable is left out.
 */
export function withoutNobody(all: readonly Text[]): readonly Text[] {
  const isOfNobody = (piece: Piece): boolean => piece.k === 'hole' && piece.nobody === true;
  if (!all.some((text) => text.some(isOfNobody))) return all;
  const texts = all.map((text): Text => {
    const off = new Set(text.filter(isOfNobody).flatMap(({ only }) => (only === undefined ? [] : [only])));
    if (off.size === 0) return text;
    return withoutParts(text, (only) => off.has(only));
  });
  const holds = (text: Text): boolean =>
    text.some((piece) => isOfNobody(piece) && piece.off !== true) && !text.some(isItem);
  const left = texts.filter((text) => !holds(text));
  return left.length === 0 ? texts : left;
}

/** The pieces of a text whose characters hold a word, in any case of the letters. */
export function piecesWith(text: Text, word: string): Text {
  const folded = word.toLowerCase();
  const holds = (all: string): boolean => {
    if (folded === '' || all.length < folded.length) return false;
    const chars = lower(all);
    for (let at = chars.indexOf(folded); at >= 0; at = chars.indexOf(folded, at + 1))
      if (!isOfWord(chars[at - 1]) && !isOfWord(chars[at + folded.length])) return true;
    return false;
  };
  return text.filter((piece) => piece.k === 'chars' && holds(piece.text));
}

/** The pieces of a text by the words of their characters (`piecesWith`), for a text of which many words are asked. */
export function piecesByWord(text: Text): (word: string) => Text {
  const byWord = new Map<string, Piece[]>();
  for (const piece of text) {
    if (piece.k !== 'chars') continue;
    for (const word of new Set(lower(piece.text).match(/\w+/g))) {
      const known = byWord.get(word);
      if (known === undefined) byWord.set(word, [piece]);
      else known.push(piece);
    }
  }
  return (word) => {
    const [first] = /^\w+/.exec(word) ?? [];
    const some = first === undefined ? text : (byWord.get(lower(first)) ?? []);
    return first === word ? some : piecesWith(some, word);
  };
}

/** Whether a character is one of a name. */
const isOfWord = (char: string | undefined): boolean => char !== undefined && /\w/.test(char);

/** A text without the places of its characters and without the conditions it is made under, as a list keeps an item. */
export const freed = (text: Text): Text => bare(loosened([text], true)[0] ?? []);

/**
 * The first number of what one call of a constructor ties together (decision record 0259), each of the next one below it:
 * the call that made an object, and each parameter of its constructor. The texts of two variables of the object go
 * together only where one call can have given both.
 */
export const OF_ONE_OBJECT = -2_000_000;
export const isOfOneObject = (condition: Condition): boolean =>
  condition.record === true && condition.param <= OF_ONE_OBJECT;
/** The ties of what a variable holds as the objects have them whose variable was read, by the number of the object. */
const OF_OBJECTS = notesOn<Condition, Map<number, Condition>>();
/** How far apart the numbers of two ties of an object are (`objectHolds`): more than there are objects. */
const OF_EACH_OBJECT = 1_000_003;

/** The number of an object that nothing else has, for texts that are made once for every object (`ofObject`). */
export const ANY_OBJECT = OF_EACH_OBJECT - 2;

/** The number of an object as a tie holds it. Objects so far apart that they have the same one are in no text together. */
const inTie = (of: number): number => (of === ANY_OBJECT ? of : of % ANY_OBJECT);

/**
 * Texts that were made at `place` of what the object `ANY_OBJECT` holds (`objectHolds`), as they are at `at` of the
 * object with the number `of`: a builder of queries holds many, and is asked for them at many places.
 */
export function ofObject(texts: Texts, place: Pos, at: Pos, of: number): Texts {
  const lists = new Map<readonly Condition[], readonly Condition[]>();
  const isOfAny = ({ param }: Condition): boolean =>
    OF_ONE_OBJECT - param > ANY_OBJECT && (OF_ONE_OBJECT - param - 1) % OF_EACH_OBJECT === ANY_OBJECT;
  const told = (conditions: readonly Condition[]): readonly Condition[] => {
    const known =
      lists.get(conditions) ??
      conditions.map((one) =>
        isOfOneObject(one) && isOfAny(one) ? { ...one, param: one.param + ANY_OBJECT - inTie(of) } : one,
      );
    lists.set(conditions, known);
    return known;
  };
  const moved = texts.map((text) =>
    text.map((piece) => ({
      ...piece,
      ...(piece.at === place ? { at } : {}),
      ...(piece.under === undefined ? {} : { under: told(piece.under) }),
      ...(piece.only === undefined ? {} : { only: told(piece.only) }),
      ...(piece.apart === undefined ? {} : { apart: told(piece.apart) }),
    })),
  );
  // Another place and another object make no two texts the same.
  return TOLD_APART.get(texts) === true ? alike(moved) : moved;
}

/** What stands beside the values of the condition that a variable of a class holds one of some texts, for any other text. */
const ANY_TEXT = '*';

/** The values of the condition that a variable of a class holds a text (`objectHolds`): one not known can be any. */
function valuesOfHeld(item: Text): readonly string[] {
  const whole = known(item);
  return whole === undefined ? [textKey(item), ANY_TEXT] : [heldKey(whole)];
}

/** The key of a text of characters that stand nowhere, as `textKey` writes it. */
const heldKey = (whole: string): string => JSON.stringify([{ k: 'chars', text: whole }]);

/** The text of a value of such a condition (`heldKey`), and `undefined` for one that is not known. */
function textOfKey(key: string): string | undefined {
  const [before = '', after = ''] = heldKey('').split('""');
  const text = key.startsWith(before) && key.endsWith(after) ? key.slice(before.length, -after.length) : '';
  return /^"(?:[^"\\]|\\.)*"$/.test(text) ? String(JSON.parse(text)) : undefined;
}

/** The condition that a variable of a class, by its number, holds one of some texts, in any case of the letters. */
export const holdsOneOf = (variable: number, values: readonly string[]): Condition => ({
  param: variable,
  record: true,
  is: true,
  values: [...values.map(heldKey), ANY_TEXT],
  folded: true,
});

/** The condition that it holds none of them, in the case of the letters that is written unless `folds`. */
export const holdsNoneOf = (variable: number, values: readonly string[], folds: boolean): Condition => ({
  param: variable,
  record: true,
  is: false,
  values: values.map(heldKey),
  folded: folds,
});

/** What one object ties together, told from the same of another object that the code reaches through something else. */
export function tieThrough(condition: Condition, { of }: Pick<ObjectReached, 'of'>): Condition {
  if (!isOfOneObject(condition)) return condition;
  const known = OF_OBJECTS.get(condition)?.get(of);
  if (known !== undefined) return known;
  // The number is the same for the same two numbers, stays exact and is none that an object has of itself.
  const param = OF_ONE_OBJECT - (((OF_ONE_OBJECT - condition.param) % 1e9) + 1) * OF_EACH_OBJECT - inTie(of) - 1;
  const made = { ...condition, param };
  OF_OBJECTS.set(condition, (OF_OBJECTS.get(condition) ?? new Map<number, Condition>()).set(of, made));
  return made;
}

/**
 * The texts of a method, as it says them of its own object, as they are of the object that a call reaches through
 * something: a condition on what a variable of the object holds is on the variable of that object.
 */
export function textsThrough(texts: Texts, through: ObjectReached): Texts {
  const isTied = (piece: Piece): boolean => [...(piece.under ?? []), ...(piece.only ?? [])].some(isOfOneObject);
  if (!texts.some((text) => text.some(isTied))) return texts;
  const told = (conditions: readonly Condition[]): readonly Condition[] =>
    conditions.map((one) => tieThrough(one, through));
  return withConditions(texts, told);
}

/**
 * The texts of a method, as `textsThrough` gives them, where it makes an object by itself or by a method it calls on its
 * own object (`ObjectReached.from`): a call says which object that is, as `named` tells it.
 */
export function textsOn(texts: Texts, named: (through: ObjectReached) => ObjectReached | undefined): Texts {
  const moved = (piece: Piece): Piece => {
    if (piece.k !== 'hole' || piece.through?.from === undefined) return piece;
    const through = named(piece.through);
    return through === undefined ? piece : { ...piece, through };
  };
  const isOfIt = (piece: Piece): boolean => moved(piece) !== piece;
  return texts.some((text) => text.some(isOfIt))
    ? texts.map((text) => (text.some(isOfIt) ? text.map(moved) : text))
    : texts;
}

/**
 * Texts whose conditions on `ties` are those of the object that the code reaches through something, and every other
 * condition as it is: what one call ties together of what it gives that object, where the member that makes the call
 * follows the object itself (decision record 0261). `undefined` where a text has such a condition from elsewhere, which
 * would be taken for one of the object.
 */
export function tiesThrough(
  texts: Texts,
  ties: ReadonlySet<number>,
  through: ObjectReached,
  given: readonly Texts[],
): Texts | undefined {
  if (ties.size === 0) return texts;
  if (given.some((all) => all.some((text) => conditionsOf(text).some((one) => ties.has(one.param))))) return undefined;
  return withConditions(texts, (conditions) =>
    conditions.map((one) => (ties.has(one.param) ? tieThrough(one, through) : one)),
  );
}

/** A condition of an object that the code reaches through something, as the object has it, `undefined` of any other. */
function tiedWithin(condition: Condition, { of }: Pick<ObjectReached, 'of'>): Condition | undefined {
  const param = OF_ONE_OBJECT - condition.param;
  if (!isOfOneObject(condition) || param <= OF_EACH_OBJECT || (param - 1) % OF_EACH_OBJECT !== inTie(of))
    return undefined;
  return { ...condition, param: OF_ONE_OBJECT + 1 - Math.floor((param - 1) / OF_EACH_OBJECT) };
}

/** Texts as `textsThrough` gives them, for the object itself to hold: a condition on the object is on its own again. */
export function textsWithin(texts: Texts, through: ObjectReached): Texts {
  const isTied = (piece: Piece): boolean =>
    [...(piece.under ?? []), ...(piece.only ?? [])].some((one) => tiedWithin(one, through) !== undefined);
  if (!texts.some((text) => text.some(isTied))) return texts;
  return withConditions(texts, (conditions) => conditions.map((one) => tiedWithin(one, through) ?? one));
}

/**
 * What an object holds (`objectHolds`) that a member gives something of its own object: what ties that together there,
 * which the object has through one of `numbers`, is of the object `maker`, or without one of the object that the member
 * is of, as is what the member reads of it itself.
 */
export function textsOfMaker(
  texts: Texts,
  through: ObjectReached,
  numbers: ReadonlySet<number>,
  maker: Pick<ObjectReached, 'of'> | undefined,
): Texts {
  const own = (condition: Condition): Condition | undefined => {
    const within = tiedWithin(condition, through);
    if (within === undefined) return undefined;
    for (const of of numbers) {
      const found = tiedWithin(within, { of });
      if (found !== undefined) return maker === undefined ? found : tieThrough(found, maker);
    }
    return undefined;
  };
  return withConditions(texts, (conditions) => conditions.map((one) => own(one) ?? one));
}

/**
 * Texts whose conditions are told anew, those of their optional parts too: once for each list, since the pieces of an
 * optional part share theirs (`Part.only`).
 */
function withConditions(texts: Texts, tell: (conditions: readonly Condition[]) => readonly Condition[]): Texts {
  const lists = new Map<readonly Condition[], readonly Condition[]>();
  const told = (conditions: readonly Condition[]): readonly Condition[] => {
    const known = lists.get(conditions) ?? tell(conditions);
    lists.set(conditions, known);
    return known;
  };
  return texts.map((text) =>
    text.map((piece) => {
      const copy = {
        ...piece,
        ...(piece.under === undefined ? {} : { under: told(piece.under) }),
        ...(piece.only === undefined ? {} : { only: told(piece.only) }),
        ...(piece.apart === undefined ? {} : { apart: told(piece.apart) }),
      };
      return writtenAs(piece, copy);
    }),
  );
}

/** What gives an object an item: the member, and the place where the object is made, where that is known. */
interface Giver {
  readonly member: string;
  readonly place: string | undefined;
}

/**
 * The items of a variable of a class, each with who gives it and as any object holds it (`objectHolds`): without what says
 * that one object is given it.
 */
interface WayHeld {
  readonly before: Text;
  /** Of each item, who gives it: for each of its pieces that says so, one of some (`heldByEither`). */
  readonly items: readonly {
    readonly item: Text;
    readonly givers: readonly (readonly Giver[])[];
    readonly free: Text;
  }[];
}

/**
 * The items of the lists that were asked for: many places ask what an object of one class holds, each for an object of
 * its own. What is kept says nothing of the object that is asked for, so it is as much as the list and no more, however
 * many objects ask (decision record 0261).
 */
const WAYS_HELD = notesOn<Texts, readonly WayHeld[]>();

function waysHeld(list: Texts): readonly WayHeld[] {
  const known = WAYS_HELD.get(list);
  if (known !== undefined) return known;
  const freeOf = (item: Text): Text =>
    conditionsOf(item).some(isOfOneObject)
      ? item.map((piece) => {
          const under = piece.under?.filter((condition) => condition.putBy !== true) ?? [];
          return under.length === 0 ? unconditioned(piece) : writtenAs(piece, { ...piece, under });
        })
      : item;
  const giversOf = (item: Text): readonly (readonly Giver[])[] =>
    conditionsOf(item).flatMap(({ putBy, values }) => {
      if (putBy !== true || values.length === 0 || values[0]?.startsWith(OF_CLASS) === true) return [];
      return [
        values.map((giver) => {
          const [member = '', place] = giver.split(ON);
          return { member, place };
        }),
      ];
    });
  const ways = list.map((way): WayHeld => {
    const { before, items } = partsOf(way);
    return { before, items: items.map((item) => ({ item, givers: giversOf(item), free: freeOf(item) })) };
  });
  WAYS_HELD.set(list, ways);
  return ways;
}

/**
 * An item as an object holds it (`WayHeld`). Of a variable that holds a text, `variable` is its number for the object,
 * and the item is under the condition that the variable holds it.
 */
function heldAs(item: Text, free: Text, variable: number | undefined): Text {
  return variable === undefined ? free : (under([free], [heldIs(item, variable)])[0] ?? free);
}

/** The condition that the variable with the number `variable` holds a text. */
const heldIs = (text: Text, variable: number): Condition => ({
  ...{ param: variable, record: true, is: true, values: valuesOfHeld(text), folded: false, ofHeld: true },
});

/** Whether a variable of an object that holds a text meets conditions on what it holds. */
export const meets = (held: Text, conditions: readonly Condition[]): boolean =>
  canHold([...conditions.slice(0, 1).map(({ param }) => heldIs(held, param)), ...conditions]);

/**
 * The texts that the code which reaches an object through something follows of a variable of it, each under the condition
 * that the variable, by its number for the object itself, holds it: so a method that the code runs on the object and
 * that asks what the variable holds gives what goes with each.
 */
export const holdingEach = (texts: Texts, variable: number, through: ObjectReached): Texts =>
  texts.flatMap((text) => under([text], [tieThrough(heldIs(text, variable), through)]));

/**
 * The texts that the code follows of a variable of an object, each with what ties it to what the same call gives other
 * variables of the object, which the list of the variable says (`list`, as `objectHolds` gives it): of a text that one
 * item of the list is.
 */
export function tiedAs(texts: Texts, list: Texts): Texts {
  // Where the characters stand tells no text from another here.
  const keyOf = (text: Text): string => textKey(loosened([text], true)[0] ?? []);
  const ties = new Map<string, (readonly Condition[])[]>();
  for (const item of eachItem(list, (one) => one)) {
    const key = keyOf(item);
    const all = ties.get(key) ?? [];
    all.push(conditionsOf(item).filter((one) => isTied(one) && one.ofHeld !== true));
    ties.set(key, all);
  }
  return texts.flatMap((text) => {
    const [tie, ...more] = ties.get(keyOf(text)) ?? [];
    return tie === undefined || more.length > 0 ? [text] : under([text], tie);
  });
}

/**
 * Who gives an item of the list of the variable `ofList` of an object: what stands on each of its pieces that says who
 * gives such a list something. A piece of the item that the text of another object came with says who gave that one too,
 * which is not who gives the item (decision record 0261).
 */
function ownGivers(item: Text, ofList: number): readonly Giver[] {
  const param = GIVEN_BY - ofList;
  const said = item.flatMap((piece) => {
    const own = piece.under?.filter((one) => one.putBy === true && one.param === param && !isAnywhere(one)) ?? [];
    const givers = own.flatMap(({ values }) => values).filter((giver) => !giver.startsWith(OF_CLASS));
    return givers.length === 0 ? [] : [givers];
  });
  const [first = [], ...more] = said;
  return [...new Set(first)]
    .filter((giver) => more.every((one) => one.includes(giver)))
    .map((giver) => {
      const [member = '', place] = giver.split(ON);
      return { member, place };
    });
}

/**
 * The list of a variable of an object that the code makes at a known place, by who gives each item itself
 * (`ownGivers`): the ways of the list that hold an item the object is given, without what another object is given. Where
 * no way holds one and `untouched`, no call that the member which makes the object makes on it gives the list something
 * and it hands the object to nothing, the object holds what every object of its class does, which can be nothing.
 * `undefined` where the list says nothing of the object in this way.
 */
function listOfObject(
  list: Texts,
  ofList: number,
  isHeld: (item: Text, givers: readonly Giver[]) => boolean,
  tied: (held: Text, givers: readonly Giver[]) => Text,
  untouched: boolean,
  isOfNew: (item: Text) => boolean,
): Texts | undefined {
  const ways = waysHeld(list).map(({ before, items }) => {
    const all = items.map(({ item, free }) => ({ item, held: free, givers: ownGivers(item, ofList) }));
    return {
      before,
      // An item that the object is given, and not only one that every object of the class holds.
      mine: all.some(({ item, givers }) => givers.length > 0 && isHeld(item, givers)),
      items: all.filter(({ item, givers }) => isHeld(item, givers)),
      every: all.filter(({ item, givers }) => givers.length === 0 && isHeld(item, givers)),
    };
  });
  const own = ways.filter(({ mine }) => mine);
  if (own.length === 0 && !untouched) return undefined;
  if (own.length === 0)
    return distinct(ways.map(({ before, every }) => [...before, ...listOf(every.map(({ held }) => tied(held, [])))]));
  // A text that the `new` gives each object it makes, which the object adds to its list: of the way of this one too.
  const ofNew = ways
    .filter(({ mine }) => !mine)
    .flatMap(({ every }) => every.flatMap(({ item, held }) => (isOfNew(item) ? [tied(held, [])] : [])));
  return distinct(
    own.map(({ before, items }) => [
      ...before,
      ...listOf([...items.map(({ held, givers }) => tied(held, givers)), ...ofNew]),
    ]),
  );
}

/** The member that reads what an object holds which code elsewhere makes (`objectHolds`). */
export interface Reader {
  readonly member: string;
  /** Whether the code keeps the object for all its uses, so that what others give it can be that of another one. */
  readonly isShared: boolean;
  /** The member that makes the object, which gives each of them what it does not take of its parameters. */
  readonly maker: string | undefined;
}

/**
 * What a variable of an object holds, where the code reaches the object through something (`Piece.through`): what one call
 * ties together of it is told from the same of another object. Of an object that the member `by` makes and hands to
 * nothing, what other members give such an object is left out. Of a variable that holds a text, `variable` is its number,
 * and each text is a way of its own, under the condition that the variable holds it. `holds` says which items the object
 * can hold. What the class gives each object itself, and no member that makes one, stands at `ofClass`, where that is
 * given. With `reader`, what can be of another object is told (`Piece.byOther`). `undefined` where nothing is left.
 */
export function objectHolds(
  list: Texts,
  through: ObjectReached | undefined,
  variable?: number,
  holds: (item: Text) => boolean = () => true,
  ofList?: number,
  untouched = false,
  ofClass?: Pos,
  reader?: Reader,
): Texts | undefined {
  const held = heldByObject(list, through, variable, holds, ofList, untouched, ofClass, reader);
  return held === undefined || through?.knowsParams !== true ? held : withoutParams(held);
}

function heldByObject(
  list: Texts,
  through: ObjectReached | undefined,
  variable: number | undefined,
  holds: (item: Text) => boolean,
  ofList: number | undefined,
  untouched: boolean,
  ofClass: Pos | undefined,
  reader: Reader | undefined,
): Texts | undefined {
  const { by: maker, made } = through ?? {};
  // What a method gives each object that it makes for a call is of the one of this call too (`madeFor`), and an object
  // of which nothing says the call can be that of any.
  const isOfSame = (place: string): boolean =>
    made !== undefined &&
    (isFrom(made, place) || (isFrom(place, made) && through?.isMaker !== true) || isOfSomeKey(place, made));
  const isOfEach = (place: string | undefined): boolean => place !== undefined && isOfSame(place);
  const isOfOther = ({ member, place }: Giver): boolean =>
    !isOfEach(place) &&
    ((made !== undefined && (member === BY_NO_CALL || (place !== undefined && place !== made))) ||
      (maker !== undefined && member !== maker));
  const placeOf = (one: Condition): Condition => {
    const at = isPlace(one) ? one.values.find((value) => isOfSame(value.slice(ON.length))) : undefined;
    return at === undefined || made === undefined ? one : ofPlace(one, at.slice(ON.length), made);
  };
  // The pieces of the items share their conditions for the most part, and do so for the object.
  const told = new Map<readonly Condition[], readonly Condition[]>();
  const ofObject = (piece: Piece): Piece => {
    if (piece.under === undefined || through === undefined) return piece;
    const under = told.get(piece.under) ?? piece.under.map((one) => tieThrough(placeOf(one), through));
    told.set(piece.under, under);
    return writtenAs(piece, { ...piece, under });
  };
  const standing = (item: Text, givers: readonly Giver[]): Text => {
    const isOfClass = ofClass !== undefined && givers.every(({ place }) => place === undefined);
    const there = isOfClass ? (placed([item], ofClass)[0] ?? item) : item;
    // One object is kept under a key, which each member that says the key gives something.
    const isOfKey = made?.includes(`${FOR}${KEY}`) === true;
    const isSure = ({ member, place }: Giver): boolean =>
      member === reader?.member ||
      (place === made && (isOfKey || reader?.isShared === false)) ||
      (reader?.isShared === false ? isOfEach(place) : member === reader?.maker && place === withoutKey(made ?? ''));
    const isOfUse = reader === undefined || givers.length === 0 || givers.some(isSure);
    return isOfUse ? there : there.map((piece) => (piece.k === 'chars' ? { ...piece, byOther: true } : piece));
  };
  if (ofList !== undefined && variable === undefined && made !== undefined) {
    const isHeld = (item: Text, givers: readonly Giver[]): boolean =>
      (givers.length === 0 || !givers.every(isOfOther)) && holds(item);
    const tied = (held: Text, givers: readonly Giver[]): Text => standing(held, givers).map(ofObject);
    const isOfNew = (item: Text): boolean =>
      conditionsOf(item).some(
        (one) => one.is && isPlace(one) && one.values.some((value) => isFrom(made, value.slice(ON.length))),
      );
    const exact = listOfObject(list, ofList, isHeld, tied, untouched && maker !== undefined, isOfNew);
    if (exact !== undefined) return exact;
  }
  // Only what the object holds is made its own: the list has an item for each object of the class.
  const ways = waysHeld(list).map(({ before, items }) => ({
    before,
    items: items.flatMap(({ item, givers, free }) =>
      givers.some((either) => either.every(isOfOther)) || !holds(item)
        ? []
        : [standing(heldAs(item, free, variable), givers.flat()).map(ofObject)],
    ),
    had: items.length,
  }));
  if (ways.every(({ before, items, had }) => before.length === 0 && items.length === 0 && had > 0))
    return variable !== undefined ? [GIVEN_TO_OTHERS] : through?.knowsParams === true ? [[]] : undefined;
  if (variable === undefined) return ways.map(({ before, items }) => [...before, ...listOf(items)]);
  return distinct(
    ways.flatMap(({ before, items }) => [...(before.length === 0 ? [] : [before]), ...items]).map(asItems),
  );
}

/**
 * Whether the two texts of a pair are of values that nothing holds together: one of a variable of a class, the other of
 * another such variable or of a record of custom metadata, and no condition of the code is of both (decision record 0259).
 * That one place makes the object of both is no such condition: it can make one for each record. With `given`, the
 * second text is one that a call gives a method: nothing holds it together with what a variable of a class holds of the
 * object the call is made on, which can be any that the variable is given (decision record 0261).
 */
export function isCrossed([first, second]: readonly [Text, Text], given = false): boolean {
  const [a, b] = [ownConditionsOf(first), ownConditionsOf(second)];
  const isChosen = (all: readonly Condition[]): boolean => all.some((one) => one.record === true);
  if (given && !isChosen(b)) return a.some(isOfOneObject);
  if (!isChosen(a) || !isChosen(b) || !(a.some(isOfOneObject) || b.some(isOfOneObject))) return false;
  return !a.some((one) => !isPlace(one) && b.some((other) => isOfBoth(one, other)));
}

/**
 * Which of `pairs` nothing holds together (`isCrossed`), as a call on an object reads them again: a use is read under its
 * conditions as a whole, so one that a field has with each of several objects says nothing of which of them it is of
 * (decision record 0263).
 */
export function crossedAtCall(pairs: readonly (readonly [Text, Text])[]): readonly boolean[] {
  const crossed = pairs.map((pair) => isCrossed(pair, true));
  const byField = new Map<string, number[]>();
  for (const [index, [, second]] of pairs.entries()) {
    const key = itemKey(second);
    byField.set(key, [...(byField.get(key) ?? []), index]);
  }
  for (const same of byField.values()) {
    const objects = same.map((index) => pairs[index]?.[0] ?? []);
    if (new Set(objects.map(textKey)).size < 2) continue;
    const keys = objects.map((one) => new Set(ownConditionsOf(one).map(conditionKey)));
    const ofAll = (one: Condition): boolean => keys.every((conditions) => conditions.has(conditionKey(one)));
    for (const [nth, index] of same.entries()) {
      const [first, second] = [objects[nth] ?? [], pairs[index]?.[1] ?? []];
      const own = ownConditionsOf(second);
      const ties = ownConditionsOf(first).filter((one) => !isPlace(one) && own.some((other) => isOfBoth(one, other)));
      if (ties.some(isOfOneObject) && ties.every(ofAll)) crossed[index] = true;
    }
  }
  return crossed;
}

/**
 * Whether the first text of a pair, the name of an object, is what a record of custom metadata holds, and the second, the
 * name of a field, is written in code: where a call says of several records only that it can mean each, nothing says which
 * of their objects the field is of (decision record 0263).
 */
export function isOfSomeRecord([first, second]: readonly [Text, Text]): boolean {
  const isOfRecord = (piece: Piece): boolean => piece.k === 'chars' && piece.held === true;
  return first.some(isOfRecord) && !second.some(isOfRecord);
}

/**
 * Whether one record of custom metadata, or one of the same few, gives both texts of a pair: the code reads them on one
 * variable that holds a record.
 */
export function isOfOneRecord([first, second]: readonly [Text, Text]): boolean {
  const isOfRecord = (one: Condition): boolean =>
    one.record === true && one.is && !isOfOneObject(one) && !isPlace(one) && !isOfCalls(one);
  const records = ownConditionsOf(first).filter(isOfRecord);
  return ownConditionsOf(second).some((one) => {
    const names = isOfRecord(one) ? one.values.map(lower) : [];
    return records.some(
      ({ param, values }) => param === one.param && values.some((name) => names.includes(lower(name))),
    );
  });
}

/**
 * Whether only the second of two texts, the name of an object and that of a field, is what another member gives the object
 * of a use (`Piece.byOther`).
 */
export const isOfAnotherUse = ([first, second]: readonly [Text, Text]): boolean => {
  const isOther = (piece: Piece): boolean => piece.k === 'chars' && piece.byOther === true;
  return second.some(isOther) && !first.some(isOther);
};

/** Whether a text is one that a variable of an object holds, by a condition on what the object holds. */
export const isHeldByObject = (text: Text): boolean => ownConditionsOf(text).some((one) => one.ofHeld === true);

/**
 * The conditions that the pieces of a text are made under by themselves (`ownOf`): those of the text, where it does not
 * stand for others.
 */
function ownConditionsOf(text: Text): readonly Condition[] {
  if (!text.some((piece) => piece.apart !== undefined)) return conditionsOf(text);
  return once(text.flatMap((piece) => ownOf(piece)));
}

/**
 * Whether two conditions, each of one of two texts, are one condition of the code that is of both. That calls give both
 * texts is one only where one call gives each. Where several give a text, each of them can give another of the other
 * one: the texts are those of two variables of an object that the calls read from what a class holds, or one of them
 * is kept once for every place that gives it (decision record 0261). That one variable holds one of several texts is of
 * both: they are parts of the text that it holds.
 */
function isOfBoth(one: Condition, other: Condition): boolean {
  if (one.param !== other.param || one.record !== other.record) return false;
  if (!isOfCalls(one) || !isOfCalls(other)) return true;
  return one.values.length < 2 && other.values.length < 2;
}

/** What the value of the condition begins with that a call gives something (`atCall`): no other begins so. */
const AT_CALL = '\t';

/** The condition, with the number `param`, that what a method gives is what the call at the place `call` gives. */
export const atCall = (param: number, call: string): Condition => ({
  param,
  record: true,
  is: true,
  values: [`${AT_CALL}${call}`],
  folded: false,
});

/** Whether a condition says which calls give something (`atCall`), and nothing else. */
const isOfCalls = ({ is, values }: Condition): boolean => is && values.every((value) => value.startsWith(AT_CALL));

/**
 * What chooses each text of a pair, as a key: the variables and the records that its conditions are on. Of an optional
 * part of a text (`Piece.only`), only its own conditions count.
 */
export function chosenBy(pair: readonly [Text, Text]): string {
  const keys = pair.map((text) => {
    const own = text.flatMap((piece) => piece.only ?? piece.under ?? []);
    return [...new Set(own.map(subjectOf))].sort().join(' ');
  });
  return keys.join(' | ');
}

/** The first number of who gives the variables of an object what they hold (`Condition.putBy`), one for each variable. */
const GIVEN_BY = -4e15;
/** What stands between the member that gives an object something and the place where the object is made (`givenBy`). */
const ON = '\n';

/**
 * The condition, with the number `param`, that an object is one that the code makes at the place `made`, or at one of
 * several. Its value tells it from any other condition, since no other begins so.
 */
export const madeAt = (param: number, ...made: readonly string[]): Condition => ({
  param,
  record: true,
  is: true,
  values: made.map((one) => `${ON}${one}`),
  folded: false,
});

/** The most places of which a condition of the code says that one of them makes the object (`madeTogether`). */
const MOST_PLACES = 32;

/**
 * Where the objects are made that hold one of some texts in a variable, as a condition (decision record 0264): what the
 * code does only where the variable holds one of them goes with what the same places give the other variables. None,
 * where one of the texts is not of a known place, or where the places are more than are told apart.
 */
export function madeTogether(texts: Texts): readonly Condition[] {
  const [first, ...others] = texts.map((text) => conditionsOf(text).filter((one) => one.is && isPlace(one)));
  return (first ?? []).flatMap((one) => {
    const all = [one, ...others.map((more) => more.find(({ param }) => param === one.param))];
    const values = new Set(all.flatMap((of) => of?.values ?? []));
    return all.includes(undefined) || values.size > MOST_PLACES ? [] : [{ ...one, values: [...values] }];
  });
}

/** What stands between the place of a `new` and that of the call for which it runs (`madeBy`). */
export const FOR = '\u001F';

/**
 * The place of an object that a method makes anew for each of its calls and gives back: that of the `new`, and the call
 * (decision record 0263). What the method gives it stands at the `new`, and is of the objects of all its calls.
 */
export const madeFor = (place: string, call: string): string => `${place}${FOR}${call}`;

/** What stands before the key of an object that a static map keeps (`keptUnder`), where a call has its place. */
const KEY = '\u001D';

/**
 * The place of an object that a static map keeps under the key `key` (decision record 0263): that of the `new`, and the
 * key. What the member that puts it there gives it stands at the `new`, and is of the objects of all keys, and so is what
 * code gives one of a key that is not known.
 */
export const keptUnder = (place: string, key: string): string =>
  key.includes(FOR) ? place : madeFor(place, `${KEY}${key}`);

/** The place of an object without the key it is kept under. */
const withoutKey = (made: string): string => made.slice(0, `${made}${FOR}${KEY}`.indexOf(`${FOR}${KEY}`));

/**
 * Whether an object that is kept under a key can be one of those that the calls of a method make, of which nothing says
 * which (`givenByCalls`).
 */
const isOfSomeKey = (place: string, made: string): boolean => place.endsWith(FOR) && made.startsWith(`${place}${KEY}`);

/** Whether two places can be of one object: one of them can be kept under any key. */
export const canBeOfOne = (one: string, other: string): boolean =>
  one === other || withoutKey(one) === other || withoutKey(other) === one;

/** Where an object is made that is one of several: without the key, where they are kept under different ones. */
export function madeAtOne(places: readonly string[]): string | undefined {
  const [first, ...others] = new Set(places);
  if (others.length === 0) return first;
  const [any, ...more] = new Set(places.map(withoutKey));
  return more.length === 0 ? any : undefined;
}

/** The place of the `new` that makes an object, also of one that it makes for a call (`madeFor`). */
export const newOf = (made: string): string => made.slice(0, `${made}${FOR}`.indexOf(FOR));

/** Whether an object at the place `made` is one that the `new` at `place` makes for a call (`madeFor`). */
const isFrom = (made: string, place: string): boolean => made.startsWith(`${place}${FOR}`);

/** The places of each `new` that makes an object for a call (`madeFor`) which a set of places holds, while it has a size. */
const MADE_FOR = notesOn<ReadonlySet<string>, { readonly size: number; readonly of: ReadonlySet<string> }>();

/** Whether a set of places holds one, or that of the `new` which makes an object for a call there (`madeFor`). */
const holdsNewOf = (places: ReadonlySet<string>, place: string): boolean => {
  for (let at = place.length; at > 0; at = place.lastIndexOf(FOR, at - 1))
    if (places.has(place.slice(0, at))) return true;
  return false;
};

/** Whether a set of places holds one, or that of an object which the `new` there makes for a call (`madeFor`). */
function holdsPlace(places: ReadonlySet<string>, place: string): boolean {
  if (holdsNewOf(places, place)) return true;
  let known = MADE_FOR.get(places);
  if (known?.size !== places.size) {
    const of = new Set<string>();
    for (const one of places)
      for (let at = one.lastIndexOf(FOR); at > 0; at = one.lastIndexOf(FOR, at - 1)) of.add(one.slice(0, at));
    known = { size: places.size, of };
    MADE_FOR.set(places, known);
  }
  return known.of.has(place);
}

/** A condition on where the code makes an object, or on who gives it something there, of the object at `made`. */
function ofPlace(one: Condition, place: string, made: string, by?: string): Condition {
  if (one.putBy === true) {
    if (by === undefined || !one.values.some((giver) => giver.endsWith(`${ON}${place}`))) return one;
    return {
      ...one,
      values: one.values.map((giver) => (giver.endsWith(`${ON}${place}`) ? `${by}${ON}${made}` : giver)),
    };
  }
  if (!isPlace(one) || !one.values.includes(`${ON}${place}`)) return one;
  return { ...one, values: one.values.map((value) => (value === `${ON}${place}` ? `${ON}${made}` : value)) };
}

/**
 * Texts that a method gives the variables of an object which it makes at `place` for the call that is read, as the
 * member `by` gives them the object of that call, `made` (`madeFor`).
 */
export const givenFor = (texts: Texts, place: string, made: string, by: string): Texts =>
  withConditions(texts, (conditions) => conditions.map((one) => ofPlace(one, place, made, by)));

/**
 * Texts that the calls of the member `by` give an object that it makes, where `isOwn` says the places: of the object of
 * one of its calls, and nothing says which (`madeFor`). The member itself reads what it gives of its parameters.
 */
export const givenByCalls = (texts: Texts, by: string, isOwn: (place: string) => boolean): Texts =>
  withConditions(texts, (conditions) =>
    conditions.map((one) => {
      if (one.putBy !== true) return one;
      const values = one.values.map((giver) => {
        const [member, place] = giver.split(ON);
        return member === by && place !== undefined && isOwn(place) ? `${giver}${FOR}` : giver;
      });
      return values.every((giver, index) => giver === one.values[index]) ? one : { ...one, values };
    }),
  );

/** The condition that nothing says where the code makes an object: it holds for any place (`madeAt`). */
export const madeAnywhere = (param: number): Condition => ({
  ...{ param, record: true, is: false, values: [], folded: false },
});

/** Whether a condition says that nothing tells where the code makes an object (`madeAnywhere`). */
export const isAnywhere = ({ is, values }: Condition): boolean => !is && values.length === 0;

/** Whether a condition says where the code makes an object (`madeAt`), or that nothing says it. */
export const isPlace = (condition: Condition): boolean =>
  condition.values[0]?.startsWith(ON) === true || isAnywhere(condition);

/**
 * The condition that the member `by` gives an object something that it is not of, or with `''` that nothing here says who
 * does (`Condition.putBy`): an object that the code makes at the place `made`, where that is known.
 */
export const givenBy = (by: string, variable = 0, made?: string): Condition => ({
  // Two variables of an object can be given what they hold by two members.
  param: GIVEN_BY - variable,
  record: true,
  is: true,
  values: [made === undefined ? by : `${by}${ON}${made}`],
  folded: false,
  putBy: true,
});

/**
 * What stands in place of a member where a method gives something that no code can call (decision record 0263): no object
 * that the code makes at a known place has it.
 */
export const BY_NO_CALL = 'nobody';

/**
 * The texts that a method gives the variable `variable` of the object it runs on, without the condition that the method
 * gives them (`givenBy`): at a call on another object the one that calls does, and says so (decision record 0263).
 */
export function withoutGiver(texts: Texts, variable: number): Texts {
  const isOwn = (one: Condition): boolean =>
    one.putBy === true &&
    one.param === GIVEN_BY - variable &&
    one.values.length > 0 &&
    !one.values.some((giver) => giver.includes(ON) || giver.startsWith(OF_CLASS));
  return texts.some((text) => holdsOne(text, isOwn)) ? texts.map((text) => textWithout(text, isOwn)) : texts;
}

/** What stands before the class whose code gives its own object something, in place of a member (`givenByClass`). */
const OF_CLASS = 'class ';

/**
 * The condition that the code of a class gives the object it runs on something which the class has from one it extends:
 * only an object of that class, or of one that extends it, holds it (decision record 0263). It says nothing else of who
 * gives it: each object of the class can hold it.
 */
export const givenByClass = (cls: string, variable: number): Condition => givenBy(`${OF_CLASS}${cls}`, variable);

/** The classes whose own code gives the variable `variable` of their objects an item (`givenByClass`). */
export const classesGiving = (item: Text, variable: number): readonly string[] =>
  conditionsOf(item).flatMap(({ putBy, param, values: [giver = ''] }) =>
    putBy === true && param === GIVEN_BY - variable && giver.startsWith(OF_CLASS) ? [giver.slice(OF_CLASS.length)] : [],
  );

/** Whether a condition on who gives something names a class whose own code does (`givenByClass`). */
const namesClass = ({ values }: Condition): boolean => values.some((giver) => giver.startsWith(OF_CLASS));

/**
 * The condition that calls give a variable of an object a text, more of them than are kept (`heldByEither`): it holds for
 * any giver, and says that the class gives the text to none of its objects itself.
 */
const byMany = (one: Condition): Condition => ({ ...one, is: false, values: [] });

/**
 * Whether only calls give the variable `variable` of an object a text, more of them than are kept (`byMany`), and no code
 * of the class for each object.
 */
export const isOfManyCalls = (item: Text, variable: number): boolean =>
  conditionsOf(item).some((one) => one.putBy === true && one.param === GIVEN_BY - variable && isAnywhere(one));

/** Where the code makes the object that a condition says who gives something (`givenBy`), where that is known. */
const placeGiven = ({ putBy, values: [giver = '', ...more] }: Condition): string | undefined =>
  putBy === true && more.length === 0 ? giver.split(ON)[1] : undefined;

/**
 * Whether whoever gives the list or the text of the variable `variable` of an object an item gives it to an object that
 * the code makes at one of some places (`givenBy`): then no other object holds it (decision record 0263).
 */
export function isGivenOnlyAt(item: Text, variable: number, places: ReadonlySet<string>): boolean {
  const givers = ownGivers(item, variable);
  return givers.length > 0 && givers.every(({ place }) => place !== undefined && holdsNewOf(places, place));
}

/** Whether someone gives the list or the text of the variable `variable` an item of an object made at one of some places. */
export const isGivenAt = (item: Text, variable: number, places: ReadonlySet<string>): boolean =>
  ownGivers(item, variable).some(({ place }) => place !== undefined && holdsPlace(places, place));

/** Whether an item is what a call gives the variable `variable` of an object of which nothing is known (`givenBy`). */
export const isOfUnknownCall = (item: Text, variable: number): boolean =>
  conditionsOf(item).some(
    ({ putBy, param, values: [giver] }) =>
      putBy === true && param === GIVEN_BY - variable && (giver === '' || giver === BY_NO_CALL),
  );

/** Whether an item stands for anything that a list can hold, and for no part of a text at a place of the code. */
export const isAnything = (item: Text): boolean =>
  item.some((piece) => piece.k === 'hole' && piece.ofCalls !== true && piece.item !== true && piece.at === undefined);

/** Whether a part of a text is not known, other than what the calls of the member read (`heldByCalls`). */
export const holdsPart = (text: Text): boolean => text.some((piece) => piece.k === 'hole' && piece.ofCalls !== true);

/** Whether whoever gives an object an item gives it to one that the code makes at none of some places (`givenBy`). */
export const isMadeElsewhere = (item: Text, places: ReadonlySet<string>): boolean =>
  conditionsOf(item).some(
    ({ putBy, values }) =>
      putBy === true &&
      values.length > 0 &&
      values.every((giver) => {
        const place = giver.split(ON)[1];
        return place !== undefined && !holdsPlace(places, place);
      }),
  );

/** Where the code makes the object that is given an item, or `''` where nothing says it. */
export function placeOfItem(item: Text): string {
  for (const condition of conditionsOf(item)) {
    const place = placeGiven(condition);
    if (place !== undefined) return place;
  }
  return '';
}

/**
 * An item as a list of a variable of a class keeps it: without its conditions, but with who gives it and what ties it to
 * the call that made the object (`waysOfObjects`).
 */
export const freedOfAll = (item: Text): Text => {
  const free = freed(item);
  const by = conditionsOf(item).filter((condition) => condition.putBy === true || isOfOneObject(condition));
  return by.length === 0 ? free : (under([free], by)[0] ?? free);
};

/** The most ways of the list of a variable of a class, one for each object that a call makes for a record. */
const MOST_OBJECTS = 1024;
/** The most items of all these ways: what every object has stands in each of them. */
const MOST_ITEMS_OF_OBJECTS = 8 * 1024;

/** Whether a condition ties what one object holds together, and says not only who gives it (`Condition.putBy`). */
const isTied = (condition: Condition): boolean => isOfOneObject(condition) && condition.putBy !== true;

/** Whether a condition holds where what it is on is `value`, or where that is none of the values that are known. */
const holdsOf = ({ is, values, folded }: Condition, value: string | undefined): boolean =>
  is === (value !== undefined && values.some((one) => (folded ? lower(one) === lower(value) : one === value)));

/**
 * The ways of the list of a variable of a class, one for each call of a constructor that gives an object its items, and
 * each record that the call is made for (decision record 0259): the items that the call gives with those that every
 * object has, under what ties the call together (`OF_ONE_OBJECT`). So a name of the list goes together only with what
 * the same object holds in another variable.
 */
export function waysOfObjects(items: Texts): Texts {
  const ties = new Map(items.map((item) => [item, conditionsOf(item).filter(isTied)]));
  const all = [...ties.values()].flat();
  // The place where an object is made says the least: one can make an object for each record.
  const places = new Set(all.filter(isPlace).map(({ param }) => param));
  const subjects = [...new Set(all.map(({ param }) => param))].sort(
    (a, b) => Number(places.has(a)) - Number(places.has(b)) || b - a,
  );
  if (subjects.length === 0) return [listOf(items)];
  let ways: { readonly tie: readonly Condition[]; readonly items: Texts }[] = [{ tie: [], items }];
  for (const param of subjects) {
    const split = ways.flatMap((way) => {
      const of = new Map(way.items.map((item) => [item, (ties.get(item) ?? []).filter((one) => one.param === param)]));
      const own = [...of.values()].flat();
      if (own.length === 0) return [way];
      const folded = own.some((one) => one.folded);
      const values = [...new Set(own.flatMap((one) => (folded ? one.values.map(lower) : one.values)))];
      const cells = new Map<string, { readonly values: string[]; readonly items: Texts }>();
      const has = (value: string | undefined): Texts =>
        way.items.filter((item) => of.get(item)?.every((one) => holdsOf({ ...one, folded }, value)) === true);
      const rest = has(undefined);
      const numbers = new Map(way.items.map((item, index) => [item, index]));
      const keyOf = (some: Texts): string => some.map((item) => numbers.get(item)).join(' ');
      for (const value of values) {
        const some = has(value);
        const cell = cells.get(keyOf(some)) ?? { values: [], items: some };
        cell.values.push(value);
        cells.set(keyOf(some), cell);
      }
      const others = cells.get(keyOf(rest));
      cells.delete(keyOf(rest));
      const tie = (is: boolean, some: readonly string[]): readonly Condition[] => [
        ...way.tie,
        { param, record: true, is, values: some, folded },
      ];
      const without = values.filter((value) => others?.values.includes(value) !== true);
      return [
        ...[...cells.values()].map((cell) => ({ tie: tie(true, cell.values), items: cell.items })),
        ...(rest.length === 0
          ? []
          : [{ tie: without.length === 0 && !own.some(isAnywhere) ? way.tie : tie(false, without), items: rest }]),
      ];
    });
    const count = split.reduce((sum, way) => sum + way.items.length, 0);
    if (split.length <= MOST_OBJECTS && count <= MOST_ITEMS_OF_OBJECTS) ways = split;
  }
  return ways.flatMap(({ tie, items: own }) => {
    const free = new Map(own.map((item) => textWithout(item, isTied)).map((item) => [itemKey(item), item]));
    return under([listOf([...free.values()])], tie);
  });
}

/** A text as a variable of a class keeps it: as a list keeps an item, but with what one object ties together. */
export const freedOfPlace = (text: Text): Text =>
  textWithout(loosened([text], true)[0] ?? [], (condition) => !isOfOneObject(condition));

/** The conditions that nothing says where an object is made, one for each number (`madeAnywhere`). */
const ANYWHERE = new Map<number, Condition>();

function anywhere(param: number): Condition {
  const known = ANYWHERE.get(param) ?? madeAnywhere(param);
  ANYWHERE.set(param, known);
  return known;
}

/**
 * A text that a variable of a class keeps (`freedOfPlace`), as an object holds it that the code makes at any place
 * (decision record 0261): without who gives it and which call does, and with no place where the object is made. What
 * one run ties together of what it gives an object stays. A class whose objects are made at many places, each given
 * the same texts, keeps a text once so, and not once for each place.
 */
export function heldAnywhere(text: Text): Text {
  const isOfOne = (one: Condition): boolean =>
    one.putBy === true || (isPlace(one) && !isAnywhere(one)) || (one.values.length > 0 && isOfCalls(one));
  if (!holdsOne(text, isOfOne)) return text;
  const any = textWithout(text, (one) => one.putBy === true || (one.values.length > 0 && isOfCalls(one)));
  const lists = new Map<readonly Condition[], readonly Condition[]>();
  const told = (conditions: readonly Condition[]): readonly Condition[] => {
    const known =
      lists.get(conditions) ?? conditions.map((one) => (!isPlace(one) || isAnywhere(one) ? one : anywhere(one.param)));
    lists.set(conditions, known);
    return known;
  };
  return any.map((piece) =>
    piece.under?.some(isOfOne) !== true && piece.only?.some(isOfOne) !== true
      ? piece
      : {
          ...piece,
          ...(piece.under === undefined ? {} : { under: told(piece.under) }),
          ...(piece.only === undefined ? {} : { only: told(piece.only) }),
          ...(piece.apart === undefined ? {} : { apart: told(piece.apart) }),
        },
  );
}

/** What a condition says of the one object that holds an item, as a key: who gives it, where it is made or which call does. */
function ofOneObject(one: Condition): string | undefined {
  if (one.putBy === true) return `by ${String(one.param)}`;
  if (isPlace(one)) return `at ${String(one.param)}`;
  return one.values.length > 0 && isOfCalls(one) ? `call ${String(one.param)}` : undefined;
}

/** The most places of one class whose objects are told apart by who gives them one and the same text (`heldByEither`). */
const MOST_GIVERS = 4096;

/**
 * A text that a variable of a class keeps, `kept`, as the objects hold it that hold it or `more`: two that differ only
 * in the object that holds them (`heldAnywhere`) are one text, which each of the members gives, at each of the places
 * and by each of the calls that either names (decision record 0261). Where they are more than `MOST_GIVERS`, or one of
 * the two does not say it, the text does not say it, but that they are calls (`byMany`). `kept` itself where it says so
 * already.
 */
export function heldByEither(kept: Text, more: Text): Text {
  const others = new Map<string, Set<string> | undefined>();
  const ofClass = new Set<string>();
  for (const one of conditionsOf(more)) {
    const kind = ofOneObject(one);
    if (kind === undefined) continue;
    if (namesClass(one)) ofClass.add(kind);
    const known = others.get(kind);
    if (isAnywhere(one) || (others.has(kind) && known === undefined)) others.set(kind, undefined);
    else others.set(kind, new Set([...(known ?? []), ...one.values]));
  }
  const made = new Map<Condition, Condition | undefined>();
  const either = (one: Condition): Condition | undefined => {
    const kind = ofOneObject(one);
    if (kind === undefined || (isAnywhere(one) && one.putBy !== true)) return one;
    if (made.has(one)) return made.get(one);
    const added = [...(others.get(kind) ?? [])].filter((value) => !one.values.includes(value));
    const isSaid = others.get(kind) !== undefined && one.values.length + added.length <= MOST_GIVERS;
    let both: Condition | undefined = one;
    if (one.putBy === true && (!isSaid || isAnywhere(one))) {
      const areCalls = others.has(kind) && !ofClass.has(kind) && !namesClass(one);
      if (!areCalls) both = undefined;
      else if (!isAnywhere(one)) both = byMany(one);
    } else if (!isSaid) both = isPlace(one) ? anywhere(one.param) : undefined;
    else if (added.length > 0) both = { ...one, values: [...one.values, ...added] };
    made.set(one, both);
    return both;
  };
  const lists = new Map<readonly Condition[], readonly Condition[]>();
  const told = (conditions: readonly Condition[]): readonly Condition[] => {
    const known = lists.get(conditions) ?? conditions.flatMap((one) => either(one) ?? []);
    lists.set(conditions, known);
    return known;
  };
  const both = kept.map((piece): Piece => {
    if (piece.under === undefined && piece.only === undefined) return piece;
    const { under: conditions, only, apart, ...rest } = piece;
    const [left, own] = [conditions === undefined ? [] : told(conditions), only === undefined ? [] : told(only)];
    const others = apart === undefined ? [] : told(apart);
    const copy = {
      ...rest,
      ...(left.length === 0 ? {} : { under: left }),
      ...(only === undefined ? {} : { only: own }),
      ...(others.length === 0 ? {} : { apart: others }),
    };
    return writtenAs(piece, copy);
  });
  return [...made].some(([one, now]) => one !== now) ? both : kept;
}

/** A piece without the conditions it is made under. */
function unconditioned(piece: Piece): Piece {
  const { under: conditions, apart, ...rest } = piece;
  if (conditions === undefined && apart === undefined && !isRound(piece)) return piece;
  if (rest.k === 'hole') {
    const { loop, ...hole } = rest;
    return loop === undefined ? rest : hole;
  }
  const { round, ...chars } = rest;
  return round === undefined ? rest : chars;
}

/** What a loop holds in one round, which is told from nothing else that is the same (`Piece.round`, `Piece.loop`). */
const isRound = (piece: Piece): boolean => (piece.k === 'chars' ? piece.round === true : piece.loop !== undefined);

/** The texts without the conditions of their pieces that were asked for: a value that is cut again asks for them again. */
const BARE = notesOn<Text, Text>();

/** A text without the conditions of its pieces. */
export function bare(text: Text): Text {
  if (text.every((piece) => piece.under === undefined && !isRound(piece))) return text;
  const known = BARE.get(text);
  if (known !== undefined) return known;
  const without = text.map(unconditioned);
  BARE.set(text, without);
  return without;
}

/** The keys of conditions that were written out: one can name every record of a type, and stand in each text of it. */
const CONDITION_KEYS = notesOn<Condition, string>();

/** What tells conditions apart, whatever the order of their properties. */
export function conditionKey(condition: Condition): string {
  const written = CONDITION_KEYS.get(condition);
  if (written !== undefined) return written;
  const { param, record, is, values, folded, asked, ofItem, ofText } = condition;
  const kind = ofText === true ? 'text' : ofItem === true ? 'item' : '';
  const key = JSON.stringify([param, record === true, is, values, folded, asked === true, kind]);
  CONDITION_KEYS.set(condition, key);
  return key;
}

/** Whether two conditions are the same, whatever the order of their properties (`conditionKey`). */
const isSameCondition = (one: Condition, other: Condition): boolean =>
  one === other ||
  (one.param === other.param &&
    one.is === other.is &&
    one.folded === other.folded &&
    (one.record === true) === (other.record === true) &&
    (one.asked === true) === (other.asked === true) &&
    (one.ofText === true) === (other.ofText === true) &&
    (one.ofText === true || (one.ofItem === true) === (other.ofItem === true)) &&
    (one.values === other.values ||
      (one.values.length === other.values.length &&
        one.values.every((value, index) => value === other.values[index]))));

/** The most conditions that are held against each other one by one: more of them are told apart by their keys. */
const FEW_CONDITIONS = 32;

/** What says whether a condition is one of some: most conditions differ in the parameter or variable they are on. */
function isAmong(conditions: readonly Condition[]): (condition: Condition) => boolean {
  if (conditions.length <= FEW_CONDITIONS)
    return (condition) => conditions.some((one) => isSameCondition(one, condition));
  const keys = new Set(conditions.map(conditionKey));
  return (condition) => keys.has(conditionKey(condition));
}

/** Whether two conditions are on one parameter or variable (`subjectOf`). */
const isOnSame = (one: Condition, other: Condition): boolean =>
  one.param === other.param && (one.record === true) === (other.record === true);

/** What a condition is on: a parameter, or a variable that holds a record. */
const subjectOf = (condition: Condition): string =>
  `${condition.record === true ? 'record' : 'param'} ${String(condition.param)}`;

/** What conditions on one parameter or variable leave of it: one of some values, or, where `is` is false, any other. */
type Left = Pick<Condition, 'is' | 'values' | 'folded'>;

/** What conditions on one parameter or variable leave of it together, or `undefined` where they are not of one kind. */
function leftOf([first, ...more]: readonly Condition[]): Left | undefined {
  if (first === undefined || first.asked === true || first.ofItem === true) return undefined;
  const { folded } = first;
  if ([first, ...more].some((one) => one.ofText === true)) return undefined;
  if (more.some((one) => one.asked === true || one.folded !== folded)) return undefined;
  const valuesIn = (one: Condition): readonly string[] => (folded ? one.values.map(lower) : one.values);
  let left: Left = { is: first.is, values: valuesIn(first), folded };
  for (const one of more) {
    const own = new Set(valuesIn(one));
    const { is, values } = left;
    if (is) left = { is, values: values.filter((value) => own.has(value) === one.is), folded };
    else if (one.is) left = { is: true, values: [...own].filter((value) => !values.includes(value)), folded };
    else left = { is, values: [...new Set([...values, ...own])], folded };
  }
  return left;
}

/** The most values of one condition that two ways of a text are joined to: where they are more, neither is kept. */
const MOST_EITHER = 256;

/** What is left where either of two is: one of the values of both, or any but those that neither leaves. */
function eitherLeft(a: Left, b: Left): Left {
  const { folded } = a;
  if (a.is && b.is) return { is: true, values: [...new Set([...a.values, ...b.values])], folded };
  if (a.is) return eitherLeft(b, a);
  const own = new Set(b.values);
  return { is: false, values: a.values.filter((value) => own.has(value) !== b.is), folded };
}

/**
 * What a query asks of a parameter in either of several ways (`Condition.asked`): that it is one of the values of any of
 * them (decision record 0264). `undefined` where one of the ways asks anything else.
 */
function askedInEither(ways: readonly (readonly Condition[])[]): Condition | undefined {
  const all = ways.flat();
  const [first] = all;
  if (first === undefined || ways.some((way) => way.length !== 1)) return undefined;
  const isAlike = ({ asked, is, folded, ofItem }: Condition): boolean =>
    asked === true && is && folded === first.folded && ofItem === first.ofItem;
  const values = [...new Set(all.flatMap((one) => one.values))];
  return all.every(isAlike) && values.length <= MOST_EITHER ? { ...first, values } : undefined;
}

/**
 * The conditions under which a text is made that is made under those of `a` or under those of `b`: those that both have,
 * and of a parameter or a variable on which each has others, that it is one of the values of either (decision record
 * 0239).
 */
function eitherConditions(a: readonly Condition[], b: readonly Condition[]): readonly Condition[] {
  const both = a.filter(isAmong(b));
  if (both.length === a.length) return a;
  const isKept = isAmong(both);
  const made = [...both];
  const others = bySubject(b, isKept);
  for (const [subject, own] of bySubject(a, isKept)) {
    const other = others.get(subject);
    const asked = other === undefined ? undefined : askedInEither([own, other]);
    if (asked !== undefined) made.push(asked);
    const [one, two] = [leftOf(own), other === undefined ? undefined : leftOf(other)];
    const [first] = own;
    if (first === undefined || one === undefined || one.folded !== two?.folded) continue;
    const { param, record } = first;
    const left = eitherLeft(one, two);
    if (left.values.length > MOST_EITHER) continue;
    if (left.is || left.values.length > 0) made.push({ param, ...(record === true ? { record } : {}), ...left });
  }
  return made;
}

/** The conditions but those that are kept, by the parameter or the variable each is on. */
function bySubject(
  conditions: readonly Condition[],
  isKept: (condition: Condition) => boolean,
): ReadonlyMap<string, Condition[]> {
  const subjects = new Map<string, Condition[]>();
  for (const condition of conditions) {
    if (isKept(condition)) continue;
    const subject = subjectOf(condition);
    const own = subjects.get(subject);
    if (own === undefined) subjects.set(subject, [condition]);
    else own.push(condition);
  }
  return subjects;
}

/**
 * What makes of two texts that are the same apart from the conditions they are made under one that is made where either
 * is: each piece keeps what is so in both (`eitherConditions`). The texts of a value mostly share their pieces, and the
 * pieces of a text one list of conditions, so what is left of two lists and of a piece is worked out once.
 */
class EitherWay {
  private readonly left = new Map<readonly Condition[], Map<readonly Condition[], readonly Condition[]>>();
  private readonly made = new Map<Piece, Map<readonly Condition[], Piece>>();

  of(a: Text, b: Text): Text {
    return a.map((piece, index) => (piece.under === undefined ? piece : this.pieceOf(piece, piece.under, b[index])));
  }

  private pieceOf(piece: Piece, own: readonly Condition[], other: Piece | undefined): Piece {
    const under = this.listOf(own, other?.under ?? NONE_OF_THEM);
    if (under === own) return piece;
    const known = this.made.get(piece)?.get(under);
    if (known !== undefined) return known;
    const rest = unconditioned(piece);
    const copy = under.length === 0 ? rest : writtenAs(piece, { ...rest, under });
    this.made.set(piece, (this.made.get(piece) ?? new Map<readonly Condition[], Piece>()).set(under, copy));
    return copy;
  }

  private listOf(one: readonly Condition[], other: readonly Condition[]): readonly Condition[] {
    if (one === other) return one;
    const known = this.left.get(one)?.get(other) ?? eitherConditions(one, other);
    this.left.set(one, (this.left.get(one) ?? new Map<readonly Condition[], readonly Condition[]>()).set(other, known));
    return known;
  }
}

/** The conditions, each once. */
function once(conditions: readonly Condition[]): Condition[] {
  if (conditions.length <= FEW_CONDITIONS) {
    const kept: Condition[] = [];
    for (const condition of conditions) {
      // Of two that are the same, the last stands at the place of the first.
      const at = kept.findIndex((one) => isSameCondition(one, condition));
      if (at < 0) kept.push(condition);
      else kept[at] = condition;
    }
    return kept;
  }
  const seen = new Map<string, Condition>();
  for (const condition of conditions) seen.set(conditionKey(condition), condition);
  return [...seen.values()];
}

/** The conditions of the pieces of a text, each once. */
export function conditionsOf(text: Text): readonly Condition[] {
  const known = CONDITIONS.get(text);
  if (known !== undefined) return known;
  // The pieces of a text mostly share one list.
  let only: readonly Condition[] | undefined;
  let lists: Set<readonly Condition[]> | undefined;
  for (const { under: list } of text) {
    if (list === undefined || list === only) continue;
    if (only === undefined) only = list;
    else lists = (lists ?? new Set([only])).add(list);
  }
  const conditions = lists === undefined ? eachOnce(only ?? NONE_OF_THEM) : once([...lists].flat());
  CONDITIONS.set(text, conditions);
  return conditions;
}

/** The conditions of a list, each once. */
function eachOnce(list: readonly Condition[]): readonly Condition[] {
  const conditions = EACH_ONCE.get(list) ?? once(list);
  EACH_ONCE.set(list, conditions);
  return conditions;
}

/**
 * The texts, each made under `conditions` as well (decision record 0170). An empty text has no piece to keep them, and
 * can be made under any.
 */
export function under(texts: Texts, conditions: readonly Condition[]): Texts {
  if (conditions.length === 0) return texts;
  const both = new Map<readonly Condition[] | undefined, readonly Condition[]>();
  const withBoth = (own: readonly Condition[] | undefined): readonly Condition[] => {
    const known = both.get(own) ?? once([...(own ?? []), ...conditions]);
    both.set(own, known);
    return known;
  };
  // A piece is made under what is added here, whatever it was not made under before (`Piece.apart`).
  const isAdded = isAmong(conditions);
  const others = new Map<readonly Condition[], readonly Condition[]>();
  const stillApart = (apart: readonly Condition[]): readonly Condition[] => {
    const known = others.get(apart) ?? apart.filter((one) => !isAdded(one));
    others.set(apart, known);
    return known.length === apart.length ? apart : known;
  };
  // The texts of a value mostly share their pieces, and share them still.
  const made = new Map<Piece, Piece>();
  const ofBoth = (piece: Piece): Piece => {
    const known = made.get(piece);
    if (known !== undefined) return known;
    const copy = writtenAs(piece, {
      ...piece,
      under: withBoth(piece.under),
      ...(piece.apart === undefined ? {} : { apart: stillApart(piece.apart) }),
    });
    made.set(piece, copy);
    return copy;
  };
  return texts.map((text) => settled(text.map(ofBoth)));
}

/**
 * A text without the parts that the conditions it is made under rule out (`Part`): a part that is made under another
 * condition than the rest of the text is off where the two cannot hold at once. A part of an item of a list goes by the
 * conditions of its item: those of two items need not hold at once, as where two members each give the list one (decision
 * record 0261).
 */
function settled(text: Text, of?: readonly (readonly Condition[])[]): Text {
  if (!text.some((piece) => piece.only !== undefined)) return text;
  if (of !== undefined || !text.some(isItem)) return settledAs(text, of ?? [conditionsOf(text)]);
  const whole: Piece[] = [];
  let item: Piece[] = [];
  const ends = (): void => {
    whole.push(...(item.some((piece) => piece.only !== undefined) ? settledAs(item, [conditionsOf(item)]) : item));
    item = [];
  };
  for (const piece of text) {
    if (!isItem(piece)) item.push(piece);
    else {
      ends();
      whole.push(piece);
    }
  }
  ends();
  return whole;
}

function settledAs(text: Text, conditions: readonly (readonly Condition[])[]): Text {
  if (conditions.every((some) => some.length === 0)) return text;
  const left = withoutParts(text, (only) => !canHoldWith(conditions, only));
  return withColumns(left, new Set(conditions.flat().map(conditionKey)));
}

/**
 * A text without the parts that `isOut` says the code leaves out. Most stay in it as what is off (`turnedOff`), so that it
 * can still be read. A column of a list (`waysInOne`) goes with the comma beside it: what is left reads as before, and is
 * no longer than what the code makes.
 */
function withoutParts(text: Text, isOut: (only: readonly Condition[]) => boolean): Text {
  const known = new Map<readonly Condition[], boolean>();
  const isLeft = (only: readonly Condition[]): boolean => {
    const out = known.get(only) ?? isOut(only);
    known.set(only, out);
    return out;
  };
  const isOff = ({ only }: Piece): boolean => only !== undefined && isLeft(only);
  if (!text.some(isOff)) return text;
  const none = columnsIn(text, isOff);
  return text.flatMap((piece, index) => (none.has(index) ? [] : [isOff(piece) ? turnedOff(piece) : piece]));
}

/** A text in which a column that the code makes under conditions that all hold for the text is no part that it can lack. */
function withColumns(text: Text, holding: ReadonlySet<string>): Text {
  const isSure = new Map<readonly Condition[], boolean>();
  const sureOf = (only: readonly Condition[], index: number): boolean => {
    const known = isSure.get(only) ?? (isColumnAt(text, index) && only.every((one) => holding.has(conditionKey(one))));
    isSure.set(only, known);
    return known;
  };
  return text.map((piece, index) =>
    piece.only !== undefined && piece.only.length > 0 && sureOf(piece.only, index) ? inWhole(piece) : piece,
  );
}

/** Where the part ends that starts at a place of a text. */
function endOfPart(text: Text, index: number): number {
  let end = index + 1;
  while (end < text.length && text[end]?.only === text[index]?.only) end += 1;
  return end;
}

/** Whether the part that starts at a place of a text is a column of a list, with or without the comma before it. */
function isColumnAt(text: Text, index: number): boolean {
  const part = text.slice(index, endOfPart(text, index));
  return isLaterColumn(part) || isColumnPart(part);
}

/**
 * Where the pieces stand in a text that go with the columns which `isOff` leaves out (`waysInOne`): each column with the
 * comma before it, and the first ones with the comma of the one that is the first then. Of a list that is left with no
 * column, the first one stays, as what is off.
 */
function columnsIn(text: Text, isOff: (piece: Piece) => boolean): ReadonlySet<number> {
  const gone = new Set<number>();
  // The first column of a list that is left out, until another one of the list stays.
  let first: readonly number[] = [];
  let end = 0;
  while (end < text.length) {
    const index = end;
    const piece = text[index];
    end = piece?.only === undefined ? index + 1 : endOfPart(text, index);
    const part = piece?.only === undefined ? [] : text.slice(index, end);
    const places = part.map((_, at) => index + at);
    const isOut = piece !== undefined && isOff(piece);
    if (isLaterColumn(part)) {
      for (const at of isOut ? places : first.length > 0 ? [index] : []) gone.add(at);
      if (!isOut) first = [];
      continue;
    }
    for (const at of first) gone.delete(at);
    first = isOut && isColumnPart(part) ? places : [];
    for (const at of first) gone.add(at);
  }
  for (const at of first) gone.delete(at);
  return gone;
}

/** Whether a part of a text is a column of a list and the comma before it, and nothing else. */
function isLaterColumn([comma, ...column]: Text): boolean {
  return comma?.k === 'chars' && comma.text.trim() === ',' && isColumnPart(column);
}

/** Whether a part of a text is a column of a list, and nothing else. */
const isColumnPart = (part: Text): boolean => part.length > 0 && isColumn(part.map(inWhole));

/** A part that the code left out. */
function turnedOff(piece: Piece): Piece {
  const { only, ...rest } = piece;
  return only === undefined && piece.off === true ? piece : writtenAs(piece, { ...rest, off: true });
}

/**
 * A text without the parts that can be left out of it (`Part.only`) and hold a piece that `isEmpty` says the code finds
 * nothing for, as the round of a loop through a list that holds nothing (decision record 0263). `undefined` where such a
 * piece stands in no part: then the code does not make the text.
 */
function withoutEmpty(text: Text, isEmpty: (piece: Piece, index: number) => boolean): Text | undefined {
  const off = new Set<readonly Condition[] | undefined>(text.filter(isEmpty).map(({ only }) => only));
  if (off.size === 0 || off.has(undefined)) return undefined;
  return text.map((piece): Piece => {
    if (piece.only === undefined || !off.has(piece.only)) return piece;
    return turnedOff(piece.k === 'hole' ? { k: 'hole', at: undefined, of: 'text', ...partOf(piece) } : piece);
  });
}

const lower = (text: string): string => text.toLowerCase();

/** The conditions of the texts that were asked about: a text is read again in each pair it is part of. */
const CONDITIONS = notesOn<Text, readonly Condition[]>();
/** The conditions of lists of them, each once. */
const EACH_ONCE = notesOn<readonly Condition[], readonly Condition[]>();
const NONE_OF_THEM: readonly Condition[] = [];

interface Among {
  readonly folded: ReadonlySet<string>;
  readonly exact: ReadonlySet<string>;
}

/** The values of the conditions that were asked about, by the list that holds them. */
const AMONG = notesOn<readonly string[], Among>();

/**
 * The values of a condition, as they are and in lower case. A condition on a variable that holds a record names the
 * records that hold a text, which can be most of the records of a type, and is asked about once for each text of the
 * others (decision record 0220): the list is read once.
 */
function valuesOf(values: readonly string[]): Among {
  const known = AMONG.get(values);
  if (known !== undefined) return known;
  const among = { folded: new Set(values.map(lower)), exact: new Set(values) };
  AMONG.set(values, among);
  return among;
}

/**
 * Whether conditions can hold at once, whatever the parameters are. Where it is not sure, it says they can: of
 * conditions on one parameter, they cannot where the parameter would have to be a value that a condition rules out or
 * that another does not give, in any case of the letters. Two values that differ only in case rule each other out
 * only where every comparison they meet counts the case.
 */
export const canHold = (conditions: readonly Condition[]): boolean => canHoldAlone(sortedOut(conditions));

/** Conditions by what each is on, a parameter or a variable that holds a record. */
interface Sorted {
  readonly of: ReadonlyMap<number, readonly Condition[]>;
  /** Whether the conditions can hold at once, once it was asked. */
  can?: boolean;
}

/** The conditions of the texts that were put together, by what each is on: a text is put together with many others. */
const SORTED = notesOn<readonly Condition[], Sorted>();

function sortedOut(conditions: readonly Condition[]): Sorted {
  const known = SORTED.get(conditions);
  if (known !== undefined) return known;
  const of = new Map<number, Condition[]>();
  for (const condition of conditions) {
    if (condition.ofItem === true) continue;
    const subject = condition.param * 2 + (condition.record === true ? 1 : 0);
    const others = of.get(subject);
    if (others === undefined) of.set(subject, [condition]);
    else others.push(condition);
  }
  const sorted: Sorted = { of };
  SORTED.set(conditions, sorted);
  return sorted;
}

const canHoldAlone = (sorted: Sorted): boolean => (sorted.can ??= [...sorted.of.values()].every(canHoldOfOne));

/**
 * Whether conditions can hold together with each of `lists` (`canHold`). Those of each list are read once, and what is
 * asked for each pair of texts is only what they say of the same parameter or variable.
 */
function canHoldWith(lists: readonly (readonly Condition[])[], more: readonly Condition[]): boolean {
  const all = lists.map(sortedOut);
  const own = sortedOut(more);
  if (![...all, own].every(canHoldAlone)) return false;
  for (const [subject, conditions] of own.of) {
    const others = all.flatMap(({ of }) => of.get(subject) ?? []);
    if (others.length > 0 && !canHoldOfOne([...others, ...conditions])) return false;
  }
  return true;
}

/** Whether conditions on one parameter or variable can hold at once (`canHold`). */
function canHoldOfOne(each: readonly Condition[]): boolean {
  const [one] = each;
  // One condition alone holds for each of its values.
  if (one !== undefined && one.values.length > 0 && each.every((condition) => condition === one)) return true;
  const ofText = each.filter((condition) => condition.ofText === true);
  const all = ofText.length === 0 ? each : each.filter((condition) => condition.ofText !== true);
  if (ofText.some((some) => !some.is && ofText.some((other) => other.is && sameValues(some, other)))) return false;
  const ins = all.filter((condition) => condition.is);
  const [first] = ins;
  if (first === undefined) return true;
  const exact = ins.every((condition) => !condition.folded);
  // A value a query compares can be another as it takes two texts for one (decision record 0230).
  const asked = ins.some((condition) => condition.asked === true);
  const can = first.values.some((value) => {
    const folded = lower(value);
    // In which case the text is written is not known where the comparison does not count it.
    if (exact && !ofText.every((condition) => holdsFor(condition, value))) return false;
    return all.every((condition) => {
      const among = valuesOf(condition.values);
      if (condition.is) return among.folded.has(folded) || (asked && canEqual(value, condition.values));
      const same = condition.folded ? among.folded.has(folded) : exact && among.exact.has(value);
      return !same;
    });
  });
  return can || (isPlace(first) && canBeMadeThere(all));
}

/**
 * Whether conditions on where the code makes an object can hold at once: one that a method makes for a call, or keeps
 * under a key, is also one of those that its `new` makes (`madeFor`).
 */
function canBeMadeThere(conditions: readonly Condition[]): boolean {
  const isOf = (made: string, place: string): boolean =>
    made.startsWith(place) && (made.length === place.length || made[place.length] === FOR);
  return conditions.some(
    ({ is, values }) =>
      is &&
      values.some(
        (made) =>
          made.includes(FOR) && conditions.every((one) => one.is === one.values.some((place) => isOf(made, place))),
      ),
  );
}

/**
 * The texts that can be made where the code runs under `conditions` (decision record 0255): a text of a record goes with
 * no statement that the code runs for other records, and one that a value of a parameter makes with none that another
 * value rules out.
 */
export function madeWhere(texts: Texts, conditions: readonly Condition[]): Texts {
  if (conditions.length === 0 || !texts.some((text) => text.some((piece) => piece.under !== undefined))) return texts;
  const made = texts.filter((text) => canHold([...conditions, ...conditionsOf(text)]));
  if (made.length === texts.length) return texts;
  // Texts that were told apart stay so where some of them are left out.
  return alike(made);
}

/**
 * The texts that the code makes under conditions, where they hold the key of an entry of a map that a call gives: with
 * those of the conditions that say which record is under the key (`isOfValue`), as the call knows it.
 */
export function ofKeysUnder(texts: Texts, conditions: readonly Condition[]): Texts {
  const ofRecord = conditions.filter(({ param, record }) => record === true && !Number.isInteger(param));
  if (ofRecord.length === 0) return texts;
  return texts.flatMap((text) => {
    const numbers = new Set(
      text.flatMap((piece) =>
        piece.k === 'hole' && piece.loop !== undefined && isKeyOf(piece) ? [isOfValue(piece.loop, []).param] : [],
      ),
    );
    return under(
      [text],
      ofRecord.filter(({ param }) => numbers.has(param)),
    );
  });
}

/** The number of a variable that no code declares, on which `OF_NO_RECORD` has a condition that nothing meets. */
const NOBODY = -1_000_000;

/**
 * The text of a record, where the code runs for no record of the snapshot (decision record 0255): it is not known, and a
 * text it is put into is one that the code does not make, as far as is known, beside those that other ways make.
 */
export const OF_NO_RECORD: Texts = [
  [
    {
      ...{ k: 'hole', at: undefined, of: 'text' },
      under: [{ param: NOBODY, record: true, is: true, values: [], folded: true }],
    },
  ],
];

const isOfNobody = (condition: Condition): boolean => condition.param === NOBODY;

/** Whether a text holds one of no record (`OF_NO_RECORD`). */
export const isOfNoRecord = (text: Text): boolean => text.some((piece) => piece.under?.some(isOfNobody) === true);

/** Whether a text is the rest of one that the code makes for no record (`plus`). */
const isRest = (text: Text): boolean =>
  isOfNoRecord(text) && text.every((piece) => piece.k !== 'hole' || piece.under?.some(isOfNobody) !== true);

/** A condition that nothing meets, of a way that the code never goes: no variable has the number. */
export const NEVER: Condition = { param: 2 ** 40, record: true, is: true, values: [], folded: true };

/** What a condition of the code says where it holds (`yes`) and where it does not (`no`). */
export interface Holding {
  readonly yes: readonly Condition[];
  readonly no: readonly Condition[];
}

/** What `saidOf` is told of the value that is compared. */
export interface Compared {
  /** The number of the variable of a loop through texts, which is compared itself. */
  readonly item?: number | undefined;
  /** The number of the variable that holds a record, of which a field is compared. */
  readonly record?: number | undefined;
  /** The value is another variable, which holds what a field of a record gives and is never `null` beside it. */
  readonly always?: boolean;
}

/**
 * What a comparison of a text says of the variable that the text goes with (`Condition.record`, decision record 0255):
 * of the record that holds it, or of the round of a loop. `test` says whether the comparison holds of a text, or nothing
 * where that is not sure. `of` says what is compared, so that a record or a round has one text: a variable that code
 * gives a text of a record can hold another as well, or `null`, which no comparison of texts holds of. So where the
 * comparison does not hold, such a variable says nothing of the record.
 *
 * Where no text meets the comparison, only the texts of records are left out: what the code writes there stays, since
 * an org can have a record that the snapshot does not hold.
 */
export function saidOf(texts: Texts, test: (text: string) => boolean | undefined, of: Compared): Holding {
  const own = of.item ?? of.record;
  const none: Holding = { yes: [], no: [] };
  const [holding, failing, unsure] = [new Set<string>(), new Set<string>(), new Set<string>()];
  let subject: number | undefined;
  // What holds, and what does not, of a text that goes with no record.
  let [isEvery, anyHolds, anyFails] = [true, false, false];
  for (const text of texts) {
    const all = conditionsOf(text).filter((condition) => condition.record === true && condition.is);
    const condition = all.find((one) => one.param === own) ?? (all.length === 1 ? all[0] : undefined);
    // The word that stands for a value that is `null` is no text that the code compares.
    const value = isNull(text) ? NO_TEXT : known(text);
    const holds = value === undefined ? undefined : test(value);
    if (condition === undefined || value === undefined) {
      isEvery = false;
      anyHolds ||= holds !== false;
      anyFails ||= holds !== true;
      continue;
    }
    if (subject !== undefined && subject !== condition.param) return none;
    subject = condition.param;
    const names = holds === undefined ? unsure : holds ? holding : failing;
    for (const name of condition.values) names.add(lower(name));
  }
  if (subject === undefined) return none;
  const on = { param: subject, record: true as const, folded: true };
  // Two records can have one name, as in two packages, and then the name says nothing.
  const without = (names: ReadonlySet<string>, others: ReadonlySet<string>, any: boolean): Condition[] => {
    const values = any && subject !== own ? [] : [...names].filter((name) => !others.has(name) && !unsure.has(name));
    return values.length === 0 ? [] : [{ ...on, is: false, values }];
  };
  const met = [...new Set([...holding, ...unsure])];
  return {
    yes:
      isEvery && subject === of.item && met.length > 0
        ? [{ ...on, is: true, values: met }]
        : without(failing, holding, anyHolds),
    no: subject !== own && of.always !== true ? [] : without(holding, failing, anyFails),
  };
}

/** Whether a condition holds where its parameter is `text`: it does where the text is not known. */
function holds(condition: Condition, text: Text): boolean {
  const value = known(text);
  return value === undefined || holdsFor(condition, value);
}

/** Whether two conditions ask the same. */
const sameValues = ({ values }: Condition, { values: others }: Condition): boolean =>
  values.length === others.length && values.every((value, index) => value === others[index]);

/** Whether a condition can hold where a call gives its parameter a value. */
function holdsFor(condition: Condition, value: string): boolean {
  if (condition.ofText === true) {
    const text = condition.record === true ? textOfKey(value) : value;
    return text === undefined || isSo(text, condition.values) !== !condition.is;
  }
  const same =
    condition.asked === true
      ? canEqual(value, condition.values)
      : condition.values.some((one) => (condition.folded ? lower(one) === lower(value) : one === value));
  return condition.is === same;
}

/**
 * Whether a condition holds where a call gives its parameter `null` (`NO_TEXT`), of which nothing is so that code asks of
 * a text, as in `path?.indexOf('.') > 0`.
 */
const holdsForNull = (condition: Condition): boolean =>
  condition.ofText === true ? !condition.is : condition.is === condition.values.includes(NO_TEXT);

/** A text that is not known, which stands for the texts of a value beyond the first of them. */
export const OTHERS: Text = [{ k: 'hole', at: undefined, of: 'text', others: true }];

/** Whether the texts are the first of more than are followed. */
export const isCutShort = (texts: Texts): boolean => texts.at(-1) === OTHERS;

/**
 * Characters that metadata holds, as the text of a field of a record of a custom metadata type, or that an item of a
 * list holds which a loop goes through (decision record 0259).
 */
const isHeld = (piece: Piece): boolean => piece.k === 'chars' && (piece.held === true || piece.round === true);

/** What stands for such characters in a form: those that metadata holds are told apart by where the code reads them. */
const heldForm = (piece: Piece): Pick<Piece, 'k' | 'at'> | { readonly k: 'round' } =>
  isRound(piece) ? { k: 'round' } : { k: piece.k, at: piece.at };

/**
 * What tells the forms of texts apart (decision record 0220): the pieces of a text without the characters that
 * metadata holds and without the conditions. The texts that the records of a custom metadata type hold in one field,
 * read at one place, are of one form, with whatever stands around them. A text that holds no such characters is alone
 * of its form. `key` is what tells the text apart (`textKey`). Two lists of such texts are of one form however many
 * items of a form each holds (decision record 0239).
 */
const formOf = (text: Text, key: string): string =>
  text.some(isOfHeld) ? formBy(text, (piece) => (isOfHeld(piece) ? formKey(piece) : pieceKey(piece))) : key;

/** Whether a piece holds such characters, also in what a loop makes of each item of a list (`Piece.wraps`). */
const isOfHeld = (piece: Piece): boolean =>
  isHeld(piece) ||
  (piece.k === 'hole' &&
    piece.wraps?.some((wraps) =>
      ('before' in wraps ? [wraps] : wraps).some(({ before, after }) => before.some(isHeld) || after.some(isHeld)),
    ) === true);

/** What tells the form of such a piece apart. */
function formKey(piece: Piece): string {
  if (piece.k !== 'hole' || piece.wraps === undefined) return JSON.stringify({ held: heldForm(piece) });
  const formIn = (text: Text): readonly unknown[] => text.map((one) => (isHeld(one) ? { held: heldForm(one) } : one));
  const formOfWrap = ({ values, before, after, ...rest }: Wrap): unknown => ({
    ...{ ...rest, isOfSome: values !== undefined, before: formIn(before), after: formIn(after) },
  });
  const wraps = piece.wraps.map((wrap) =>
    'before' in wrap ? formOfWrap(wrap) : [...new Set(wrap.map((one) => JSON.stringify(formOfWrap(one))))],
  );
  return JSON.stringify({ ...unconditioned(piece), wraps });
}

/** The most pieces of what the code makes of one name of a list, with what stands before it, as `, toLabel(name)`. */
const MOST_OF_ITEM = 8;

/** The form of a text by those of its pieces. */
function formBy(text: Text, formOfPiece: (piece: Piece) => string | number): string {
  const form = (pieces: Text): string => {
    const forms: (string | number)[] = [];
    // For each form that is kept, how many pieces up to it metadata or a round gives.
    const held: number[] = [];
    const isSaidAgain = (length: number): boolean => {
      const end = forms.length;
      if (forms[end - 1] !== forms[end - 1 - length] || end < 2 * length) return false;
      for (let index = end - length; index < end; index += 1) if (forms[index] !== forms[index - length]) return false;
      return (held[end - 1] ?? 0) > (held[end - 1 - length] ?? 0);
    };
    for (const piece of pieces) {
      forms.push(formOfPiece(piece));
      held.push((held.at(-1) ?? 0) + (isOfHeld(piece) ? 1 : 0));
      // What is made of the names of a list, one after another, is of one form however many they are.
      for (let length = 2; length <= MOST_OF_ITEM; length += 1) {
        if (!isSaidAgain(length)) continue;
        forms.length -= length;
        held.length -= length;
        break;
      }
    }
    return forms.join(' ');
  };
  if (!text.some(isItem)) return form(text);
  const { before, items } = partsOf(text);
  return [form(before), ...new Set(items.map(form))].join(' | ');
}

/** What tells the texts of one value apart (`textKey`), and their forms (`formOf`). */
interface Telling {
  readonly keyOf: (text: Text) => string;
  readonly formOf: (text: Text, key: string) => string;
}

/** The texts of a value of few are told apart by their pieces as they are written. */
const WRITTEN: Telling = { keyOf: textKey, formOf };

/**
 * What tells the texts of a value of many apart (decision record 0220). Such texts are made of the same pieces for the
 * most part, as the texts that follow one another after each of what the records of a type hold: each piece is read
 * once and numbered, and a text is told by the numbers of its pieces. Two texts have the same numbers where `textKey`
 * gives them the same key, and two forms where `formOf` gives them the same form. The numbers hold for the texts that
 * are read with them, and for no others.
 */
class Numbered implements Telling {
  /** The number of each piece that differs, by what is written of it (`coreKey`), and of each way to leave it out. */
  private readonly numbers = new Map<string, number>();
  /** The number of each piece that was read, without its conditions. */
  private readonly pieces = new Map<Piece, number>();
  /** The number of the place of each piece of characters that metadata holds. */
  private readonly places = new Map<Piece, number>();

  private numberOf(written: string): number {
    const known = this.numbers.get(written);
    if (known !== undefined) return known;
    const number = this.numbers.size;
    this.numbers.set(written, number);
    return number;
  }

  private pieceOf(piece: Piece): number {
    const known = this.pieces.get(piece);
    if (known !== undefined) return known;
    const [core, left] = [this.numberOf(coreKey(piece)), leftKey(piece)];
    const number = left === '' ? core : this.numberOf(`${String(core)} ${String(this.numberOf(left))}`);
    this.pieces.set(piece, number);
    return number;
  }

  private placeOf(piece: Piece): number {
    const known = this.places.get(piece);
    if (known !== undefined) return known;
    const number = this.numberOf(formKey(piece));
    this.places.set(piece, number);
    return number;
  }

  readonly keyOf = (text: Text): string => text.map((piece) => this.pieceOf(piece)).join(' ');

  readonly formOf = (text: Text, key: string): string =>
    text.some(isOfHeld) ? formBy(text, (piece) => (isOfHeld(piece) ? this.placeOf(piece) : this.pieceOf(piece))) : key;
}

/**
 * What tells the pieces apart that were read, whatever the conditions they are made under and whether the code can leave
 * them out: the texts of a value are made of the same pieces for the most part, under other conditions.
 */
const CORE_KEYS = notesOn<Piece, string>();

/**
 * A copy of a piece that differs from it only in its conditions and in whether the code can leave it out: what was
 * written of the piece holds of it as well.
 */
function writtenAs(piece: Piece, copy: Piece): Piece {
  const key = CORE_KEYS.get(piece);
  if (key !== undefined) CORE_KEYS.set(copy, key);
  return copy;
}

/** What tells a piece apart, whatever the conditions it is made under and whether the code can leave it out. */
function coreKey(piece: Piece): string {
  const known = CORE_KEYS.get(piece);
  if (known !== undefined) return known;
  const key = JSON.stringify(inWhole(unconditioned(piece)));
  CORE_KEYS.set(piece, key);
  return key;
}

/** What was written of the conditions of a part that the code can leave out: the pieces of one part share the list. */
const PART_LISTS = notesOn<readonly Condition[], string>();

/** What tells apart whether the code can leave a piece out, and under which conditions it makes it. */
function leftKey({ only, off }: Piece): string {
  if (only === undefined) return off === true ? 'off' : '';
  const known = PART_LISTS.get(only) ?? `[${only.map(conditionKey).join(',')}]`;
  PART_LISTS.set(only, known);
  return off === true ? `${known}off` : known;
}

/** What tells a piece apart, whatever the conditions it is made under. */
const pieceKey = (piece: Piece): string => `${coreKey(piece)}${leftKey(piece)}`;

/** What tells `count` texts of a value apart. */
const tellingOf = (count: number): Telling => (count > MOST_TEXTS ? new Numbered() : WRITTEN);

/**
 * The texts, each once. Of more forms than `MOST_TEXTS`, more texts of one form than `MOST_HELD` or more pieces in all
 * than `MOST_PIECES`, the first of them are kept, and a text that is not known stands for the others where the value
 * enters a text. The texts of one form count once among the `MOST_TEXTS` (decision record 0220): the code makes them
 * the same way, of what one record or another holds.
 */
export function distinct(texts: readonly Text[]): Texts {
  if (TOLD_APART.get(texts) === true) return texts;
  const told = toldApart(texts);
  TOLD_APART.set(told, true);
  return told;
}

/**
 * The first of the texts of a value that was not made whole, since it is more than is followed (`paired`, `usedAt`):
 * as `distinct` keeps the first of more than are followed, with a text that is not known for the others.
 */
function cutShort(texts: readonly Text[]): Texts {
  const told = toldApart(texts, true);
  TOLD_APART.set(told, true);
  return told;
}

/**
 * The values that `distinct` gave. A value is told apart again wherever it enters another, and telling the texts of a
 * value of many apart reads each of them: a value that was told apart is not read again (decision record 0220).
 * Nothing changes a value once it is made.
 */
const TOLD_APART = notesOn<Texts, true>();

/** The texts of a value with the form of each, and how many texts are of each form, in the order of the texts. */
interface Formed {
  readonly texts: readonly { readonly text: Text; readonly form: string }[];
  readonly forms: ReadonlyMap<string, number>;
  /** How many texts the form of the most texts has. */
  readonly most: number;
}

/** The forms of the texts of a value but the one that stands for others. */
function formsOf(listed: ReadonlyMap<string, Text>, formIn: Telling['formOf'], others: string): Formed {
  const forms = new Map<string, number>();
  const texts: { readonly text: Text; readonly form: string }[] = [];
  for (const [key, text] of listed) {
    if (key === others) continue;
    const form = formIn(text, key);
    forms.set(form, (forms.get(form) ?? 0) + 1);
    texts.push({ text, form });
  }
  let most = 0;
  for (const count of forms.values()) most = Math.max(most, count);
  return { texts, forms, most };
}

/** Whether two pieces are the same, whatever the conditions they are made under (`pieceKey`). */
const isSamePiece = (one: Piece, other: Piece): boolean =>
  one === other ||
  (one.k === other.k &&
    (one.k !== 'chars' || other.k !== 'chars' || one.text === other.text) &&
    one.at?.line === other.at?.line &&
    one.at?.column === other.at?.column &&
    leftKey(one) === leftKey(other) &&
    coreKey(one) === coreKey(other));

/** Whether two texts are the same, whatever the conditions they are made under (`textKey`). */
function isSameText(one: Text, other: Text): boolean {
  if (one === other) return true;
  if (one.length !== other.length) return false;
  return one.every((piece, index) => {
    const beside = other[index];
    return beside !== undefined && isSamePiece(piece, beside);
  });
}

/**
 * The texts of a value of no more than are followed, each once (`toldApart`): most of them differ in their first pieces,
 * so they are held against each other, and no key of them is made.
 */
function fewApart(texts: readonly Text[]): Texts {
  const kept: Text[] = [];
  const both = new EitherWay();
  for (const text of texts) {
    const at = kept.findIndex((other) => isSameText(other, text));
    const known = kept[at];
    if (known === undefined) kept.push(text);
    else if (known !== text) kept[at] = both.of(known, text);
  }
  return kept;
}

function toldApart(all: readonly Text[], cut = false): Texts {
  const texts = withoutNobody(all);
  if (!cut && texts.length <= MOST_TEXTS) {
    const few = fewApart(texts);
    if (!longerThan(few, MOST_PIECES)) return few;
  }
  const { keyOf: keyIn, formOf: formIn } = tellingOf(texts.length);
  const others = keyIn(OTHERS);
  const seen = new Map<string, Text>();
  const both = new EitherWay();
  for (const text of texts) {
    const key = keyIn(text);
    const known = seen.get(key);
    // A text that two ways make is made where either is: it keeps the conditions both have (decision record 0170).
    if (known === undefined) seen.set(key, text);
    else if (known !== text) seen.set(key, both.of(known, text));
  }
  // A value of more pieces than are followed is cut too.
  const whole = !cut && !longerThan(seen.values(), MOST_PIECES);
  if (whole && seen.size <= MOST_TEXTS) return [...seen.values()];
  let listed: ReadonlyMap<string, Text> = seen.size > MOST_LISTS ? seen : fullest(seen, keyIn);
  // `if (a != null) names.add('Red__c')` for each of several parameters makes a way of the list for each of them that a
  // call can give: they are one again without the conditions that say so (decision record 0242).
  const lists =
    listed.size > MOST_TEXTS &&
    listed.size <= MOST_LISTS &&
    [...listed.values()].some((text) => holdsOne(text, isOfNull))
      ? fullest(new Map([...listed].map(([key, text]) => [key, textWithout(text, isOfNull)])), keyIn)
      : listed;
  if (whole && lists.size <= MOST_TEXTS)
    return lists.size < seen.size ? [...lists.values(), FEWER] : [...lists.values()];
  let formed = formsOf(listed, formIn, others);
  const isFollowed = (): boolean =>
    whole && formed.forms.size + (seen.has(others) ? 1 : 0) <= MOST_TEXTS && formed.most <= MOST_HELD;
  if (isFollowed()) return [...seen.values()];
  // What stands for ways of a list that another one holds is a way of its own.
  const fewer = listed.size < seen.size ? [FEWER] : [];
  if (listed.size <= MOST_FOLDED) {
    const some = folded([...listed.values()]);
    if (some.length < listed.size) {
      if (whole && some.length + fewer.length <= MOST_TEXTS) return [...some, ...fewer];
      listed = new Map(some.map((text) => [keyIn(text), text]));
      formed = formsOf(listed, formIn, others);
      if (isFollowed()) return [...listed.values(), ...fewer];
    }
  }
  const first = firstForms(formed);
  const taken = new Map<string, number>();
  const kept: Text[] = [];
  let pieces = 0;
  for (const { text, form } of formed.texts) {
    const before = taken.get(form) ?? 0;
    if (!first.has(form) || before >= MOST_HELD) continue;
    pieces += text.length;
    if (pieces > MOST_PIECES) break;
    taken.set(form, before + 1);
    kept.push(text);
  }
  return [...kept, OTHERS];
}

/**
 * The forms that are kept of a value of more than are followed, `MOST_TEXTS` with the one that stands for the others: in
 * turn one of the texts made under each set of conditions on the parameters, so that a call that rules some of them out
 * finds others (decision record 0255).
 */
function firstForms({ texts, forms }: Formed): ReadonlySet<string> {
  const most = MOST_TEXTS - 1;
  if (forms.size <= most) return new Set(forms.keys());
  const sets = new Map<string, Set<string>>();
  for (const { text, form } of texts) {
    const own = conditionsOf(text).filter((condition) => condition.record !== true);
    const key = own.map(conditionKey).sort().join(' ');
    sets.set(key, (sets.get(key) ?? new Set()).add(form));
  }
  const first = new Set<string>();
  const left = [...sets.values()].map((set) => [...set]);
  for (let place = 0; first.size < most && left.some((set) => place < set.length); place += 1) {
    for (const set of left) {
      const form = set[place];
      if (form !== undefined && first.size < most) first.add(form);
    }
  }
  return first;
}

/** The most texts of a value among which those are looked for that lack parts of another (`folded`). */
const MOST_FOLDED = MOST_TEXTS * MOST_TEXTS;

/**
 * The texts of a value that is more than is followed, where a text that is another one without some of its parts goes
 * with it (decision record 0255): `if (a != null) query += ' AND Red__c = :a'` for each of several parameters makes a
 * text for every choice of them, and all of them are the one with every part, of which each can be left out. Each part
 * keeps the conditions it is made under (`Part.only`), and the text those that hold for all of them.
 *
 * A part is one that can be left out where the text around it says the same without it (`isPart`), so that no name of one
 * text is another name in the other. The longest texts come first, since a text holds no longer one.
 */
function folded(texts: readonly Text[]): readonly Text[] {
  const numbers = new Map<string, number>();
  const numberOf = (key: string): number => {
    const number = numbers.get(key) ?? numbers.size;
    numbers.set(key, number);
    return number;
  };
  // The texts share most of their pieces: what was read of one holds wherever it stands.
  const read = new Map<Piece, { readonly joins: string | undefined; readonly number: number }>();
  const readOf = (piece: Piece): { readonly joins: string | undefined; readonly number: number } => {
    const known = read.get(piece);
    if (known !== undefined) return known;
    const { joins, key } = partKey(piece);
    const made = { joins, number: joins === undefined ? numberOf(key) : -1 };
    read.set(piece, made);
    return made;
  };
  const numbersOf = (text: Text): readonly number[] => {
    const made: number[] = [];
    // What a word alone puts beside is what follows it: `', '` before one name is another piece than before another.
    let after = BLANK;
    let next: Piece | undefined;
    for (const piece of text.toReversed()) {
      const { joins, number } = readOf(piece);
      // A comma that nothing follows joins nothing either.
      if (isWhiteSpace(piece) || (joins === ',' && !isJoined(next))) {
        made.push(BLANK);
        continue;
      }
      next = piece;
      if (joins !== undefined) {
        made.push(numberOf(`${joins} ${String(after)}`));
        continue;
      }
      after = number;
      made.push(after);
    }
    return made.reverse();
  };
  const numbered = texts.map(numbersOf);
  const times = new Map<number, number>();
  for (const own of numbered) for (const number of new Set(own)) times.set(number, (times.get(number) ?? 0) + 1);
  const all = texts.map((text, place): Foldable => {
    const own = numbered[place] ?? [];
    // What not every text holds tells most of them apart, and is little of each.
    const apart = new Set(own.filter((number) => number !== BLANK && (times.get(number) ?? 0) < texts.length));
    const isAlone = text.some(isMark);
    return { text, place, numbers: own, apart, isAlone, kept: text, conditions: conditionsOf(text) };
  });
  const kept: Foldable[] = [];
  /** The first of the texts that are kept which holds another one as some of its parts. */
  const holderOf = (one: Foldable): { index: number; other: Foldable; found: Found } | undefined => {
    if (one.isAlone) return undefined;
    for (const [index, other] of kept.entries()) {
      const found = other.isAlone || !isWithin(one.apart, other.apart) ? undefined : partsWithin(other, one);
      if (found !== undefined) return { index, other, found };
    }
    return undefined;
  };
  for (const one of [...all].sort((a, b) => b.text.length - a.text.length || a.place - b.place)) {
    const holder = holderOf(one);
    if (holder === undefined) {
      kept.push(one);
      continue;
    }
    const { index, other, found } = holder;
    kept[index] = { ...other, ...foldedInto(other, one, found), place: Math.min(one.place, other.place) };
  }
  return kept.sort((a, b) => a.place - b.place).map(textOfFolded);
}

/** What tells a part of a text apart, whether or not the code can leave it out, and what it joins where it does no more. */
interface PartKey {
  readonly joins: string | undefined;
  readonly key: string;
}

/** The keys of the pieces that were read: the texts of a value are made of the same pieces for the most part. */
const PART_KEYS = notesOn<Piece, PartKey>();

function partKey(piece: Piece): PartKey {
  const known = PART_KEYS.get(piece);
  if (known !== undefined) return known;
  const word = wordOf(piece);
  const key = word === undefined ? coreKey(piece) : `${word.joins} ${word.rest}`;
  const made = { joins: word?.rest === '' ? word.joins : undefined, key };
  PART_KEYS.set(piece, made);
  return made;
}

/**
 * The word that a piece starts with where it puts something between two parts of a query, and what follows it: `AND`,
 * `OR` and `WHERE` join two conditions, and a comma, where it stands alone, two names. Which of the words a text has
 * depends on what stands before it, and says nothing of what follows.
 */
interface Word {
  readonly word: 'and' | 'or' | 'where' | ',';
  readonly joins: 'and' | ',';
  /** How many characters the word takes, with the white space around it. */
  readonly length: number;
  readonly rest: string;
}

function wordOf(piece: Piece): Word | undefined {
  if (piece.k !== 'chars' || isHeld(piece)) return undefined;
  const [all, found] = /^\s*(,|(?:and|or|where)\b)\s*/i.exec(piece.text) ?? [];
  if (all === undefined || found === undefined) return undefined;
  const rest = piece.text.slice(all.length);
  const word = lower(found) as Word['word'];
  // A piece that adds a name behind a comma is told apart by its place, as any other.
  if (word === ',' && rest !== '') return undefined;
  return { word, joins: word === ',' ? word : 'and', length: all.length, rest };
}

/** Characters without what stands in brackets, and with what follows a bracket that is not closed. */
export function outsideBrackets(chars: string): string {
  let left = chars;
  for (let before = ''; before !== left;) {
    before = left;
    left = left.replace(/\([^()]*\)/g, ' ');
  }
  return left;
}

/** What stands inside of a bracket that is not closed, or before the first one (`Outside`). */
interface Within {
  chars: string;
  /** The last characters up to here, with those before the bracket, and one space for the white space behind them. */
  end: string;
}

/** The longest of the words that `STARTS_A_PART` asks for, and the character before it. */
const LAST_WORD = 7;

/**
 * The characters of a text up to a place of it, without what stands in brackets (`outsideBrackets`) and in the literals
 * of a query, as they are added one after another: a text of many names asks for them at each comma.
 */
class Outside {
  /** What stands before the last literal that is not closed: one more for each bracket that is open there. */
  private readonly open: Within[] = [{ chars: '', end: '' }];
  /** That literal. */
  private literal = '';

  add(chars: string): void {
    // Most of what is added is a name or a comma.
    if (this.literal === '' && !/['()]/.test(chars)) {
      this.write(chars);
      return;
    }
    const all = `${this.literal}${chars}`;
    const closed = [...all.matchAll(QUOTED)].at(-1);
    const open = all.indexOf("'", closed === undefined ? 0 : closed.index + closed[0].length);
    const end = open < 0 ? all.length : open;
    this.literal = all.slice(end);
    for (const [one] of all
      .slice(0, end)
      .replace(QUOTED, "''")
      .matchAll(/[()]|[^()]+/g)) {
      if (one === '(') this.open.push({ chars: '', end: `${this.within.end}(` });
      // A bracket that closes here closes the last one that is open before.
      else if (one !== ')' || this.open.length === 1) this.write(one);
      else {
        this.open.pop();
        this.write(' ');
      }
    }
  }

  private get within(): Within {
    return this.open.at(-1) ?? { chars: '', end: '' };
  }

  private write(chars: string): void {
    const { within } = this;
    within.chars += chars;
    const some = chars.trimEnd();
    if (some !== '') within.end = `${within.end}${some.slice(-LAST_WORD)}`.slice(-LAST_WORD);
    if (some !== chars && !within.end.endsWith(' ')) within.end += ' ';
  }

  get chars(): string {
    const left = this.open.map(({ chars }) => chars).join('(');
    return this.literal === '' ? left : outsideBrackets(`${left}${this.literal}`);
  }

  /** The last characters, without the white space behind them. */
  get end(): string {
    return (this.literal === '' ? this.within.end : this.chars).trimEnd().slice(-LAST_WORD);
  }

  /** Whether a bracket is open. */
  get isOpen(): boolean {
    return this.literal === '' ? this.open.length > 1 : this.chars.includes('(');
  }
}

/** The words and characters right after which nothing joins two parts of a query. */
const STARTS_A_PART = /(?:\b(?:select|where|and|or|by)|[(,])$/i;

/**
 * A text with the right word between two parts of a query, where the code chooses it by what the text holds already, as
 * `query += query.contains('WHERE') ? ' AND ' : ' WHERE '` does. Which one the code chose is not known, and of all the
 * choices a query has one: no `AND` and no comma right after a word that starts a list or a condition, `WHERE` first, and
 * `AND` from then on (decision record 0255). It is asked for only where the text is no query as it is. Of what follows a
 * part that is not known, nothing says whether a `WHERE` stands before it.
 */
export function joinedRight(text: Text): Text {
  const made: Piece[] = [];
  const before = new Outside();
  /** What stands for the word of a piece, and `undefined` where it is right. */
  const insteadOf = (word: Word['word']): string | undefined => {
    if (word !== 'where' && STARTS_A_PART.test(before.end)) return '';
    if (word === ',' || before.isOpen) return undefined;
    const [, from] = /\bfrom\b([\s\S]*)$/i.exec(before.chars) ?? [];
    const has = /\bwhere\b/i.test(from ?? '');
    if (from === undefined || has !== (word === 'where')) return undefined;
    if (has) return ' AND ';
    return from.includes(UNKNOWN) ? undefined : ' WHERE ';
  };
  let isChanged = false;
  for (const piece of text) {
    const word = wordOf(piece);
    let one: readonly Piece[] = [piece];
    if (word !== undefined && piece.k === 'chars') {
      const instead = insteadOf(word.word);
      if (instead !== undefined) {
        isChanged = true;
        one = [
          ...(instead === '' ? [] : [{ k: 'chars' as const, text: instead, at: piece.at, ...keptOf(piece) }]),
          ...slice(piece, word.length),
        ];
      }
    }
    for (const added of one) before.add(added.k === 'chars' ? added.text : UNKNOWN);
    made.push(...one);
  }
  return isChanged ? made : text;
}

/** A part that stands for other texts, or for what a loop adds to: it is in no part that can be left out. */
const isMark = (piece: Piece): boolean =>
  piece.k === 'hole' &&
  (piece.others === true || piece.fewer === true || piece.own === true || piece.trims !== undefined);

/** What a piece is made under, and whether the code can leave it out. */
type Kept = Part & Pick<Piece, 'under' | 'apart'>;

/** A text with a number for each of its pieces, whatever the conditions on it are. */
interface Numbers {
  readonly text: Text;
  readonly numbers: readonly number[];
  /** What each piece keeps: of a text that stands for others as well, no longer what the piece itself says. */
  readonly kept: readonly Kept[];
  /** The conditions that the text is made under (`conditionsOf`). */
  readonly conditions: readonly Condition[];
}

/** A text that can go with another one, or can hold others (`folded`). */
interface Foldable extends Numbers {
  /** Its number among the texts of the value, or that of the first of those it stands for. */
  readonly place: number;
  /** The numbers of its pieces that not every text of the value has. */
  readonly apart: ReadonlySet<number>;
  /** Whether it goes with no other and holds none (`isMark`). */
  readonly isAlone: boolean;
}

/** A text with what its pieces keep: texts that go with one another are put together once all of them are found. */
const textOfFolded = ({ text, kept }: Numbers): Text =>
  kept === text
    ? text
    : text.map((piece, index) => writtenAs(piece, { ...inWhole(unconditioned(piece)), ...kept[index] }));

/** By the number of each piece of a text, which piece of another one it is. */
type Found = readonly (Piece | undefined)[];

/** The number of a piece that says nothing of a query (`Numbers`): what it stands between needs no more of it. */
const BLANK = -1;

/** Whether a piece of the code holds white space or nothing, as the `' '` of `a != '' ? ', ' + a : ' '`. */
const isWhiteSpace = (piece: Piece): boolean => piece.k === 'chars' && !isHeld(piece) && piece.text.trim() === '';

/** Whether a comma puts a name before `next`, which is no other comma, no end of a list and not `FROM`. */
const isJoined = (next: Piece | undefined): boolean =>
  next !== undefined && (next.k !== 'chars' || !/^\s*(?:,|\)|from\b)/i.test(next.text));

/**
 * Which pieces of a text those of another are, one after the other, or `undefined` where it does not hold them all. White
 * space that the other one has alone counts for nothing (decision record 0264).
 */
function piecesOf(all: Numbers, some: Numbers): Found | undefined {
  const found = new Array<Piece | undefined>(all.numbers.length).fill(undefined);
  let from = 0;
  let blank: Piece | undefined;
  const withBlank = (before: number): void => {
    const at = blank === undefined ? -1 : all.numbers.indexOf(BLANK, from);
    if (blank !== undefined && at !== -1 && at < before) found[at] = blank;
    blank = undefined;
  };
  for (const [index, number] of some.numbers.entries()) {
    const piece = some.text[index];
    if (number === BLANK) {
      blank = piece;
      continue;
    }
    const at = all.numbers.indexOf(number, from);
    if (at === -1 || piece === undefined) return undefined;
    withBlank(at);
    found[at] = piece;
    from = at + 1;
  }
  withBlank(all.numbers.length);
  return found;
}

/** Which pieces of a text another one has, where that is the text without parts that can be left out of it. */
function partsWithin(all: Numbers, some: Numbers): Found | undefined {
  const lengthOf = ({ numbers }: Numbers): number => numbers.filter((number) => number !== BLANK).length;
  if (lengthOf(some) > lengthOf(all)) return undefined;
  const found = piecesOf(all, some);
  if (found === undefined) return undefined;
  let before = '';
  let part = '';
  let isIn = false;
  for (const [index, piece] of all.text.entries()) {
    const chars = piece.k === 'chars' ? piece.text : isItem(piece) ? '\n' : UNKNOWN;
    if (found[index] === undefined) {
      part += chars;
      isIn = true;
      continue;
    }
    if (chars === '') continue;
    if (isIn && !isPart(part, before, chars)) return undefined;
    before += isIn ? part + chars : chars;
    [part, isIn] = ['', false];
  }
  return !isIn || isPart(part, before, '') ? found : undefined;
}

/** Which parts of a text can be left out (`Part.only`), in the order in which they stand in it. */
export const partsToLeaveOut = (text: Text): readonly (readonly Condition[])[] => [
  ...new Set(text.flatMap(({ only }) => (only === undefined ? [] : [only]))),
];

/**
 * A text with what stands inside of brackets that the code left out left out too: a part of a subquery that the code
 * adds as a whole, as its `ORDER BY`, is in no text without the subquery (decision record 0263).
 */
export function offInside(text: Text): Text {
  if (!text.some((piece) => piece.off === true && piece.k === 'chars' && piece.text.includes('('))) return text;
  const made: Piece[] = [];
  eachInBrackets(text, (piece, open) => {
    made.push(piece.off !== true && open.some(({ off }) => off === true) ? turnedOff(piece) : piece);
  });
  return made;
}

/**
 * The parts that each part of a text stands inside of, as the `ORDER BY` of a subquery that the code adds as a whole: a
 * text without the brackets around it does not hold it either.
 */
export function partsAround(text: Text): ReadonlyMap<readonly Condition[], ReadonlySet<readonly Condition[]>> {
  const around = new Map<readonly Condition[], Set<readonly Condition[]>>();
  eachInBrackets(text, ({ only }, open) => {
    if (only === undefined || open.length === 0) return;
    const of = around.get(only) ?? new Set<readonly Condition[]>();
    for (const bracket of open) if (bracket.only !== undefined && bracket.only !== only) of.add(bracket.only);
    around.set(only, of);
  });
  return around;
}

/** Hands `take` each piece of a text with the pieces that open a bracket around it which is not closed before it. */
function eachInBrackets(text: Text, take: (piece: Piece, open: readonly Piece[]) => void): void {
  const open: Piece[] = [];
  let isQuoted = false;
  for (const piece of text) {
    take(piece, open);
    if (piece.k !== 'chars') continue;
    for (const [one] of piece.text.matchAll(/\\[\s\S]|['()]/g)) {
      if (one === "'") isQuoted = !isQuoted;
      else if (isQuoted) continue;
      else if (one === '(') open.push(piece);
      else if (one === ')') open.pop();
    }
  }
}

/** The parts that are made wherever another is, as those that the code adds in the same way of an `if` or around it. */
export function madeWith<T extends readonly Condition[]>(parts: readonly T[], other: readonly Condition[]): T[] {
  const isOfOther = isAmong(other);
  return parts.filter((part) => part.length > 0 && part.every(isOfOther));
}

/**
 * A text that stands for others (`folded`), as the one of them that has some of its parts (`partsToLeaveOut`) and no
 * other (decision record 0255): the text as a whole is no query where two of its parts are never made together.
 * `undefined` where the parts are never made together either, and where two names would touch without what the code
 * puts between them.
 */
export function withParts(text: Text, parts: readonly (readonly Condition[])[]): Text | undefined {
  const made: Piece[] = [];
  let before = '';
  let isSeam = false;
  for (const piece of text) {
    const { only, off, ...rest } = piece;
    if (off === true || (only !== undefined && !parts.includes(only))) {
      isSeam = true;
      continue;
    }
    const chars = piece.k === 'chars' ? piece.text : isItem(piece) ? '\n' : UNKNOWN;
    if (isSeam && chars !== '') {
      if (ENDS_IN_NAME.test(before) && STARTS_AS_NAME.test(chars)) return undefined;
      isSeam = false;
    }
    if (chars !== '') before = chars;
    made.push(only === undefined ? piece : rest);
  }
  const conditions = once(parts.flat());
  if (!canHold([...conditionsOf(made), ...conditions])) return undefined;
  return under([made], conditions)[0];
}

/**
 * The numbers of what pieces look like to the reader of a query (`looksOf`), no more than `MOST_LOOKS`, the number of
 * each piece that was asked, and the last number given: no two looks ever have one number.
 */
const LOOKS = new Map<string, number>();
const LOOK_OF = notesOn<Piece, number>();
const MOST_LOOKS = 65_536;
let lastLook = 0;
/** A name of a custom field or object, or one with a capital in it, as `CreatedDate`, unless it is a word of a query. */
const PLAIN_NAME =
  /\b(?:[A-Za-z]\w*__(?:[cC]|[pP][cC])|[A-Za-z]\w*[a-z0-9][A-Z]\w*|([A-Za-z]\w*__[pP]?[rR]))\b(?!\s*\()/g;

/**
 * What the reader of a query sees of a text with some of its parts (`withParts`), whatever the names of its fields are:
 * of two texts that look the same, both are a query or none is.
 */
export function looksOf(text: Text, parts: readonly (readonly Condition[])[]): string {
  const some = new Set(parts);
  const looks: number[] = [];
  for (const piece of text) {
    if (piece.off === true || (piece.only !== undefined && !some.has(piece.only))) continue;
    let look = LOOK_OF.get(piece);
    if (look === undefined) {
      const seen =
        piece.k === 'chars' && !isNone(piece)
          ? piece.text.replace(PLAIN_NAME, (name, step?: string) =>
              QUERY_WORDS.has(name.toLowerCase()) ? name : step === undefined ? 'A__c' : 'A__r',
            )
          : JSON.stringify([piece.k, piece.k === 'hole' ? piece.of : '', isNone(piece), isItem(piece)]);
      look = LOOKS.get(seen);
      if (look === undefined) {
        if (LOOKS.size >= MOST_LOOKS) LOOKS.clear();
        lastLook += 1;
        look = lastLook;
        LOOKS.set(seen, look);
      }
      LOOK_OF.set(piece, look);
    }
    looks.push(look);
  }
  return looks.join(' ');
}

/** Stands for a part that is not known where a text is asked what stands around a part of it. */
const UNKNOWN = '\uE000';
const ENDS_IN_NAME = /[\w.\uE000]$/;
const STARTS_AS_NAME = /^[\w.\uE000]/;
/**
 * The words that say what is read, and of what, with which access the query runs and what its rows are: a text without
 * them, or without what follows them, says another thing.
 */
const WHAT_IS_READ =
  /\b(?:select|from|find|returning|typeof|using|with|group|user_mode|system_mode|security_enforced)\b|\b(?:avg|count|count_distinct|max|min|sum)\s*\(/i;
const NEEDS_WHAT = /\b(?:select|from|find|returning|typeof|using|scope|with|group\s+by)\s*$/i;

/**
 * Whether the text around a part says the same without it: no name goes on from one side into the other, the part
 * opens no bracket and no quote that it does not close, and it neither says what the query is of nor stands where that
 * has to.
 */
function isPart(part: string, before: string, after: string): boolean {
  if (part === '') return true;
  const [ends, starts] = [ENDS_IN_NAME.test(before), STARTS_AS_NAME.test(after)];
  if ((ends && (starts || STARTS_AS_NAME.test(part))) || (starts && ENDS_IN_NAME.test(part))) return false;
  if (NEEDS_WHAT.test(before)) return false;
  let depth = 0;
  let outside = '';
  for (const [one] of part.replace(QUOTED, "''").matchAll(/[\s\S]/g)) {
    if (one === "'") {
      outside += one;
      continue;
    }
    if (one === '(') {
      if (depth === 0) outside += one;
      depth += 1;
    } else if (one === ')') depth -= 1;
    else if (depth === 0) outside += one;
    if (depth < 0) return false;
  }
  const hasQuote = part.includes("'");
  if (hasQuote && (before.replace(QUOTED, '').includes("'") || outside.replaceAll("''", '').includes("'")))
    return false;
  return depth === 0 && !WHAT_IS_READ.test(outside);
}

/** A text in quotes. */
const QUOTED = /'(?:[^'\\]|\\[\s\S])*'/g;

/**
 * A text that stands for another as well, which lacks parts of it: each piece is made where either text has it, and the
 * text wherever either is made.
 */
function foldedInto(all: Numbers, some: Numbers, found: Found): Pick<Numbers, 'kept' | 'conditions'> {
  const [mine, theirs] = [all.conditions, some.conditions];
  const both = eitherConditions(mine, theirs);
  const isShared = isAmong(both);
  /** The lists of conditions that the pieces share, by number: what pieces keep is found by the numbers of its lists. */
  const lists = new Map<readonly Condition[], number>();
  const numberOf = (list: readonly Condition[] | undefined): number => {
    if (list === undefined) return 0;
    const number = lists.get(list) ?? lists.size + 1;
    lists.set(list, number);
    return number;
  };
  const keptKey = (piece: Kept | undefined): string =>
    piece === undefined
      ? '-'
      : `${String(numberOf(piece.under))} ${String(numberOf(piece.only))} ${String(piece.off)} ${String(numberOf(piece.apart))}`;
  const parts = new Map<string, Part>();
  /** What is left of whether the code can leave a piece out: the pieces of one part have the same. */
  const partFor = ({ isIn, only, isInOther, ofOther, run }: PartOfBoth): Part => {
    const key = `${String(isIn)} ${String(numberOf(only))} ${String(isInOther)} ${String(numberOf(ofOther))} ${String(run)}`;
    const known = parts.get(key);
    if (known !== undefined) return known;
    let part: Part;
    if (isIn && only === undefined && isInOther && ofOther === undefined) part = {};
    else if (!isIn && !isInOther) part = { off: true };
    else {
      const [own, others] = [
        [...mine, ...(only ?? [])],
        [...theirs, ...(ofOther ?? [])],
      ];
      const made = isIn && isInOther ? eitherConditions(own, others) : isIn ? own : others;
      part = { only: once(made).filter((condition) => !isShared(condition)) };
    }
    parts.set(key, part);
    return part;
  };
  // A condition that neither text has is one that says of a parameter or a variable what either text says of it.
  const isHad = isAmong([...mine, ...theirs]);
  /**
   * The conditions of the text and of the part of a piece that the piece is not made under in either text
   * (`Piece.apart`).
   */
  const notOf = (piece: Kept, other: Kept | undefined, only: Part['only']): readonly Condition[] => {
    const own = [...ownOf(piece, true), ...(other === undefined ? [] : ownOf(other, true))];
    const isOfOwn = isAmong(own);
    const isOwn = (condition: Condition): boolean =>
      isOfOwn(condition) || (!isHad(condition) && own.some((one) => isOnSame(one, condition)));
    return once([...both, ...(only ?? [])]).filter((condition) => !isOwn(condition));
  };
  // The pieces of a part mostly keep the same in either text, and then do in the one made of both: that is one object.
  const made = new Map<string, Kept>();
  // How many pieces that both texts have stand before a piece: what stands between two of them is one part.
  let before = 0;
  const kept = all.kept.map((piece, index): Kept => {
    const other = found[index];
    if (other !== undefined) before += 1;
    const { only, off } = piece;
    // A piece that is off in one of the texts is in the other alone.
    const isIn = off !== true;
    const isInOther = other !== undefined && other.off !== true;
    const run = isIn && only === undefined && !isInOther ? before : -1;
    const key = `${String(run)} ${keptKey(piece)} ${keptKey(other)}`;
    const known = made.get(key);
    if (known !== undefined) return known;
    const part = partFor({ isIn, only, isInOther, ofOther: other?.only, run });
    const apart = notOf(piece, other, part.only);
    const ofBoth = {
      ...(both.length === 0 ? {} : { under: both }),
      ...part,
      ...(apart.length === 0 ? {} : { apart }),
    };
    made.set(key, ofBoth);
    return ofBoth;
  });
  return { kept, conditions: eachOnce(both) };
}

/** Of a piece of a text that holds another one, whether either has it, and the conditions of the part it stands in. */
interface PartOfBoth {
  readonly isIn: boolean;
  readonly only: Part['only'];
  readonly isInOther: boolean;
  readonly ofOther: Part['only'];
  /** Which part that only one of the texts has the piece is of, and -1 for any other piece. */
  readonly run: number;
}

/**
 * What a piece is made under by itself: its conditions, but those that are of other pieces of a text that stands for
 * others (`Piece.apart`). Of a part of such a text, what its part alone is made under counts as well.
 */
function ownOf(piece: Kept, ofPart = piece.apart !== undefined): readonly Condition[] {
  const { under: conditions = [], only = [], apart } = piece;
  if (!ofPart) return conditions;
  const all = [...conditions, ...only];
  if (apart === undefined) return all;
  const isApart = apartOf(apart);
  return all.filter((condition) => !isApart(condition));
}

/** What says whether a piece is not made under a condition (`Piece.apart`): the pieces of a text share the list. */
const APART = notesOn<readonly Condition[], (condition: Condition) => boolean>();

function apartOf(apart: readonly Condition[]): (condition: Condition) => boolean {
  const known = APART.get(apart) ?? isAmong(apart);
  APART.set(apart, known);
  return known;
}

/** Whether every value of one set is in the other. */
const isWithin = <T>(values: ReadonlySet<T>, others: ReadonlySet<T>): boolean =>
  values.size <= others.size && [...values].every((value) => others.has(value));

/** Whether a condition holds wherever another one does: it is the same, or asks for one of more values. */
function isSaidBy(condition: Condition, other: Condition): boolean {
  if (conditionKey(condition) === conditionKey(other)) return true;
  if (!condition.is || !other.is || condition.param !== other.param) return false;
  const [values, others] = [new Set(condition.values), new Set(other.values)];
  const rest = (one: Condition): string => conditionKey({ ...one, values: [] });
  return isWithin(others, values) && rest(condition) === rest(other);
}

/** The most texts of a value among which the lists that another one holds are looked for (`fullest`). */
const MOST_LISTS = 8 * MOST_TEXTS;

/**
 * The ways of a list of names but those of which another way holds every name and is made wherever they are, in a value
 * that is more than is followed: they name nothing that it does not name. So a list that a loop adds a name to counts
 * once, and not once with the name and once without it (decision record 0239). The parts of a query are no such list: of
 * `FROM`, `Swatch__c` and `Tile__c`, a way without `Swatch__c` names an object that the way with both does not.
 */
function fullest(texts: ReadonlyMap<string, Text>, keyOf: Telling['keyOf']): ReadonlyMap<string, Text> {
  const left = new Map([...texts].filter(([, text]) => besideOthers(text) !== undefined));
  const lists = [...left].flatMap(([key, text]) => {
    if (!text.some(isItem)) return [];
    const { before, items } = partsOf(besideOthers(text) ?? []);
    if (!items.every(isColumn)) return [];
    return [
      {
        key,
        before: keyOf(before),
        items: new Set(items.map((item) => keyOf(item))),
        conditions: conditionsOf(text),
        isLess: text.some(isFewer),
      },
    ];
  });
  const plain = lists.filter((one) => !one.isLess);
  for (const one of lists) {
    const holds = (other: typeof one): boolean => other.before === one.before && isWithin(one.items, other.items);
    // What the code adds to every way of a list is in those that hold the others too, with their conditions.
    const isHeld =
      (one.isLess && plain.length > 0 && plain.every(holds)) ||
      lists.some(
        (other) =>
          other !== one &&
          left.has(other.key) &&
          holds(other) &&
          other.conditions.every((condition) => one.conditions.some((own) => isSaidBy(condition, own))),
      );
    if (isHeld) left.delete(one.key);
  }
  return left;
}

/** Whether the texts hold more than `most` pieces in all. */
function longerThan(texts: Iterable<Text>, most: number): boolean {
  let pieces = 0;
  for (const text of texts) {
    pieces += text.length;
    if (pieces > most) return true;
  }
  return false;
}

/**
 * The texts that are made of two values or at a call, as they are made one by one: once they are more than a value is
 * followed as, or hold more pieces, no more are made, and the value is cut short (`cutShort`, decision record 0220).
 */
class Made {
  readonly texts: Text[] = [];
  private pieces = 0;

  /** Keeps a text. */
  add(text: Text): void {
    this.texts.push(text);
    this.pieces += text.length;
  }

  /** Whether the texts are more, or hold more pieces, than a value is followed with. */
  full(): boolean {
    return this.texts.length > MOST_TEXTS * MOST_HELD || this.pieces > MOST_PIECES;
  }
}

/**
 * Each text of `a` followed by each text of `b`, where the conditions of their pieces can hold at once: a text is not
 * made of a value of one branch and a value of another that rules it out (decision record 0170). Two values of more
 * than `MOST_PAIRS` pairs are put together by their forms (`paired`), and what holds more pieces than a value is
 * followed with is cut short (decision record 0220).
 */
export function joined(a: Texts, b: Texts): Texts {
  const [first, second] = [distinct(a), distinct(b)];
  // One text before or after each of several: texts that differ stay texts that differ, of no more forms, so they are
  // not told apart again (decision record 0220).
  const one = first.length === 1 || second.length === 1;
  if (!one && first.length * second.length > mostOf(first.length === 1 || second.length === 1))
    return paired(first, second);
  const made = new Made();
  for (const start of first) {
    const before = conditionsOf(start);
    for (const end of second) {
      const after = conditionsOf(end);
      if (canHoldWith([before], after)) {
        const text = settled([...start, ...end], [before, after]);
        // A text that a loop puts together is asked for its conditions again at each part: here they are known.
        if (after.length === 0 || after === before) CONDITIONS.set(text, before);
        else if (before.length === 0) CONDITIONS.set(text, after);
        made.add(text);
      }
      if (made.full()) return cutShort(made.texts);
    }
  }
  return one ? alike(made.texts) : distinct(made.texts);
}

/**
 * What `+` makes of two texts. Where it makes nothing of one, as of a text and one of no record (`OF_NO_RECORD`), what the
 * code writes after it is the rest of a text that it makes for no record: a query is read for the object that the rest
 * names, and a list that the code puts it into holds nothing of it (decision record 0264).
 */
export function plus(a: Texts, b: Texts): Texts {
  const isLost = (texts: Texts): boolean => texts.every(isRest);
  if (!isLost(a) && !isLost(b)) return joined(a, b);
  const rest = (texts: Texts): Texts => (texts.length === 0 ? [[]] : without(texts, isOfNobody));
  const made = joined(isLost(a) ? rest(a) : a, isLost(b) ? rest(b) : b);
  return under(made, OF_NO_RECORD.flatMap(conditionsOf));
}

/** What stands between two texts that are read together (`pairsOf`), which no text of Apex holds. */
const BETWEEN = '\u0000';

/**
 * Each text of `a` with each text of `b` that it can go together with, as one text (decision record 0238): `joined` puts
 * them together, so two that are made under conditions that rule each other out are no pair. `pairOf` takes them apart.
 */
export const pairsOf = (a: Texts, b: Texts): Texts =>
  joined(joined(a, [[{ k: 'chars', text: BETWEEN, at: undefined }]]), b);

/** The two texts of a pair (`pairsOf`). What stands for the pairs beyond the first of many stands for both. */
export function pairOf(pair: Text): readonly [Text, Text] {
  const index = pair.findIndex((piece) => piece.k === 'chars' && piece.text === BETWEEN);
  return index < 0 ? [pair, pair] : [pair.slice(0, index), pair.slice(index + 1)];
}

/** Texts that are known to differ, and to be of no more forms and no more of a form than are followed. */
function alike(texts: readonly Text[]): Texts {
  TOLD_APART.set(texts, true);
  return texts;
}

/** Whether the conditions of the pieces of a text can hold at once. */
const canBe = (text: Text): boolean => text.every((piece) => piece.under === undefined) || canHold(conditionsOf(text));

const NO_RECORDS: ReadonlyMap<number, ReadonlySet<string>> = new Map();

/**
 * The variables that hold a record on which a text is made under a condition (decision record 0171), each with the
 * records it can hold then, in lower case: those that every such condition on the variable names.
 */
function recordsOf(text: Text): ReadonlyMap<number, ReadonlySet<string>> {
  let records: Map<number, ReadonlySet<string>> | undefined;
  for (const piece of text) {
    for (const condition of piece.under ?? []) {
      if (condition.record !== true || !condition.is) continue;
      const names = valuesOf(condition.values).folded;
      records ??= new Map();
      const known = records.get(condition.param);
      if (known === undefined) records.set(condition.param, names);
      else if (known !== names) records.set(condition.param, new Set([...known].filter((name) => names.has(name))));
    }
  }
  return records ?? NO_RECORDS;
}

/** What tells apart the conditions of a text that are on a parameter, and on no variable that holds a record. */
const onParameters = (text: Text): string =>
  text.some((piece) => piece.under !== undefined)
    ? conditionsOf(text)
        .filter((condition) => condition.record !== true)
        .map(conditionKey)
        .join('\n')
    : '';

/**
 * What stands for the texts of one form that a text is not put together with (decision record 0220): a text of the
 * form with a part that is not known where metadata holds the characters. It is under no condition on a variable that
 * holds a record, since another text of the form is made of another record, and under the conditions on parameters
 * that every text of the form is made under: what such a condition rules out goes with no text of the form.
 */
function standIn(texts: readonly Text[]): Text {
  const [first = []] = texts;
  const rest = first.map((piece): Piece =>
    isHeld(piece) ? { k: 'hole', at: piece.at, of: 'text' } : unconditioned(piece),
  );
  let shared: Map<string, Condition> | undefined;
  for (const text of texts) {
    const own = new Map<string, Condition>();
    for (const piece of text) {
      for (const condition of piece.under ?? []) {
        if (condition.record !== true) own.set(conditionKey(condition), condition);
      }
    }
    if (shared === undefined) shared = own;
    else for (const key of [...shared.keys()]) if (!own.has(key)) shared.delete(key);
    if (shared.size === 0) return rest;
  }
  return under([rest], [...(shared?.values() ?? [])])[0] ?? rest;
}

/** The texts of one form of a value (`formOf`). */
interface Form {
  /** The texts, by their number in the value, in their order. */
  readonly texts: readonly number[];
  /** The variables that hold a record on which one of the texts is made under a condition. */
  readonly on: ReadonlySet<number>;
  /** Those on which each of the texts is made under a condition. */
  readonly onEach: ReadonlySet<number>;
  /** What stands for the texts (`standIn`). */
  readonly standIn: Text;
}

/** A value as `paired` reads it: its texts by form, and what ties each to the texts of another value. */
interface Side {
  /** Of each text, the variables that hold a record on which it is made under a condition, with their records. */
  readonly records: readonly ReadonlyMap<number, ReadonlySet<string>>[];
  readonly forms: readonly Form[];
}

/** The values that were read so. Nothing changes a value once it is made. */
const SIDES = notesOn<Texts, Side>();

function sideOf(texts: Texts): Side {
  const known = SIDES.get(texts);
  if (known !== undefined) return known;
  const records = texts.map(recordsOf);
  const telling = tellingOf(texts.length);
  const numbers = new Map<string, number>();
  const forms: { readonly texts: number[]; readonly on: Set<number>; onEach: Set<number> | undefined }[] = [];
  texts.forEach((text, index) => {
    const key = telling.formOf(text, telling.keyOf(text));
    const number = numbers.get(key) ?? forms.length;
    if (number === forms.length) {
      numbers.set(key, number);
      forms.push({ texts: [], on: new Set(), onEach: undefined });
    }
    const form = forms[number];
    if (form === undefined) return;
    form.texts.push(index);
    const own = records[index] ?? NO_RECORDS;
    for (const variable of own.keys()) form.on.add(variable);
    if (form.onEach === undefined) form.onEach = new Set(own.keys());
    else for (const variable of [...form.onEach]) if (!own.has(variable)) form.onEach.delete(variable);
  });
  const side: Side = {
    records,
    forms: forms.map((form) => ({
      texts: form.texts,
      on: form.on,
      onEach: form.onEach ?? new Set<number>(),
      standIn: standIn(form.texts.map((index) => texts[index] ?? [])),
    })),
  };
  SIDES.set(texts, side);
  return side;
}

/** Whether no variable of `on` is one that `records` names. */
const apart = (on: ReadonlySet<number>, records: ReadonlyMap<number, ReadonlySet<string>>): boolean => {
  for (const variable of on) if (records.has(variable)) return false;
  return true;
};

/**
 * How many pairs of a text of one form and a text of another one variable ties, counted as far as `most`: a pair once
 * for each record that both texts name.
 */
function pairsTiedBy(left: Side, mine: Form, right: Side, theirs: Form, variable: number, most: number): number {
  const named = new Map<string, number>();
  for (const one of mine.texts) {
    for (const name of left.records[one]?.get(variable) ?? []) named.set(name, (named.get(name) ?? 0) + 1);
  }
  let count = 0;
  for (const other of theirs.texts) {
    for (const name of right.records[other]?.get(variable) ?? []) {
      count += named.get(name) ?? 0;
      if (count >= most) return count;
    }
  }
  return count;
}

/**
 * The pairs of a text of one form and a text of another that a variable that holds a record can tie: both are made
 * under a condition on the variable, and one record fits both. Not `whole` where they are more than `MOST_PAIRS`, or
 * take more than `MOST_STEPS` steps to find: then the pairs are the first of them, and the texts are not held apart by
 * their records.
 */
function tiedPairs(
  left: Side,
  mine: Form,
  right: Side,
  theirs: Form,
): { readonly pairs: readonly (readonly [number, number])[]; readonly whole: boolean } {
  const pairs: (readonly [number, number])[] = [];
  // Two forms that no variable ties have no such pair.
  if (![...mine.on].some((variable) => theirs.on.has(variable))) return { pairs, whole: true };
  // A variable on which each text of both forms is made under a condition ties every pair that can be made: the one
  // that names the fewest records says them all, and the others are not asked. A condition that names the places where
  // the objects of a class are made, or the calls that give them a text, names as many for each text as there are
  // (decision record 0261). Of two that name as many, the one that ties fewer pairs is asked: a record of its own for
  // each text, not the one place that makes every object.
  let only: number | undefined;
  let fewest = Infinity;
  let tiedByOnly: number | undefined;
  for (const variable of mine.onEach) {
    if (!theirs.onEach.has(variable)) continue;
    let count = 0;
    for (const other of theirs.texts) count += right.records[other]?.get(variable)?.size ?? 0;
    if (count > fewest) continue;
    if (count < fewest || only === undefined) {
      [only, fewest, tiedByOnly] = [variable, count, undefined];
      continue;
    }
    tiedByOnly ??= pairsTiedBy(left, mine, right, theirs, only, Infinity);
    const tied = pairsTiedBy(left, mine, right, theirs, variable, tiedByOnly);
    if (tied < tiedByOnly) [only, tiedByOnly] = [variable, tied];
  }
  const ties = (variable: number, on: ReadonlySet<number>): boolean =>
    only === undefined ? on.has(variable) : variable === only;
  let steps = 0;
  // The texts of the second form by such a variable and a record it can hold.
  const byRecord = new Map<string, number[]>();
  for (const other of theirs.texts) {
    for (const [variable, names] of right.records[other] ?? NO_RECORDS) {
      if (!ties(variable, mine.on)) continue;
      steps += names.size;
      if (steps > MOST_STEPS) return { pairs, whole: false };
      for (const name of names) {
        const key = `${String(variable)} ${name}`;
        const tied = byRecord.get(key);
        if (tied === undefined) byRecord.set(key, [other]);
        else tied.push(other);
      }
    }
  }
  for (const one of mine.texts) {
    const others = new Set<number>();
    for (const [variable, names] of left.records[one] ?? NO_RECORDS) {
      if (!ties(variable, theirs.on)) continue;
      for (const name of names) {
        const tied = byRecord.get(`${String(variable)} ${name}`) ?? [];
        steps += 1 + tied.length;
        if (steps > MOST_STEPS) return { pairs, whole: false };
        for (const other of tied) others.add(other);
      }
    }
    for (const other of [...others].sort((a, b) => a - b)) {
      if (pairs.length === MOST_HELD) return { pairs, whole: false };
      pairs.push([one, other]);
    }
  }
  return { pairs, whole: true };
}

/**
 * Each text of `first` followed by texts of `second`, where they are more than `MOST_PAIRS` pairs (decision record
 * 0220), by the forms of the two values. The texts of two forms that are `MOST_PAIRS` pairs or fewer go each with each,
 * as before: so does a text that is alone of its form with every text of the other value. Of two forms of more pairs:
 * - Two texts made under a condition on the same variable that holds a record go together wherever one record makes
 *   both, as each with each gives them: the first `MOST_PAIRS` of such pairs (`tiedPairs`).
 * - A text goes beside what stands for the texts of the other form (`standIn`), a part that is not known where
 *   metadata holds the characters, unless every pair that a record ties was made and the text is made under a
 *   condition on a variable on which each text of the other form is made under one too: then the pairs that were made
 *   are all that each with each gives of it.
 *
 * So each text of either value is followed under its own conditions, beside a part that is not known, and the texts
 * that metadata holds in one value are not held against those of the other, each with each. Once the texts made are
 * more than a value is followed as, or hold more pieces, no more are made, and the value is cut short (`cutShort`).
 */
function paired(first: Texts, second: Texts): Texts {
  const [left, right] = [sideOf(first), sideOf(second)];
  const made = new Made();
  /**
   * Keeps a text whose conditions can hold at once, and says whether the texts are now more than a value is followed
   * with. That is asked after each text, not after the texts of two forms: one text can hold as many pieces as a
   * value is followed with, and as many texts of that length as two forms make are not made first.
   */
  const put = (start: Text | undefined, end: Text | undefined): boolean => {
    const text: Text = [...(start ?? []), ...(end ?? [])];
    if (canBe(text)) made.add(settled(text));
    return made.full();
  };
  for (const mine of left.forms) {
    for (const theirs of right.forms) {
      if (mine.texts.length * theirs.texts.length <= mostOf(mine.texts.length === 1 || theirs.texts.length === 1)) {
        for (const one of mine.texts) {
          for (const other of theirs.texts) if (put(first[one], second[other])) return cutShort(made.texts);
        }
        continue;
      }
      const tied = tiedPairs(left, mine, right, theirs);
      for (const [one, other] of tied.pairs) if (put(first[one], second[other])) return cutShort(made.texts);
      for (const one of mine.texts) {
        if (!tied.whole || apart(theirs.onEach, left.records[one] ?? NO_RECORDS)) {
          if (put(first[one], theirs.standIn)) return cutShort(made.texts);
        }
      }
      for (const other of theirs.texts) {
        if (!tied.whole || apart(mine.onEach, right.records[other] ?? NO_RECORDS)) {
          if (put(mine.standIn, second[other])) return cutShort(made.texts);
        }
      }
    }
  }
  return distinct(made.texts);
}

/**
 * The texts as a variable declared before a loop keeps them from one round to the next: without the conditions on the
 * variables that hold a record and that the loop declares, numbered `from` on, which hold another record at each round
 * (decision record 0171). A text a round makes can go with a text another round makes. A condition on a parameter
 * stays, whatever its number.
 */
export function ofEveryRound(texts: Texts, from: number): Texts {
  const isOfRounds = (condition: Condition): boolean => condition.record === true && condition.param >= from;
  return texts.some((text) => text.some((piece) => isOfLoop(piece, from)))
    ? distinct(texts.map((text) => textWithout(ofRounds(text, from), isOfRounds)))
    : without(texts, isOfRounds);
}

/** Whether a piece stands for each item of a list that a loop goes through, whose variable has a number `from` on. */
const isOfLoop = (piece: Piece, from: number): boolean =>
  piece.k === 'hole' && piece.loop !== undefined && piece.loop >= from;

/**
 * A way of a list to which a loop adds something of each item of a list that a call or a variable of a class gives, as
 * `for (String name : names) fields.add(prefix + name)` does: after the loop it holds that of every item (decision
 * record 0259). An item that is made of more than the characters of the code beside it stays as one round makes it.
 */
function ofRounds(text: Text, from: number): Text {
  if (!text.some(isItem)) return text;
  const { before, items } = partsOf(text);
  const itemOf = (item: Text): Text => {
    const at = item.findIndex((piece) => isOfLoop(piece, from));
    const piece = item[at];
    if (piece?.k !== 'hole' || piece.spread !== 'each') return item;
    const key = pieceKey(piece);
    const isItself = (one: Piece): boolean => one === piece || (one.k === 'hole' && pieceKey(one) === key);
    const isBeside = (one: Piece): boolean =>
      isItself(one) || (one.k === 'chars' && one.only === piece.only && one.off === piece.off);
    if (!item.every(isBeside)) return item;
    const { loop, changed, without, wraps = [], ...hole } = piece;
    if (loop === undefined) return item;
    const plain = (pieces: Text): Text => pieces.map((one) => (isItself(one) ? ITSELF : inWhole(unconditioned(one))));
    const value = valuesUnder(item, isOfValue(loop, []).param);
    const wrap: Wrap = {
      ...(value === undefined ? {} : { values: value }),
      ...(without === undefined ? {} : { without }),
      ...(changed === undefined ? {} : { changed }),
      before: plain(item.slice(0, at)),
      after: plain(item.slice(at + 1)),
    };
    const isPlain = item.length === 1 && [changed, without, value].every((one) => one === undefined);
    const all = isPlain ? wraps : [...wraps, wrap];
    return [{ ...hole, spread: 'list', ...(all.length === 0 ? {} : { wraps: all }) }];
  };
  return [...before, ...listOf(items.map(itemOf))];
}

/** The records that the conditions of a text with a number leave, all together: `undefined` where there is none. */
function valuesUnder(text: Text, number: number): readonly string[] | undefined {
  const all = conditionsOf(text).filter(({ param, record, is }) => record === true && is && param === number);
  const [first, ...others] = all.map(({ values }) => values);
  const sets = others.map((values) => new Set(values.map(lower)));
  return sets.length === 0 ? first : first?.filter((name) => sets.every((set) => set.has(lower(name))));
}

/** The texts without the conditions that are `own`. */
function without(texts: Texts, own: (condition: Condition) => boolean): Texts {
  if (!texts.some((text) => holdsOne(text, own))) return texts;
  return distinct(texts.map((text) => textWithout(text, own)));
}

/** Whether a piece of a text is made under a condition that is one of `own`. */
const holdsOne = (text: Text, own: (condition: Condition) => boolean): boolean =>
  text.some((piece) => piece.under?.some(own) === true || piece.only?.some(own) === true);

/** A text without the conditions that are `own`. */
function textWithout(text: Text, own: (condition: Condition) => boolean): Text {
  if (!holdsOne(text, own)) return text;
  const lists = new Map<readonly Condition[], readonly Condition[]>();
  const left = (conditions: readonly Condition[]): readonly Condition[] => {
    const kept = lists.get(conditions) ?? conditions.filter((condition) => !own(condition));
    lists.set(conditions, kept);
    return kept;
  };
  return text.map((piece) => {
    if (piece.under?.some(own) !== true && piece.only?.some(own) !== true) return piece;
    const { under: conditions = [], only, ...rest } = piece;
    const kept = left(conditions);
    return writtenAs(piece, {
      ...rest,
      ...(kept.length === 0 ? {} : { under: kept }),
      ...(only === undefined ? {} : { only: left(only) }),
    });
  });
}

/** The texts of a value that is one of several. */
export function either(all: readonly Texts[]): Texts {
  const [first] = all;
  // A value that every way leaves as it was is that value: it is not told apart again (decision record 0220).
  if (first !== undefined && TOLD_APART.get(first) === true && all.every((one) => one === first)) return first;
  return distinct(all.flat());
}

/** Whether a condition on a parameter says whether it is `null` (decision record 0242). */
const isOfNull = (condition: Condition): boolean => condition.record !== true && condition.values.includes(NO_TEXT);

/** The conditions of a way beside one that gives `null` (`eitherUnder`): those that say nothing of `null`. */
const besideNull = (conditions: readonly Condition[]): readonly Condition[] =>
  conditions.some(isOfNull) ? conditions.filter((condition) => !isOfNull(condition)) : conditions;

/** The texts without the conditions that say whether a parameter is `null`. */
export const withoutNull = (texts: Texts): Texts => without(texts, isOfNull);

/**
 * The texts of a value that is one of several, each made under the conditions of its way (decision record 0170). A way
 * that gives `null` leaves no text, so where a call gives `null`, nothing would be left of what the code makes of the
 * value and of others, and the names of the others would be lost. Beside such a way, the others keep no condition that
 * says whether a parameter is `null` (decision record 0242).
 */
export function eitherUnder(ways: readonly { readonly texts: Texts; readonly under: readonly Condition[] }[]): Texts {
  const hasNull = ways.some((way) => way.texts.length === 0);
  const made = ways.map((way) => under(way.texts, hasNull ? besideNull(way.under) : way.under));
  // A text that a way cannot have, as one of a record that the code goes another way for (decision record 0255). Where
  // nothing would be left, the code does not come here as far as is known, and nothing is told apart.
  const able = made.map((texts, index) =>
    ways[index]?.under.length !== 0
      ? texts.filter(canBe)
      : texts.some(isOfNoRecord)
        ? texts.filter((text) => !isOfNoRecord(text))
        : texts,
  );
  return either(able.every((texts) => texts.length === 0) ? made : able);
}

/** Whether some texts of a value are left out. */
export const leavesOut = (texts: Texts): boolean =>
  texts.some((text) => text.some((piece) => piece.k === 'hole' && piece.others === true));

/**
 * What a call makes of the texts of a method (`usedAt`), where some are left out: the part that stands for them has no
 * place, and stands at `place`, where the call gives a text or a list (decision record 0233).
 */
export function othersAt(texts: Texts, place: Pos): Texts {
  const isOthers = (piece: Piece): boolean => piece.k === 'hole' && piece.others === true && piece.at === undefined;
  if (!texts.some((text) => text.some(isOthers))) return texts;
  return texts.map((text) => text.map((piece) => (isOthers(piece) ? { ...piece, at: place } : piece)));
}

/**
 * What a call says of the texts of an argument: `whole` where they are every text it can be, and never one that is not
 * known (decision record 0170), and `handed` where it is a parameter of the caller, as it is (decision record 0230).
 * Nothing where it can be a text they do not show, such as `null`. Where it is put together of texts that are every one
 * they can be and others, as `'Tint_' + name`, `likes` has the parts, `undefined` for what is not known (decision record
 * 0263): every text it can be is of that form, or of one of several. Of a variable of a class those are the texts that
 * code gives it, and it can be `null`. `held` is the number of a variable that an object keeps as it is made: what the
 * method makes only of some texts goes with the objects that hold one of them.
 */
export type Shown = 'whole' | 'handed' | { readonly likes?: readonly Like[]; readonly held?: number } | undefined;

/** The parts of a text in a row, `undefined` for one that is not known, or `null` for a value that is `null` (`Shown`). */
export type Like = readonly (string | undefined)[] | null;

/** Whether a text can be one of the form `like` (`Shown`), of which the letters have the case that is written unless `folds`. */
function isLike(text: string, like: NonNullable<Like>, folds: boolean): boolean {
  if (![text, ...like].every((one) => one === undefined || isPlain(one))) return true;
  const form = like.map((one) => (one === undefined ? '[^]*' : one.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))).join('');
  return new RegExp(`^${form}$`, folds ? 'i' : '').test(text);
}

/** Whether a condition can hold where a call gives its parameter a text of the form `like`. */
const canHoldFor = (condition: Condition, like: Like): boolean =>
  like === null
    ? holdsForNull(condition)
    : !condition.is ||
      condition.ofText === true ||
      condition.values.some((one) => isLike(one, like, condition.folded || condition.asked === true));

/**
 * The texts that a call gives a parameter, as the method makes them of what the call gives it: an item of a list, or a text
 * that methods change. A part that is not known for that reason stands at the argument, `place`, and so does a text that
 * is empty, which keeps a mark there as one that the call gives as it is (`Resolver.handed`).
 */
function givenAt(texts: Texts, place: Pos | undefined, at: Pos): Texts {
  const made = placed(texts, place ?? at);
  if (place === undefined) return made;
  return made.map((text) => (text.length === 0 ? [{ k: 'chars', text: '', at: place }] : text));
}

/**
 * The texts of a constant or of what a method gives back, as the member that uses them has them: every character
 * stands at `at`, and the text a parameter stands for is the text the call gives (`args`). `shown` says of each
 * argument what its texts show: only one that they show whole rules a way of the method out (decision record 0170), and
 * for one that is a parameter of the caller its calls choose in turn. `stands`, where it is given, says of each argument whether its texts
 * stand in the text, or whether it only chooses the ways, as a flag that a use of a method is read again with (decision
 * record 0173), and leaves a part that is not known. `places` are the places of the arguments, where a call that reads the
 * use of a text again gives them (`givenAt`).
 */
export function usedAt(
  texts: Texts,
  at: Pos,
  args: readonly (Given | undefined)[] = [],
  shown: readonly Shown[] = [],
  stands?: readonly boolean[],
  heldLists: HeldLists = () => undefined,
  places: readonly (Pos | undefined)[] = [],
): Texts {
  const tied = tiedArgs(texts, args);
  const made = usedWith(texts, at, tied ?? args, shown, stands, heldLists, places);
  // A part that goes with one of several texts of an argument that stands once is tied too (`partAt`).
  const isUntied = tied === undefined && !made.some(isFolded);
  return isUntied ? made : without(made, isTie);
}

/** The loops of which more than one part of a text stands for the item of a round (`Piece.loop`). */
function roundsIn(text: Text): ReadonlySet<number> {
  let once: Set<number> | undefined;
  let more: Set<number> | undefined;
  for (const piece of text) {
    if (piece.k !== 'hole' || piece.loop === undefined || !isRoundOf(piece, piece.loop)) continue;
    if (once?.has(piece.loop) === true) more = (more ?? new Set()).add(piece.loop);
    once = (once ?? new Set()).add(piece.loop);
  }
  return more ?? NO_LOOPS;
}
const NO_LOOPS: ReadonlySet<number> = new Set();

/** Whether a part of a text stands for the item of a round of a loop, and which round is not said yet. */
const isRoundOf = (piece: Piece, loop: number): piece is Hole =>
  piece.k === 'hole' && piece.loop === loop && piece.spread === 'each' && piece.nth === undefined;

/**
 * A text of which several parts stand for the item of one round of a loop, as the key and the value of an entry of a map
 * (decision record 0259), as one text for each round, whose parts say which it is: so each item goes with itself alone.
 * Without a list, nothing says which items of the parts go together.
 */
function byRound(text: Text, loop: number, list: Texts | undefined): Text[] {
  if (list === undefined) return [text.map((piece) => (isRoundOf(piece, loop) ? outOfLoop(piece) : piece))];
  return list.flatMap((way, index) => {
    const { before, items } = partsOf(way);
    const rounds = [...(before.length === 0 ? [] : [-1]), ...items.keys()];
    return rounds.map((round) =>
      text.map((piece): Piece => (isRoundOf(piece, loop) ? { ...piece, nth: [index, round] as const } : piece)),
    );
  });
}

/** A part that stands for each item of a list, and not for that of a round (`inLoopOf`). */
function outOfLoop(piece: Hole): Piece {
  const { loop, ...rest } = piece;
  return loop === undefined ? piece : rest;
}

/**
 * Whether the items that several parts of a text stand for in one round are of one place: they are of one list, or of
 * lists with as many items each, all of them known, which the code goes through by one number (`counterOf`).
 */
function isOfOnePlace(parts: readonly Hole[], lists: readonly (Texts | null | undefined)[]): boolean {
  const [first, ...others] = parts;
  const isSame = ({ param, variable, key, through }: Hole): boolean =>
    param === first?.param && variable === first?.variable && key === first?.key && through === first?.through;
  if (others.every(isSame)) return true;
  const sizes = lists.map((list) => {
    const [way, more] = list ?? [];
    const isPlaced = way !== undefined && more === undefined && !isFolded(way) && !way.some(isSomewhere);
    const items = isPlaced ? partsOf(way) : undefined;
    return items === undefined || items.before.length > 0 ? undefined : items.items.length;
  });
  return sizes.every((size) => size !== undefined && size === sizes[0]);
}

/** What stands for a part of a text at the round of a loop that it is of (`byRound`). */
function atRound(list: Texts, piece: Hole, [index, round]: readonly [number, number]): Texts {
  const { before, items } = partsOf(list[index] ?? []);
  const one = round < 0 ? before : [ITEM, ...(items[round] ?? [])];
  const { loop = 0 } = piece;
  return spreadOf([one], piece).map((item) => inLoopOf(item, loop));
}

/** The number of the variable that a condition ties the texts of an argument by (`tiedArgs`): no variable has it. */
const tieOf = (param: number): number => -1 - param;
const isTie = (condition: Condition): boolean =>
  condition.record === true && condition.param < 0 && condition.param > NOBODY;

/**
 * The arguments, where a text of the method uses a parameter more than once, as `'SELECT ' + String.join(fields.get(name),
 * ',') + ' FROM ' + name` does, of which the call gives one of several texts: each text of the argument is made under a
 * condition of its own, so that it goes with itself, and as a key with the list of that key, and with no other text of
 * the argument (decision record 0239). `undefined` where no text does.
 */
function tiedArgs(texts: Texts, args: readonly (Given | undefined)[]): readonly (Given | undefined)[] | undefined {
  const several = args.flatMap((given, param) => (typeof given === 'object' && given.length > 1 ? [param] : []));
  if (several.length === 0) return undefined;
  const timesIn = (text: Text, param: number): number =>
    text.reduce((before, piece) => {
      // A part that the parameter says whether to leave out goes with the text it is given beside (`partAt`).
      const count = before + (piece.only?.some((one) => one.record !== true && one.param === param) === true ? 1 : 0);
      if (piece.k !== 'hole') return count;
      const isKey = piece.key !== undefined && paramOfKey(piece.key) === param;
      const between = [
        ...(typeof piece.spread === 'object' ? piece.spread.between : []),
        ...(piece.entry?.at?.keys ?? []),
      ];
      return between.reduce(
        (sum, one) => sum + timesIn(one, param),
        count + (piece.param === param ? 1 : 0) + (isKey ? 1 : 0),
      );
    }, 0);
  const tied = new Set(several.filter((param) => texts.some((text) => timesIn(text, param) > 1)));
  if (tied.size === 0) return undefined;
  return args.map((given, param) =>
    typeof given !== 'object' || !tied.has(param)
      ? given
      : given.flatMap((text, index) =>
          under(
            // An empty list, or an empty text, goes with itself as well.
            [text.length === 0 ? [EMPTY] : text],
            [{ param: tieOf(param), record: true, is: true, values: [String(index)], folded: true }],
          ),
        ),
  );
}

/** `usedAt` with the arguments as they are. */
function usedWith(
  texts: Texts,
  at: Pos,
  args: readonly (Given | undefined)[],
  shown: readonly Shown[],
  stands: readonly boolean[] | undefined,
  heldLists: HeldLists,
  places: readonly (Pos | undefined)[],
): Texts {
  // What a call makes of the conditions of a text depends on those conditions alone, and what it gives a parameter on
  // the argument and on the way the method reads it: each is worked out once, not for each text of many (decision
  // record 0220).
  const fitted = new Map<string, ReturnType<typeof fitting>>();
  const given = new Map<Texts | undefined, Map<string, Texts>>();
  const fillOf = (piece: Extract<Piece, { k: 'hole' }>, from: Texts | undefined, text: Text): Texts => {
    const { spread, changed, wraps, nth, without = '' } = piece;
    const param = paramFor(piece);
    const place = param === undefined ? undefined : places[param];
    // What a change takes from the text a call gives, once the list of a variable of the class gives less than the change
    // takes away, is for the call to say: it is not known there because of what the call gives.
    const edge = param ?? (changed === undefined ? undefined : paramWithPlace(text, places));
    // A value that is `null` leaves the rest of the text as it is: Apex puts the word in its place (decision record 0242).
    const isPart = from?.length === 0 && spread === undefined && text.length > 1;
    const how = `${String(isPart)} ${without} ${piece.of} ${String(param)} ${String(edge)} ${spread === undefined || typeof spread === 'string' ? String(spread) : JSON.stringify(spread)}${wraps === undefined ? '' : JSON.stringify({ wraps })}${piece.cut === undefined ? '' : JSON.stringify({ cut: piece.cut })}${piece.entry === undefined ? '' : JSON.stringify(piece.entry)}${nth === undefined ? '' : `round ${nth.join(' ')} of ${String(piece.loop)}`}${changed === undefined ? '' : JSON.stringify(changed)}`;
    const known = given.get(from)?.get(how);
    if (known !== undefined) return known;
    // A list the call gives a parameter that is a list, its items, or what `String.join` makes of it (decision record
    // 0219).
    const made =
      from === undefined
        ? [holeText(at, piece.of)]
        : madeLater(
            isPart ? [noneText(undefined)] : nth === undefined ? spreadOf(from, piece) : atRound(from, piece, nth),
            changed,
            edge === undefined ? undefined : places[edge],
          );
    const fill = from === undefined || spread === 'list' ? made : givenAt(made, place, at);
    given.set(from, (given.get(from) ?? new Map<string, Texts>()).set(how, fill));
    return fill;
  };
  const lists = new Map<string, Texts | null | undefined>();
  /** The list of a variable of a class (decision record 0235), worked out once where the call has no say in the key. */
  const heldBy = (variable: number, { key, through }: Extract<Piece, { readonly k: 'hole' }>, argOf: ArgOf) => {
    if (key !== undefined && paramOfKey(key) !== undefined) return heldLists(variable, key, argOf, at, through);
    const id = JSON.stringify([variable, key, through]);
    if (!lists.has(id)) lists.set(id, heldLists(variable, key, argOf, at, through));
    return lists.get(id);
  };
  // The texts of a method mostly share the parts that a call can leave out, and what the call gives there.
  const parts = new Map<readonly Condition[], Part>();
  const inParts = new Map<Texts, Map<readonly Condition[], Texts>>();
  const inPart = (fill: Texts, only: readonly Condition[]): Texts => {
    const known = inParts.get(fill)?.get(only);
    if (known !== undefined) return known;
    const made = fill.map((one) => one.map((piece) => writtenAs(piece, { ...piece, only })));
    inParts.set(fill, (inParts.get(fill) ?? new Map<readonly Condition[], Texts>()).set(only, made));
    return made;
  };
  // They share their pieces as well, which the text at the call shares still.
  const ofCalls = new Map<Piece, Map<Part, Piece>>();
  const ofCall = (piece: Piece, part: Part): Piece => {
    if (piece.only === undefined) return piece;
    const known = ofCalls.get(piece)?.get(part);
    if (known !== undefined) return known;
    const made = writtenAs(piece, { ...inWhole(piece), ...part });
    ofCalls.set(piece, (ofCalls.get(piece) ?? new Map<Part, Piece>()).set(part, made));
    return made;
  };
  const moved = new Map<Piece, Piece>();
  /** What the call makes of a text: nothing where it cannot make the text. */
  const useOf = (text: Text): readonly Use[] => {
    const conditions = onParameters(text);
    if (!fitted.has(conditions)) fitted.set(conditions, fitting(text, args, shown));
    const fits = fitted.get(conditions) ?? null;
    if (fits === null) return [];
    const argOf = (param: number): Given | undefined => (fits.args.has(param) ? fits.args.get(param) : args[param]);
    const listGiven = (param: number, key: string | undefined): Texts | null | undefined => {
      const arg = argOf(param);
      return typeof arg === 'function' ? arg(key ?? '', argOf) : arg;
    };
    /**
     * What stands for a piece at the call: `undefined` where the piece is no parameter and no variable of a class, and
     * `null` for a list that a map lacks.
     */
    const givenTo = (piece: Hole): Texts | null | undefined =>
      piece.variable !== undefined
        ? heldBy(piece.variable, piece, argOf)
        : piece.param === undefined
          ? undefined
          : listGiven(piece.param, piece.key);
    for (const loop of roundsIn(text)) {
      const rounds = text.flatMap((piece) => (isRoundOf(piece, loop) ? [piece] : []));
      const own = rounds.map(givenTo);
      const [list] = own;
      if (list === undefined || list === null) continue;
      const made = byRound(text, loop, isOfOnePlace(rounds, own) ? list : undefined);
      const less = made.length > 0 ? undefined : withoutEmpty(text, (piece) => isRoundOf(piece, loop));
      return (less === undefined ? made : [less]).flatMap(useOf);
    }
    const fillAt = (piece: Piece): Texts | null | undefined => {
      if (piece.k !== 'hole' || (piece.param === undefined && piece.variable === undefined)) return undefined;
      const from = givenTo(piece);
      // The map holds no list of the key: `get` gives `null`, on which the method does nothing.
      if (from === null) return null;
      // An argument that only chooses the ways, as a flag (decision record 0173), leaves a part that is not known.
      const enters = piece.param === undefined || stands === undefined || stands[piece.param] === true;
      const fill = enters ? from : undefined;
      const withGiven = (within: Texts): Texts =>
        within.flatMap((one) =>
          filled(
            one,
            one.map((part) => fillAt(part) ?? undefined),
            at,
            moved,
          ),
        );
      const { entry } = piece;
      if (entry?.at !== undefined) {
        const keys = withGiven(entry.at.keys);
        return fillOf({ ...piece, entry: { ...entry, at: { ...entry.at, keys } } }, fill, text);
      }
      if (typeof piece.spread !== 'object') return ofAskedRound(fillOf(piece, fill, text), piece, text);
      // What the method puts between the items of a list is the method's, but for its parameters (decision record 0234).
      return fillOf({ ...piece, spread: { between: withGiven(piece.spread.between) } }, fill, text);
    };
    const fills: (Texts | undefined)[] = [];
    for (const piece of text) {
      const fill = fillAt(piece);
      if (fill === null) return [];
      fills.push(fill);
    }
    const less = withoutEmpty(text, (_, index) => fills[index]?.length === 0);
    if (less !== undefined) return useOf(less);
    // An item of a list that is `null` is none, as where the method itself puts it into the list (`asItem`).
    for (const index of text.keys()) {
      const fill = fills[index + 1];
      if (!isItem(text[index]) || fill?.length !== 1 || !fill.every(isNull)) continue;
      if (text[index + 2] !== undefined && !isItem(text[index + 2])) continue;
      fills[index] = [[]];
      fills[index + 1] = [[]];
    }
    const makes = fills.reduce((count, fill) => count * (fill?.length ?? 1), 1);
    // What one call of a constructor ties together stays so wherever a text of it is used (`OF_ONE_OBJECT`).
    const together = conditionsOf(text).filter(isOfOneObject);
    const kept = together.length === 0 ? fits.under : [...fits.under, ...together];
    if (!isFolded(text)) return [{ text, fills, under: kept, makes }];
    // The parts of the text that the call leaves out, and those it can leave out (decision record 0255).
    const partsIn = text.map((piece): Part => {
      if (piece.only === undefined) return partOf(piece);
      const part = parts.get(piece.only) ?? partAt(piece.only, args, shown);
      parts.set(piece.only, part);
      return part;
    });
    const filledAt = fills.map((fill, index) => {
      const part = partsIn[index] ?? {};
      if (fill === undefined) return undefined;
      if (part.off === true) return [holeText(at, 'text').map((one) => ({ ...one, ...part }))];
      return part.only === undefined ? fill : inPart(fill, part.only);
    });
    const own = text.map((piece, index) => ofCall(piece, partsIn[index] ?? {}));
    const none = columnsIn(text, ({ only }) => only !== undefined && parts.get(only)?.off === true);
    const isIn = (_: unknown, index: number): boolean => !none.has(index);
    return [{ text: own.filter(isIn), fills: filledAt.filter(isIn), under: kept, makes }];
  };
  const uses = texts.flatMap(useOf);
  const all = new Made();
  const add = (use: Use, made: Texts): void => {
    for (const text of under(made, use.under)) all.add(text);
  };
  if (uses.reduce((count, use) => count + use.makes, 0) <= mostOf(isOneEach(uses))) {
    for (const use of uses) {
      add(use, filled(use.text, use.fills, at, moved));
      if (all.full()) return cutShort(all.texts);
    }
    return distinct(all.texts);
  }
  // More texts than are put together each with each (decision record 0220), by the forms of the texts of the method,
  // as `paired` does: the texts of a form that the call makes `MOST_PAIRS` texts of or fewer take each text of the
  // arguments. A text of any other form takes each text of the forms of an argument that are few enough for that, and
  // what stands for the texts of its other forms, and what stands for the texts of the form of the method takes each
  // text of the arguments, once.
  const telling = tellingOf(uses.length);
  const byForm = new Map<string, Use[]>();
  for (const use of uses) {
    const form = telling.formOf(use.text, telling.keyOf(use.text));
    const known = byForm.get(form);
    if (known === undefined) byForm.set(form, [use]);
    else known.push(use);
  }
  const fewer = new Map<Texts, Map<number, { readonly texts: Texts; readonly whole: boolean }>>();
  const fewerOf = (fill: Texts, count: number): { readonly texts: Texts; readonly whole: boolean } => {
    const known = fewer.get(fill)?.get(count);
    if (known !== undefined) return known;
    const kept: Text[] = [];
    let whole = true;
    for (const form of sideOf(fill).forms) {
      if (form.texts.length * count <= mostOf(form.texts.length === 1 || count === 1)) {
        for (const index of form.texts) kept.push(fill[index] ?? []);
      } else {
        whole = false;
        kept.push(form.standIn);
      }
    }
    const less = { texts: distinct(kept), whole };
    fewer.set(
      fill,
      (fewer.get(fill) ?? new Map<number, { readonly texts: Texts; readonly whole: boolean }>()).set(count, less),
    );
    return less;
  };
  for (const of of byForm.values()) {
    // Once the texts made are more than a value is followed as, or hold more pieces, the value is cut short. That is
    // asked after each text of the method, as in `paired`: one text an argument gives can hold as many pieces.
    if (all.full()) return cutShort(all.texts);
    if (of.reduce((count, use) => count + use.makes, 0) <= mostOf(isOneEach(of))) {
      for (const use of of) {
        add(use, filled(use.text, use.fills, at, moved));
        if (all.full()) return cutShort(all.texts);
      }
      continue;
    }
    let whole = true;
    for (const use of of) {
      if (all.full()) return cutShort(all.texts);
      const less = use.fills.map((fill) => (fill === undefined ? undefined : fewerOf(fill, of.length)));
      whole &&= less.every((one) => one?.whole !== false);
      add(
        use,
        filled(
          use.text,
          less.map((one) => one?.texts),
          at,
          moved,
        ),
      );
    }
    for (const stood of whole ? [] : useOf(standIn(of.map((use) => use.text))))
      add(stood, filled(stood.text, stood.fills, at, moved));
  }
  return distinct(all.texts);
}

/** Whether the texts of a method make one text for each of them, or for each that one argument gives. */
const isOneEach = (uses: readonly Use[]): boolean =>
  uses.every((use) => use.makes <= 1) ||
  (uses.length === 1 && uses[0]?.fills.filter((fill) => fill !== undefined && fill.length !== 1).length === 1);

/** A text of a method that a call can make, with what the call gives where a parameter stands in it (`usedAt`). */
interface Use {
  readonly text: Text;
  /** Of each piece that a parameter stands for, the texts the call gives there. */
  readonly fills: readonly (Texts | undefined)[];
  /** The conditions on a parameter of the caller that the texts are made under (`fitting`). */
  readonly under: readonly Condition[];
  /** How many texts the call makes of it, each text of an argument with each of the others. */
  readonly makes: number;
}

/**
 * A text of a method as the member that uses it has it: every character stands at `at`, and where a parameter stands,
 * each text of `fills` for that piece. `movedAs` keeps what stands at `at` for a piece of the texts of the method.
 */
function filled(text: Text, fills: readonly (Texts | undefined)[], at: Pos, movedAs: Map<Piece, Piece>): Texts {
  let made: Texts = [[]];
  // The list a parameter is, among the items of another list (`appendedAll`), gives its items there: it is no item.
  const isAmongItems = (index: number): boolean => {
    const piece = text[index];
    return isItem(text[index - 1]) && piece?.k === 'hole' && piece.spread === 'list' && fills[index] !== undefined;
  };
  // The pieces that no fill stands for are put behind the texts together, not one after the other.
  let moving: Piece[] = [];
  const moveOn = (): void => {
    if (moving.length === 0) return;
    const [behind, isTold] = [moving, TOLD_APART.get(made) === true];
    const longer = made.map((start) => [...start, ...behind]);
    made = isTold ? alike(longer) : longer;
    moving = [];
  };
  text.forEach((piece, index) => {
    const fill = fills[index];
    if (fill !== undefined) {
      moveOn();
      made = isAmongItems(index) ? joined(made, fill.map(asItems)) : joinedList(made, fill, piece);
      return;
    }
    if (isAmongItems(index + 1)) return;
    const known = movedAs.get(piece);
    if (known !== undefined) {
      moving.push(known);
      return;
    }
    const moved: Piece =
      piece.k === 'chars'
        ? {
            ...{ k: 'chars', text: piece.text, at },
            ...(piece.held === undefined ? {} : { held: piece.held }),
            ...(piece.round === undefined ? {} : { round: piece.round }),
            ...(piece.none === undefined ? {} : { none: piece.none }),
            ...(piece.ofType === undefined ? {} : { ofType: piece.ofType }),
            ...(piece.marks === undefined ? {} : { marks: piece.marks }),
            ...partOf(piece),
          }
        : isItem(piece)
          ? { ...ITEM, ...partOf(piece) }
          : { k: 'hole', at, of: piece.of, ...(piece.fewer === true ? { fewer: true } : {}), ...partOf(piece) };
    movedAs.set(piece, moved);
    moving.push(moved);
  });
  moveOn();
  return trimmedBeside(made);
}

/** The first parameter of a text whose argument has a place. */
const paramWithPlace = (text: Text, places: readonly (Pos | undefined)[]): number | undefined =>
  text
    .map((piece) => (piece.k === 'hole' ? paramFor(piece) : undefined))
    .find((param) => param !== undefined && places[param] !== undefined);

/**
 * The texts once each part of them that a call or a variable of a class gives is there. A part of which `trim` left
 * nothing (`trims`) is no text at all where what stands beside it holds no white space to take away there. Otherwise it
 * is a part that is not known, and so is one beside another part of which nothing is left: once that is decided, what
 * is put beside it later says nothing of it.
 */
function trimmedBeside(texts: Texts): Texts {
  const isTrimming = (piece: Piece): boolean => piece.k === 'hole' && piece.trims !== undefined;
  if (!texts.some((text) => text.some(isTrimming))) return texts;
  /** Whether nothing stands behind or in front of a part that `trim` can take white space from. */
  const isDone = (beside: Text, white: RegExp): boolean => {
    const next = beside.find((one) => one.k !== 'hole' || one.trims === undefined);
    return next?.k === 'chars' ? next.text !== '' && !white.test(next.text) : next === undefined || next.item === true;
  };
  return texts.map((text) =>
    text.map((piece, index): Piece => {
      if (piece.k !== 'hole' || piece.trims === undefined) return piece;
      const { trims, at } = piece;
      if (trims !== 'end' && !isDone(text.slice(index + 1), /^\s/)) return unknownFor(piece);
      if (trims !== 'start' && !isDone(text.slice(0, index).reverse(), /\s$/)) return unknownFor(piece);
      return { k: 'chars', text: '', at, ...keptOf(piece) };
    }),
  );
}

/**
 * What a call that gives `args` makes of the conditions of a text that a method gives back (decision record 0170):
 * `null` where the call cannot make the text, as where it gives a parameter a value that a condition rules out, which
 * only an argument whose texts are every text it can be does (`whole`). Otherwise, by parameter, the texts the call
 * gives it that the conditions let through, `undefined` where none of them does and the argument can be another text
 * all the same, and the conditions on a parameter of the caller that the call gives as it is. A condition on a
 * parameter the call gives nothing known of says nothing.
 */
function fitting(
  text: Text,
  args: readonly (Given | undefined)[],
  shown: readonly Shown[],
): { readonly args: ReadonlyMap<number, Texts | undefined>; readonly under: readonly Condition[] } | null {
  // A condition on a variable that holds a record is the method's own: the call has no such variable, and a text it
  // gives back was made of the fields of one record already (decision record 0171).
  const conditions = conditionsOf(text).filter((condition) => condition.record !== true);
  const fits = new Map<number, Texts | undefined>();
  const caller: Condition[] = [];
  if (conditions.length === 0) return { args: fits, under: caller };
  const byParam = new Map<number, Condition[]>();
  for (const condition of conditions)
    byParam.set(condition.param, [...(byParam.get(condition.param) ?? []), condition]);
  for (const [param, all] of byParam) {
    const given = args[param];
    const shows = shown[param];
    const likes = typeof shows === 'object' ? shows.likes : undefined;
    if (likes?.some((like) => all.every((condition) => canHoldFor(condition, like))) === false) return null;
    if (given === undefined || typeof given === 'function') continue;
    const sure = shows === 'whole';
    const of = shows === 'handed' ? handedOn(given) : undefined;
    // The text of a record that the snapshot does not hold (`asked`): only a value that is known names such a record, or
    // one of a form that the name of no record has.
    const lacking = all.some(
      (condition) =>
        condition.asked === true &&
        !condition.is &&
        (likes === undefined ||
          likes.every((like) => like === null || condition.values.some((one) => isLike(one, like, true)))),
    );
    // A call that gives `null` gives no text, and `null` is one of the values only where the method asks for it.
    if (given.length === 0) {
      if (lacking || (sure && !all.every(holdsForNull))) return null;
      continue;
    }
    if (lacking && !sure && of === undefined) return null;
    // An item of a list (`ofItem`): each condition is on one of its own, and the text is made with every item.
    const ofItems = all.filter((condition) => condition.ofItem === true);
    if (sure && !ofItems.every((condition) => given.some((one) => holds(condition, one)))) return null;
    const ofWhole = all.filter((condition) => condition.ofItem !== true);
    const through = given.filter((one) => ofWhole.every((condition) => holds(condition, one)));
    if (through.length === 0) {
      // An argument that can be a text it does not show, as a variable that can be `null` or that a loop builds, rules
      // nothing out: the text is made with a text that is not known for the parameter.
      if (sure || (given.every(isOfRecord) && !ofWhole.every(holdsForNull))) return null;
      fits.set(param, undefined);
      continue;
    }
    fits.set(param, through);
    const held = typeof shows === 'object' ? shows.held : undefined;
    if (of !== undefined) caller.push(...all.map((condition) => ({ ...condition, param: of })));
    else if (held !== undefined) caller.push(...onHeld(ofWhole, held));
    // What the conditions let through is what the call gives here (decision record 0259): of the texts that records hold
    // in a field, or that a loop goes through, only `null` can be missing.
    else if (ofWhole.length > 0 && (sure || (given.every(isOfRecord) && !ofWhole.every(holdsForNull))))
      caller.push(...eitherOf(through));
  }
  return { args: fits, under: caller };
}

/** Conditions on a parameter, as ones on the variable of the class, by its number, whose text a call gives (`Shown`). */
const onHeld = (conditions: readonly Condition[], variable: number): readonly Condition[] =>
  conditions.flatMap(({ is, values, folded, asked, ofText }) => {
    if (ofText === true || values.includes(NO_TEXT)) return [];
    if (is) return [holdsOneOf(variable, values)];
    return asked === true ? [] : [holdsNoneOf(variable, values, folded)];
  });

/** What the conditions of some texts, of which one is made, leave of each variable together. */
function eitherOf([first = [], ...more]: Texts): readonly Condition[] {
  const all = more.map(conditionsOf);
  if (all.length === 0) return conditionsOf(first);
  return conditionsOf(first).flatMap((condition) => {
    const { param, record, is, folded, asked, ofItem, ofText } = condition;
    if (!is || asked === true || ofItem === true || ofText === true) return [];
    const others = all.map((conditions) =>
      conditions.filter((one) => one.param === param && one.record === record && one.is && one.folded === folded),
    );
    if (others.some((some) => some.length !== 1)) return [];
    return [{ ...condition, values: [...new Set([condition, ...others.flat()].flatMap((one) => one.values))] }];
  });
}

/**
 * Whether a text is one of a variable of the caller that holds a record of a custom metadata type, or an item of a list
 * that a loop goes through.
 */
const isOfRecord = (text: Text): boolean =>
  conditionsOf(text).some(({ record, is, param }) => record === true && is && param > 0);

/**
 * What a call that gives `args` makes of a part that a method can leave out of a text (`Part.only`, decision record
 * 0255): the part is off where the call gives a parameter a value that a condition of the part rules out, as `fitting`
 * says of a text. It stays one that can be left out where the call gives a parameter of the caller as it is, and where it
 * gives one of several texts, of which the condition lets some through: the part goes with those (`tiedArgs`).
 */
function partAt(conditions: readonly Condition[], args: readonly (Given | undefined)[], shown: readonly Shown[]): Part {
  const only: Condition[] = [];
  for (const condition of conditions) {
    const { param } = condition;
    const given = args[param];
    const shows = shown[param];
    const likes = typeof shows === 'object' ? shows.likes : undefined;
    if (condition.record !== true && likes?.some((like) => canHoldFor(condition, like)) === false) return { off: true };
    if (condition.record === true || given === undefined || typeof given === 'function') continue;
    const sure = shown[param] === 'whole';
    if (given.length === 0) {
      if (sure && !holdsForNull(condition)) return { off: true };
      continue;
    }
    const of = shown[param] === 'handed' ? handedOn(given) : undefined;
    if (of !== undefined) only.push({ ...condition, param: of });
    const through = given.flatMap((one, index) => (holds(condition, one) ? [String(index)] : []));
    if (through.length === 0 && sure) return { off: true };
    if (through.length > 0 && through.length < given.length)
      only.push({ param: tieOf(param), record: true, is: true, values: through, folded: true });
  }
  return { only };
}

/**
 * The parameter of the caller whose text is the only text of an argument, and not an item of the list it is, or, where
 * `as` is `list`, the parameter whose items are those of a list, each as it is.
 */
export function handedOn(given: Texts, as?: 'list'): number | undefined {
  const [only] = given;
  const piece = given.length === 1 && only?.length === 1 ? only[0] : undefined;
  if (piece?.k !== 'hole' || piece.changed !== undefined || piece.spread !== as) return undefined;
  if (as === 'list' && (piece.wraps !== undefined || piece.without !== undefined || piece.only !== undefined))
    return undefined;
  return piece.param ?? piece.arg;
}

/**
 * The values that the calls of a method give a parameter of it, as far as they are known, and whether every value is
 * (`all`, decision record 0230).
 */
export interface GivenValues {
  readonly values: readonly string[];
  readonly all: boolean;
  /** What else the calls give, of which a part is known, where nothing but that and `values` is (`Shown`). */
  readonly likes?: readonly Like[];
}

/**
 * What the member that is reported says itself of a variable of its object, each text known, and what stands for those
 * that its calls read, where they read some (`Piece.ofCalls`).
 */
export interface OwnHeld {
  readonly own: Texts;
  readonly left?: Text;
}

/**
 * The texts that the calls of the method that is reported can make, of those made under conditions on a parameter of it
 * (decision record 0230). `given` says what the calls give a parameter. Where not every value is known, only the text of
 * a record that the snapshot does not hold is left out, unless a call names such a record. `held` says what the member
 * says of a variable of its object, by its number: a text that asks it to hold another one is none of the member, but of
 * the calls that read what the variable holds.
 */
export function asCalled(
  texts: Texts,
  given: (param: number) => GivenValues,
  held: (variable: number) => OwnHeld | undefined = () => undefined,
): Texts {
  let left: Text | undefined;
  const isMet = (condition: Condition): boolean => {
    if (condition.record === true) {
      if (condition.ofHeld === true || !isOfOneObject(condition)) return true;
      const said = held(condition.param);
      if (said === undefined || said.own.some((one) => meets(one, [condition]))) return true;
      left ??= said.left;
      return false;
    }
    const { values, all, likes = [] } = given(condition.param);
    const isOfAny = condition.is || condition.asked !== true;
    if (!all && likes.length === 0 && isOfAny) return true;
    return (
      values.some((value) => holdsFor(condition, value)) ||
      (isOfAny && likes.some((like) => canHoldFor(condition, like)))
    );
  };
  const made = texts.filter((text) => conditionsOf(text).every(isMet));
  if (made.length === 0 && left !== undefined) return [left];
  if (!made.some(isFolded)) return made;
  // A part that no call makes is left out of the text (decision record 0255).
  return made.map((text) => withoutParts(text, (only) => !only.every(isMet)));
}

/** The place of the character `index` of a piece of characters. */
const placeIn = (piece: Extract<Piece, { k: 'chars' }>, index: number): Pos | undefined =>
  piece.at === undefined
    ? undefined
    : piece.columns === undefined
      ? piece.at
      : { line: piece.at.line, column: piece.columns[index] ?? piece.at.column };

/** The characters from `start` to `end` of a piece of characters, with their places. */
function slice(piece: Extract<Piece, { k: 'chars' }>, start: number, end = piece.text.length): Piece[] {
  if (end <= start) return [];
  const columns = piece.columns?.slice(start, end);
  const at = placeIn(piece, start);
  return [
    {
      k: 'chars',
      text: piece.text.slice(start, end),
      at,
      ...(columns === undefined ? {} : { columns }),
      ...(piece.held === undefined ? {} : { held: piece.held }),
      ...(piece.round === undefined ? {} : { round: piece.round }),
      ...(piece.none === undefined ? {} : { none: piece.none }),
      ...keptOf(piece),
    },
  ];
}

/** The most changes of one part of a text that are followed. Code that changes a text in a loop makes one more each time. */
const MOST_CHANGES = 8;

/** Whether a part is known once a call gives it, or once a variable of a class is filled in. */
const isGiven = (piece: Extract<Piece, { k: 'hole' }>): boolean =>
  piece.param !== undefined || piece.arg !== undefined || piece.variable !== undefined;

/**
 * A piece whose text is known once a call gives it or a variable of a class is filled in, as `later` makes it then, and
 * any other piece as it is. A part that is changed more often than is followed is not known.
 */
function changedLater(piece: Piece, later: Later): Piece {
  if (piece.k !== 'hole' || !isGiven(piece)) return piece;
  const { changed = [], ...rest } = piece;
  const { change } = later;
  // The same once more, with no start or end taken away in between, makes the one before it needless. A quote that has
  // its backslash gets another one.
  const last = changed.findLastIndex((one) => typeof one.change !== 'string') + 1;
  // `replace` of the same once more finds nothing that the one before it left.
  if (isReplaced(change) && changed.some((one) => JSON.stringify(one.change) === JSON.stringify(change))) return piece;
  const isKept = (one: Later, index: number): boolean =>
    index < last || typeof change !== 'string' || change === 'escaped' || one.change !== change || one.over === 'taken';
  const all = [...changed.filter(isKept), later];
  // `trim` is one change, which takes white space from the start and from the end.
  const count = all.filter((one) => one.change !== 'trimmed-start').length;
  return count <= MOST_CHANGES ? { ...rest, changed: all } : unknownFor(piece);
}

/** The part that is not known in the place of one that is changed in a way that cannot be told. */
const unknownFor = (piece: Piece): Piece => ({ k: 'hole', at: piece.at, of: 'text', ...keptOf(piece) });

/**
 * Whether a change that takes `whole`, or white space, from the start or the end of a part of a text can go over into
 * `others`, the pieces beside the part, where a call gives less than the change takes away. `more` says whether anything
 * stands beyond them.
 */
function goesOver(whole: string | undefined, others: Text, atStart: boolean, more: boolean): boolean {
  // The characters beside the part up to the next one that is not known, the closest first.
  const closestFirst = (text: string): string => (atStart ? text : Array.from(text).reverse().join(''));
  const beside = atStart ? others : [...others].reverse();
  const hole = beside.findIndex((piece) => piece.k === 'hole');
  const chars = beside
    .slice(0, hole === -1 ? undefined : hole)
    .map((piece) => (piece.k === 'chars' ? closestFirst(piece.text) : ''))
    .join('');
  const beyond = more || hole !== -1;
  if (whole === undefined) return chars === '' ? beyond : /^\s/.test(chars);
  const wanted = closestFirst(whole);
  return Array.from(wanted, (_, index) => wanted.slice(index)).some(
    (left) => chars.startsWith(left) || (beyond && left.startsWith(chars)),
  );
}

/** Whether a change is a `replace` with something that is not known. */
const isReplaced = (change: Change): change is Extract<Change, { readonly open: string }> =>
  typeof change === 'object' && 'open' in change;

/**
 * The text after a `replace` with something that is not known: each place that it finds in the characters is a part that
 * is not known, and so is what it can find in a part that a call gives, once it has it.
 */
function replacedIn(text: Text, change: Extract<Change, { readonly open: string }>): Text {
  const { open, close } = change;
  // The characters as one text, in which a part that is not known is a character that no code writes.
  const all = text.map((piece) => (piece.k === 'chars' ? piece.text : '\u0000')).join('');
  const spans: PartOfText[] = [];
  for (let from = all.indexOf(open); from !== -1;) {
    const end = close === undefined ? from : all.indexOf(close, from + open.length);
    if (end === -1) break;
    const to = end + (close ?? open).length;
    spans.push({ from, to });
    from = all.indexOf(open, to);
  }
  const left: Piece[] = [];
  let at = 0;
  for (const piece of text) {
    const size = piece.k === 'chars' ? piece.text.length : 1;
    const within = spans.filter((one) => one.from < at + size && one.to > at);
    let kept = 0;
    for (const { from, to } of within) {
      if (piece.k === 'chars') left.push(...slice(piece, kept, Math.max(from - at, 0)));
      if (from >= at) left.push({ k: 'hole', at: placeOfPiece(piece, from - at), of: 'text', ...keptOf(piece) });
      kept = Math.min(to - at, size);
    }
    if (piece.k === 'chars') left.push(...(within.length === 0 ? [piece] : slice(piece, kept)));
    else if (within.length === 0) left.push(changedLater(piece, { change }));
    at += size;
  }
  return left;
}

/** Where a character of a piece stands. */
const placeOfPiece = (piece: Piece, index: number): Pos | undefined =>
  piece.k === 'chars' ? placeIn(piece, index) : piece.at;

/**
 * What `replace` is given as the text to find, where it is not known whole or not known what it puts there: the
 * characters in front of the part that is not known and those behind it, or the whole text.
 */
export function replacedWith([text, more]: Texts): Change | undefined {
  if (text === undefined || more !== undefined || text.length === 0) return undefined;
  const whole = known(text);
  if (whole !== undefined) return whole === '' ? undefined : { open: whole, close: undefined };
  const [first, last] = [text[0], text.at(-1)];
  return first?.k === 'chars' && last?.k === 'chars' && first.text !== '' && last.text !== ''
    ? { open: first.text, close: last.text }
    : undefined;
}

/**
 * The text as a method of a text makes it: its characters changed, and each part that a call or a variable of a class
 * gives a text to change once it has it (`changedLater`). A start or an end to take away that goes over from characters
 * into such a part is taken away once the part shows the rest of it (`back`), and into any other part it is not known what
 * is left of the text there. `over` says that something stands beside the text that the change goes over into, where the
 * text is less than it takes away: a part that is not known, at `place`, takes the place of the text then.
 */
function changedBy(text: Text, { change, back = '', over }: Later, place?: Pos): Text {
  if (typeof change === 'object' && 'made' in change) return madeBy(text, change.made);
  if (isReplaced(change)) return replacedIn(text, change);
  switch (change) {
    case 'lower':
      return mapped(text, (chars) => chars.toLowerCase()).map((piece) => changedLater(piece, { change }));
    case 'upper':
      return mapped(text, (chars) => chars.toUpperCase()).map((piece) => changedLater(piece, { change }));
    case 'escaped':
      return escaped(text).map((piece) => changedLater(piece, { change }));
  }
  const atStart = change === 'trimmed-start' || (typeof change === 'object' && 'start' in change);
  const side = atStart ? ('start' as const) : ('end' as const);
  // The start or the end to take away. White space is taken away up to the first character that is none.
  const whole = typeof change === 'string' ? undefined : 'start' in change ? change.start : change.end;
  const beside = (rest: Text, ...made: Piece[]): Text => (atStart ? [...made, ...rest] : [...rest, ...made]);
  /** The text as it is, where it does not start or end so. */
  const kept = (): Text => (back === '' ? text : beside(text, { k: 'chars', text: back, at: undefined }));
  const pieces = [...text];
  let left = whole;
  while (left !== '') {
    const edge = atStart ? pieces.shift() : pieces.pop();
    if (edge === undefined) {
      if (over === undefined) return left === undefined ? [] : kept();
      const trims = left === undefined && over === true ? { trims: side } : {};
      const [unknown = []] = under([[{ k: 'hole', at: place, of: 'text', ...trims }]], conditionsOf(text));
      return unknown;
    }
    if (edge.k === 'hole') {
      if (!isGiven(edge)) {
        if (left !== undefined || (edge.trims !== undefined && over === 'taken')) {
          return beside(pieces, unknownFor(edge));
        }
        // Nothing is left of the part, and `trim` goes on beside it at this side too.
        const isBoth = over === true && edge.trims !== undefined && edge.trims !== side;
        return beside(pieces, isBoth ? { ...edge, trims: 'both' } : edge);
      }
      const goes = goesOver(left, pieces, atStart, over !== undefined) ? { over: over ?? (true as const) } : {};
      if (left === undefined || whole === undefined) return beside(pieces, changedLater(edge, { change, ...goes }));
      // What was taken from the characters beside the part stands there again where the part lacks the rest of it.
      const taken = atStart ? back + whole.slice(0, whole.length - left.length) : whole.slice(left.length) + back;
      const rest: Change = atStart ? { start: left } : { end: left };
      return beside(pieces, changedLater(edge, { change: rest, ...(taken === '' ? {} : { back: taken }), ...goes }));
    }
    const { length } = edge.text;
    let taken: number;
    if (left === undefined) taken = length - (atStart ? edge.text.trimStart() : edge.text.trimEnd()).length;
    else {
      taken = Math.min(left.length, length);
      const from = atStart ? 0 : length - taken;
      const start = atStart ? 0 : left.length - taken;
      if (edge.text.slice(from, from + taken) !== left.slice(start, start + taken)) return kept();
      left = atStart ? left.slice(taken) : left.slice(0, start);
    }
    if (taken < length) {
      pieces[atStart ? 'unshift' : 'push'](...(atStart ? slice(edge, taken) : slice(edge, 0, length - taken)));
      break;
    }
  }
  return withTaken(pieces, atStart, whole);
}

/**
 * What a method of a text gives that is a part of it or has other characters (decision record 0259): of a text that is
 * known, whose characters keep their places where the method takes a part of it. A text that a call gives, or that a
 * variable of a class holds, is changed so once it is known, and any other text that is not known whole gives one that
 * is not known.
 */
function madeBy(text: Text, made: TextMethod): Text {
  const [first, more] = text;
  if (first?.k === 'hole' && more === undefined && first.wraps === undefined)
    return [changedLater(first, { change: { made } })];
  const whole = known(text);
  const what = whole === undefined ? undefined : textOf(whole, made);
  if (what === undefined) {
    const at = text.find((piece) => piece.k === 'hole')?.at ?? first?.at;
    return under([[{ k: 'hole', at, of: 'text' }]], conditionsOf(text))[0] ?? [];
  }
  if (typeof what === 'string') {
    // Other characters stand where the text starts.
    const held = text.some((piece) => piece.k === 'chars' && piece.held !== undefined) ? { held: true as const } : {};
    return under([[{ k: 'chars', text: what, at: first?.at, ...held }]], conditionsOf(text))[0] ?? [];
  }
  return partOfText(text, what);
}

/** The characters of a text that is known from one place up to another, each at its place. */
function partOfText(text: Text, what: PartOfText): Text {
  const part: Piece[] = [];
  let at = 0;
  for (const piece of text) {
    if (piece.k !== 'chars') continue;
    const from = Math.max(what.from - at, 0);
    part.push(...slice(piece, from, Math.min(what.to - at, piece.text.length)));
    at += piece.text.length;
  }
  if (part.length > 0) return part;
  return under([[{ k: 'chars', text: '', at: text[0]?.at }]], conditionsOf(text))[0] ?? [];
}

/**
 * The list that `split` makes of a text, by a pattern (decision record 0259): the items of one that is known, and of one
 * that a call gives the list it is once the call says what it holds. Of any other text it is one item that is not known.
 */
export function cutInto(texts: Texts, by: string): Texts {
  return texts.map((text) => {
    const [first, more] = text;
    if (first?.k === 'hole' && (first.param ?? first.arg) !== undefined && more === undefined) {
      const { spread, wraps, changed, ...hole } = first;
      if (spread === undefined && wraps === undefined)
        return [{ ...hole, spread: 'list', cut: { by, ...(changed === undefined ? {} : { changed }) } }];
    }
    const whole = known(text);
    const parts = whole === undefined ? undefined : splitBy(whole, by);
    if (parts !== undefined) return listOf(parts.map((part) => partOfText(text, part)));
    const at = text.find((piece) => piece.k === 'hole')?.at ?? first?.at;
    return under([[ITEM, { k: 'hole', at, of: 'text' }]], conditionsOf(text))[0] ?? [];
  });
}

/** The texts of the item of a list at a place, `undefined` where that is not known of each way of the list. */
export function itemAt(list: Texts, index: number): Texts | undefined {
  const all: Text[] = [];
  for (const text of list) {
    const { before, items } = partsOf(text);
    const [only, more] = before;
    if (only?.k === 'hole' && more === undefined) {
      const { cut, spread, ...hole } = only;
      if (cut !== undefined && spread === 'list') {
        if (items.length > 0) return undefined;
        const { by, changed = [] } = cut;
        all.push([{ ...hole, changed: [...changed, { change: { made: { name: 'split', args: [by, index] } } }] }]);
        continue;
      }
    }
    const item = items[index];
    if (before.length > 0 || item === undefined || items.slice(0, index + 1).some(isFolded)) return undefined;
    all.push(item);
  }
  return all.length === 0 ? undefined : distinct(all);
}

/**
 * A text of which characters were taken away at its start or its end. A part that nothing but white space stands beside
 * now may have had to take white space from what is gone, where `trim` left nothing of the part itself (`Later.over`).
 * Where what is gone, `whole`, held white space on the side of the parts, each part may have had to, since any number of
 * parts can hold nothing.
 */
function withTaken(text: Text, atStart: boolean, whole: string | undefined): Text {
  const isEdge = (piece: Piece): boolean => piece.k === 'hole' || piece.text.trim() !== '';
  const index = atStart ? text.findIndex(isEdge) : text.findLastIndex(isEdge);
  const each = whole !== undefined && (atStart ? /\s$/ : /^\s/).test(whole);
  const isOver = (piece: Piece): piece is Extract<Piece, { k: 'hole' }> =>
    piece.k === 'hole' && piece.changed?.some((one) => one.over === true) === true;
  return text.map((piece, at) => {
    if ((at !== index && !each) || !isOver(piece)) return piece;
    const changed = piece.changed?.map((one): Later => (one.over === true ? { ...one, over: 'taken' } : one)) ?? [];
    return { ...piece, changed };
  });
}

/** The texts as methods of a text make them, one after the other. */
export const changedAs = (texts: Texts, changes: readonly Change[]): Texts =>
  changes.reduce((made, change) => made.map((text) => changedBy(text, { change })), texts);

/** Whether a text is empty or white space. */
const isBlank = (text: Text): boolean => known(text)?.trim() === '';

/**
 * The texts that take the place of a part of a text, as the methods that change the part make them (`Later`). A part
 * that is not known since the change goes over its edge stands at `place`. An end that is taken away can start with the
 * white space a text starts with: a `trim` before it may have had to take that, where nothing stands in front, and then
 * the end was not there. So what a later `trim` leaves of the text is not known. The same goes for a start. A text of
 * which nothing is left stays as an empty one, so that what stands beside it is not taken for what stood there.
 */
export const madeLater = (texts: Texts, changed: readonly Later[] = [], place?: Pos): Texts =>
  changed.length === 0
    ? texts
    : texts.map((text) => {
        let made = text;
        let isGone = false;
        for (const later of changed) {
          const before = made;
          made = changedBy(before, isGone && later.over === true ? { ...later, over: 'taken' } : later, place);
          const isEdge = typeof later.change === 'object' && !('made' in later.change) && !isReplaced(later.change);
          if (isEdge && isBlank(made) && known(before) !== known(made)) {
            isGone ||= 'end' in later.change ? /^\s/.test(later.change.end) : /\s$/.test(later.change.start);
          }
        }
        return made.length === 0 && text.length > 0 ? [{ k: 'chars', text: '', at: undefined }] : made;
      });

/** The text, with each piece of characters changed by `change`, which keeps its length. */
function mapped(text: Text, change: (chars: string) => string): Text {
  return text.map((piece) => (piece.k === 'chars' ? { ...piece, text: change(piece.text) } : piece));
}

/** The text with a backslash in front of each single quote, as `String.escapeSingleQuotes` gives it. */
function escaped(text: Text): Text {
  return text.flatMap((piece): Piece[] => {
    if (piece.k !== 'chars' || !piece.text.includes("'")) return [piece];
    const pieces: Piece[] = [];
    let from = 0;
    for (let index = piece.text.indexOf("'"); index !== -1; index = piece.text.indexOf("'", index + 1)) {
      pieces.push(...slice(piece, from, index));
      const at = placeIn(piece, index);
      const columns = at === undefined ? {} : { columns: [at.column, at.column] };
      pieces.push({ k: 'chars', text: "\\'", at, ...columns, ...keptOf(piece) });
      from = index + 1;
    }
    pieces.push(...slice(piece, from));
    return pieces;
  });
}

/** The whole text of characters a text is, or `undefined` where a part of it is not known, or can be left out. */
export function known(text: Text): string | undefined {
  let whole = '';
  for (const piece of text) {
    if (piece.k === 'hole' || piece.only !== undefined || piece.off === true) return undefined;
    whole += piece.text;
  }
  return whole;
}

/**
 * The texts of `String.format(format, args)`, which reads the format as Java's `MessageFormat` does: each `{0}`,
 * `{1}` is the text of that item of the arguments, or a part that is not known. Two single quotes are one, and a
 * single quote starts or ends a part that is taken as it is.
 */
export function formatted(format: Text, items: readonly (Texts | undefined)[] | undefined, at: Pos): Texts {
  let made: Texts = [[]];
  const add = (parts: Texts): void => {
    made = joined(made, parts);
  };
  let quoted = false;
  for (const piece of format) {
    if (piece.k === 'hole') {
      add([[piece]]);
      continue;
    }
    let from = 0;
    let index = 0;
    while (index < piece.text.length) {
      const char = piece.text.charAt(index);
      if (char === "'") {
        add([slice(piece, from, index)]);
        // `''` is a quote. One alone starts or ends a part taken as it is, and is no character of the text.
        if (piece.text.charAt(index + 1) === "'") {
          add([slice(piece, index, index + 1)]);
          index += 2;
        } else {
          quoted = !quoted;
          index += 1;
        }
        from = index;
        continue;
      }
      const item = quoted ? null : /^\{(\d+)\}/.exec(piece.text.slice(index));
      if (item !== null) {
        add([slice(piece, from, index)]);
        const given = items?.[Number(item[1])];
        const place = placeIn(piece, index) ?? at;
        add(given?.length === 0 ? [noneText(place)] : (given ?? [holeText(place, 'text')]));
        index += item[0].length;
        from = index;
        continue;
      }
      index += 1;
    }
    add([slice(piece, from)]);
  }
  return distinct(made);
}

/** A name that a text is as a whole, with the place of its first character. */
export interface NameInText {
  readonly text: string;
  readonly at: Pos | undefined;
}

const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * What a text that should be one name is: the name, where its characters are known and are one name, or the place
 * of what is not known in it, or of its first character where they are no name.
 */
export function nameIn(
  text: Text,
): { readonly name: NameInText } | { readonly unknown: Pos | undefined; readonly none?: true } {
  const whole = known(text);
  // An empty piece of characters, which a call that gives an empty text leaves, stands nowhere in the name.
  const first = text.find((piece) => piece.k !== 'chars' || piece.text !== '') ?? text[0];
  const start = first === undefined ? undefined : first.k === 'chars' ? placeIn(first, 0) : first.at;
  if (whole !== undefined && text.some(isNone)) return { unknown: start, none: true };
  if (whole !== undefined && NAME.test(whole)) return { name: { text: whole, at: start } };
  const hole = text.find((piece) => piece.k === 'hole');
  return { unknown: hole?.at ?? start };
}

const PATH = /^[A-Za-z]\w*(?:\.[A-Za-z]\w*)+$/;

/**
 * What a text is as the name of one field (`nameIn`). A path such as `Tile__r.Brim__c` names none: no map of the fields
 * of an object holds it, and `get` of a record does not take it (decision record 0264).
 */
export function fieldIn(text: Text): ReturnType<typeof nameIn> {
  const one = nameIn(text);
  return 'name' in one || !PATH.test(known(text) ?? '') ? one : { ...one, none: true };
}

/** What the address of a request begins with where it goes through a named credential. */
const CALLOUT = 'callout:';
const NAME_CHARACTERS = /^[A-Za-z0-9_]*/;

/**
 * What the address of a request names (decision record 0097): the named credential, where the text begins with
 * `callout:`, in any case of letters, and a name stands after it. The name is the characters of a name that stand
 * there, up to the first character that is none, such as `/`, or to a part that is not known. `of` are the pieces of
 * the text up to the start of the name, also an empty one, and those that hold a character of the name. It gives the
 * place of what is not known where the text can begin with `callout:` and its beginning, or the start of the name, is
 * not known. A number, a date and a time can be neither, and a Boolean is no part of `callout:`. `null` for a text
 * that begins with something else, or with `callout:` and no name.
 */
export function credentialIn(
  text: Text,
): { readonly name: NameInText; readonly of: Text } | { readonly unknown: Pos | undefined } | null {
  let begins = '';
  let name = '';
  let at: Pos | undefined;
  const of: Piece[] = [];
  for (const piece of text) {
    if (piece.k === 'hole') {
      // A part that is not known within `callout:`, or where the name starts. After a name it is what follows it.
      if (name !== '') break;
      if (piece.of === 'text' || (piece.of === 'boolean' && begins.length === CALLOUT.length)) {
        return { unknown: piece.at };
      }
      return null;
    }
    // A value that is `null` ends the name as a part that is not known does, and is none itself.
    if (isNone(piece)) {
      if (name !== '') break;
      return null;
    }
    // What the piece gives of `callout:`, and after it of the name. A piece that ends within `callout:` gives none.
    const missing = CALLOUT.length - begins.length;
    begins += piece.text.slice(0, missing);
    if (!CALLOUT.startsWith(begins.toLowerCase())) return null;
    const [characters = ''] = NAME_CHARACTERS.exec(piece.text.slice(missing)) ?? [];
    if (name === '' && characters !== '') at = placeIn(piece, missing);
    if (name === '' || characters !== '') of.push(piece);
    name += characters;
    // The name ends within the piece, at a character that is none of a name.
    if (missing + characters.length < piece.text.length) break;
  }
  return NAME.test(name) ? { name: { text: name, at }, of } : null;
}

/** A part that is not known of a text that was put together to be read as a query or a search. */
interface Filled {
  /** Where the filler stands in the text. */
  readonly start: number;
  readonly end: number;
  readonly at: Pos | undefined;
  /** Inside a literal of the query: what stands there is no name. */
  readonly quoted: boolean;
  /** A name stands for it in the text, which can be a field or an object. */
  readonly named: boolean;
  /** It stands for the texts of a value beyond the first of them (decision record 0233). */
  readonly others: boolean;
  /** It is a parameter of the member that is read, which its calls give. */
  readonly given: boolean;
  /** It stands for a value that is `null` (decision record 0242): it names nothing, and nothing is said of it. */
  readonly none: boolean;
}

export interface Composed {
  /** The text on one line, with a filler for each part that is not known. */
  readonly source: string;
  /** The place of each character of the text. */
  readonly places: readonly (Pos | undefined)[];
  readonly filled: readonly Filled[];
  /** The words of a mode that a method wrote whose text is read at a call, by the character of the text each starts at. */
  readonly marks: ReadonlyMap<number, Mark>;
  /** Where the parts stand that the code left out of the text: a name in them is none of it (decision record 0255). */
  readonly off: readonly { readonly start: number; readonly end: number }[];
}

/** Whether a name of a text stands in a part that the code left out. */
export const isLeftOut = ({ off }: Composed, start: number, length: number): boolean =>
  off.some((one) => start < one.end && start + length > one.start);

/**
 * The word that ends `before`, in lower case, or its last character that is no part of a word. It is asked for at each
 * part that is not known of a text of thousands of characters, so only the end of the text is read.
 */
function lastWord(before: string): string {
  const trimmed = before.trimEnd();
  let start = trimmed.length;
  while (start > 0 && isWordCode(trimmed.charCodeAt(start - 1))) start -= 1;
  const word = trimmed.slice(start).replace(/^[0-9]+/, '');
  return (word === '' ? trimmed.slice(-1) : word).toLowerCase();
}

/** Whether a character is a letter of `A` to `Z`, a digit or `_`. */
const isWordCode = (code: number): boolean =>
  (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 95;

/** The word that starts `after`, in lower case, or its first character that is no part of a word. */
function firstWord(after: string): string {
  const trimmed = after.trimStart();
  const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(trimmed)?.[0];
  return (word ?? trimmed.slice(0, 1)).toLowerCase();
}

/** The words and characters after which a part that is not known is a condition, a value, a list or a number. */
const CONDITION_AFTER: ReadonlySet<string> = new Set(['where', 'and', 'or', 'not', 'having', '(']);
const VALUE_AFTER: ReadonlySet<string> = new Set(['=', '<', '>', 'like']);
const LIST_AFTER: ReadonlySet<string> = new Set(['in', 'includes', 'excludes']);
const NUMBER_AFTER: ReadonlySet<string> = new Set(['limit', 'offset']);
/** What makes the part before it the field of a condition. */
const OPERATOR_NEXT = /^\s*(?:[=!<>]|(?:in|not|like|includes|excludes)\b)/i;
/** The words and characters after which a query or a search needs more: anything else can end one. */
const NEEDS_MORE: ReadonlySet<string> = new Set([
  ...CONDITION_AFTER,
  ...VALUE_AFTER,
  ...LIST_AFTER,
  ...NUMBER_AFTER,
  'select',
  'from',
  'by',
  'group',
  'order',
  'with',
  'using',
  'scope',
  'returning',
  'find',
  'typeof',
  'when',
  'then',
  'else',
  'nulls',
  'for',
  ',',
  '!',
  ':',
  '.',
]);
/** The text ends in a list of values after `IN`, `INCLUDES` or `EXCLUDES`, after a comma, and in no query there. */
const VALUES_BEFORE = /\b(?:in|includes|excludes)\s*\((?!\s*select\b)(?:[^()']|'(?:[^'\\]|\\.)*')*,\s*$/i;
/** The last clause of a query is its `ORDER BY`, and its last item ends in a name or a bracket. */
const ORDERED = /\border\s+by\s+(?:(?!\b(?:limit|offset|for|where|from|select)\b)[^)])*[A-Za-z0-9_)]\s+$/i;
/** The query ends in the name of its object, or in a name of `ORDER BY` or `GROUP BY`. */
const NAME_ENDS = /\b(?:from|by)\s+(?:[A-Za-z_][\w.]*\s*,\s*)*[A-Za-z_][\w.]*$/i;
/** The last clause of a query is its select list, and it ends in a name. */
const SELECTED = /\bselect\s+(?:(?!\bfrom\b).)*[A-Za-z0-9]$/i;

/**
 * What fills a part that is not known of a text of a query or a search, by what stands around it, and whether it
 * names something. A part in a literal of the query, or in the braces of a search, is a word of it, and a bind after
 * a colon is no name of the query. A part that stands in a name is part of the name, as the prefix of a namespace in
 * `ns + '__Field__c'`, but after a whole name in the select list it is more of the list, and after a whole name or
 * value at the end of the text it is the rest of the query, which can be nothing. Otherwise it is a number where a
 * number is, and a value after an operator, which is never a name. Before `FROM`, it ends the select list, or is it.
 * At the start of a query that has no `FROM` after it, it is the start of the query up to its object. After `WHERE`
 * and its relatives it is a condition, and elsewhere a name, which the reader takes for a field, an object or an
 * alias.
 */
function fillerOf(
  of: HoleOf,
  where: { readonly quoted: boolean; readonly braced: boolean },
  before: string,
  after: string,
  name: string,
): { readonly filler: string; readonly named: boolean } {
  const word = lastWord(before);
  const next = firstWord(after);
  const value = (filler: string): { filler: string; named: boolean } => ({ filler, named: false });
  if (where.quoted || where.braced) return value('x');
  if (word === ':') {
    // `LAST_N_DAYS:` takes a number, and anything else after a colon is a bind of Apex.
    return /[A-Za-z]_N_[A-Za-z_]*\s*:\s*$/i.test(before) ? value('0') : value(name);
  }
  const atEnd = after.trim() === '';
  // A part of a name, or the relationship in front of the dot of a path.
  if (/^[A-Za-z0-9_.]/.test(after)) return { filler: name, named: true };
  if (/[A-Za-z0-9_]$/.test(before)) {
    if (SELECTED.test(before)) return { filler: `, ${name}`, named: true };
    if (atEnd && !NEEDS_MORE.has(word)) return { filler: '', named: true };
    return { filler: name, named: true };
  }
  if (of === 'number' || NUMBER_AFTER.has(word)) return value('0');
  if (of === 'boolean') return value('true');
  if (of === 'date') return value('2000-01-01');
  if (of === 'datetime') return value('2000-01-01T00:00:00Z');
  if (VALUE_AFTER.has(word)) return value('null');
  if (LIST_AFTER.has(word)) return value(next === 'fields' ? 'ALL' : '(null)');
  if (word === '(' && LIST_AFTER.has(lastWord(before.trimEnd().slice(0, -1)))) return value('null');
  // The next value of such a list, as in `IN ('a', ` (decision record 0242).
  if (word === ',' && VALUES_BEFORE.test(before)) return value('null');
  if (word === 'with') return value('SECURITY_ENFORCED');
  if (word === 'scope') return value('Everything');
  if (word === 'find') return value("'x'");
  // The direction after a field of `ORDER BY`.
  if (ORDERED.test(before) && !/\b(?:asc|desc|nulls|first|last)\s*$/i.test(before)) return value('ASC');
  if (atEnd && before.trim() !== '' && !NEEDS_MORE.has(word)) return { filler: '', named: true };
  if (next === 'from' && word !== 'select' && word !== ',') return { filler: `SELECT ${name}`, named: true };
  if (before.trim() === '' && next !== 'select' && next !== 'find') {
    return { filler: /\bfrom\b/i.test(after) ? `SELECT ${name}` : `SELECT ${name} FROM ${name}x`, named: true };
  }
  // A condition, unless an operator follows, which makes it the field of one. A bracket opens a condition only
  // where it stands where a condition can, and is otherwise the list of a function or of an object of a search.
  const opens = word !== '(' || /(?:^|\b(?:where|and|or|not|having)|\()\s*\($/i.test(before.trimEnd());
  if (CONDITION_AFTER.has(word) && opens && !OPERATOR_NEXT.test(after))
    return { filler: `${name} != null`, named: true };
  return { filler: name, named: true };
}

/** In a text of a query or a search: a literal in quotes, which stays as it is, or what a group of the pattern finds. */
const beside = (pattern: string): RegExp => new RegExp(String.raw`'(?:[^'\\]|\\.)*'?|${pattern}`, 'gi');
/** A date and a time with the offset as Salesforce writes it in JSON, `+0000`, which it takes in a query as well. */
const DATE_WITH_OFFSET = beside(String.raw`\b(\d{4}-\d\d-\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?[+-]\d{4}\b`);
/** A list of values that holds none, as the code puts it together of a list without an item. */
const EMPTY_LIST = beside(String.raw`\b(not\s+)?in\s*\(\s*\)`);
/**
 * The parts of a text that the characters from `start` of the text put together make up, `length` of them: those of the
 * name of an object, where the text holds what is not known of it (decision record 0257).
 */
export function partsBetween(text: Text, put: Composed, start: number, length: number): Text {
  const end = start + length;
  const parts: Piece[] = [];
  let at = 0;
  let index = 0;
  for (const piece of text) {
    if (piece.k === 'chars' && !isNone(piece)) {
      parts.push(...slice(piece, Math.max(0, start - at), Math.min(piece.text.length, end - at)));
      at += piece.text.length;
      continue;
    }
    const filled = put.filled[index];
    index += 1;
    if (filled === undefined) continue;
    if (filled.start < end && filled.end > start) parts.push(piece);
    at = filled.end;
  }
  return parts;
}

/** What is compared with a field, where it is no text, no bind variable and no list. */
const COMPARED = beside(String.raw`((?:[<>!]?=|[<>])\s*)([^\s:'(),][^\s'(),]*)`);

/**
 * The start of a value that is none yet, so that what is put behind it is the rest of it: of a range such as `THIS_YEAR`
 * or `LAST_N_DAYS:7`, of an amount with its currency, and of a date. What stands behind a whole value, as behind `5`,
 * can be another condition.
 */
const STARTS_A_VALUE = /^(?:(?:this|last|next)_(?:n_[a-z_]*:?)?|\d{4}-[\d-]*(?:t[\d:.]*)?)?$/i;
const IS_CURRENCY = /^[A-Z]{3}$/;

/**
 * A comma of a select list, or of the fields that a search returns of an object, with no name on one side of it, as
 * `String.join` writes one between the items of a list that a call gives no item and those that the code adds to it
 * (`separated`, decision record 0263).
 */
const WITHOUT_A_NAME = beside(
  String.raw`(?<=(?:\bselect|,|\()\s*)(,)|(,)(?=\s*(?:\)|(?:from|where|using|order|limit|offset)\b))`,
);

/**
 * A text of a query that the reader does not know, with some values written in a form that it does (decision record
 * 0255): a date with an offset without a colon, a list without a value, and a value of which the code shows a part, such
 * as `THIS_` or the time after a date, and without a comma that stands beside no name. No character moves, and no name
 * stands in what is written anew.
 */
export function withValues(put: Composed): Composed {
  let { filled } = put;
  const made = put.source
    .replace(DATE_WITH_OFFSET, (all: string, date?: string) => (date === undefined ? all : date.padEnd(all.length)))
    .replace(EMPTY_LIST, (all: string, not: string | undefined) =>
      all.startsWith("'") ? all : (not === undefined ? '= 1' : '!= 1').padEnd(all.length),
    )
    .replace(COMPARED, (all: string, operator: string | undefined, value: string | undefined, start: number) => {
      if (operator === undefined || value === undefined) return all;
      const [from, to] = [start + operator.length, start + all.length];
      const isIn = (one: Filled): boolean => one.start <= to && one.end >= from;
      const parts = filled.filter(isIn);
      const [first] = parts;
      const shown = put.source.slice(from, first?.start);
      // A part that holds the operator is a condition of its own, as `composed` fills one.
      if (first === undefined || parts.some((one) => one.start < start)) return all;
      if (!STARTS_A_VALUE.test(shown) && !IS_CURRENCY.test(shown)) return all;
      // The second of two parts side by side can be another condition too.
      if (parts.some((one) => parts.some((next) => next !== one && next.start === one.end))) return all;
      filled = filled.map((one) => (isIn(one) ? { ...one, named: false } : one));
      return `${operator}${'1'.padEnd(value.length)}`;
    })
    .replace(WITHOUT_A_NAME, (all: string) => (all === ',' ? ' ' : all));
  return made === put.source ? put : { ...put, source: made, filled };
}

/** Where a select list stands that holds nothing. */
const SELECTS_NOTHING = beside(String.raw`\b(select\s+)(?=from\b)`);

/**
 * A text of a query whose select list holds nothing, as the code puts it together of a list that only a record which the
 * snapshot lacks would add a name to (decision record 0264): with a field that is not known there, so that the rest of
 * the query is read.
 */
export function withAField({ source, places, filled, marks, off }: Composed): Composed {
  const ends = [...source.matchAll(SELECTS_NOTHING)].flatMap((one) =>
    one[1] === undefined ? [] : [one.index + one[1].length],
  );
  if (ends.length === 0) return { source, places, filled, marks, off };
  const name = (nth: number): string => `zzOrgLensHole${String(filled.length + nth)} `;
  const moved = (at: number): number => ends.reduce((to, end, nth) => (end <= at ? to + name(nth).length : to), at);
  const pieces = ends.map((end, nth) => ({ from: ends[nth - 1] ?? 0, end, name: name(nth), at: places[end - 1] }));
  const rest = ends.at(-1) ?? 0;
  return {
    source: `${pieces.map((one) => `${source.slice(one.from, one.end)}${one.name}`).join('')}${source.slice(rest)}`,
    places: [
      ...pieces.flatMap((one) => [...places.slice(one.from, one.end), ...Array.from(one.name, () => one.at)]),
      ...places.slice(rest),
    ],
    filled: [
      ...filled.map((one) => ({ ...one, start: moved(one.start), end: moved(one.start) + one.end - one.start })),
      ...pieces.map(({ end, at, name: made }) => {
        const start = moved(end) - made.length;
        return {
          ...{ start, end: start + made.length - 1, at },
          ...{ quoted: false, named: true, others: false, given: false, none: false },
        };
      }),
    ],
    marks: new Map([...marks].map(([at, mark]) => [moved(at), mark])),
    off: off.map(({ start, end }) => ({ start: moved(start), end: moved(end) })),
  };
}

/**
 * A text put together to be read as a query or a search. A part that is not known is filled with what can stand
 * there (`fillerOf`). The text is put on one line, and each character keeps its place.
 */
export function composed(text: Text): Composed {
  let source = '';
  const places: (Pos | undefined)[] = [];
  const filled: Filled[] = [];
  const marks = new Map<number, Mark>();
  let quoted = false;
  // In the braces after `FIND`, which the reader of the engine knows as a literal in quotes, as a search in brackets
  // writes it. Each character in them is a letter, so that none ends the literal.
  let braced = false;
  // A backslash in the braces takes the next character as it is.
  let escaping = false;
  const off: { readonly start: number; readonly end: number }[] = [];
  const write = (piece: Piece, index: number): void => {
    if (piece.k === 'chars' && !isNone(piece)) {
      for (const mark of piece.marks ?? []) marks.set(source.length + mark.index, mark);
      // Most pieces are a name or a comma, which open and end nothing.
      if (!braced && !/['{]/.test(piece.text)) {
        for (let at = 0; at < piece.text.length; at += 1) places.push(placeIn(piece, at));
        source += piece.text.replace(/\s/g, ' ');
        return;
      }
      for (let at = 0; at < piece.text.length; at += 1) {
        const char = piece.text.charAt(at);
        places.push(placeIn(piece, at));
        if (braced) {
          const closes = char === '}' && !escaping;
          escaping = !escaping && char === '\\';
          braced = !closes;
          source += closes ? "'" : 'x';
          continue;
        }
        if (char === '{' && !quoted && lastWord(source) === 'find') {
          braced = true;
          source += "'";
          continue;
        }
        if (char === "'" && !source.endsWith('\\')) quoted = !quoted;
        source += /\s/.test(char) ? ' ' : char;
      }
      return;
    }
    // The characters up to the next part that is not known, after those that follow this one at once.
    let after = '';
    for (const next of text.slice(index + 1)) {
      if (next.k === 'chars' && !isNone(next)) after += next.text;
      else if (after !== '') break;
    }
    const none = isNone(piece);
    const isBehindName = none && (SELECTED.test(source) || NAME_ENDS.test(source));
    // The word `null` right behind a name makes another name of it, which is none (decision record 0242).
    const { filler, named } = isBehindName
      ? { filler: 'null', named: true }
      : fillerOf(
          piece.k === 'hole' ? piece.of : 'text',
          { quoted, braced },
          source,
          after,
          `zzOrgLensHole${String(filled.length)}`,
        );
    filled.push({
      start: source.length,
      end: source.length + filler.length,
      at: piece.at,
      quoted,
      named,
      others: piece.k === 'hole' && piece.others === true,
      given: piece.k === 'hole' && isGiven(piece),
      // Nothing is said of a part that the code left out.
      none: none || piece.off === true,
    });
    source += filler;
    places.push(...Array.from({ length: filler.length }, () => piece.at));
  };
  text.forEach((piece, index) => {
    const start = source.length;
    write(piece, index);
    if (piece.off === true && source.length > start) off.push({ start, end: source.length });
  });
  return { source, places, filled, marks, off };
}
