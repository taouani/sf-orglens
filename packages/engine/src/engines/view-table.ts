/**
 * How a view reads the attributes of a component whose facts stand in its file one by one (decision record 0243): a table
 * of their names, each with how it is read. Every attribute of the table is in the answer, `null` or an empty list where
 * the file does not give it, and what the table does not name follows by the names of its elements.
 */
import type { JsonValue } from '../core/errors.ts';
import type { ComponentView, Facts, ShownAttributes, ShownItem, ShownSection } from './view.ts';

/** Reads one attribute by the name of the element that says it. */
export type ReadAttribute = (facts: Facts, name: string) => JsonValue;
export type AttributeTable = Readonly<Record<string, ReadAttribute>>;

export const text: ReadAttribute = (facts, name) => facts.text(name);
/** A text that can start or end with white space that counts, such as that of a template. */
export const written: ReadAttribute = (facts, name) => facts.written(name);
export const flag: ReadAttribute = (facts, name) => facts.flag(name);
export const number: ReadAttribute = (facts, name) => facts.number(name);
/** A fact that the tag of the element says, as `targets` of a `targetConfig`. */
export const inTag: ReadAttribute = (facts, name) => facts.attribute(name);
export const texts: ReadAttribute = (facts, name) => facts.texts(name);
/** An element that holds elements. `lists` are the names in it that are lists. */
export const group =
  (lists: ReadonlySet<string>): ReadAttribute =>
  (facts, name) =>
    facts.group(name)?.others(lists) ?? null;
/** The same, where the elements `without` names are read in another place, and stay with what the element says. */
export const groupWithout =
  (lists: ReadonlySet<string>, without: ReadonlySet<string>): ReadAttribute =>
  (facts, name) =>
    facts.group(name)?.others(lists, without) ?? null;
/** The entries of a list, each with what it says. */
export const entries =
  (lists: ReadonlySet<string>): ReadAttribute =>
  (facts, name) =>
    facts.each(name).map((entry) => entry.others(lists));

/** The attributes a table names. */
export const attributesBy = (facts: Facts, table: AttributeTable): ShownAttributes =>
  Object.fromEntries(Object.entries(table).map(([name, read]) => [name, read(facts, name)]));

/** A list of a file whose entries are a section of the answer. */
export interface SectionTable {
  /** The elements from that of the component down to the entries: `['quickActionList', 'quickActionListItems']`. */
  readonly path: readonly string[];
  /** The element of an entry that names it. `null`: an entry has no name. */
  readonly named: string | null;
  /** The attributes every entry has. What else an entry says follows by the names of its elements. */
  readonly attributes: AttributeTable;
}

/** How a component of a type is shown: its attributes, its sections, and what is a list in what they hold. */
export interface ViewTable {
  readonly attributes: AttributeTable;
  readonly sections: Readonly<Record<string, SectionTable>>;
  /** The elements that can stand more than once in what holds them. */
  readonly lists: ReadonlySet<string>;
}

/** The entries of a list, each with its facts, in the order of the file. */
export const entriesAt = (facts: Facts, path: readonly string[]): Facts[] =>
  path.reduce<Facts[]>((holders, step) => holders.flatMap((holder) => holder.each(step)), [facts]);

/** The sections a table names, in its order. */
export function sectionsBy(facts: Facts, { sections, lists }: ViewTable): ShownSection[] {
  return Object.entries(sections).map(([name, { path, named, attributes }]) => ({
    name,
    items: entriesAt(facts, path).map((entry): ShownItem => ({
      key: null,
      name: named === null ? '' : (entry.text(named) ?? ''),
      line: entry.line,
      attributes: { ...attributesBy(entry, attributes), ...entry.others(lists) },
    })),
  }));
}

/** The view of a component by the table of its type. `first` are attributes the file does not say by an element. */
export function viewBy(
  table: ViewTable,
  facts: Facts,
  path: string | null,
  files: readonly string[],
  first: ShownAttributes = {},
): ComponentView {
  const attributes = { ...first, ...attributesBy(facts, table.attributes) };
  const sections = sectionsBy(facts, table);
  return { file: path, line: facts.line, files, notShown: null, attributes, sections, elements: facts.rest() };
}
