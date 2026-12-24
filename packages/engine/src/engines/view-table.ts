/**
 * How a view reads the attributes of a component whose facts stand in its file one by one (decision record 0243): a table
 * of their names, each with how it is read. Every attribute of the table is in the answer, `null` or an empty list where
 * the file does not give it, and what the table does not name follows by the names of its elements.
 */
import type { JsonValue } from '../core/errors.ts';
import type { Facts, ShownAttributes } from './view.ts';

/** Reads one attribute by the name of the element that says it. */
export type ReadAttribute = (facts: Facts, name: string) => JsonValue;
export type AttributeTable = Readonly<Record<string, ReadAttribute>>;

export const text: ReadAttribute = (facts, name) => facts.text(name);
/** A text that can start or end with white space that counts, such as that of a template. */
export const written: ReadAttribute = (facts, name) => facts.written(name);
export const flag: ReadAttribute = (facts, name) => facts.flag(name);
export const number: ReadAttribute = (facts, name) => facts.number(name);
export const texts: ReadAttribute = (facts, name) => facts.texts(name);
/** An element that holds elements. `lists` are the names in it that are lists. */
export const group =
  (lists: ReadonlySet<string>): ReadAttribute =>
  (facts, name) =>
    facts.group(name)?.others(lists) ?? null;
/** The entries of a list, each with what it says. */
export const entries =
  (lists: ReadonlySet<string>): ReadAttribute =>
  (facts, name) =>
    facts.each(name).map((entry) => entry.others(lists));

/** The attributes a table names. */
export const attributesBy = (facts: Facts, table: AttributeTable): ShownAttributes =>
  Object.fromEntries(Object.entries(table).map(([name, read]) => [name, read(facts, name)]));
