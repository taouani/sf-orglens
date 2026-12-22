/**
 * The reader of the style sheets of a Lightning web component (decision record 0194): what a style sheet imports at its
 * start, how it steps over what holds no import, and where it ends. The elements that the selectors of its rules name
 * (decision record 0225). And where a style sheet of an Aura component uses a token (decision record 0199).
 */
import { describe, expect, it } from 'vitest';
import { readSelectors, readStyle, readTokens } from '../src/extraction/styles.ts';

/** The style sheets a text imports. The text between the two indexes of each is its name. */
const imported = (text: string): string[] =>
  readStyle(text).imports.map((one) => {
    expect(text.slice(one.start, one.end)).toBe(one.specifier);
    return one.specifier;
  });

describe('the reader of style sheets', () => {
  it('reads each import of a style sheet by a string at the start of the file, in either quotes', () => {
    const text = [
      '@charset "UTF-8";',
      '@layer base, theme;',
      "@import 'c/lanternStyles';",
      '/* the shared colours */',
      '@import "c/wickStyles";',
      "@import/* between */'./beaconStyles.css';",
      '<!-- -->',
      "@import 'c/taperStyles';",
      ':host { display: block; }',
      '',
    ].join('\n');
    expect(imported(text)).toEqual(['c/lanternStyles', 'c/wickStyles', './beaconStyles.css', 'c/taperStyles']);
    expect(readStyle(text)).toMatchObject({ unread: [], stop: null });
  });

  it('ends at the first rule, as an import after a rule imports nothing, and reads nothing of the rules', () => {
    const text = [
      "@import 'c/lanternStyles';",
      ".it\\'s { content: \"@import 'c/inString'\"; }",
      "@import 'c/afterARule';",
      '.shade { background: url(/*.png); content: "open }',
      '',
    ].join('\n');
    expect(imported(text)).toEqual(['c/lanternStyles']);
    expect(readStyle(text)).toMatchObject({ unread: [], stop: null });
    // A block of `@layer` and of `@media` is a rule too.
    expect(imported("@layer base { :host { color: red; } }\n@import 'c/afterALayer';\n")).toEqual([]);
    expect(imported("@media print { }\n@import 'c/afterMedia';\n")).toEqual([]);
    // A comment before the first rule holds no import.
    expect(imported("/* @import 'c/inComment'; */\n.glow { }\n")).toEqual([]);
    // Another word after `@` is no import, and ends what is read.
    expect(imported("@importer;\n@import 'c/afterAll';\n")).toEqual([]);
  });

  it('keeps an import that names no style sheet by a string, or in capitals, and an escape in a name, apart', () => {
    const text = "@import url(c/lanternStyles);\n@IMPORT 'c/wickStyles';\n@import 'c/\\6c antern';\n";
    const reading = readStyle(text);
    expect(reading.unread).toEqual([
      { what: 'form', start: 0 },
      { what: 'case', start: 30 },
    ]);
    expect(reading.imports).toEqual([{ specifier: 'c/\\6c antern', start: 63, end: 75, escaped: true }]);
    expect(reading.stop).toBeNull();
  });

  it('says where it stopped in a comment or a string that is not closed, and keeps what it read before', () => {
    // The place is that of the comment, not of the import before it.
    expect(readStyle("@import 'c/lanternStyles';\n@import\n\n/* open")).toEqual({
      imports: [{ specifier: 'c/lanternStyles', start: 9, end: 24, escaped: false }],
      unread: [],
      stop: { at: 36, what: 'comment' },
    });
    expect(readStyle("@import 'c/lanternStyles\n';")).toEqual({
      imports: [],
      unread: [],
      stop: { at: 8, what: 'string' },
    });
    // A form feed ends a line too.
    expect(readStyle("@import 'c/lantern\fStyles';")).toMatchObject({ stop: { at: 8, what: 'string' } });
    // A backslash before a line end, also `\r\n`, joins the lines.
    expect(readStyle("@import 'c/lantern\\\r\nStyles';\n")).toMatchObject({
      imports: [{ escaped: true }],
      stop: null,
    });
  });
});

describe('the reader of the selectors of a style sheet', () => {
  /** The elements a text names in its selectors. The text at the index of each is its name. */
  const named = (text: string): string[] =>
    readSelectors(text).tags.map((one) => {
      expect(text.slice(one.start, one.start + one.name.length)).toBe(one.name);
      return one.name;
    });
  /** What of a text is not read: the kind, the text between the two indexes, and the brackets it stands in. */
  const kept = (text: string): string[] =>
    readSelectors(text).unread.map(
      (one) => `${one.what} ${text.slice(one.start, one.end)}${one.within === undefined ? '' : ` in "${one.within}"`}`,
    );

  it('reads each element with a hyphen in its name that the selector of a rule names, as written', () => {
    const text = [
      'c-lantern-shade { display: block; }',
      'c-lantern-shade::part(shade-body), div > c-wick-trim:hover,',
      'c-taper-row+c-beacon-lamp~C-Ember-Tile,ns-thing c-ok_name {',
      '    color: red;',
      '}',
      'lightning-input, my-element.wide#first[data-kind] { }',
      '',
    ].join('\n');
    expect(named(text)).toEqual([
      'c-lantern-shade',
      'c-lantern-shade',
      'c-wick-trim',
      'c-taper-row',
      'c-beacon-lamp',
      'C-Ember-Tile',
      'ns-thing',
      'c-ok_name',
      'lightning-input',
      'my-element',
    ]);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
    // The index is that of the first character of the name.
    expect(readSelectors('div c-wick-trim { }').tags).toEqual([{ name: 'c-wick-trim', start: 4 }]);
  });

  it('takes no class, id, attribute, pseudo-class or declaration for an element, and no name without a hyphen or a letter at its start', () => {
    const text = [
      '.c-lantern-shade, #c-wick-trim, [c-taper-row], [data-of="c-beacon-lamp"], :c-ember-tile, ::c-glow-panel { }',
      'div, span.c-soot-mark, slot, -c-flint-box, _c-candle-rack, 2c-torch-grip { }',
      '.lamp { font-family: c-wax-seal; animation-name: c-lamp-post; c-spark-line: 1 }',
      '.lamp { background-color: red }',
      '',
    ].join('\n');
    expect(readSelectors(text)).toEqual({ tags: [], unread: [], stop: null });
  });

  it('reads a rule in the block of an at-rule and of another rule, and nothing of the at-rule itself', () => {
    const text = [
      "@import 'c/lanternStyles';",
      '@media print { c-lantern-shade { color: red } }',
      '@supports (display: grid) { @layer base { c-wick-trim { color: red; } } }',
      'c-taper-row { color: red; c-beacon-lamp { color: blue } & > c-ember-tile { } margin: 0 }',
      '@scope (c-glow-panel) to (c-soot-mark) { c-flint-box { } }',
      '@container c-candle-rack (min-width: 1px) { }',
      '@counter-style c-torch-grip { }',
      '',
    ].join('\n');
    expect(named(text)).toEqual([
      'c-lantern-shade',
      'c-wick-trim',
      'c-taper-row',
      'c-beacon-lamp',
      'c-ember-tile',
      'c-flint-box',
    ]);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
  });

  it('takes the value of a custom property and a step of @keyframes for no rule', () => {
    const text = [
      'c-lantern-shade { --mixin: { c-wick-trim: 1; c-taper-row { } }; --plain: c-beacon-lamp; }',
      '@keyframes glow { from { } entry-crossing 10% { } to { } }',
      '@-webkit-keyframes glow { c-ember-tile { } }',
      '@KEYFRAMES glow { c-glow-panel { } }',
      // A block in the value of a property that is no custom one is a rule, and so is one after a custom name alone.
      'c-soot-mark { margin: c-flint-box { } }',
      '--c-candle-rack c-torch-grip { }',
      // After the block of `@keyframes`, a rule is a rule again.
      'c-wax-seal { }',
      '',
    ].join('\n');
    expect(named(text)).toEqual(['c-lantern-shade', 'c-soot-mark', 'c-flint-box', 'c-torch-grip', 'c-wax-seal']);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
  });

  it('reads the selectors in the brackets of a pseudo-class that takes them, and after "of"', () => {
    const text = [
      ':host(c-lantern-shade) :not(c-wick-trim, .c-no) :IS(c-taper-row) :where(c-beacon-lamp) { }',
      ':has(> c-ember-tile) ::slotted(c-glow-panel) :host-context(c-soot-mark) :not(:is(c-flint-box)) { }',
      'li:nth-child(2n+1 of c-candle-rack) p:nth-last-child(n-1 OF :not(c-torch-grip)) { }',
      '',
    ].join('\n');
    expect(named(text)).toEqual([
      'c-lantern-shade',
      'c-wick-trim',
      'c-taper-row',
      'c-beacon-lamp',
      'c-ember-tile',
      'c-glow-panel',
      'c-soot-mark',
      'c-flint-box',
      'c-candle-rack',
      'c-torch-grip',
    ]);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
  });

  it('reads no name of a part, a language or a step in brackets, and says nothing of it', () => {
    const text = [
      'c-lantern-shade::part(c-wick-trim shade-body) :lang(en-US) :dir(ltr) :state(c-taper-row) { }',
      '::highlight(c-beacon-lamp) li:nth-child(n-1) p:nth-of-type(c-ember-tile) { }',
      // What stands in brackets in such brackets is not read either.
      '::part(:not(c-glow-panel)) [data-of=(c-soot-mark)] { }',
      '',
    ].join('\n');
    expect(named(text)).toEqual(['c-lantern-shade']);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
  });

  it('keeps apart a name in brackets that are not known, one with an escape and one after the bar of a namespace', () => {
    const text = [
      ':future-thing(c-lantern-shade, ns-thing, div, .c-no) :Unknown(:not(c-wick-trim)) (c-taper-row) fn(c-beacon-lamp) { }',
      'c-\\62 adge, \\63 -ember-tile, c-glow\\{panel { }',
      '*|c-soot-mark, svg|c-flint-box, a||c-candle-rack, svg|circle { }',
      '',
    ].join('\n');
    expect(kept(text)).toEqual([
      'brackets c-lantern-shade in "future-thing"',
      'brackets ns-thing in "future-thing"',
      'brackets c-wick-trim in "unknown"',
      'brackets c-taper-row in ""',
      'brackets c-beacon-lamp in "fn"',
      'escape c-\\62 adge',
      'escape \\63 -ember-tile',
      'escape c-glow\\{panel',
      'prefix c-soot-mark',
      'prefix c-flint-box',
    ]);
    // Two bars are a combinator, and the name after them is an element.
    expect(named(text)).toEqual(['c-candle-rack']);
    expect(readSelectors(text).stop).toBeNull();
  });

  it('steps over comments, strings, escapes and the text of an address without quotes', () => {
    const text = [
      '/* c-lantern-shade { } */ c-wick-trim /* c-taper-row */ { content: "c-beacon-lamp {"; }',
      "c-ember-tile[title='} c-glow-panel {'] { background: url(c-soot-mark{;'); color: red }",
      '.it\\{s c-flint-box { background: URL( //cdn/*.png ); }',
      'c-candle-rack { background: url("a)b"); mask: curl(c-torch-grip); }',
      // A bracket of a value keeps a `;` and a `{` from ending the declaration.
      'c-wax-seal { width: calc(1px; c-lamp-post {); }',
      '<!-- c-spark-line { } -->',
      '',
    ].join('\n');
    expect(named(text)).toEqual([
      'c-wick-trim',
      'c-ember-tile',
      'c-flint-box',
      'c-candle-rack',
      'c-wax-seal',
      'c-spark-line',
    ]);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
  });

  it('says where it stopped in a comment, a string or a bracket that is not closed, and keeps the rules before', () => {
    expect(readSelectors('c-lantern-shade { }\n/* open\nc-wick-trim { }')).toEqual({
      tags: [{ name: 'c-lantern-shade', start: 0 }],
      unread: [],
      stop: { at: 20, what: 'comment' },
    });
    expect(readSelectors('c-lantern-shade { content: "open\n }\nc-wick-trim { }')).toEqual({
      tags: [{ name: 'c-lantern-shade', start: 0 }],
      unread: [],
      stop: { at: 27, what: 'string' },
    });
    // The place is that of the bracket, and the rule that holds it is not read.
    expect(readSelectors('c-lantern-shade { }\nc-wick-trim:not(.open { }\nc-taper-row { }')).toEqual({
      tags: [{ name: 'c-lantern-shade', start: 0 }],
      unread: [],
      stop: { at: 35, what: 'bracket' },
    });
    // Of brackets in brackets, the place is that of the outermost.
    expect(readSelectors('c-lantern-shade[title=(open { }')).toMatchObject({
      tags: [],
      stop: { at: 15, what: 'bracket' },
    });
    expect(readSelectors('.lamp { background: url(open }\nc-wick-trim { }')).toMatchObject({
      tags: [],
      stop: { at: 23, what: 'bracket' },
    });
    expect(readSelectors('c-lantern-shade { --mixin: { open ')).toMatchObject({
      tags: [{ name: 'c-lantern-shade' }],
      stop: { at: 27, what: 'bracket' },
    });
    // A bracket that closes nothing is stepped over, and a block that is not closed stops nothing.
    expect(readSelectors('c-lantern-shade) ] { color: red; c-wick-trim { }')).toMatchObject({
      tags: [{ name: 'c-lantern-shade' }, { name: 'c-wick-trim' }],
      stop: null,
    });
  });

  it('reads an escape as up to six hexadecimal digits with a white space, or as one character', () => {
    // The white space after the digits is of the escape: the name goes on after it.
    expect(kept('c-\\62 adge { }')).toEqual(['escape c-\\62 adge']);
    expect(kept('c-\\62\r\nadge { }')).toEqual(['escape c-\\62\r\nadge']);
    // A seventh digit is of the name, and no white space after six digits but one.
    expect(kept('c-\\0000627  c-wick-trim { }')).toEqual(['escape c-\\0000627']);
    expect(named('c-\\0000627  c-wick-trim { }')).toEqual(['c-wick-trim']);
    // An escaped bracket or brace opens nothing.
    expect(readSelectors('.a\\(b c-lantern-shade { }')).toMatchObject({
      tags: [{ name: 'c-lantern-shade' }],
      stop: null,
    });
    expect(named('.a\\{b { } c-lantern-shade { }')).toEqual(['c-lantern-shade']);
  });
});

describe('the reader of the tokens of a style sheet of an Aura component', () => {
  /** The text from each use of a token to its bracket. */
  const used = (text: string): string[] => readTokens(text).uses.map((at) => text.slice(at, text.indexOf('(', at) + 1));

  it('finds each use of a token, in the long and the short form, in any value', () => {
    const text = [
      '.THIS .lamp {',
      '    color: token(wickColor);',
      '    margin: t(taperSpace) t(taperSpace);',
      "    border: 1px solid t(glowBorder + ' ' + glowColor);",
      '}',
      '',
    ].join('\n');
    expect(used(text)).toEqual(['token(', 't(', 't(', 't(']);
    expect(readTokens(text)).toMatchObject({ uses: [25, 55, 69, 106], stop: null });
  });

  it('takes no other name, no name in capitals, no name apart from its bracket, and nothing in a comment or a string', () => {
    const text = [
      '.THIS:not(.wick) .lamp:nth-of-type(2) { width: calc(100% - 2px); }',
      '.THIS .taper { color: T(wickColor); margin: token (taperSpace); }',
      '.THIS .glow-t(x) { color: -t(wickColor); }',
      '/* color: t(wickColor); */',
      '.THIS .beacon::after { content: \'t(wickColor)\'; font-family: "token(glow)"; }',
      '.THIS .lamp\\t(wick) { color: red; }',
      '',
    ].join('\n');
    expect(readTokens(text)).toEqual({ uses: [], stop: null });
  });

  it('steps over the text of an address without quotes, and reads the one in quotes as a string', () => {
    // An address may hold what opens a comment.
    expect(readTokens('.THIS { background: url(//cdn/*.png); color: t(wickColor); }')).toEqual({
      uses: [45],
      stop: null,
    });
    expect(readTokens(".THIS { background: url( '/*.png' ); color: t(wickColor); }")).toEqual({
      uses: [44],
      stop: null,
    });
  });

  it('says where it stopped in a comment or a string that is not closed, and keeps the uses before', () => {
    expect(readTokens('.THIS { color: t(wickColor); }\n/* open')).toEqual({
      uses: [15],
      stop: { at: 31, what: 'comment' },
    });
    expect(readTokens(".THIS { content: 'open\n'; color: t(wickColor); }")).toEqual({
      uses: [],
      stop: { at: 17, what: 'string' },
    });
    // A backslash before a line end joins the lines of a string.
    expect(readTokens(".THIS { content: 'one\\\ntwo'; color: t(wickColor); }")).toMatchObject({
      uses: [36],
      stop: null,
    });
  });
});
