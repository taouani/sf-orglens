/**
 * The readers of the style sheets of a Lightning web component (decision records 0194 and 0225), and of where a style
 * sheet of an Aura component uses a token (`readTokens`, decision record 0199). They are no parsers of CSS.
 *
 * `readStyle` reads the style sheets a style sheet imports, `@import 'c/name';`: the name of each, with the place of
 * its first character. An import stands before every rule of a style sheet, after `@charset` and statements of `@layer`
 * at most, and one after a rule imports nothing, so it reads the statements at the start of the file, steps over white
 * space and comments between them, and ends at the first statement of another kind.
 *
 * `readSelectors` reads the elements that the selectors of the rules of a style sheet name with a hyphen in the name,
 * as `c-invoice-badge`, which are the elements of components: the whole file, rule by rule, and nothing of a
 * declaration.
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
  readonly stop: { readonly at: number; readonly what: 'string' | 'comment' | 'bracket' } | null;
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

const isHex = (code: number): boolean =>
  (code >= 0x30 && code <= 0x39) || (code >= 0x61 && code <= 0x66) || (code >= 0x41 && code <= 0x46);
const isLetter = (code: number): boolean => (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a);

/** The word of an at-rule at `at`, as written, or `null` where none starts there. */
function atWord(text: string, at: number): string | null {
  if (text.charCodeAt(at) !== 0x40) return null;
  let end = at + 1;
  while (end < text.length && isNamePart(text.charCodeAt(end))) end += 1;
  return end === at + 1 ? null : text.slice(at + 1, end);
}

/**
 * The index of the `)` that closes the `url(` whose bracket is at `at`, where its text stands without quotes: such a
 * text is no name, and may hold `/*`, a quote or a `;`, as an address does. `-1`: the bracket is of no such `url(`.
 * `null`: it is not closed.
 */
function urlClose(text: string, at: number): number | null {
  if (at < 3 || text.slice(at - 3, at).toLowerCase() !== 'url' || isNamePart(text.charCodeAt(at - 4))) return -1;
  let inside = at + 1;
  while (inside < text.length && isSpace(text.charCodeAt(inside))) inside += 1;
  const first = text.charCodeAt(inside);
  if (first === 0x22 || first === 0x27) return -1;
  for (let end = inside; end < text.length; end += 1) {
    const code = text.charCodeAt(end);
    if (code === 0x29) return end;
    if (code === 0x5c) end += 1;
  }
  return null;
}

/** Thrown where the reader cannot go on. */
class Stop extends Error {
  readonly at: number;
  readonly what: 'string' | 'comment' | 'bracket';
  constructor(at: number, what: 'string' | 'comment' | 'bracket') {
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
   * The index after the statement that starts at `from`: after the `;` that ends it, stepping over strings, comments,
   * escapes, the text of `url(...)` without quotes and what stands in round or square brackets, or at the end of the
   * file. `null` where a block opens first: the statement is a rule. A bracket that is not closed stops the reader, as
   * it does that of the selectors, which reads a statement in the same way (`piece`).
   */
  const afterStatement = (from: number): number | null => {
    /** The characters that close the brackets that are open, and the index of the outermost of them. */
    const closers: number[] = [];
    let outermost = -1;
    let at = from;
    while (at < text.length) {
      const code = text.charCodeAt(at);
      if (code === 0x22 || code === 0x27) {
        at = stringAt(at).end;
      } else if (text.startsWith('/*', at)) {
        at = skipSpace(at);
      } else if (code === 0x5c) {
        at += 2;
      } else if (code === 0x28 || code === 0x5b) {
        const close = code === 0x28 ? urlClose(text, at) : -1;
        if (close === null) throw new Stop(at, 'bracket');
        if (close === -1) {
          if (closers.length === 0) outermost = at;
          closers.push(code === 0x28 ? 0x29 : 0x5d);
          at += 1;
        } else {
          at = close + 1;
        }
      } else if (closers.length > 0) {
        if (code === closers[closers.length - 1]) closers.pop();
        at += 1;
      } else if (code === 0x3b) {
        return at + 1;
      } else if (code === 0x7b) {
        return null;
      } else {
        at += 1;
      }
    }
    if (closers.length > 0) throw new Stop(outermost, 'bracket');
    return at;
  };
  try {
    for (let index = skipSpace(0); index < text.length; index = skipSpace(index)) {
      const word = atWord(text, index);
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

/** The elements that the selectors of a style sheet name with a hyphen in the name, and what of them is not read. */
export interface SelectorReading {
  /**
   * The names of elements with a hyphen that the selector of a rule names, as written, each with the index of its
   * first character, in the order of the file. Such a name is that of the element of a component.
   */
  readonly tags: readonly { readonly name: string; readonly start: number }[];
  /**
   * The names that are not read, between the indexes `start` and `end`, in the order of the file. `escape`: a name
   * of an element written with an escape, as `c-\62 adge`, whose characters do not each stand at their own column.
   * `prefix`: a name with a hyphen after the `|` of a namespace of CSS, as `*|c-badge`. `brackets`: a name with a
   * hyphen in the brackets of `within`, a pseudo-class or a pseudo-element, in small letters, of which it is not
   * known here whether its brackets hold a selector. `selector`: a name of an element with a hyphen in a selector that
   * holds the character `within`, or the mark `-->`, which no selector holds, as the `/` of `// c-badge { }`: a browser
   * takes no rule from it. `block`: such a name in the selector of a rule in the block of a rule whose selector holds
   * `within` so, or that has no selector, where `within` is empty: a browser takes no rule from that block either.
   */
  readonly unread: readonly {
    readonly what: 'escape' | 'prefix' | 'brackets' | 'selector' | 'block';
    readonly start: number;
    readonly end: number;
    readonly within?: string;
  }[];
  /** Where the reader stopped before the end of the file, and at what. `null`: it read the whole file. */
  readonly stop: { readonly at: number; readonly what: 'string' | 'comment' | 'bracket' } | null;
}

/** The pseudo-classes and pseudo-elements whose brackets hold selectors, in small letters. */
const HOLD_SELECTORS: ReadonlySet<string> = new Set([
  '-moz-any',
  '-webkit-any',
  'any',
  'cue',
  'cue-region',
  'current',
  'has',
  'host',
  'host-context',
  'is',
  'matches',
  'not',
  'slotted',
  'where',
]);
/** Those whose brackets hold a name or a word that is no selector: the name of a part, a language, a direction. */
const HOLD_NO_SELECTOR: ReadonlySet<string> = new Set([
  'active-view-transition-type',
  'dir',
  'highlight',
  'lang',
  'part',
  'state',
  'view-transition-group',
  'view-transition-image-pair',
  'view-transition-new',
  'view-transition-old',
]);
/** The characters that stand in a selector outside brackets, besides those of names and white space. */
const IN_SELECTORS: ReadonlySet<number> = new Set(Array.from('.#:,>+~*|&', (one) => one.charCodeAt(0)));
/** What a block holds: rules, the steps of `@keyframes`, or nothing that is read. */
const RULES = 0;
const STEPS = 1;
const NOTHING = 2;
/** `@keyframes`, also with the prefix of a browser, in small letters. Its rules name steps, not elements. */
const KEYFRAMES = /^(?:-[a-z]+-)?keyframes$/;

/** A bracket that is open in a selector. */
interface Bracket {
  /** The character that closes it. */
  readonly closer: number;
  /** Whether what stands in it is read as a selector. */
  reads: boolean;
  /** `:nth-child(...)` and the like before the word `of`: after it stands a selector, which is read. */
  readonly nth: boolean;
  /** Whether a name in it that is not read is known to be no selector, so that nothing is said of it. */
  readonly quiet: boolean;
  /** The pseudo-class or pseudo-element it is of, in small letters, where what it holds is not known. */
  readonly within: string;
}

/**
 * Reads the elements that the selectors of the rules of a style sheet of a Lightning web component name with a hyphen
 * in the name (decision record 0225): `c-invoice-badge` in `c-invoice-badge::part(label) { ... }` is the element of
 * the component `invoiceBadge`. It is no parser of CSS. It reads the file in pieces, each up to the `;` that ends a
 * statement or a declaration, the `{` that opens a block or the `}` that closes one, stepping over comments, strings,
 * escapes, the text of `url(...)` without quotes and what stands in round or square brackets. A piece that a `{` ends
 * and that starts with no `@` is the selector of a rule, wherever it stands: in the file, in the block of `@media` and
 * the like, or in the block of another rule. The value of a custom property (`--name: { ... }`) is no rule, and
 * neither is a step of `@keyframes`. Outside every block, the marks `<!--` and `-->` are stepped over between two
 * rules, as CSS does, what starts as a custom property is declared is no rule, so nothing of its block is read, and
 * only a `{` ends what starts with no `@`: a `;` or a `}` there is of the selector after it.
 *
 * In a selector, a name is that of an element where no `.`, `#` or `:` stands before it, no bracket at once after it
 * and no single `|` after it, which makes it the prefix of a namespace, outside square brackets, and outside round
 * brackets but those of a pseudo-class that takes selectors, such as `:not(...)`, `:is(...)`, `:host(...)` and
 * `::slotted(...)`, and after the word `of` in `:nth-child(...)`. What stands in the brackets of `::part(...)`,
 * `::highlight(...)`, `:lang(...)`, `:dir(...)`, `:state(...)` and of the pseudo-elements of a view transition is no
 * selector. A comment stands between two tokens and is of neither. Of the names of elements only those that start
 * with a letter and hold a hyphen are given: an element of HTML has none.
 *
 * A selector that holds, outside brackets, a character that no selector holds, as the `/` of `// c-badge { }` or the
 * `;` after the block of the rule before, a string, an address without quotes, the mark `-->` or a bracket that no
 * pseudo-class opens, or anywhere a bracket that closes none that is open, is one a browser takes no rule from, and
 * none from the block of its rule: its names and those of the selectors in that block are given as not read, and none
 * as an element. A block with no selector before it is no rule either.
 *
 * Where a comment, a string or a bracket is not closed, it says where it stopped, and the names before are kept.
 */
export function readSelectors(text: string): SelectorReading {
  const tags: { name: string; start: number }[] = [];
  const unread: { what: SelectorReading['unread'][number]['what']; start: number; end: number; within?: string }[] = [];
  let stop: SelectorReading['stop'] = null;

  /** The index after the comment or the string that opens at `at`, `-1` where neither does, `null` where it stops. */
  const stepOver = (at: number): number | null => {
    const code = text.charCodeAt(at);
    if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2);
      if (end === -1) stop = { at, what: 'comment' };
      return end === -1 ? null : end + 2;
    }
    if (code !== 0x22 && code !== 0x27) return -1;
    const end = stringEnd(text, at);
    if (end === null) stop = { at, what: 'string' };
    return end;
  };
  /**
   * The index after the escape that the backslash at `at` starts: up to six hexadecimal digits and one white space
   * after them, or one other character.
   */
  const afterEscape = (at: number): number => {
    let digits = 0;
    while (digits < 6 && isHex(text.charCodeAt(at + 1 + digits))) digits += 1;
    if (digits === 0) return at + 2;
    const end = at + 1 + digits;
    if (text.startsWith('\r\n', end)) return end + 2;
    return isSpace(text.charCodeAt(end)) ? end + 1 : end;
  };
  /** `urlClose` at `at`, which stops the reader where the `url(` is not closed. */
  const urlEnd = (at: number): number | null => {
    const end = urlClose(text, at);
    if (end === null) stop = { at, what: 'bracket' };
    return end;
  };
  /** Whether a name that starts with `--` stands at `at` with a colon after it, as a custom property is declared. */
  const declaresCustom = (at: number): boolean => {
    if (!text.startsWith('--', at)) return false;
    let end = at;
    while (end < text.length && isNamePart(text.charCodeAt(end))) {
      end = text.charCodeAt(end) === 0x5c ? afterEscape(end) : end + 1;
    }
    while (end < text.length) {
      if (isSpace(text.charCodeAt(end))) {
        end += 1;
      } else if (text.startsWith('/*', end)) {
        const close = text.indexOf('*/', end + 2);
        // A comment that is not closed stops the reader of the piece.
        if (close === -1) return false;
        end = close + 2;
      } else {
        break;
      }
    }
    return text.charCodeAt(end) === 0x3a;
  };

  /**
   * The piece that starts at `from`: the index of its first character after white space and comments, and outside every
   * block (`outside`) after the marks `<!--` and `-->` too, which CSS steps over there, that of the `;`, `{` or `}` that
   * ends it, that character, `0` at the end of the file, and whether it starts as a custom property is declared.
   * Outside every block a `}` ends nothing, and a `;` only what starts with `@`: there CSS takes everything up to the
   * next `{` for the selector of a rule. `null` where the reader stops.
   */
  const piece = (
    from: number,
    outside: boolean,
  ): { first: number; end: number; by: number; custom: boolean } | null => {
    let first = from;
    while (first < text.length) {
      if (isSpace(text.charCodeAt(first))) {
        first += 1;
      } else if (text.startsWith('/*', first)) {
        const after = stepOver(first);
        if (after === null) return null;
        first = after;
      } else if (outside && text.startsWith('<!--', first)) {
        first += 4;
      } else if (outside && text.startsWith('-->', first)) {
        first += 3;
      } else {
        break;
      }
    }
    const custom = declaresCustom(first);
    // The value of a custom property in a block holds anything, also a block in braces, which is no block of a rule.
    const braces = custom && !outside;
    /** Whether a `;` ends the piece: in a block, and outside every block that of a statement of an at-rule. */
    const ends = !outside || text.charCodeAt(first) === 0x40;
    /** The characters that close the brackets that are open, and the index of the outermost of them. */
    const closers: number[] = [];
    let outermost = -1;
    let at = first;
    while (at < text.length) {
      const code = text.charCodeAt(at);
      const after = stepOver(at);
      if (after === null) return null;
      if (after !== -1) {
        at = after;
      } else if (code === 0x5c) {
        at = afterEscape(at);
      } else if (code === 0x28 || code === 0x5b || (code === 0x7b && braces)) {
        const close = code === 0x28 ? urlEnd(at) : -1;
        if (close === null) return null;
        if (close === -1) {
          if (closers.length === 0) outermost = at;
          closers.push(code === 0x28 ? 0x29 : code === 0x5b ? 0x5d : 0x7d);
          at += 1;
        } else {
          at = close + 1;
        }
      } else if (closers.length > 0) {
        if (code === closers[closers.length - 1]) closers.pop();
        at += 1;
      } else if (code === 0x7b || (code === 0x3b && ends) || (code === 0x7d && !outside)) {
        return { first, end: at, by: code, custom };
      } else {
        at += 1;
      }
    }
    if (closers.length > 0) {
      stop = { at: outermost, what: 'bracket' };
      return null;
    }
    return { first, end: at, by: 0, custom };
  };

  /**
   * Reads the selector between `from` and `end`, in which every comment, string and bracket is closed. `around`: what
   * the selector of a rule around it holds that no selector does, where one does. It gives back what makes the rule one
   * a browser does not take: what its own selector holds, the empty text where it has none, else `around`, else `null`.
   */
  const selector = (from: number, end: number, around: string | null): string | null => {
    const open: Bracket[] = [];
    const firstTag = tags.length;
    const firstUnread = unread.length;
    /**
     * The index of the first character that no selector holds, `-1` where there is none: one outside brackets, or a
     * bracket that closes none that is open.
     */
    let foreign = -1;
    /** The name that stands at once before a bracket, in small letters, and whether a `:` stands before it. */
    let called: { name: string; pseudo: boolean; at: number } | null = null;
    /** The character before `at` and the one before that, `0` at the start. A comment is none: it is of no token. */
    let before = 0;
    let earlier = 0;
    const passed = (code: number): void => {
      earlier = before;
      before = code;
    };
    let at = from;
    while (at < end) {
      const code = text.charCodeAt(at);
      const top = open[open.length - 1];
      // The piece was read to its end, so each of these ends: `null` is not given here.
      const after = stepOver(at);
      const close = code === 0x28 ? urlEnd(at) : -1;
      if (after !== null && after !== -1) {
        if (code === 0x22 || code === 0x27) {
          if (top === undefined && foreign === -1) foreign = at;
          passed(code);
        }
        at = after;
      } else if (close !== null && close !== -1) {
        // An address is of a value, and of no selector.
        if (top === undefined && foreign === -1) foreign = at;
        at = close + 1;
        passed(0x29);
      } else if (code === 0x5b) {
        open.push({ closer: 0x5d, reads: false, nth: false, quiet: true, within: '' });
        at += 1;
        passed(code);
      } else if (code === 0x28) {
        const of = called !== null && called.at === at && called.pseudo ? called.name : null;
        const within = called !== null && called.at === at ? called.name : '';
        // Outside brackets, only a pseudo-class or a pseudo-element has brackets.
        if (top === undefined && of === null && foreign === -1) foreign = at;
        if (top !== undefined && !top.reads) {
          // Nothing is read in a bracket in which nothing is read around it.
          open.push({ closer: 0x29, reads: false, nth: false, quiet: top.quiet, within: top.within });
        } else if (of !== null && HOLD_SELECTORS.has(of)) {
          open.push({ closer: 0x29, reads: true, nth: false, quiet: true, within });
        } else if (of?.startsWith('nth-') === true) {
          open.push({ closer: 0x29, reads: false, nth: true, quiet: true, within });
        } else {
          open.push({ closer: 0x29, reads: false, nth: false, quiet: of !== null && HOLD_NO_SELECTOR.has(of), within });
        }
        at += 1;
        passed(code);
      } else if (code === 0x29 || code === 0x5d) {
        if (top?.closer === code) open.pop();
        else if (foreign === -1) foreign = at;
        at += 1;
        passed(code);
      } else if (!isNamePart(code)) {
        if (top === undefined && foreign === -1 && !isSpace(code) && !IN_SELECTORS.has(code)) foreign = at;
        at += 1;
        passed(code);
      } else {
        const start = at;
        let escaped = false;
        while (at < end && isNamePart(text.charCodeAt(at))) {
          if (text.charCodeAt(at) === 0x5c) {
            escaped = true;
            at = Math.min(afterEscape(at), end);
          } else {
            at += 1;
          }
        }
        const name = text.slice(start, at);
        // `-->` where a name starts is the mark that ends an HTML comment, which is of no selector.
        if (name === '--' && text.charCodeAt(at) === 0x3e && top === undefined && foreign === -1) foreign = start;
        // A hyphen in a name that starts with a letter: the name of the element of a component, if one of an element.
        const hyphened = isLetter(text.charCodeAt(start)) && name.includes('-');
        // What follows the name, after comments: one `|` makes it the prefix of a namespace of CSS, as in `svg|a`.
        let next = at;
        while (next < end && text.startsWith('/*', next)) next = text.indexOf('*/', next + 2) + 2;
        const prefixes = text.charCodeAt(next) === 0x7c && text.charCodeAt(next + 1) !== 0x7c;
        if (text.charCodeAt(at) === 0x28) {
          // The name of a pseudo-class or a pseudo-element with brackets, which the bracket reads.
          called = { name: name.toLowerCase(), pseudo: before === 0x3a, at };
        } else if (before === 0x2e || before === 0x23 || before === 0x3a) {
          // A class, an id, a pseudo-class or a pseudo-element.
        } else if (top !== undefined && !top.reads) {
          if (top.nth && name.toLowerCase() === 'of') top.reads = true;
          else if (!top.quiet && hyphened) unread.push({ what: 'brackets', start, end: at, within: top.within });
        } else if (prefixes) {
          // The prefix of a namespace, which names no element.
        } else if (escaped) {
          unread.push({ what: 'escape', start, end: at });
        } else if (!hyphened) {
          // An element of HTML, a step of an animation, a number.
        } else if (before === 0x7c && earlier !== 0x7c) {
          unread.push({ what: 'prefix', start, end: at });
        } else {
          tags.push({ name, start });
        }
        passed(0x61);
      }
    }
    // A block with no selector before it is no rule either.
    const none = from === end;
    if (foreign === -1 && !none && around === null) return null;
    // No browser takes a rule from such a selector, nor a rule in the block of such a rule, so none of its names is
    // that of an element a rule is of.
    const mark = text.startsWith('-->', foreign) ? '-->' : text.charAt(foreign);
    const own = none ? '' : foreign === -1 ? null : mark;
    const within = own ?? around ?? '';
    const what = own === null ? 'block' : 'selector';
    const dropped = [
      ...tags.splice(firstTag).map(({ name, start }) => ({ start, end: start + name.length })),
      ...unread.splice(firstUnread).map(({ start, end: last }) => ({ start, end: last })),
    ].sort((a, b) => a.start - b.start);
    for (const { start, end: last } of dropped) unread.push({ what, start, end: last, within });
    return within;
  };

  /**
   * What each block that is open holds, and what the selector of a rule around it holds that no selector does: a
   * browser takes no rule from the block of such a rule either.
   */
  const blocks: { holds: number; refused: string | null }[] = [];
  let from = 0;
  while (from < text.length) {
    const around = blocks[blocks.length - 1];
    const refused = around?.refused ?? null;
    const one = piece(from, around === undefined);
    if (one === null) break;
    if (one.by === 0x7b) {
      if (around?.holds === NOTHING || (around === undefined && one.custom)) {
        // In the file, what starts as a custom property is declared is no rule, and nothing of its block is read.
        blocks.push({ holds: NOTHING, refused: null });
      } else if (text.charCodeAt(one.first) === 0x40) {
        const word = atWord(text, one.first);
        blocks.push({ holds: word !== null && KEYFRAMES.test(word.toLowerCase()) ? STEPS : RULES, refused });
      } else {
        const by = around?.holds === STEPS ? refused : selector(one.first, one.end, refused);
        blocks.push({ holds: RULES, refused: by });
      }
    } else if (one.by === 0x7d) {
      blocks.pop();
    }
    from = one.end + 1;
  }
  return { tags, unread, stop };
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
