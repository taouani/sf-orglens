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

  it('steps over the text of an address without quotes, which is no comment and no string', () => {
    // `/*` and a quote in such an address open nothing, and the import after it is read.
    const text = "@import url(//cdn.example/*.css);\n@import URL( it's.css );\n@import 'c/lanternStyles';\n";
    expect(readStyle(text)).toEqual({
      imports: [{ specifier: 'c/lanternStyles', start: 68, end: 83, escaped: false }],
      unread: [
        { what: 'form', start: 0 },
        { what: 'form', start: 34 },
      ],
      stop: null,
    });
    // An address in quotes is a string, and another name before the bracket is no address.
    expect(readStyle("@import url('open);\n")).toMatchObject({ stop: { at: 12, what: 'string' } });
    expect(readStyle('@import curl(/*open);\n')).toMatchObject({ stop: { at: 13, what: 'comment' } });
    // One that is not closed stops the reader at its bracket, as it stops the reader of the selectors.
    const open = "@import url(open;\n@import 'c/lanternStyles';\nc-wick-trim { }\n";
    expect(readStyle(open)).toEqual({
      imports: [],
      unread: [{ what: 'form', start: 0 }],
      stop: { at: 11, what: 'bracket' },
    });
    expect(readSelectors(open)).toEqual({ tags: [], unread: [], stop: { at: 11, what: 'bracket' } });
  });

  it('counts round and square brackets in a statement, as the reader of the selectors does', () => {
    // A `;` in brackets ends no statement.
    const whole = "@import 'c/lanternStyles' supports(display: grid; gap: 1px) [a;b];\n@import 'c/wickStyles';\n";
    expect(readStyle(whole)).toMatchObject({
      imports: [{ specifier: 'c/lanternStyles' }, { specifier: 'c/wickStyles' }],
      stop: null,
    });
    // A bracket that is not closed takes the rest of the file, so nothing after it is an import.
    const open = "@import 'c/lanternStyles' (;\n@import 'c/wickStyles';\nc-taper-row { }\n";
    expect(readStyle(open)).toMatchObject({
      imports: [{ specifier: 'c/lanternStyles' }],
      stop: { at: open.indexOf('('), what: 'bracket' },
    });
    expect(readSelectors(open)).toEqual({ tags: [], unread: [], stop: { at: open.indexOf('('), what: 'bracket' } });
    const square = "@import 'c/lanternStyles' (a [b);\n@import 'c/wickStyles';\n";
    expect(readStyle(square).stop).toEqual({ at: square.indexOf('('), what: 'bracket' });
    // White space between the bracket of an address and its quote: the address is a string, which is not closed.
    const quoted = '@import url( "c/lantern.css';
    expect(readStyle(quoted).stop).toEqual({ at: quoted.indexOf('"'), what: 'string' });
    expect(readSelectors(quoted).stop).toEqual({ at: quoted.indexOf('"'), what: 'string' });
    // An escaped bracket opens nothing, and a `}` ends no statement.
    const plain = "@import 'c/lanternStyles' a\\(b };\n@import 'c/wickStyles';\n";
    expect(readStyle(plain)).toMatchObject({
      imports: [{ specifier: 'c/lanternStyles' }, { specifier: 'c/wickStyles' }],
      stop: null,
    });
    expect(readSelectors(plain).stop).toBeNull();
    // An escaped bracket closes no address.
    const escaped = "@import url(a\\)b;c) screen;\n@import 'c/wickStyles';\n";
    expect(readStyle(escaped)).toMatchObject({
      imports: [{ specifier: 'c/wickStyles' }],
      unread: [{ what: 'form', start: 0 }],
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
      ':future-thing(c-lantern-shade, ns-thing, div, .c-no) :Unknown(:not(c-wick-trim)) { }',
      // A bracket that no pseudo-class opens, in brackets that hold selectors.
      ':not((c-taper-row), fn(c-beacon-lamp)) { }',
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
    // A bracket that closes nothing stops nothing, and neither does a block that is not closed.
    expect(readSelectors('c-lantern-shade) ] { color: red; c-wick-trim { }')).toMatchObject({
      tags: [],
      unread: [
        { what: 'selector', start: 0, within: ')' },
        { what: 'block', start: 33, within: ')' },
      ],
      stop: null,
    });
    expect(readSelectors('c-lantern-shade { color: red; c-wick-trim { ')).toMatchObject({
      tags: [{ name: 'c-lantern-shade' }, { name: 'c-wick-trim' }],
      stop: null,
    });
    // The rule in whose declaration it stops was read before.
    expect(readSelectors('c-lantern-shade { width: calc(1px; }\nc-wick-trim { }')).toEqual({
      tags: [{ name: 'c-lantern-shade', start: 0 }],
      unread: [],
      stop: { at: 29, what: 'bracket' },
    });
  });

  it('reads no element from a selector that holds what no selector holds, and keeps its names as not read', () => {
    // A rule switched off with `//`, which is no comment of CSS: a browser takes no rule from it.
    const off = '// c-lantern-shade, ns-thing > div { display: none }\nc-wick-trim { }';
    expect(kept(off)).toEqual(['selector c-lantern-shade in "/"', 'selector ns-thing in "/"']);
    expect(named(off)).toEqual(['c-wick-trim']);
    // The character is the first such one, and a name in brackets or with an escape of such a selector is kept so too.
    expect(kept('c-taper-row :future(c-beacon-lamp) c-\\62 adge $ % { }')).toEqual([
      'selector c-taper-row in "$"',
      'selector c-beacon-lamp in "$"',
      'selector c-\\62 adge in "$"',
    ]);
    // A string, a bracket that no pseudo-class opens, and one that closes nothing.
    expect(kept('c-ember-tile "open" { }')).toEqual([`selector c-ember-tile in """`]);
    expect(kept("c-ember-tile 'open' { }")).toEqual([`selector c-ember-tile in "'"`]);
    expect(kept('(c-glow-panel) { }')).toEqual(['selector c-glow-panel in "("']);
    expect(kept('fn(c-soot-mark) c-flint-box { }')).toEqual([
      'selector c-soot-mark in "("',
      'selector c-flint-box in "("',
    ]);
    expect(kept('c-candle-rack) ] { }')).toEqual(['selector c-candle-rack in ")"']);
    expect(kept('c-torch-grip = 1, c-wax-seal ! { }')).toEqual([
      'selector c-torch-grip in "="',
      'selector c-wax-seal in "="',
    ]);
    for (const text of ['c-a "x" { }', '(c-a) { }', 'c-a ] { }', 'c-a @ b { }', 'c-a < b { }', 'c-a ? { }']) {
      expect(named(text)).toEqual([]);
    }
    // In brackets, such a character is of what they hold, and each character of a selector is none.
    const whole =
      'c-lamp-post[title="/"]:not([data-of$=x], .it) > c-spark-line + * ~ c-shade-body, & || c-shade-foot { }';
    expect(named(whole)).toEqual(['c-lamp-post', 'c-spark-line', 'c-shade-body', 'c-shade-foot']);
    expect(readSelectors(whole).unread).toEqual([]);
  });

  it('takes a `;` or a `}` outside every block for a part of the selector after it, as CSS does', () => {
    // A `;` after the block of a rule: a browser takes no rule from what follows it, nor from the block of that.
    const stray = '.a { color: red };\nc-lantern-shade { c-wick-trim { } }\nc-taper-row { }';
    expect(named(stray)).toEqual(['c-taper-row']);
    expect(kept(stray)).toEqual(['selector c-lantern-shade in ";"', 'block c-wick-trim in ";"']);
    // A `}` that closes nothing.
    const closed = 'c-beacon-lamp { } }\nc-ember-tile { }\nc-glow-panel { }';
    expect(named(closed)).toEqual(['c-beacon-lamp', 'c-glow-panel']);
    expect(kept(closed)).toEqual(['selector c-ember-tile in "}"']);
    // What follows is the selector of a rule also where it starts as an at-rule does, and its block is of that rule.
    const media = 'c-soot-mark { }\n;\n@media print { c-flint-box { } @keyframes c-a { from { } } }\nc-candle-rack { }';
    expect(named(media)).toEqual(['c-soot-mark', 'c-candle-rack']);
    expect(kept(media)).toEqual(['block c-flint-box in ";"']);
    // A note switched off with `//` that holds a `;` takes the rule after it with it.
    const note = '// a note; of two parts\nc-torch-grip { }\nc-wax-seal { }';
    expect(named(note)).toEqual(['c-wax-seal']);
    expect(kept(note)).toEqual(['selector c-torch-grip in "/"']);
    // The statement of an at-rule ends at its `;`, and in a block a `;` ends a declaration.
    const statements = [
      "@import 'c/lanternStyles';",
      '@namespace svg url(http://www.w3.org/2000/svg);',
      'c-lamp-post { color: red; c-spark-line { }; c-shade-body { } }',
    ].join('\n');
    expect(named(statements)).toEqual(['c-lamp-post', 'c-spark-line', 'c-shade-body']);
    expect(readSelectors(statements)).toMatchObject({ unread: [], stop: null });
    // A second `;` after a statement is of the selector after it.
    expect(kept("@import 'c/lanternStyles';;\nc-shade-foot { }")).toEqual(['selector c-shade-foot in ";"']);
  });

  it('takes back only the names of the selector that holds what none does, and of the rules in its block', () => {
    const text = [
      'c-lantern-shade { }',
      '// c-wick-trim { c-taper-row:hover, ns-thing { } @media print { c-beacon-lamp { } } }',
      'c-ember-tile { c-glow-panel { } }',
      '',
    ].join('\n');
    expect(named(text)).toEqual(['c-lantern-shade', 'c-ember-tile', 'c-glow-panel']);
    expect(kept(text)).toEqual([
      'selector c-wick-trim in "/"',
      'block c-taper-row in "/"',
      'block ns-thing in "/"',
      'block c-beacon-lamp in "/"',
    ]);
    // So is a rule in the block of a rule in it, and one in a step of `@keyframes` in it.
    expect(kept('// c-lamp-post { c-spark-line { c-shade-body { } } }')).toEqual([
      'selector c-lamp-post in "/"',
      'block c-spark-line in "/"',
      'block c-shade-body in "/"',
    ]);
    expect(kept('// c-lamp-post { @keyframes glow { from { c-shade-foot { } } } }')).toEqual([
      'selector c-lamp-post in "/"',
      'block c-shade-foot in "/"',
    ]);
    // A selector in such a block that holds such a character of its own says its own.
    expect(kept('$ c-soot-mark { c-flint-box % { c-candle-rack { } } }')).toEqual([
      'selector c-soot-mark in "$"',
      'selector c-flint-box in "%"',
      'block c-candle-rack in "%"',
    ]);
    // A block with no selector is no rule, and neither is a rule in it.
    const bare = '/* .lamp */ { c-shade-foot { } }\nc-lantern-shade { { c-wick-trim { } } c-taper-row { } }';
    expect(named(bare)).toEqual(['c-lantern-shade', 'c-taper-row']);
    expect(kept(bare)).toEqual(['block c-shade-foot in ""', 'block c-wick-trim in ""']);
    // A name after a string, a bracket or a bracket that closes nothing is no class of the dot before them.
    expect(kept('."x"c-lantern-shade { }')).toEqual(['selector c-lantern-shade in """']);
    expect(kept('.(c-taper-row) { }')).toEqual(['selector c-taper-row in "("']);
    expect(kept('.)c-wick-trim { }')).toEqual(['selector c-wick-trim in ")"']);
    // The first such character is the one that is said, whatever it is.
    expect(kept('c-torch-grip "x" (c-wax-seal) { }')).toEqual([
      'selector c-torch-grip in """',
      'selector c-wax-seal in """',
    ]);
    expect(kept('c-lamp-post% { }')).toEqual(['selector c-lamp-post in "%"']);
    expect(kept('c-spark-line! { }')).toEqual(['selector c-spark-line in "!"']);
  });

  it('takes an address, a bracket that closes none that is open and the end of an HTML comment for none of a selector', () => {
    // A declaration that lacks its `;` before a rule, with an address without quotes.
    const address = '.p {\n  background: url(lamp.png)\n  c-lantern-shade { }\n}';
    expect(named(address)).toEqual([]);
    expect(kept(address)).toEqual(['selector c-lantern-shade in "("']);
    // In brackets too, a bracket that closes none that is open is of no selector.
    expect(kept('c-wick-trim:not(c-taper-row]) { }')).toEqual([
      'selector c-wick-trim in "]"',
      'selector c-taper-row in "]"',
    ]);
    expect(kept('c-beacon-lamp[title)] c-ember-tile { }')).toEqual([
      'selector c-beacon-lamp in ")"',
      'selector c-ember-tile in ")"',
    ]);
    expect(named('c-beacon-lamp[title=")"]:not([a="]"]) c-ember-tile { }')).toEqual(['c-beacon-lamp', 'c-ember-tile']);
    // `-->` is stepped over only between two rules outside every block.
    expect(kept('.p { --> c-glow-panel { } }')).toEqual(['selector c-glow-panel in "-->"']);
    expect(kept('c-soot-mark --> c-flint-box { }')).toEqual([
      'selector c-soot-mark in "-->"',
      'selector c-flint-box in "-->"',
    ]);
    expect(named('c-candle-rack --->c-torch-grip, _-->c-wax-seal { }')).toEqual([
      'c-candle-rack',
      'c-torch-grip',
      'c-wax-seal',
    ]);
    // Two hyphens alone are a name, and the first thing that no selector holds is the one that is said.
    expect(named('-- c-lantern-shade, --x c-wick-trim { }')).toEqual(['c-lantern-shade', 'c-wick-trim']);
    expect(kept('c-soot-mark $ --> c-flint-box { }')).toEqual([
      'selector c-soot-mark in "$"',
      'selector c-flint-box in "$"',
    ]);
    // In the brackets of a pseudo-class an address is of what they hold, as any character is.
    expect(named('c-lamp-post:is(url(lamp.png), c-spark-line) { }')).toEqual(['c-lamp-post', 'c-spark-line']);
  });

  it('steps over the marks of an HTML comment outside every block, and takes them for no mark in one', () => {
    const text = [
      '<!--c-lantern-shade { }',
      '-->',
      'c-wick-trim:hover { color: red }',
      '<!-- @keyframes c-taper-row { from { } to { } } -->',
      '<!--',
      '@layer c-beacon-lamp { c-ember-tile { } }',
      '--> c-glow-panel { }',
      '',
    ].join('\n');
    expect(named(text)).toEqual(['c-lantern-shade', 'c-wick-trim', 'c-ember-tile', 'c-glow-panel']);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
    // In a block the marks are of the selector, which then is none.
    expect(named('@media print { <!-- c-soot-mark { } }')).toEqual([]);
    expect(kept('@media print { <!-- c-soot-mark { } }')).toEqual(['selector c-soot-mark in "<"']);
  });

  it('takes what starts as a custom property is declared for no rule, in the file with its block', () => {
    // In a block it is a declaration to its `;`, braces and all, also with white space or a comment before the colon.
    const nested = 'c-lantern-shade { --mixin /* of */ : a { c-wick-trim { } } c-taper-row { }; c-beacon-lamp { } }';
    expect(named(nested)).toEqual(['c-lantern-shade', 'c-beacon-lamp']);
    // A custom name that no colon follows at once is of a selector.
    expect(named('c-lantern-shade { --mixin c-wick-trim:hover { } }')).toEqual(['c-lantern-shade', 'c-wick-trim']);
    // In the file it is no declaration and no rule: nothing of its block is read, and the rule after it is. No `;`
    // ends it there, so one without a block takes the block of the rule after it.
    const outside =
      '--mixin: a { c-ember-tile { c-glow-panel { } } } c-soot-mark:hover { }\n--plain: 1;\nc-flint-box { }';
    expect(named(outside)).toEqual(['c-soot-mark']);
    expect(readSelectors(outside)).toMatchObject({ unread: [], stop: null });
    // One hyphen makes no custom property, and neither does a colon that is written with an escape.
    expect(named('c-lamp-post { -mixin: { c-spark-line { } } }')).toEqual(['c-lamp-post', 'c-spark-line']);
    expect(named('--mixin\\: c-shade-body { }')).toEqual(['c-shade-body']);
  });

  it('takes the prefix of a namespace for no element, and a comment for no part of a name', () => {
    const text = 'c-ns|div, my-ns|c-lantern-shade, c-ns/* of */|a, c-wick-trim || td, c-ns|* { }';
    expect(readSelectors(text)).toEqual({
      tags: [{ name: 'c-wick-trim', start: 49 }],
      unread: [{ what: 'prefix', start: 16, end: 31 }],
      stop: null,
    });
    // White space before the bar ends the name: it is an element, and the bar is of the name after it.
    expect(named('c-taper-row |a { }')).toEqual(['c-taper-row']);
    // A comment between a dot, a colon or a bar and the name is of neither: the name is still a class and the like.
    expect(named('./**/c-lantern-shade, :/**/c-wick-trim, #/**/c-taper-row { }')).toEqual([]);
    expect(kept('svg|/* of */c-beacon-lamp { }')).toEqual(['prefix c-beacon-lamp']);
    expect(named('a ||/**/c-ember-tile, a/**/c-glow-panel { }')).toEqual(['c-ember-tile', 'c-glow-panel']);
    // A name between two bars, and one after two of them, which is the combinator of columns.
    expect(readSelectors('c-ns|c-spark-line|c-shade-body{}')).toEqual({
      tags: [],
      unread: [{ what: 'prefix', start: 18, end: 30 }],
      stop: null,
    });
    expect(named('c-shade-foot||c-lantern-shade{ }')).toEqual(['c-shade-foot', 'c-lantern-shade']);
    // A prefix written with an escape is a prefix, and says nothing.
    expect(kept('c\\-ns|c-wick-trim { }')).toEqual(['prefix c-wick-trim']);
    // A comment between the colon and the name of a pseudo-class is of neither.
    expect(named(':/**/not(c-taper-row) { }')).toEqual(['c-taper-row']);
  });

  it('reads the selectors in the brackets of every pseudo-class and pseudo-element that takes them', () => {
    const text = [
      ':matches(c-lantern-shade) :any(c-wick-trim) :-webkit-any(c-taper-row) :-moz-any(c-beacon-lamp) { }',
      '::cue(c-ember-tile) ::cue-region(c-glow-panel) :current(c-soot-mark) { }',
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
    ]);
    expect(readSelectors(text)).toMatchObject({ unread: [], stop: null });
    // A direction is no selector, and nothing is said of it.
    expect(readSelectors('c-lantern-shade:dir(c-rtl) { }')).toMatchObject({
      tags: [{ name: 'c-lantern-shade' }],
      unread: [],
    });
    // The name of a view transition is no selector, and nothing is said of it.
    const names = [
      '::view-transition-group(c-lantern-shade) ::view-transition-image-pair(c-wick-trim) { }',
      '::view-transition-old(c-taper-row) ::view-transition-new(c-beacon-lamp) { }',
      ':active-view-transition-type(c-ember-tile) { }',
    ].join('\n');
    expect(readSelectors(names)).toEqual({ tags: [], unread: [], stop: null });
  });

  it('takes every white space of CSS between the tokens of a selector, and a string over two lines', () => {
    expect(named('c-lantern-shade\r\n>\rc-wick-trim\f+\tc-taper-row\n{ }')).toEqual([
      'c-lantern-shade',
      'c-wick-trim',
      'c-taper-row',
    ]);
    // A backslash before a line end joins the lines of a string, so the brace in it opens nothing.
    expect(named('c-beacon-lamp { content: "a\\\n} c-ember-tile {"; }\nc-glow-panel { }')).toEqual([
      'c-beacon-lamp',
      'c-glow-panel',
    ]);
    // `url` is an address only as a name of its own: after another letter the bracket is one of a value.
    expect(named('c-soot-mark { mask: curl(/*); c-flint-box { } */ ); }')).toEqual(['c-soot-mark']);
    expect(readSelectors('c-soot-mark { mask: url(/*); c-flint-box { } */ ); }')).toMatchObject({
      tags: [{ name: 'c-soot-mark' }, { name: 'c-flint-box' }],
      stop: null,
    });
  });

  it('stops where the reader of the imports stops, in the statements at the start of a file', () => {
    const texts = [
      "@import 'c/open\n';\nc-wick-trim { }",
      '@import\n/* open',
      '@import url(open;\nc-wick-trim { }',
      '@charset "open;\n',
      "@layer base, 'open;\n",
      "<!-- @import 'c/lanternStyles'; --> /* open",
      "@import 'c/lanternStyles' (;\n@import 'c/wickStyles';\nc-taper-row { }",
      '@import url(a) [open;\n',
      '@charset "a" (b [c);\nc-taper-row { }',
    ];
    for (const text of texts) {
      const { stop } = readStyle(text);
      expect(stop).not.toBeNull();
      expect(readSelectors(text).stop).toEqual(stop);
    }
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
