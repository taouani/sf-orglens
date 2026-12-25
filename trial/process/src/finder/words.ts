/**
 * What the names of a project say: which object the name of a start speaks of, and which objects only keep a log.
 *
 * Names are compared by their words. `Waiver_Errand__c`, `WaiverErrand` and "Waiver errands" have the same two.
 */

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

/** The words that name what a program did or what went wrong in it. */
const OF_A_LOG: ReadonlySet<string> = new Set(['audit', 'debug', 'error', 'exception', 'log', 'logger', 'logging']);

/** Whether an object, by its name, only keeps what programs did. Nobody works on such a record. */
export const isLog = (name: string): boolean => wordsIn(name).some((one) => OF_A_LOG.has(one));
