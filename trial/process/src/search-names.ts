/** The search for the names of a project in lines of text, which `check-names.ts` runs over files. */
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import type { StoredComponent } from './snapshot.ts';

type Named = Pick<StoredComponent, 'key' | 'name' | 'path'>;

/** Standard objects and fields have files too, and the names of these belong to Salesforce. */
const HAS_STANDARD_ONES = /^Custom(Object|Field):/;
/** What Salesforce puts at the end of the name of a custom component, and of what belongs to one. */
const ENDING =
  /__(?:c|r|mdt|e|x|b|kav|ka|pc|pr|s|p|xo|chn|share|history|feed|tag|changeevent|datacategoryselection|viewstat|votestat|latitude|longitude|dlm|dll)$/i;
/** The words of a name or of a text of code: `XMLPriceRequest2` has XML, Price, Request and 2. */
const wordsOf = (text: string): string[] =>
  (text.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?[\p{Ll}\p{Lo}\p{Lm}\p{Lt}]+|\p{N}+/gu) ?? []).map(foldName);
/** The shortest name that is looked for at all, one that is looked for in joined words, and one within longer words. */
const [SHORT, JOINED, LONG] = [3, 5, 8];
/** The most words that are put together. A longer name is still found where it stands within one piece of code. */
const MOST = 12;

/** What is looked for, by its words put together without anything between them. Each has the name as it is written. */
export interface Names {
  readonly ofSeveral: Map<string, string>;
  /** Those of three words or more, which a text holds by chance no more. */
  readonly ofMany: Map<string, string>;
  /** Those of one word, all of them, and those that have the ending of a custom component. */
  readonly ofOne: Map<string, string>;
  readonly custom: Map<string, string>;
}

/** A name without its ending and without the namespace of a package before it. */
const core = (word: string): string => word.replace(ENDING, '').replace(/^.*__(?=[^_])/, '');

export function namesOf({ components }: { readonly components: ReadonlyMap<string, Named> }): Names {
  const names: Names = { ofSeveral: new Map(), ofMany: new Map(), ofOne: new Map(), custom: new Map() };
  for (const { key, name, path } of components.values()) {
    if (path === null || key.includes('#')) continue;
    // A name can have several parts, as that of a field, and a part can have blanks, as that of a layout.
    for (const part of name.split(/[^\p{L}\p{N}_ ]+/u)) {
      const word = part.trim().replaceAll(' ', '_');
      const isCustom = ENDING.test(word);
      if (HAS_STANDARD_ONES.test(key) && !isCustom) continue;
      const words = wordsOf(core(word));
      const joined = words.join('');
      if (joined.length < SHORT) continue;
      if (words.length > 1 && joined.length >= JOINED) names.ofSeveral.set(joined, part);
      if (words.length > 2 && joined.length >= JOINED) names.ofMany.set(joined, part);
      if (words.length === 1 || joined.length < JOINED) names.ofOne.set(joined, part);
      if (isCustom) names.custom.set(joined, part);
    }
  }
  return names;
}

/** A word as it is, and what it can be the plural of. */
const singulars = (word: string): string[] => [
  word,
  ...(word.endsWith('s') ? [word.slice(0, -1)] : []),
  ...(word.endsWith('es') ? [word.slice(0, -2)] : []),
  ...(word.endsWith('ies') ? [`${word.slice(0, -3)}y`] : []),
];
/** The names that some words next to each other make, whichever is the first and whichever the last. */
function* madeOf(words: readonly string[], names: ReadonlyMap<string, string>, least: number): Generator<string> {
  for (let from = 0; from < words.length; from++) {
    let joined = '';
    for (let to = from; to < Math.min(words.length, from + MOST); to++) {
      joined += words[to] ?? '';
      if (to - from + 1 < least) continue;
      for (const one of singulars(joined)) {
        const name = names.get(one);
        if (name !== undefined) yield name;
      }
    }
  }
}

export interface Found {
  /** Names that stand there in a form that a text has by chance only seldom. */
  readonly names: readonly string[];
  /** Names that are a word or two of any text. */
  readonly words: readonly string[];
}

/** What names a line holds. Each piece of code is looked at once, whatever the number of its places. */
export function searchFor(names: Names): (line: string) => Found {
  const known = new Map<string, Found>();
  const long = [...names.ofSeveral].filter(([joined]) => joined.length >= LONG);
  const ofPiece = (piece: string): Found => {
    const words = wordsOf(piece);
    const joined = words.join('');
    const own = piece.split('-').flatMap((one) => {
      if (!ENDING.test(one)) return [];
      return singulars(wordsOf(core(one)).join('')).flatMap((name) => names.custom.get(name) ?? []);
    });
    const held = joined.length < LONG ? [] : long.flatMap(([name, written]) => (joined.includes(name) ? written : []));
    return {
      names: [...own, ...madeOf(words, names.ofSeveral, 1), ...held],
      words: [...madeOf(words, names.ofOne, 1)],
    };
  };
  return (line) => {
    const pieces = line.match(/[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*/gu) ?? [];
    const each = pieces.map((piece) => {
      const found = known.get(piece) ?? ofPiece(piece);
      known.set(piece, found);
      return found;
    });
    // Words of a text that have nothing but a blank between them.
    const texts = (line.match(/[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)+/gu) ?? []).map(wordsOf);
    const certain = new Set([
      ...each.flatMap((one) => one.names),
      ...texts.flatMap((one) => [...madeOf(one, names.ofMany, 3)]),
    ]);
    const words = [
      ...each.flatMap((one) => one.words),
      ...texts.flatMap((one) => [...madeOf(one, names.ofSeveral, 2)]),
    ];
    return { names: [...certain], words: [...new Set(words)].filter((one) => !certain.has(one)) };
  };
}
