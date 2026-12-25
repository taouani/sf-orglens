/**
 * What a field and its values can say of a record: which kind it is, how far it has come, or how the work goes on. Only
 * the first tells the ways of a process apart.
 */
import type { ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { testedPaths, type Condition } from '../facts/conditions.ts';
import { fieldOf, type Listener } from '../facts/model.ts';
import type { Variants } from './read-rows.ts';
import { wordsIn } from './words.ts';

/** The words that name how far a record has come. A `state` is as often a part of a country, so it is none of them. */
const OF_A_STATE: ReadonlySet<string> = new Set(wordsIn('phase stage status'));
/** Whether a field, by its name, holds the state of its record. */
export const namesState = (field: string): boolean => wordsIn(field).some((one) => OF_A_STATE.has(one));

/**
 * The fields that automation waits for people to change: what a stored record sets off once it has come to hold a value
 * of the field, and that asks for no other field, waits for that one change.
 */
export function fieldsComeTo(listeners: readonly Listener[]): ReadonlySet<ComponentKey> {
  const pathsIn = (condition: Condition): string[] => {
    if (condition.is === 'all') return condition.of.flatMap(pathsIn);
    if (condition.is !== 'came') return [];
    const [path, more] = testedPaths(condition.of);
    return path === undefined || more !== undefined ? [] : [path];
  };
  return new Set(
    listeners.flatMap(({ object, events, condition }) =>
      events.includes('create') ? [] : pathsIn(condition).flatMap((path) => fieldOf(object, path) ?? []),
    ),
  );
}

const isNumber = (text: string): boolean => /^[-+]?\d+([.,]\d+)?$/.test(text.trim());
const YES_OR_NO: ReadonlySet<string> = new Set(['true', 'false', 'yes', 'no', 'y', 'n']);
/** Whether a text names a kind of something. Yes, no and a number do not. */
export const namesKind = (text: string): boolean =>
  text.trim() !== '' && !isNumber(text) && !YES_OR_NO.has(text.trim().toLowerCase());

/** The words of a question about how the work goes on, and of the answer that ends it. */
const OF_THE_COURSE: ReadonlySet<string> = new Set(
  wordsIn('accept again approve approved back continue done existing finish later new next now reject rejected skip'),
);
/**
 * Whether the choices that a decision asks for (`asked`) only say how the work goes on: "Now" or "Later", "New customer"
 * or "Existing customer". Where the choices of the user name different things beside that, as "New employee" and "New
 * contractor" do, they are kinds. `offered` has all of them, since mostly no rule asks for the last one.
 */
export function areOfTheCourse(asked: readonly string[], offered: readonly string[]): boolean {
  const isOfCourse = (word: string): boolean => OF_THE_COURSE.has(word);
  if (asked.some((one) => namesKind(one) && !wordsIn(one).some(isOfCourse))) return false;
  const things = [...asked, ...offered].filter(namesKind).map((one) =>
    wordsIn(one)
      .filter((word) => !isOfCourse(word))
      .join(' '),
  );
  return new Set(things.filter((one) => one !== '')).size < 2;
}

/** The most ways of one process that a person would tell apart. More of them are rows of data or a product of choices. */
export const MOST_WAYS = 10;
/** How many of some variants a value of a record selects. */
export const toldApart = ({ variants }: Variants): number => variants.filter(({ selects }) => selects.size > 0).length;
/** Whether some variants say which records they are for: two to ten, of which a value selects one at least. */
export const isTelling = (found: Variants): boolean =>
  found.variants.length > 1 && found.variants.length <= MOST_WAYS && toldApart(found) > 0;
/** Whether a value that selects one of them names a kind, and does not only say yes or no. */
export const nameKinds = ({ variants }: Variants): boolean =>
  variants.some(({ selects }) => [...selects.values()].some(namesKind));
