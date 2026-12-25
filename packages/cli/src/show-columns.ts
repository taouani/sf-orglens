/** The columns of the tables of `orglens show` (decision record 0243). */
import type { ShownItem } from '@sf-orglens/engine';
import { shownValue } from './show-values.ts';

export interface Column {
  readonly header: string;
  /**
   * What the column says of an entry. A cell can have several lines where `lines` is set, and has one otherwise.
   * `folder` is the folder of the file of metadata of the component, with the slash at its end, or empty.
   */
  readonly cell: (item: ShownItem, folder: string) => string;
  readonly lines?: true;
  /** Whether the cell says nothing of an entry, beside one that is empty. A column that says nothing of any is left out. */
  readonly quiet?: (item: ShownItem) => boolean;
}

/** A column of one attribute. */
export const of = (header: string, attribute: string): Column => ({
  header,
  cell: (item) => shownValue(item.attributes[attribute]),
});
export const LINE: Column = { header: 'LINE', cell: (item) => (item.line === null ? '' : String(item.line)) };
export const NAME: Column = { header: 'NAME', cell: (item) => item.name };
/** What an entry says beside the attributes of the other columns. */
export const also = (...known: readonly string[]): Column => ({
  header: 'ALSO',
  cell: ({ attributes }) =>
    shownValue(Object.fromEntries(Object.entries(attributes).filter(([name]) => !known.includes(name)))),
});
export const ANY: readonly Column[] = [LINE, NAME, { header: 'WITH', cell: (item) => shownValue(item.attributes) }];

/** The most characters of a text that a table shows. */
const MOST = 120;
/** A text on one line: a break, with the white space around it, is one space, and so is a tab, which a table cannot hold. */
export const oneLine = (text: string): string =>
  text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' ')
    .replace(/[\t\v\f]+/g, ' ');
/** The beginning of a long text, on one line. */
export function shortened(text: string): string {
  const line = oneLine(text);
  return line.length <= MOST ? line : `${line.slice(0, MOST - 3).trimEnd()}...`;
}
