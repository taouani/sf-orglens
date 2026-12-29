/**
 * What is known of a value: of what a flow, a field update or Apex writes to a field, and of the two sides of a
 * condition.
 */

/** How a value came about, where that matters. */
interface Asked {
  /** The field of a screen in which a user typed or chose the value. */
  readonly asked?: string;
  /** Whether a formula reads or writes it. A formula sees the 10% of a percent field as 0.1. */
  readonly inFormula?: true;
}

export type Value = Asked &
  (
    | /** A value the file writes out: `Lodged`, `5.0`, `true`. */
      { readonly is: 'literal'; readonly text: string }
      /** No value, which is also what the empty text is once it is stored in a field. */
    | {
        readonly is: 'empty';
        /** Whether the source writes the empty text there, which a flow may tell from no value. */
        readonly asText?: true;
      }
    /**
     * A field of the record the automation is about, as it is (`record`) or as it was before the change (`before`), or
     * a field of the rows that a lookup or an update chooses (`row`). The path can lead through relationships. `rows`
     * is the folded name of the step of a flow that found the rows, and is left out in the filters of that step itself.
     * With `elseNow`, a new record gives its present value in place of the one before, as `PRIORVALUE` does.
     */
    | { readonly is: 'field'; readonly of: 'record' | 'before'; readonly path: string; readonly elseNow?: true }
    | { readonly is: 'field'; readonly of: 'row'; readonly path: string; readonly rows?: string }
    /** Anything else: what the file writes there, such as the name of a variable. */
    | { readonly is: 'not-known'; readonly text: string }
  );

export const EMPTY: Value = { is: 'empty' };
/** The empty text on one side of a test of a flow. */
export const EMPTY_TEXT: Value = { is: 'empty', asText: true };

/**
 * A text in the form of a mail address, which the name of a user of Salesforce has too. The facts keep none, since a
 * report may name no person.
 */
const ADDRESS_FORM = /[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** What stands in the place of an address. The finder takes a cell of an export with an "@" for a user, and names none. */
export const ADDRESS = '[@address]';
/** A text with `ADDRESS` in the place of each address in it. */
export function withoutAddresses(text: string): string;
export function withoutAddresses(text: string | null): string | null;
export function withoutAddresses(text: string | null): string | null {
  return text === null ? null : text.replace(ADDRESS_FORM, ADDRESS);
}

export const notKnown = (text: string): Value => ({ is: 'not-known', text: withoutAddresses(text) });
/**
 * A text that is written out, with its white space, as a test for a part of another text asks for it. One with an
 * address in it is not known, since the facts do not keep it: two of them are not taken for the same value, nor for two.
 */
export const textAsWritten = (text: string): Value => {
  const kept = withoutAddresses(text);
  if (kept === '') return EMPTY;
  return kept.includes(ADDRESS) ? notKnown(kept) : { is: 'literal', text };
};
/**
 * A value that is written out, as a field is taken to hold it: without the white space around it, so that a text of white
 * space alone empties the field.
 */
export const literal = (text: string): Value => textAsWritten(text.trim());

const FIELD_OF = { record: '$Record', before: '$Record__Prior' } as const;

/** A value in words, for a condition that a person reads. */
export function wordsOf(value: Value): string {
  if (value.is === 'literal' || value.is === 'not-known') return value.text;
  if (value.is === 'empty') return 'nothing';
  if (value.of !== 'row') return `${FIELD_OF[value.of]}.${value.path}`;
  return value.rows === undefined ? value.path : `${value.rows}.${value.path}`;
}

/** The values without those that are given twice. */
export function distinct(values: readonly Value[]): Value[] {
  const seen = new Map<string, Value>();
  for (const one of values) {
    const key = JSON.stringify(one);
    if (!seen.has(key)) seen.set(key, one);
  }
  return [...seen.values()];
}
