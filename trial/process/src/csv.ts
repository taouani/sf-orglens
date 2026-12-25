/** Reading and writing CSV as RFC 4180 describes it: the sheets of a run, and the export files of a project. */
import { InputError } from './checked.ts';

export type Row = Readonly<Record<string, string>>;

export function writeCsv(columns: readonly string[], rows: readonly Row[]): string {
  const cell = (text: string): string => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  return [columns, ...rows.map((row) => columns.map((column) => row[column] ?? ''))]
    .map((cells) => `${cells.map(cell).join(',')}\n`)
    .join('');
}

/** The cells of each line. A line end inside quotes belongs to its cell. */
function cellsOf(file: string, text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = (): void => {
    cells.push(cell);
    // A line with nothing in any cell is no row. A program for tables can leave such lines at the end of a file.
    if (cells.some((one) => one !== '')) rows.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  for (let at = 0; at < text.length; at++) {
    const char = text.charAt(at);
    if (char === '\n') line++;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text.charAt(at + 1) === '"') {
        cell += '"';
        at++;
      } else quoted = false;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === ',') {
      cells.push(cell);
      cell = '';
    } else if (char === '\n') {
      endRow();
      start = line;
    } else if (char !== '\r' || text.charAt(at + 1) !== '\n') cell += char;
  }
  if (quoted) throw new InputError(`${file} is not CSV: the quote of the row in line ${String(start)} does not end.`);
  endRow();
  return rows;
}

export interface CsvFile {
  readonly columns: readonly string[];
  /** Each row with the line of the file it starts on. */
  readonly rows: readonly { readonly line: number; readonly values: Row }[];
}

export function readCsv(file: string, text: string): CsvFile {
  const [head, ...rows] = cellsOf(file, text.replace(/^\uFEFF/, ''));
  if (head === undefined) throw new InputError(`${file} is empty. Expected a row with the names of the columns.`);
  const columns = head.cells.map((name) => name.trim());
  const twice = columns.find((name, index) => columns.indexOf(name) !== index);
  if (twice !== undefined) throw new InputError(`${file} has two columns with the name "${twice}".`);
  return {
    columns,
    rows: rows.map(({ line, cells }) => {
      if (cells.length !== columns.length) {
        throw new InputError(
          `${file}, line ${String(line)}: ${String(cells.length)} cells, and ${String(columns.length)} columns.`,
        );
      }
      return { line, values: Object.fromEntries(columns.map((name, index) => [name, cells[index] ?? ''])) };
    }),
  };
}
