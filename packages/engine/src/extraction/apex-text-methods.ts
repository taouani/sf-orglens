/**
 * The methods of a text that give a part of it, or a text with other characters (decision record 0259), as Apex runs them
 * on a text that is known: `substringBefore`, `replace`, `split` and the like. Those that keep every name of a text are
 * changes of their own (`Change` of `apex-texts.ts`).
 */

/** A call of such a method, with what it is given. Of `split`, that is the pattern and the place of the item that is taken. */
export interface TextMethod {
  readonly name: string;
  readonly args: readonly (string | number)[];
}

/** A part of a text, from one character up to another. */
export interface PartOfText {
  readonly from: number;
  readonly to: number;
}

const PART = (from: number, to: number): PartOfText => ({ from, to });

/** A pattern that Java and JavaScript read the same: no group with a sign, no greedy sign after a sign, no class in a class. */
const SAME_PATTERN = /^(?!.*(?:\(\?|[*+?}]\+|&&|\[[^\]]*\[))(?:[^\\]|\\[.\\|()[\]{}*+?^$wWdDsSnrt_/-])*$/s;

/** The pattern of a text that a method takes for one, or `undefined` for one that is not read. */
function patternOf(text: string, flags: string): RegExp | undefined {
  if (!SAME_PATTERN.test(text)) return undefined;
  try {
    return new RegExp(text, flags);
  } catch {
    return undefined;
  }
}

/** The items of the list that `split` makes of a text, without the empty ones at the end, `undefined` for a pattern not read. */
export function splitBy(text: string, sign: string): readonly PartOfText[] | undefined {
  const pattern = patternOf(sign, 'g');
  if (pattern === undefined) return undefined;
  const parts: PartOfText[] = [];
  let from = 0;
  for (const { 0: found, index } of text.matchAll(pattern)) {
    // A match of nothing at the start of the text parts nothing.
    if (found === '' && (index === 0 || index === text.length)) continue;
    parts.push(PART(from, index));
    from = index + found.length;
  }
  parts.push(PART(from, text.length));
  while (parts.length > 1 && parts.at(-1)?.from === parts.at(-1)?.to) parts.pop();
  return parts;
}

type Made = (text: string, args: readonly (string | number)[]) => PartOfText | string | undefined;

/** A method that is given one text. */
const ofOne =
  (made: (text: string, one: string) => PartOfText | string | undefined): Made =>
  (text, [one, more]) =>
    typeof one === 'string' && more === undefined ? made(text, one) : undefined;

/** A method that is given one text to put in the place of another. */
const ofTwo =
  (made: (text: string, one: string, two: string) => string | undefined): Made =>
  (text, [one, two, more]) =>
    typeof one === 'string' && typeof two === 'string' && more === undefined ? made(text, one, two) : undefined;

/** A method that is given a number of characters. */
const ofCount =
  (made: (text: string, count: number) => PartOfText): Made =>
  (text, [count, more]) =>
    typeof count === 'number' && count >= 0 && more === undefined ? made(text, count) : undefined;

/** A method that is given nothing. */
const ofNone =
  (made: (text: string) => string): Made =>
  (text, args) =>
    args.length === 0 ? made(text) : undefined;

/** What each method gives of a text that is known, `undefined` where it gives none, or one that is not told here. */
const METHODS: ReadonlyMap<string, Made> = new Map<string, Made>([
  [
    'substringbefore',
    ofOne((text, sign) => {
      const at = text.indexOf(sign);
      return PART(0, at === -1 ? text.length : at);
    }),
  ],
  [
    'substringbeforelast',
    ofOne((text, sign) => {
      const at = sign === '' ? -1 : text.lastIndexOf(sign);
      return PART(0, at === -1 ? text.length : at);
    }),
  ],
  [
    'substringafter',
    ofOne((text, sign) => {
      const at = text.indexOf(sign);
      return PART(at === -1 ? text.length : at + sign.length, text.length);
    }),
  ],
  [
    'substringafterlast',
    ofOne((text, sign) => {
      const at = sign === '' ? -1 : text.lastIndexOf(sign);
      return PART(at === -1 ? text.length : at + sign.length, text.length);
    }),
  ],
  [
    'substringbetween',
    (text, [open, close = open, more]) => {
      if (typeof open !== 'string' || typeof close !== 'string' || more !== undefined) return undefined;
      const from = text.indexOf(open);
      const to = from === -1 ? -1 : text.indexOf(close, from + open.length);
      return to === -1 ? undefined : PART(from + open.length, to);
    },
  ],
  [
    'substring',
    (text, [from, to = text.length, more]) => {
      if (typeof from !== 'number' || typeof to !== 'number' || more !== undefined) return undefined;
      return from < 0 || to > text.length || from > to ? undefined : PART(from, to);
    },
  ],
  ['left', ofCount((text, count) => PART(0, Math.min(count, text.length)))],
  ['right', ofCount((text, count) => PART(Math.max(0, text.length - count), text.length))],
  ['remove', ofOne((text, sign) => (sign === '' ? text : text.replaceAll(sign, '')))],
  ['replace', ofTwo((text, sign, by) => (sign === '' ? undefined : text.split(sign).join(by)))],
  ['replaceall', ofTwo((text, sign, by) => replacedBy(text, patternOf(sign, 'g'), by))],
  ['replacefirst', ofTwo((text, sign, by) => replacedBy(text, patternOf(sign, ''), by))],
  ['capitalize', ofNone((text) => text.slice(0, 1).toUpperCase() + text.slice(1))],
  ['uncapitalize', ofNone((text) => text.slice(0, 1).toLowerCase() + text.slice(1))],
  ['deletewhitespace', ofNone((text) => text.replaceAll(/\s+/g, ''))],
  ['normalizespace', ofNone((text) => text.trim().replaceAll(/\s+/g, ' '))],
  // The item of a place of the list that `split` makes of the text.
  [
    'split',
    (text, [sign, index]) =>
      typeof sign === 'string' && typeof index === 'number' ? splitBy(text, sign)?.[index] : undefined,
  ],
]);

/** A text with `by` in the place of what a pattern finds: one with a sign that stands for a group is not read. */
const replacedBy = (text: string, pattern: RegExp | undefined, by: string): string | undefined =>
  pattern === undefined || /[$\\]/.test(by) ? undefined : text.replace(pattern, by);

/** Whether a method of a text, by its folded name, gives a text that `textOf` tells. */
export const isTextMethod = (name: string): boolean => name !== 'split' && METHODS.has(name);

/** What code asks of a text by a method that is given one text and says whether something is so. */
const IS_SO: ReadonlyMap<string, (text: string, one: string) => boolean> = new Map([
  ['contains', (text, one) => text.includes(one)],
  ['containsignorecase', (text, one) => text.toLowerCase().includes(one.toLowerCase())],
  ['startswith', (text, one) => text.startsWith(one)],
  ['startswithignorecase', (text, one) => text.toLowerCase().startsWith(one.toLowerCase())],
  ['endswith', (text, one) => text.endsWith(one)],
  ['endswithignorecase', (text, one) => text.toLowerCase().endsWith(one.toLowerCase())],
]);

/** The numbers that a method gives of a text and of one that it is given, of `split` the number of its items. */
const COUNTS: ReadonlyMap<string, (text: string, one: string) => number | undefined> = new Map([
  ['split', (text, one) => splitBy(text, one)?.length],
  ['indexof', (text, one) => text.indexOf(one)],
  ['lastindexof', (text, one) => text.lastIndexOf(one)],
  ['countmatches', (text, one) => (one === '' ? 0 : text.split(one).length - 1)],
]);

const COMPARES: ReadonlyMap<string, (a: number, b: number) => boolean> = new Map([
  ['==', (a, b) => a === b],
  ['!=', (a, b) => a !== b],
  ['<', (a, b) => a < b],
  ['<=', (a, b) => a <= b],
  ['>', (a, b) => a > b],
  ['>=', (a, b) => a >= b],
]);

/** Whether a method of a text, by its folded name, says whether something is so of the text and one it is given. */
export const saysIsSo = (name: string): boolean => IS_SO.has(name);

/** Whether a method of a text, by its folded name, gives a number, which code compares, or a list that has one. */
export const isCounted = (name: string): boolean => COUNTS.has(name);

/** Whether two numbers can be compared so. */
export const compares = (op: string): boolean => COMPARES.has(op);

/**
 * Whether what the code asks of a text is so (decision record 0259). `asked` is a method and the text it is given, as in
 * `path.contains('.')`, and of one that gives a number how and with what the code compares it, as in
 * `path.split(':').size() > 1`. `undefined` where that is not told here, also where the case of the letters decides: the
 * name that a token gives is written as its file declares it, which can be in another case than the code names it.
 */
export function isSo(
  text: string,
  [name = '', one = '', op = '', number = '']: readonly string[],
): boolean | undefined {
  const answer = (of: string, sign: string): boolean | undefined => {
    const flag = IS_SO.get(name);
    if (flag !== undefined) return flag(of, sign);
    const count = COUNTS.get(name)?.(of, sign);
    return count === undefined ? undefined : COMPARES.get(op)?.(count, Number(number));
  };
  const is = answer(text, one);
  // What `split` is given is a pattern, in which the case of a letter can say what it stands for.
  return is === answer(text.toLowerCase(), name === 'split' ? one : one.toLowerCase()) ? is : undefined;
}

/** What a call of such a method gives of a text that is known: a part of it, or another text. */
export const textOf = (text: string, { name, args }: TextMethod): PartOfText | string | undefined =>
  METHODS.get(name)?.(text, args);
