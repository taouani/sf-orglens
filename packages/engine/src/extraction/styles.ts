/**
 * The reader of the style sheets of a Lightning web component (decision record 0194). Of a style sheet it reads the
 * style sheets it imports, `@import 'c/name';`, and nothing else: the name of each, with the place of its first
 * character. It is no parser of CSS. It knows enough of the language to step over what holds no import: a comment, a
 * string and an address that is not quoted, `url(...)`.
 *
 * It works on the text of a file and gives indexes of that text, which the caller turns into places. It throws for
 * nothing a file can hold. Where it cannot go on, as at a string or a comment that is not closed, it says where it
 * stopped, and what it read before is kept.
 */

/** A style sheet a style sheet imports, as it names it. */
interface StyleImport {
  /** The name of the style sheet, as the text of its string gives it. */
  readonly specifier: string;
  /** The index of the first character of the name, after the quote. */
  readonly start: number;
  /** The index of the quote that closes the name. */
  readonly end: number;
  /**
   * Whether the string writes a character with an escape, as `\63`. Then the characters of the name do not each
   * stand at their own column, and the name is not read.
   */
  readonly escaped: boolean;
}

/** What a style sheet imports, and what of it is not read. */
export interface StyleReading {
  readonly imports: readonly StyleImport[];
  /** The index of each `@import` that names no style sheet by a string, as `@import url(...)`: it is not read. */
  readonly unread: readonly number[];
  /** Where the reader stopped before the end of the file, and at what. `null`: it read the whole file. */
  readonly stop: { readonly at: number; readonly what: 'string' | 'comment' } | null;
}

const isLineEnd = (code: number): boolean => code === 0x0a || code === 0x0d || code === 0x0c;
const isSpace = (code: number): boolean => code === 0x20 || code === 0x09 || isLineEnd(code);
/** A character of a name of CSS: a letter, a digit, `-`, `_` or any character beyond ASCII. */
const isNamePart = (code: number): boolean =>
  (code >= 0x61 && code <= 0x7a) ||
  (code >= 0x41 && code <= 0x5a) ||
  (code >= 0x30 && code <= 0x39) ||
  code === 0x2d ||
  code === 0x5f ||
  code >= 0x80;

const IMPORT = '@import';

/** Reads what a style sheet imports. */
export function readStyle(text: string): StyleReading {
  const imports: StyleImport[] = [];
  const unread: number[] = [];
  let index = 0;

  /** The index after the comment that opens at `from`, or `null` where it is not closed. */
  const afterComment = (from: number): number | null => {
    const end = text.indexOf('*/', from + 2);
    return end === -1 ? null : end + 2;
  };
  /**
   * The string that opens at `from`: the index after its closing quote and whether it writes an escape, or `null`
   * where it is not closed before the end of its line or of the file.
   */
  const stringAt = (from: number): { end: number; escaped: boolean } | null => {
    const quote = text.charCodeAt(from);
    let escaped = false;
    for (let at = from + 1; at < text.length; at += 1) {
      const code = text.charCodeAt(at);
      if (code === quote) return { end: at + 1, escaped };
      if (isLineEnd(code)) return null;
      if (code === 0x5c) {
        escaped = true;
        at += 1;
      }
    }
    return null;
  };
  /** The index after white space and comments from `from`, or `null` where a comment is not closed. */
  const skipSpace = (from: number): number | null => {
    let at = from;
    while (at < text.length) {
      if (isSpace(text.charCodeAt(at))) at += 1;
      else if (text.startsWith('/*', at)) {
        const after = afterComment(at);
        if (after === null) return null;
        at = after;
      } else break;
    }
    return at;
  };

  while (index < text.length) {
    const code = text.charCodeAt(index);
    if (text.startsWith('/*', index)) {
      const after = afterComment(index);
      if (after === null) return { imports, unread, stop: { at: index, what: 'comment' } };
      index = after;
    } else if (code === 0x22 || code === 0x27) {
      const string = stringAt(index);
      if (string === null) return { imports, unread, stop: { at: index, what: 'string' } };
      index = string.end;
    } else if (
      (code === 0x75 || code === 0x55) &&
      text.slice(index, index + 4).toLowerCase() === 'url(' &&
      (index === 0 || !isNamePart(text.charCodeAt(index - 1)))
    ) {
      // An address that is not quoted holds no quote and no comment, and ends at the first `)`.
      const inside = skipSpace(index + 4);
      if (inside === null) return { imports, unread, stop: { at: index, what: 'comment' } };
      const next = text.charCodeAt(inside);
      if (next === 0x22 || next === 0x27) {
        index = inside;
      } else {
        const close = text.indexOf(')', inside);
        index = close === -1 ? text.length : close + 1;
      }
    } else if (
      code === 0x40 &&
      text.slice(index, index + IMPORT.length).toLowerCase() === IMPORT &&
      !isNamePart(text.charCodeAt(index + IMPORT.length))
    ) {
      const start = index;
      const at = skipSpace(index + IMPORT.length);
      if (at === null) return { imports, unread, stop: { at: index, what: 'comment' } };
      const quote = text.charCodeAt(at);
      if (quote === 0x22 || quote === 0x27) {
        const string = stringAt(at);
        if (string === null) return { imports, unread, stop: { at, what: 'string' } };
        imports.push({
          specifier: text.slice(at + 1, string.end - 1),
          start: at + 1,
          end: string.end - 1,
          escaped: string.escaped,
        });
        index = string.end;
      } else {
        unread.push(start);
        index = at;
      }
    } else {
      index += 1;
    }
  }
  return { imports, unread, stop: null };
}
