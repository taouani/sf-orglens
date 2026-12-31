/**
 * What the names of a project say: which object the name of a start speaks of, and which objects only keep a log.
 *
 * Names are compared by their words. `Waiver_Errand__c`, `WaiverErrand` and "Waiver errands" have the same two.
 */

/**
 * Words of a language that hint at something. No rule rests on such a list alone, and a run with all of them turned off
 * (`turnOff`) shows how much of its result does: an org can have its names in any language.
 */
export class WordList {
  static #isOff = false;
  readonly #words: ReadonlySet<string>;

  constructor(words: Iterable<string>) {
    this.#words = new Set(words);
  }

  static turnOff(isOff: boolean): void {
    WordList.#isOff = isOff;
  }

  has(word: string): boolean {
    return !WordList.#isOff && this.#words.has(word);
  }
}

/** A word without the ending of its plural, as far as English has a rule for it. */
const singular = (word: string): string =>
  word.length < 4 || word.endsWith('ss')
    ? word
    : word.endsWith('ies')
      ? `${word.slice(0, -3)}y`
      : word.endsWith('s')
        ? word.slice(0, -1)
        : word;

/** The words of a name or a label, in small letters. The ending of a custom name and its namespace are no words. */
export function wordsIn(text: string): readonly string[] {
  return text
    .replace(/__[a-z]+$/i, '')
    .replace(/^\w+?__/, '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((one) => one !== '')
    .map(singular);
}

/** What the name of a start says. */
export interface StartName {
  readonly words: ReadonlySet<string>;
  /** Those that say what is done: "Order" of "Order a spare part" is no record of an order. */
  readonly verbs: ReadonlySet<string>;
}
export const NO_NAME: StartName = { words: new Set(), verbs: new Set() };

/** What stands behind a verb at the start of a name, and never behind a noun there. */
const AFTER_A_VERB = new WordList(['a', 'an', 'the', 'my', 'our', 'your', 'me', 'us']);

/** What some texts say that name one start, such as its label and the name of its component. */
export function nameOfStart(texts: readonly string[]): StartName {
  const all = texts.map(wordsIn);
  return {
    words: new Set(all.flat()),
    verbs: new Set(all.flatMap(([first, second]) => (AFTER_A_VERB.has(second ?? '') ? (first ?? []) : []))),
  };
}

/** Whether the name of a start speaks of an object, by all the words of the object. */
export const speaksOf = ({ words, verbs }: StartName, own: readonly string[]): boolean =>
  own.length > 0 && own.every((one) => words.has(one)) && !(own.length === 1 && own.every((one) => verbs.has(one)));

/**
 * The words that name what a program did or what went wrong in it. "Audit" and "exception" are none of them: an audit
 * of a site and an exception from a discount are work that people do.
 */
const OF_A_LOG = new WordList(['debug', 'error', 'log', 'logger', 'logging']);

/** Whether an object is named as one that keeps what programs did. */
export const isLog = (name: string): boolean => wordsIn(name).some((one) => OF_A_LOG.has(one));
