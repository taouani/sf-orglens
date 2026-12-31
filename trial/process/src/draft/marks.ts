/**
 * The marks of a draft, by the section "How it is measured" of docs/plans/process-draft.md. They rest on the verdicts of
 * a judge, one for each entry of a list that was judged before (`trial/process/judged`).
 *
 * A finder that changed lists other entries. An entry takes over the verdict of the judged one with the same key, or
 * else of the one it shares the most starts with: whether somebody works there does not change with the record an entry
 * is put to. One that shares none is counted as not judged, and no share is taken over it.
 */
import type { AnswerKey, KeyProcess } from '../answer-key.ts';
import { InputError } from '../checked.ts';
import { readCsv } from '../csv.ts';
import { meansFieldValue, meansObject, wholeComponent } from '../names.ts';
import type { ListedProcess, ProcessReport } from '../report.ts';
import { VERDICTS, type Verdict } from '../sheets.ts';
import { isFirst } from './order.ts';

/** What a judge said of one entry. */
export interface JudgedEntry {
  readonly project: string;
  readonly entry: string;
  readonly starts: readonly string[];
  readonly verdict: Verdict;
  /** The process of the key that it is work of, or `null` where it is of none. */
  readonly process: string | null;
}

/** `6` of `50`. A share is made of these at the end, so that those of several projects can be added up. */
export interface Count {
  readonly is: number;
  readonly of: number;
}

export interface Marks {
  readonly entries: number;
  readonly notJudged: number;
  /** Mark A: the entries of the first part that nobody recognises. */
  readonly firstNotRecognised: Count;
  readonly allNotRecognised: Count;
  /** The processes of the key with a recognised entry in the first part, and mark B: anywhere in the draft. */
  readonly processesInFirst: Count;
  readonly processesInAll: Count;
  /** The recognised entries that are put to the record the key gives their process. */
  readonly mainRecordRight: Count;
  /** Mark C: the results shown in recognised entries that are results of their process. */
  readonly resultsRight: Count;
  /** The same for the results that the start itself comes to, without those that only triggers may set off. */
  readonly ownResultsRight: Count;
  /** The entries with a name that somebody new to the org can read (`isReadable`). */
  readonly readable: Count;
}

export function readJudged(name: string, text: string): JudgedEntry[] {
  return readCsv(name, text).rows.map(({ line, values }) => {
    const verdict = VERDICTS.find((one) => one === values['verdict']);
    if (verdict === undefined)
      throw new InputError(`${name}, line ${String(line)}: "${values['verdict'] ?? ''}" is no verdict.`);
    return {
      project: values['project'] ?? '',
      entry: values['entry'] ?? '',
      starts: (values['starts'] ?? '').split('; ').flatMap((one) => one.split(' ')[1] ?? []),
      verdict,
      process: values['process'] === '' ? null : (values['process'] ?? null),
    };
  });
}

/**
 * Whether somebody who does not know the org can read the name of an entry: it comes from a label, or it is made of
 * words that are written as any others, such as "Case: Status".
 */
export const isReadable = ({ name, nameFrom }: ListedProcess): boolean =>
  nameFrom === 'label' || nameFrom === 'opener' || /^\p{Lu}?\p{Ll}+([\s:]+\p{Lu}?\p{Ll}+)*$/u.test(name);

const partsOf = ({ starts }: ListedProcess): Set<string> =>
  new Set(starts.map(({ component }) => wholeComponent(component)));

/** The judged entry whose verdict an entry takes over. */
export function judgedOf(process: ListedProcess, judged: readonly JudgedEntry[]): JudgedEntry | null {
  const same = judged.find(({ entry }) => entry === process.key);
  if (same !== undefined) return same;
  const own = partsOf(process);
  const shared = ({ starts }: JudgedEntry): number => starts.filter((one) => own.has(one)).length;
  const best = Math.max(0, ...judged.map(shared));
  return best === 0 ? null : (judged.find((one) => shared(one) === best) ?? null);
}

export function marksOf(report: ProcessReport, key: AnswerKey, judged: readonly JudgedEntry[]): Marks {
  const labels = report.labels ?? {};
  const entries = report.processes.map((process) => {
    const by = judgedOf(process, judged);
    const known: KeyProcess | undefined = key.processes.find(({ id }) => id === by?.process);
    const isGood = by !== null && by.verdict !== 'not recognised';
    return { process, by, isGood, known: isGood ? known : undefined, first: isFirst(process) };
  });
  const withVerdict = entries.filter(({ by }) => by !== null);
  const bad = (some: typeof entries): Count => ({
    is: some.filter(({ isGood }) => !isGood).length,
    of: some.length,
  });
  const found = (some: typeof entries): Count => ({
    is: new Set(some.flatMap(({ known }) => known?.id ?? [])).size,
    of: key.processes.length,
  });
  const good = entries.filter(({ isGood }) => isGood);
  const shown = good.flatMap(({ process, known }) => process.outcomes.map((outcome) => ({ outcome, known })));
  const belongs = ({ outcome: { object, field, value }, known }: (typeof shown)[number]): boolean =>
    value !== null &&
    (known?.outcomes ?? []).some(
      ({ proof }) => !('words' in proof) && meansFieldValue(proof, { object, field, value }, labels),
    );
  const own = shown.filter(({ outcome }) => outcome.setOff !== true);
  return {
    entries: entries.length,
    notJudged: entries.length - withVerdict.length,
    firstNotRecognised: bad(withVerdict.filter(({ first }) => first)),
    allNotRecognised: bad(withVerdict),
    processesInFirst: found(good.filter(({ first }) => first)),
    processesInAll: found(good),
    mainRecordRight: {
      is: good.filter(
        ({ process, known }) => known !== undefined && meansObject(known.mainRecord, process.mainRecord, labels),
      ).length,
      of: good.length,
    },
    resultsRight: { is: shown.filter(belongs).length, of: shown.length },
    ownResultsRight: { is: own.filter(belongs).length, of: own.length },
    readable: { is: report.processes.filter(isReadable).length, of: entries.length },
  };
}

/** The marks of several projects, added up. */
export function together(all: readonly Marks[]): Marks {
  const sum = (of: (one: Marks) => number): number => all.reduce((total, one) => total + of(one), 0);
  const count = (of: (one: Marks) => Count): Count => ({
    is: sum((one) => of(one).is),
    of: sum((one) => of(one).of),
  });
  return {
    entries: sum((one) => one.entries),
    notJudged: sum((one) => one.notJudged),
    firstNotRecognised: count((one) => one.firstNotRecognised),
    allNotRecognised: count((one) => one.allNotRecognised),
    processesInFirst: count((one) => one.processesInFirst),
    processesInAll: count((one) => one.processesInAll),
    mainRecordRight: count((one) => one.mainRecordRight),
    resultsRight: count((one) => one.resultsRight),
    ownResultsRight: count((one) => one.ownResultsRight),
    readable: count((one) => one.readable),
  };
}
