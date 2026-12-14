/**
 * The reader of the style sheets of a Lightning web component (decision record 0194): what a style sheet imports at its
 * start, how it steps over what holds no import, and where it ends.
 */
import { describe, expect, it } from 'vitest';
import { readStyle } from '../src/extraction/styles.ts';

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
