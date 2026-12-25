/**
 * The rows of configuration objects that Apex reads, as the ways a process can go: the second half of rule 7 of the
 * section "The finder from flows". No condition of Apex is read, so nothing in the code says which field selects a row.
 * The manifest names those fields. For the records of a custom metadata type, which are part of the source and which no
 * manifest names, a column with the name of a field of the main record is taken for one.
 */
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import type { ExportFacts, ExportRow } from '../facts/exports.ts';
import type { ProjectFacts } from '../facts/facts.ts';
import { fieldOf, type Place } from '../facts/model.ts';
import type { Process } from './entries.ts';

export interface FoundVariant {
  readonly key: string;
  /** The values that select it, by the names of their fields. An empty text is a row that holds for every value. */
  readonly selects: ReadonlyMap<string, string>;
  /** Who works on it, in order. */
  readonly path: readonly string[];
  readonly from: string;
  readonly places: readonly Place[];
}

export interface Variants {
  readonly variants: readonly FoundVariant[];
  /** The configuration objects whose rows give them. */
  readonly rowsOf: readonly ComponentKey[];
}

export const keyOfSelects = (selects: ReadonlyMap<string, string>): string =>
  [...selects].map(([field, value]) => `${foldName(field)}=${foldName(value)}`).join(';');

/**
 * Gives each variant of a process a key that no other one has: the one it asks for first, or else its second choice, with
 * a number behind it where that is taken as well. A rule of a decision can have any name, also the one that stands here
 * for the way where no rule holds, and a report with a key twice cannot be read.
 */
export function keysOnce(): (wanted: string | null, own: string) => string {
  const taken = new Set<string>();
  return (wanted, own) => {
    const isFree = (key: string): boolean => !taken.has(foldName(key));
    let key = wanted !== null && isFree(wanted) ? wanted : own;
    for (let count = 2; !isFree(key); count++) key = `${own} ${String(count)}`;
    taken.add(foldName(key));
    return key;
  };
}

/** Whether two cells hold the same id. One export can hold the 15 characters that another one holds with 3 more. */
export function isSameId(one: string | null | undefined, other: string): boolean {
  if (one == null) return false;
  const [short, long] = one.length < other.length ? [one, other] : [other, one];
  return one === other || (/^[a-z0-9]{15}$/i.test(short) && /^[a-z0-9]{18}$/i.test(long) && long.startsWith(short));
}

/** Which of two cells comes first: as numbers where both are, and as texts otherwise. */
export function compared(one: string, other: string): number {
  const difference = one.trim() === '' || other.trim() === '' ? NaN : Number(one) - Number(other);
  if (!Number.isNaN(difference)) return difference;
  return one < other ? -1 : one > other ? 1 : 0;
}

/** Whether a cell names one user, who is no role and has no place in a report. */
export const isOneUser = (cell: string): boolean => /@|^005\w{12}(\w{3})?$/.test(cell);

/** The objects whose records the chain reads in code, and those that its flows look up. */
function objectsRead({ chain }: Process, { apex, usesApex, objects }: ProjectFacts): ReadonlySet<ComponentKey> {
  return new Set(
    chain.visits.flatMap(({ piece }) => [
      ...piece.acts.flatMap(({ step }) => step?.lookup?.object ?? []),
      ...(usesApex ? [...piece.members] : []).flatMap((member) =>
        (apex.members.get(member)?.reads ?? []).map((field) => objects.field(field).object),
      ),
    ]),
  );
}

/**
 * The rows that a chain reads in code, by the fields that select them: those the manifest names, or the records of a
 * custom metadata type. `tellsApart` says which fields can select one.
 */
export function rowsReadByApex(
  process: Process,
  facts: ProjectFacts,
  tellsApart: (path: string) => boolean,
  ofMetadata: boolean,
): Variants | null {
  const { exports, objects, people } = facts;
  const { mainRecord } = process;
  const read = objectsRead(process, facts);
  const found = exports.all().filter(({ object }) => read.has(object));
  /** The field of the main record that a column has the name of. */
  const ofMain = (column: string): string | null => {
    const key = fieldOf(mainRecord, column);
    const field = key === null ? null : objects.field(key);
    return field === null || field.place === null ? null : field.name;
  };
  /**
   * Whether the cells of a column can say which kind of record a row is for. A checkbox says whether the row is in use, a
   * column that counts 1, 2, 3 in which order the rows are read, and one that holds the same everywhere says nothing.
   */
  const saysKind = (rows: readonly ExportRow[], column: string): boolean => {
    const key = fieldOf(mainRecord, column);
    const cells = [...new Set(rows.map((row) => cell(row, column) ?? ''))];
    const isCount = cells.map(Number).sort((one, other) => one - other);
    return (
      key !== null &&
      objects.field(key).kind !== 'checkbox' &&
      cells.length > 1 &&
      !isCount.every((one, index) => one === index + 1)
    );
  };
  const selecting = ({ rows, selects }: ExportFacts): readonly string[] =>
    ofMetadata
      ? [...new Set(rows.flatMap(({ values }) => [...values.keys()]))]
          .sort()
          .filter((one) => one.includes('__') && ofMain(one) !== null && tellsApart(one) && saysKind(rows, one))
      : selects;
  const cell = (row: ExportRow, column: string): string | null => exports.value(row, column) ?? null;
  const [best] = found
    .filter(({ isMetadata }) => isMetadata === ofMetadata)
    .map((table) => ({ table, columns: selecting(table) }))
    .filter(({ table, columns }) => columns.length > 0 && table.rows.length > 0)
    .sort((one, other) => other.columns.length - one.columns.length);
  if (best === undefined) return null;
  const { table, columns } = best;

  const groups = new Map<string, { selects: ReadonlyMap<string, string>; rows: ExportRow[] }>();
  for (const row of table.rows) {
    const selects = new Map(
      columns.map((one) => [
        ofMain(one) ?? `${objects.nameOf(table.object)}.${spelled(objects, table.object, one)}`,
        cell(row, one) ?? '',
      ]),
    );
    const key = keyOfSelects(selects);
    const group = groups.get(key) ?? { selects, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  // The steps of a row can be rows of their own, which hold its id.
  const parts = found.flatMap((other) => {
    if (other === table) return [];
    const names = [...new Set(other.rows.flatMap(({ values }) => [...values.keys()]))].sort();
    const parent = names.find((name) => {
      const cells = other.rows.flatMap((row) => cell(row, name) ?? []);
      return (
        name !== 'id' &&
        cells.length > 0 &&
        cells.every((one) => table.rows.some((row) => isSameId(cell(row, 'id'), one)))
      );
    });
    return parent === undefined ? [] : [{ other, parent }];
  });
  const [part] = parts;
  const stepsOf = (rows: readonly ExportRow[]): readonly ExportRow[] =>
    part === undefined
      ? rows
      : part.other.rows.filter((one) => rows.some((row) => isSameId(cell(row, 'id'), cell(one, part.parent) ?? '')));
  const chains = [...groups].map(([key, { selects, rows }]) => ({ key, selects, rows, steps: stepsOf(rows) }));
  const inOrder = ordered(
    chains.map(({ steps }) => steps),
    cell,
  );
  const who = columnOfPeople(
    chains.flatMap(({ steps }) => steps),
    new Set(columns),
    people.approvers,
  );
  return {
    variants: chains.map(({ key, selects, rows, steps }) => ({
      key,
      selects,
      path: (who === null ? [] : inOrder(steps)).flatMap((row) => {
        const name = cell(row, who ?? '')?.trim() ?? '';
        return name === '' || isOneUser(name) ? [] : [name];
      }),
      from: `rows of ${objects.nameOf(table.object)}`,
      places: [...rows, ...(part === undefined ? [] : steps)].map(({ place }) => place),
    })),
    rowsOf: [table.object, ...(part === undefined ? [] : [part.other.object])],
  };
}

const spelled = (objects: ProjectFacts['objects'], object: ComponentKey, column: string): string => {
  const field = fieldOf(object, column);
  return field === null ? column : objects.field(field).name;
};

/** The column with the names of roles, queues and the like. */
export function columnOfPeople(
  rows: readonly ExportRow[],
  columns: ReadonlySet<string>,
  people: ReadonlyMap<string, unknown>,
): string | null {
  const names = [...new Set(rows.flatMap(({ values }) => [...values.keys()]))].sort();
  return (
    names.find((name) => {
      const cells = rows.flatMap(({ values }) => values.get(name) ?? []);
      return !columns.has(name) && cells.length > 0 && cells.every((one) => people.has(foldName(one)));
    }) ?? null
  );
}

/**
 * Puts the steps of a way in their order: by a column that counts them, 1, 2, 3, in every way. How Apex sorts the rows
 * is not read. Without such a column they stay as the file has them.
 */
function ordered(
  chains: readonly (readonly ExportRow[])[],
  cell: (row: ExportRow, column: string) => string | null,
): (rows: readonly ExportRow[]) => readonly ExportRow[] {
  const names = [...new Set(chains.flat().flatMap(({ values }) => [...values.keys()]))].sort();
  const counting = names.find((name) =>
    chains.every((rows) => {
      const numbers = rows.map((row) => Number(cell(row, name) ?? NaN)).sort((one, other) => one - other);
      return numbers.every((one, index) => one === index + 1);
    }),
  );
  if (counting === undefined || !chains.some(({ length }) => length > 1)) return (rows) => rows;
  return (rows) => [...rows].sort((one, other) => compared(cell(one, counting) ?? '', cell(other, counting) ?? ''));
}
