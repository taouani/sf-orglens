/**
 * The reader of the style sheets of a Lightning web component (decision record 0194): what a style sheet imports, and
 * how it steps over what holds no import.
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
  it('reads each import of a style sheet by a string, in either quotes and in any case', () => {
    const text = [
      "@import 'c/lanternStyles';",
      '@import "c/wickStyles";',
      "@IMPORT 'c/taperStyles' screen;",
      "@import/* between */'./beaconStyles.css';",
      ':host { display: block; }',
      '',
    ].join('\n');
    expect(imported(text)).toEqual(['c/lanternStyles', 'c/wickStyles', 'c/taperStyles', './beaconStyles.css']);
    expect(readStyle(text)).toMatchObject({ unread: [], stop: null });
  });

  it('steps over comments, strings and addresses that hold the word', () => {
    const text = [
      "/* @import 'c/inComment'; */",
      '.glow::after { content: "@import \'c/inString\'"; }',
      '.shade { background: url(https://example.com/@import/x.png); }',
      ".spark { background: url('@import.png'); }",
      '.keeper-import { color: red; }',
      "a[title='it\\'s'] { color: blue; }",
      "@import 'c/afterAll';",
      '',
    ].join('\n');
    expect(imported(text)).toEqual(['c/afterAll']);
    expect(readStyle(text)).toMatchObject({ unread: [], stop: null });
  });

  it('keeps an import that names no style sheet by a string, and an escape in a name, apart', () => {
    const text = "@import url(c/lanternStyles);\n@import 'c/\\6c antern';\n@importer { }\n";
    const reading = readStyle(text);
    expect(reading.unread).toEqual([0]);
    expect(reading.imports).toEqual([{ specifier: 'c/\\6c antern', start: 39, end: 51, escaped: true }]);
    expect(reading.stop).toBeNull();
  });

  it('says where it stopped in a comment or a string that is not closed, and keeps what it read before', () => {
    expect(readStyle("@import 'c/lanternStyles';\n/* open")).toMatchObject({
      imports: [{ specifier: 'c/lanternStyles' }],
      stop: { at: 27, what: 'comment' },
    });
    expect(readStyle("@import 'c/lanternStyles\n';")).toEqual({
      imports: [],
      unread: [],
      stop: { at: 8, what: 'string' },
    });
    expect(readStyle('.wick { content: "open }\n')).toMatchObject({ stop: { at: 17, what: 'string' } });
  });
});
