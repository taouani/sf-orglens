/**
 * Finds the merge fields of a text: `{!Resource.Path}` in the text of a flow, of an email template or of an
 * email alert, and `{{{Recipient.Name}}}` or `{{Recipient.Name}}` in a Lightning email template. What stands between
 * two of them is left alone.
 *
 * Nothing is said here about what stands between the braces. The caller knows the language of the text: a flow
 * writes a name there, and `formula-names.ts` says what that name stands for.
 */

/** One merge field of a text. Every place counts the code units of the text, from 0. */
interface MergeField {
  /** What stands between `{!` and `}`, without the white space around it. */
  readonly text: string;
  /** Where that starts. For a merge field that holds nothing, the place of its closing brace. */
  readonly start: number;
  /** Where the merge field starts, at its `{`, and where it ends, after its `}`. */
  readonly open: number;
  readonly close: number;
}

export interface MergeFields {
  /** The merge fields, in the order they stand. */
  readonly fields: readonly MergeField[];
  /** Where a `{!` stands that is not closed. Nothing is read between it and the next merge field. */
  readonly notClosed: readonly number[];
}

const OPENS = '{!';
/** White space before what a merge field holds. */
const SPACE_BEFORE = /^\s*/;

/**
 * Says for a text where the merge field that opens at `open` closes: at the next `}`. `null` if a `{` stands
 * before that brace or the text ends before it: the merge field is not closed then. The reader of formulas asks
 * the same question.
 *
 * The function that is returned is asked from the start of the text to its end, never backwards. It looks for
 * the next `}` once and keeps it until a question lies behind it, so that a text of many merge fields that are
 * not closed is read in one pass.
 */
export function closesIn(text: string): (open: number) => number | null {
  /** The next `}` at or after the last place that was asked about. -1: there is none. -2: not looked for yet. */
  let close = -2;
  return (open) => {
    const from = open + OPENS.length;
    if (close !== -1 && close < from) close = text.indexOf('}', from);
    if (close === -1) return null;
    // A `{` between the two: the search goes back from the `}` and ends at the `{` of this merge field at the latest.
    return text.lastIndexOf('{', close - 1) >= from ? null : close;
  };
}

/** What stands between the braces of a merge field that closes at `close`, and where it starts. */
export function insideOfMergeField(text: string, open: number, close: number): { text: string; start: number } {
  const raw = text.slice(open + OPENS.length, close);
  // The white space before what stands there. In a merge field that holds nothing else, that is all of it.
  const before = SPACE_BEFORE.exec(raw)?.[0].length ?? 0;
  return { text: raw.trim(), start: open + OPENS.length + before };
}

/**
 * How a text writes its merge fields: `{!Name}`, as a flow and a classic email template do, or `{{{Name}}}` and
 * `{{Name}}`, as a Lightning email template does.
 */
export type MergeForm = 'classic' | 'lightning';

const LIGHTNING_OPENS = '{{';

/**
 * The merge fields of a text in the forms of a Lightning email template: `{{{` opens one that closes at the next
 * `}}}`, and `{{` that no third brace follows opens one that closes at the next `}}` (decision record 0229). It is
 * not closed where a brace stands before that, or where the text ends: nothing is read of it then, and the next one
 * is looked for after its opening braces.
 *
 * So one is closed where the first brace after its opening braces starts its closing braces. The next closing brace
 * is looked for again only once the reading has passed it, so that a text of many merge fields that are not closed
 * is read once and not once for each of them.
 */
function lightningMergeFieldsOf(text: string): MergeFields {
  const fields: MergeField[] = [];
  const notClosed: number[] = [];
  /** The next closing brace at or after the place the reading is at, or the length of the text where none is left. */
  let closing = -1;
  let open = text.indexOf(LIGHTNING_OPENS);
  while (open !== -1) {
    const braces = text[open + LIGHTNING_OPENS.length] === '{' ? 3 : 2;
    const from = open + braces;
    if (closing < from && closing !== text.length) {
      const next = text.indexOf('}', from);
      closing = next === -1 ? text.length : next;
    }
    const opening = text.indexOf('{', from);
    if ((opening !== -1 && opening < closing) || !text.startsWith('}'.repeat(braces), closing)) {
      notClosed.push(open);
      open = text.indexOf(LIGHTNING_OPENS, from);
      continue;
    }
    const inside = text.slice(from, closing);
    const before = SPACE_BEFORE.exec(inside)?.[0].length ?? 0;
    fields.push({ text: inside.trim(), start: from + before, open, close: closing + braces });
    open = text.indexOf(LIGHTNING_OPENS, closing + braces);
  }
  return { fields, notClosed };
}

/**
 * The merge fields of a text. A brace without `!` after it opens nothing, and a `}` that closes nothing is a
 * character like any other. It never throws for what the text holds. `form` says how the text writes them.
 */
export function mergeFieldsOf(text: string, form: MergeForm = 'classic'): MergeFields {
  if (form === 'lightning') return lightningMergeFieldsOf(text);
  const fields: MergeField[] = [];
  const notClosed: number[] = [];
  const closeOf = closesIn(text);
  let open = text.indexOf(OPENS);
  while (open !== -1) {
    const close = closeOf(open);
    if (close === null) {
      notClosed.push(open);
      open = text.indexOf(OPENS, open + OPENS.length);
      continue;
    }
    fields.push({ ...insideOfMergeField(text, open, close), open, close: close + 1 });
    open = text.indexOf(OPENS, close + 1);
  }
  return { fields, notClosed };
}
