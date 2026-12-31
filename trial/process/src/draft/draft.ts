/**
 * Makes the draft of a report: its entries by how sure they are, grouped by the record they are about, and the questions
 * that would settle the rest (docs/plans/process-draft.md, WP1 and WP5). Answers that were given are used, and nothing
 * the finder listed is dropped without a reason that the draft says.
 */
import { basename } from 'node:path';
import { foldName } from '../../../../packages/engine/src/core/keys.ts';
import { labelKey } from '../names.ts';
import type { ListedProcess, ProcessReport, Start } from '../report.ts';
import { answerKey, ASKS, type Answer, type Asks } from './answers.ts';
import { isReadable } from './marks.ts';
import { isFirst as isSure, pointsOf, signsOf, type Signs } from './order.ts';

export interface DraftEntry {
  readonly process: ListedProcess;
  /** What starts it, without the record: it stays the same where a later finder puts the entry to another record. */
  readonly id: string;
  readonly title: string;
  /** Whether somebody wrote the title for people: a label, or an answer. */
  readonly isNamed: boolean;
  readonly signs: Signs;
  /** The entries that an answer calls a part of this one. */
  readonly parts: readonly DraftEntry[];
}

/** The entries about one record. */
export interface RecordGroup {
  readonly object: string;
  readonly label: string;
  readonly entries: readonly DraftEntry[];
}

export interface Draft {
  /** What a person starts and what changes its record, or what an answer calls work. */
  readonly first: readonly RecordGroup[];
  /** What lacks one of the two signs, or both. */
  readonly others: readonly RecordGroup[];
  /** What an answer calls no work. */
  readonly leftOut: readonly DraftEntry[];
  /** The open questions, the one that settles the most first, and then the answers that were given. */
  readonly questions: readonly Answer[];
}

/** The words of a technical name: `Lodge_A_Dispute__c` and `lodgeADispute` are both "Lodge A Dispute". */
export const spelledOut = (name: string): string =>
  name
    .replace(/__[a-z]+$/i, '')
    .replaceAll(/[_\s]+/g, ' ')
    .replaceAll(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
    .replaceAll(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .trim()
    .replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());

/** A name as the file it stands in writes it, where the file has that name: a key alone has lost its capitals. */
export function asWritten(name: string, start: Start | undefined, { evidence }: ListedProcess): string {
  const place = evidence[start?.at[0] ?? -1];
  const file = place === undefined ? '' : (basename(place.path).split('.', 1)[0] ?? '');
  return foldName(file) === foldName(name) ? file : name;
}

/**
 * The id of each entry: its key without the record, or the whole key where several entries differ in the record alone,
 * such as the choices of one flow. An answer is about one entry and never about two.
 */
function idsOf(processes: readonly ListedProcess[]): ReadonlyMap<ListedProcess, string> {
  const short = ({ key }: ListedProcess): string => key.replace(/>CustomObject:[^>]*/, '');
  const alike = Map.groupBy(processes, short);
  return new Map(processes.map((one) => [one, alike.get(short(one))?.length === 1 ? short(one) : one.key]));
}

export const objectLabel = (labels: ProcessReport['labels'], object: string): string =>
  labels?.[labelKey('CustomObject', object)] ?? spelledOut(object);

/** The most titles that a question names. A longer one is no help to somebody who has to ask it. */
const MOST_TITLES = 6;

const titles = (entries: readonly DraftEntry[]): string => {
  const more = entries.length - MOST_TITLES;
  const named = entries.slice(0, MOST_TITLES).map(({ title }) => `"${title}"`);
  return named.join(', ') + (more > 0 ? ` and ${String(more)} more` : '');
};

export function draftOf(report: ProcessReport, answers: readonly Answer[] = []): Draft {
  const given = new Map(answers.map((one) => [answerKey(one), one]));
  const answerTo = (asks: Asks, about: string): string | null => given.get(answerKey({ asks, about }))?.answer ?? null;
  const recordOf = ({ mainRecord }: ListedProcess): string => labelKey('CustomObject', mainRecord);

  /** An entry of automation that is about no state has the name of its record, which says little. Its starts say more. */
  const automatic = ({ name, starts, key, mainRecord }: ListedProcess): string | null => {
    if (key !== labelKey('CustomObject', mainRecord)) return null;
    const own = starts.flatMap(({ component }) => report.labels?.[component] ?? []);
    const [first, ...more] = own;
    return first === undefined
      ? null
      : `${name}: ${first}${more.length === 0 ? '' : ` and ${String(more.length)} more`}`;
  };
  const ids = idsOf(report.processes);
  /** The answer about an entry, also one that was given while another entry had the same start (`idsOf`). */
  const answerOf = (asks: Asks, { id, process }: Pick<DraftEntry, 'id' | 'process'>): string | null =>
    answerTo(asks, id) ?? answerTo(asks, process.key);
  const entries = report.processes.map((process): DraftEntry => {
    const id = ids.get(process) ?? process.key;
    const name = answerOf('name', { id, process });
    const isNamed = name !== null || isReadable(process);
    const title =
      name ??
      automatic(process) ??
      (isNamed ? process.name : spelledOut(asWritten(process.name, process.starts[0], process)));
    return { process, id, title, isNamed, signs: signsOf(process), parts: [] };
  });
  /**
   * What the answers say of an entry. One about the entry itself counts more than one about its record, and that one is
   * asked of the second part only: it says nothing of what a person starts and what changes its record.
   */
  const saidOf = (one: DraftEntry): string | null =>
    answerOf('entry', one) ?? (isSure(one.process) ? null : answerTo('record', recordOf(one.process)));
  const isWork = (one: DraftEntry): boolean => saidOf(one) === 'yes' || isSure(one.process);

  const leftOut = entries.filter((one) => saidOf(one) === 'no');
  const kept = entries.filter((one) => !leftOut.includes(one));
  const groups = (of: readonly DraftEntry[], areWork: boolean): RecordGroup[] =>
    [...Map.groupBy(of, ({ process }) => process.mainRecord)]
      .map(([object, own]) => ({ object, label: objectLabel(report.labels, object), entries: joined(own, areWork) }))
      .sort((one, other) => other.entries.length - one.entries.length || (one.label < other.label ? -1 : 1));
  /**
   * The entries of a record, where those an answer calls parts stand below the first of them. So do those it calls one
   * process, which is asked of the first part only.
   */
  const joined = (own: readonly DraftEntry[], areWork: boolean): DraftEntry[] => {
    // Within the same points, what shows a result comes first: it says the most to somebody who reads from the top.
    const shows = ({ process }: DraftEntry): number => Number(process.outcomes.some(({ setOff }) => setOff !== true));
    const sorted = own.toSorted(
      (one, other) => pointsOf(other.signs) - pointsOf(one.signs) || shows(other) - shows(one),
    );
    const [first] = sorted;
    if (first === undefined) return [];
    const isOne = areWork && answerTo('same', recordOf(first.process)) === 'one';
    const head = sorted.find((one) => saidOf(one) !== 'part') ?? first;
    const parts = sorted.filter((one) => one !== head && (isOne || saidOf(one) === 'part'));
    return [{ ...head, parts }, ...sorted.filter((one) => one !== head && !parts.includes(one))];
  };
  // A part stands below the entry it belongs to, in whichever part of the draft that one is.
  const working = new Set(kept.filter(isWork).map(({ process }) => process.mainRecord));
  const isFirst = (one: DraftEntry): boolean =>
    isWork(one) || (saidOf(one) === 'part' && working.has(one.process.mainRecord));
  const first = groups(kept.filter(isFirst), true);
  const others = groups(
    kept.filter((one) => !isFirst(one)),
    false,
  );

  interface Asked extends Omit<Answer, 'answer'> {
    /** How many entries the answer settles. */
    readonly settles: number;
  }
  const ask = (asks: Asks, about: string, settles: number, question: string): Asked[] =>
    answerTo(asks, about) === null ? [{ asks, about, settles, question }] : [];
  const open = [
    ...others.flatMap(({ object, label, entries: own }) => {
      const about = labelKey('CustomObject', object);
      const unsure = own.filter((one) => !['yes', 'part', 'no'].includes(saidOf(one) ?? ''));
      // One answer can settle a record of which no entry is sure. Where only some of them are work, each is asked for.
      if (unsure.length > 1 && !working.has(object) && answerTo('record', about) === null)
        return ask('record', about, unsure.length, `Is this work that people do: ${titles(unsure)} (${label})?`);
      return unsure.flatMap(({ id, title }) =>
        ask(
          'entry',
          id,
          1,
          `Is "${title}" (${label}) work of its own (yes), a part of other work on this record (part), or no work (no)?`,
        ),
      );
    }),
    ...first.flatMap(({ object, label, entries: own }) =>
      own.length < 2
        ? []
        : ask(
            'same',
            labelKey('CustomObject', object),
            own.length - 1,
            `Are these one process or several: ${titles(own)} (${label})?`,
          ),
    ),
    ...first.flatMap(({ label, entries: own }) =>
      own
        .filter(({ isNamed }) => !isNamed)
        .flatMap(({ id, title }) => ask('name', id, 1, `What do people call "${title}" (${label})?`)),
    ),
  ].sort(
    (one, other) =>
      other.settles - one.settles ||
      ASKS.indexOf(one.asks) - ASKS.indexOf(other.asks) ||
      (one.about < other.about ? -1 : 1),
  );
  return {
    first,
    others,
    leftOut,
    questions: [
      ...open.map(({ asks, about, question }) => ({ asks, about, question, answer: null })),
      // An answer stays in the file, also where the draft no longer asks for it.
      ...answers.filter(({ answer }) => answer !== null),
    ],
  };
}
