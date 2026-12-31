/**
 * The sheets for a judge who must not know who made a draft: every draft of a project in one form, with a letter for its
 * name, and its entries in an order that says nothing. What only one side writes is left out, such as the signs of the
 * rules and the part of the draft that an entry stands in.
 */
import { createHash } from 'node:crypto';
import { foldName } from '../../../../packages/engine/src/core/keys.ts';
import { byCodeUnit } from '../../../../packages/engine/src/sources/tree.ts';
import { InputError } from '../checked.ts';
import { readCsv, writeCsv } from '../csv.ts';
import { asWritten, draftOf } from '../draft/draft.ts';
import { wholeComponent } from '../names.ts';
import type { ListedProcess, ProcessReport, StartKind } from '../report.ts';
import { VERDICTS } from '../sheets.ts';

const STARTED: Readonly<Record<StartKind, string>> = {
  'screen-flow': 'screen flow',
  component: 'component',
  page: 'page',
  api: 'call from outside or from other automation',
  'record-change': 'change of a record',
  button: 'button',
  schedule: 'time',
};

export interface BlindSheet {
  /** The page for the judge. */
  readonly page: string;
  /** The sheet to fill in. */
  readonly sheet: string;
  /** The entries by the name they have on the page. */
  readonly entries: ReadonlyMap<string, ListedProcess>;
}

/** The same for everybody, and not to be guessed from the draft: which comes first says nothing. */
export const shuffled = <T>(all: readonly T[], seed: string, nameOf: (one: T) => string): T[] => {
  const turn = (one: T): string =>
    createHash('sha256')
      .update(`${seed} ${nameOf(one)}`)
      .digest('hex');
  return all
    .map((one) => ({ one, turn: turn(one) }))
    .sort((a, b) => byCodeUnit(a.turn, b.turn))
    .map(({ one }) => one);
};

export function blindSheet(letter: string, report: ProcessReport, seed: string): BlindSheet {
  const { first, others, leftOut } = draftOf(report);
  const titles = new Map(
    [...first, ...others]
      .flatMap(({ entries }) => entries)
      .concat(leftOut)
      .map(({ process, title }) => [process, title]),
  );
  const entries = new Map(
    shuffled(report.processes, `${seed} ${letter}`, ({ key }) => key).map((one, index) => [
      `${letter}-${String(index + 1).padStart(2, '0')}`,
      one,
    ]),
  );
  const several = (all: readonly string[]): string => (all.length === 0 ? 'none shown' : [...new Set(all)].join('; '));
  const page = [...entries].map(([name, process]) => {
    const { mainRecord, starts, steps, outcomes, evidence } = process;
    const own = steps.filter(({ setOff, object }) => setOff !== true && object !== undefined);
    const beside = own.flatMap(({ object = '' }) => (foldName(object) === foldName(mainRecord) ? [] : [object]));
    const places = starts.flatMap(({ at }) => at.flatMap((index) => evidence[index] ?? []));
    return [
      `## ${name}: ${titles.get(process) ?? process.name}`,
      '',
      `- Starts: ${several(
        starts.map((start) => {
          const key = wholeComponent(start.component);
          return `${STARTED[start.kind]} ${asWritten(key.slice(key.indexOf(':') + 1), start, process)}`;
        }),
      )}`,
      `- Record: ${mainRecord}`,
      `- Results: ${several(
        outcomes.flatMap(({ field, value, setOff }) =>
          setOff === true || value === null ? [] : [`${field} = ${value}`],
        ),
      )}`,
      `- Also writes: ${several(beside.sort(byCodeUnit))}`,
      `- Files: ${several(places.map(({ path, line }) => `${path}:${String(line)}`))}`,
      '',
    ].join('\n');
  });
  return {
    page: [`# Draft ${letter}`, '', `${String(entries.size)} entries, in no order.`, '', ...page].join('\n'),
    sheet: writeCsv(
      ['entry', 'verdict', 'process'],
      [...entries.keys()].map((entry) => ({ entry, verdict: '', process: '' })),
    ),
    entries,
  };
}

/** The judged list of one draft, in the form that `marks.ts` reads, from the sheet that the judge filled in. */
export function unblinded(
  name: string,
  text: string,
  project: string,
  entries: ReadonlyMap<string, Pick<ListedProcess, 'key' | 'starts'>>,
  /** The ids of the processes of the key. */
  known: readonly string[],
): string {
  const { rows } = readCsv(name, text);
  const named = rows.map(({ values }) => values['entry'] ?? '');
  const twice = named.find((entry, index) => named.indexOf(entry) !== index);
  if (twice !== undefined) throw new InputError(`${name}: the entry "${twice}" has two rows.`);
  const strange = rows.find(({ values }) => !['', ...known].includes(values['process'] ?? ''));
  if (strange !== undefined)
    throw new InputError(`${name}: the key has no process "${strange.values['process'] ?? ''}".`);
  const wrong = rows.filter(({ values }) => !VERDICTS.some((one) => one === values['verdict']));
  const missing = [...entries.keys()].filter((entry) => !rows.some(({ values }) => values['entry'] === entry));
  if (wrong.length + missing.length > 0)
    throw new InputError(
      `${name}: ${String(wrong.length)} rows have no verdict, and ${String(missing.length)} are missing.`,
    );
  return writeCsv(
    ['project', 'entry', 'starts', 'verdict', 'process'],
    rows.map(({ values }) => {
      const process = entries.get(values['entry'] ?? '');
      if (process === undefined) throw new InputError(`${name}: there is no entry "${values['entry'] ?? ''}".`);
      return {
        project,
        entry: process.key,
        starts: process.starts.map(({ kind, component }) => `${kind} ${component}`).join('; '),
        verdict: values['verdict'] ?? '',
        process: values['process'] ?? '',
      };
    }),
  );
}
