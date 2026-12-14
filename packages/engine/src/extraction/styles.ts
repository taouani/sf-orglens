/**
 * The reader of the style sheets of a Lightning web component (decision record 0194), and of where a style sheet of an
 * Aura component uses a token (`readTokens`, decision record 0199). Of a style sheet it reads the
 * style sheets it imports, `@import 'c/name';`, and nothing else: the name of each, with the place of its first
 * character. It is no parser of CSS. An import stands before every rule of a style sheet, after `@charset` and
 * statements of `@layer` at most, and one after a rule imports nothing, so the reader reads the statements at the start
 * of the file, steps over white space and comments between them, and ends at the first statement of another kind.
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
  /**
   * The imports that are not read, by the index where they start: one that names no style sheet by a string, as
   * `@import url(...)`, and one whose word is not written in small letters, as `@IMPORT`, which the compiler of
   * Lightning web components may not take for an import `[my reading]`.
   */
  readonly unread: readonly { readonly what: 'form' | 'case'; readonly start: number }[];
  /** Where the reader stopped before the end of what it reads, and at what. `null`: it read all it reads. */
  readonly stop: { readonly at: number; readonly what: 'string' | 'comment' } | null;
}

/** A line end of CSS. CSS takes `\r\n` for one. */
const isLineEnd = (code: number): boolean => code === 0x0a || code === 0x0d || code === 0x0c;
const isSpace = (code: number): boolean => code === 0x20 || code === 0x09 || isLineEnd(code);
/** A character of a name of CSS: a letter, a digit, `-`, `_`, a backslash that starts an escape, or beyond ASCII. */
const isNamePart = (code: number): boolean =>
  (code >= 0x61 && code <= 0x7a) ||
  (code >= 0x41 && code <= 0x5a) ||
  (code >= 0x30 && code <= 0x39) ||
  code === 0x2d ||
  code === 0x5f ||
  code === 0x5c ||
  code >= 0x80;

/** Thrown where the reader cannot go on. */
class Stop extends Error {
  readonly at: number;
  readonly what: 'string' | 'comment';
  constructor(at: number, what: 'string' | 'comment') {
    super(what);
    this.at = at;
    this.what = what;
  }
}

/** Reads what a style sheet imports. */
export function readStyle(text: string): StyleReading {
  const imports: StyleImport[] = [];
  const unread: { what: 'form' | 'case'; start: number }[] = [];

  /** The index after white space and comments from `from`. A comment that is not closed stops the reader. */
  const skipSpace = (from: number): number => {
    let at = from;
    while (at < text.length) {
      if (isSpace(text.charCodeAt(at))) {
        at += 1;
      } else if (text.startsWith('/*', at)) {
        const end = text.indexOf('*/', at + 2);
        if (end === -1) throw new Stop(at, 'comment');
        at = end + 2;
      } else if (text.startsWith('<!--', at)) {
        at += 4;
      } else if (text.startsWith('-->', at)) {
        at += 3;
      } else {
        break;
      }
    }
    return at;
  };
  /**
   * The string that opens at `from`: the index after its closing quote and whether it writes an escape. A string that
   * is not closed before the end of its line or of the file stops the reader. A backslash before a line end joins the
   * lines.
   */
  const stringAt = (from: number): { end: number; escaped: boolean } => {
    const quote = text.charCodeAt(from);
    let escaped = false;
    for (let at = from + 1; at < text.length; at += 1) {
      const code = text.charCodeAt(at);
      if (code === quote) return { end: at + 1, escaped };
      if (isLineEnd(code)) break;
      if (code === 0x5c) {
        escaped = true;
        at += text.startsWith('\r\n', at + 1) ? 2 : 1;
      }
    }
    throw new Stop(from, 'string');
  };
  /**
   * The index after the statement that starts at `from`: after the `;` that ends it, stepping over strings, comments
   * and escapes, or at the end of the file. `null` where a block opens first: the statement is a rule.
   */
  const afterStatement = (from: number): number | null => {
    let at = from;
    while (at < text.length) {
      const code = text.charCodeAt(at);
      if (code === 0x3b) return at + 1;
      if (code === 0x7b) return null;
      if (code === 0x22 || code === 0x27) at = stringAt(at).end;
      else if (text.startsWith('/*', at)) at = skipSpace(at);
      else at += code === 0x5c ? 2 : 1;
    }
    return at;
  };
  /** The word of an at-rule at `at`, as written, or `null` where none starts there. */
  const atWord = (at: number): string | null => {
    if (text.charCodeAt(at) !== 0x40) return null;
    let end = at + 1;
    while (end < text.length && isNamePart(text.charCodeAt(end))) end += 1;
    return end === at + 1 ? null : text.slice(at + 1, end);
  };

  try {
    for (let index = skipSpace(0); index < text.length; index = skipSpace(index)) {
      const word = atWord(index);
      const folded = word?.toLowerCase();
      if (word === null || folded === undefined) break;
      const start = index;
      if (folded === 'import') {
        const at = skipSpace(index + 1 + word.length);
        const quote = text.charCodeAt(at);
        if (word !== 'import') {
          unread.push({ what: 'case', start });
        } else if (quote === 0x22 || quote === 0x27) {
          const { end, escaped } = stringAt(at);
          imports.push({ specifier: text.slice(at + 1, end - 1), start: at + 1, end: end - 1, escaped });
        } else {
          unread.push({ what: 'form', start });
        }
      } else if (folded !== 'charset' && folded !== 'layer') {
        break;
      }
      const after = afterStatement(index + 1 + word.length);
      // `@layer` with a block is a rule, and so is anything else after which a block opens.
      if (after === null) break;
      index = after;
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return { imports, unread, stop: { at: error.at, what: error.what } };
  }
  return { imports, unread, stop: null };
}

/** Where a style sheet of an Aura component uses a token, and what of it is not read. */
export interface TokenReading {
  /** The index of the first character of each use, `token(` or `t(`, in the order of the file. */
  readonly uses: readonly number[];
  /** Where the reader stopped before the end of the file, and at what. `null`: it read the whole file. */
  readonly stop: { readonly at: number; readonly what: 'string' | 'comment' } | null;
}

/**
 * The index after the string that opens at `from`, or `null` where it is not closed before the end of its line or of
 * the file. A backslash before a line end joins the lines.
 */
function stringEnd(text: string, from: number): number | null {
  const quote = text.charCodeAt(from);
  for (let at = from + 1; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code === quote) return at + 1;
    if (isLineEnd(code)) return null;
    if (code === 0x5c) at += text.startsWith('\r\n', at + 1) ? 2 : 1;
  }
  return null;
}

/**
 * Reads where a style sheet of an Aura component uses a token (decision record 0199): a function `token(...)` or its
 * short form `t(...)`, which the framework replaces with the value of a token of the bundle of the tokens of the
 * namespace. It is no parser of CSS: it steps over comments, strings and the text of `url(...)` without quotes, and
 * takes every name that is `token` or `t`, in small letters and followed by a bracket at once, for a use. Where a
 * comment or a string is not closed, it says where it stopped, and the uses before are kept.
 */
export function readTokens(text: string): TokenReading {
  const uses: number[] = [];
  let at = 0;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2);
      if (end === -1) return { uses, stop: { at, what: 'comment' } };
      at = end + 2;
    } else if (code === 0x22 || code === 0x27) {
      const end = stringEnd(text, at);
      if (end === null) return { uses, stop: { at, what: 'string' } };
      at = end;
    } else if (isNamePart(code)) {
      const start = at;
      while (at < text.length && isNamePart(text.charCodeAt(at))) at += text.charCodeAt(at) === 0x5c ? 2 : 1;
      const name = text.slice(start, at);
      if (text.charCodeAt(at) !== 0x28) continue;
      if (name === 't' || name === 'token') {
        uses.push(start);
      } else if (name.toLowerCase() === 'url') {
        // The text of `url(...)` without quotes is no name, and may hold `/*`, as an address does.
        let inside = at + 1;
        while (inside < text.length && isSpace(text.charCodeAt(inside))) inside += 1;
        const quoted = text.charCodeAt(inside) === 0x22 || text.charCodeAt(inside) === 0x27;
        const close = text.indexOf(')', at);
        if (!quoted && close !== -1) at = close + 1;
      }
    } else {
      at += 1;
    }
  }
  return { uses, stop: null };
}
