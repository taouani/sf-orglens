/**
 * The sheets of a run, as CSV: the judging sheet with one row per listed process, the list of misses with one row per
 * process or variant of the key that was not found, and the sheet of the sample the maintainer checks.
 */
import { createHash } from 'node:crypto';
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import { byCodeUnit } from '../../../packages/engine/src/sources/tree.ts';
import type { AnswerKey, Family, KeyProcess } from './answer-key.ts';
import { InputError } from './checked.ts';
import { readCsv, writeCsv, type Row } from './csv.ts';
import { meansComponent } from './names.ts';
import type { ListedProcess, ProcessReport } from './report.ts';
import type { Score } from './score.ts';

export const VERDICTS = ['recognised', 'partly recognised', 'not recognised'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** The causes of a miss, as the plan lists them. The runner picks one for each row of the list of misses. */
const MISS_CAUSES = [
  'no-start-found',
  'start-not-taken',
  'chain-breaks-in-apex',
  'chain-breaks-at-managed-package',
  'chain-breaks-elsewhere',
  'outcome-not-found',
  'outcome-no-literal',
  'variants-not-exported',
  'variants-kept-elsewhere',
  'merged',
  'listed-as-housekeeping',
  'no-automation',
  'other',
] as const;
type MissCause = (typeof MISS_CAUSES)[number];

const JUDGING = [
  'process',
  'name',
  'start',
  'main record',
  'outcomes',
  'proposed match',
  'by rule',
  'verdict',
  'changed match',
  'remark',
];
const MISSES = ['what', 'id', 'name', 'family', 'source', 'start kind', 'by rule', 'cause'];
const SAMPLE = [
  'project',
  'process',
  'name',
  'start',
  'main record',
  'outcomes',
  'match',
  'verdict',
  'your verdict',
  'remark',
];

/** The word of the judging sheet for a listed process that matches none of the key. */
const NONE = 'none';

/** What a sheet says of a listed process: how it starts, on which record it runs, and where it ends. */
function described(listed: ListedProcess): Row {
  return {
    process: listed.key,
    name: listed.name,
    start: listed.starts.map(({ kind, component }) => `${kind} ${component}`).join('; '),
    'main record': listed.mainRecord,
    outcomes: listed.outcomes
      .map(({ object, field, value }) => `${object}.${field} = ${value ?? '(no literal)'}`)
      .join('; '),
  };
}

/**
 * The entry of `not_processes` that a listed process starts at. Rule 7: such a process is not recognised, without a
 * question. One of several starts is enough.
 */
function notAProcess(key: AnswerKey, report: ProcessReport, listed: ListedProcess): string | null {
  const entry = key.notProcesses.find(({ what }) =>
    listed.starts.some(({ component }) => meansComponent(what, component, report.labels ?? {})),
  );
  return entry?.what ?? null;
}

/** The judging sheet. Without a key it proposes no match. */
export function judgingSheet(report: ProcessReport, scored: { key: AnswerKey; score: Score } | null): string {
  const proposed = new Map(
    (scored?.score.processes ?? []).flatMap(({ process, listed }) => (listed === null ? [] : [[listed, process.id]])),
  );
  const splits = new Map((scored?.score.splits ?? []).map(({ listed, process }) => [listed, process.id]));
  return writeCsv(
    JUDGING,
    report.processes.map((listed) => {
      const split = splits.get(listed);
      const none = scored === null ? null : notAProcess(scored.key, report, listed);
      const byRule = [
        ...(split === undefined ? [] : [`a split of ${split}`]),
        ...(none === null ? [] : [`starts at ${none}, which the key calls no process`]),
      ];
      return {
        ...described(listed),
        'proposed match': proposed.get(listed) ?? '',
        'by rule': byRule.join('; '),
        verdict: none === null ? '' : 'not recognised',
      };
    }),
  );
}

/** What the judging says of one listed process. */
export interface Judged {
  readonly listed: ListedProcess;
  /** `null` as long as the sheet has no verdict. */
  readonly verdict: Verdict | null;
  /** True where rule 7 gives the verdict and nobody is asked. */
  readonly byRule: boolean;
  /** The match after the judging: the proposed one, or the one the judge put in its place. */
  readonly match: KeyProcess | null;
  readonly changed: boolean;
}

/** The rows of a sheet by the value that names each of them. The sheet has to hold the expected rows, each once. */
function rowsBy(
  file: string,
  text: string,
  columns: readonly string[],
  name: (row: Row) => string,
  expected: string[],
) {
  const csv = readCsv(file, text);
  const missing = columns.filter((column) => !csv.columns.includes(column));
  if (missing.length > 0) throw new InputError(`${file} lacks the columns ${missing.join(', ')}.`);
  const rows = new Map<string, { line: number; values: Row }>();
  for (const row of csv.rows) {
    const found = name(row.values);
    if (rows.has(found)) throw new InputError(`${file}, line ${String(row.line)}: "${found}" has two rows.`);
    if (!expected.includes(found)) {
      throw new InputError(`${file}, line ${String(row.line)}: "${found}" is not in the run this sheet belongs to.`);
    }
    rows.set(found, row);
  }
  const lost = expected.filter((one) => !rows.has(one));
  if (lost.length > 0) throw new InputError(`${file} has no row for ${lost.join(', ')}.`);
  return rows;
}

function verdictOf(file: string, line: number, text: string): Verdict | null {
  const written = text.trim().toLowerCase();
  if (written === '') return null;
  const verdict = VERDICTS.find((one) => one === written);
  if (verdict === undefined) {
    throw new InputError(`${file}, line ${String(line)}: "${text}" is none of ${VERDICTS.join(', ')}.`);
  }
  return verdict;
}

export function readJudgingSheet(
  file: string,
  text: string,
  report: ProcessReport,
  scored: { key: AnswerKey; score: Score } | null,
): Judged[] {
  const rows = rowsBy(
    file,
    text,
    JUDGING,
    (row) => row['process'] ?? '',
    report.processes.map(({ key }) => key),
  );
  const proposed = new Map(
    (scored?.score.processes ?? []).flatMap(({ process, listed }) => (listed === null ? [] : [[listed, process]])),
  );
  return report.processes.map((listed) => {
    const { line, values } = rows.get(listed.key) ?? { line: 0, values: {} };
    const byRule = scored !== null && notAProcess(scored.key, report, listed) !== null;
    const verdict = verdictOf(file, line, values['verdict'] ?? '');
    if (byRule && verdict !== 'not recognised') {
      throw new InputError(
        `${file}, line ${String(line)}: the process starts at what the key calls no process, so by rule 7 its verdict ` +
          'stays "not recognised".',
      );
    }
    const match = proposed.get(listed) ?? null;
    const changed = (values['changed match'] ?? '').trim();
    if (changed === '') return { listed, verdict, byRule, match, changed: false };
    const other =
      foldName(changed) === NONE ? null : scored?.key.processes.find(({ id }) => foldName(id) === foldName(changed));
    if (other === undefined) {
      throw new InputError(
        `${file}, line ${String(line)}: "${changed}" is the id of no process of the key. ` +
          `Write the id of one process, or "${NONE}".`,
      );
    }
    return { listed, verdict, byRule, match: other, changed: other !== match };
  });
}

/** A process or a variant of the key that was not found. */
interface Miss {
  readonly what: 'process' | 'variant';
  readonly id: string;
  readonly name: string;
  readonly process: KeyProcess;
  readonly byRule: string;
}

/** The misses of the families a run measures: a process, then its variants. */
function missesOf(score: Score, families: readonly Family[]): Miss[] {
  const merged = new Map(score.merges.map(({ process, listed }) => [process, listed]));
  return score.processes
    .filter(({ process }) => families.includes(process.family))
    .flatMap(({ process, listed, foundWrittenOut, foundByNumber }) => {
      const into = merged.get(process);
      const byRule = into === undefined ? '' : `the listed process ${into.key} matches another one`;
      const unnamed = process.variantCount - process.writtenOut.length;
      return [
        ...(listed === null ? [{ what: 'process' as const, id: process.id, name: process.name, process, byRule }] : []),
        ...process.writtenOut
          .filter((variant) => !foundWrittenOut.has(variant))
          .map(({ id, name }) => ({ what: 'variant' as const, id, name, process, byRule: '' })),
        ...Array.from({ length: unnamed - foundByNumber }, (_, index) => ({
          what: 'variant' as const,
          id: `${process.id} by number ${String(index + 1)}`,
          name: 'a variant the key does not write out',
          process,
          byRule: '',
        })),
      ];
    });
}

/** The kinds of the starts of a process of the key, each once, in one text. */
const startKinds = (process: KeyProcess): string =>
  [...new Set(process.starts.map(({ kind }) => kind))].sort(byCodeUnit).join(' ');

export function missesSheet(score: Score, families: readonly Family[]): string {
  return writeCsv(
    MISSES,
    missesOf(score, families).map(({ what, id, name, process, byRule }) => ({
      what,
      id,
      name,
      family: process.family,
      source: process.source,
      'start kind': startKinds(process),
      'by rule': byRule,
    })),
  );
}

/** A miss with the cause the runner picked. */
export interface ExplainedMiss {
  readonly what: 'process' | 'variant';
  readonly startKind: string;
  /** `null` as long as the list has no cause for it. */
  readonly cause: MissCause | null;
}

/**
 * The misses with their causes. A variant of a process that was not found has the cause of its process where its own
 * is left empty, so that the runner writes it once.
 */
export function readMissesSheet(
  file: string,
  text: string,
  score: Score,
  families: readonly Family[],
): ExplainedMiss[] {
  const misses = missesOf(score, families);
  const rows = rowsBy(
    file,
    text,
    MISSES,
    (row) => row['id'] ?? '',
    misses.map(({ id }) => id),
  );
  const causes = new Map<string, MissCause | null>();
  for (const { id } of misses) {
    const { line, values } = rows.get(id) ?? { line: 0, values: {} };
    const written = (values['cause'] ?? '').trim();
    const cause = MISS_CAUSES.find((one) => one === written.toLowerCase());
    if (written !== '' && cause === undefined) {
      throw new InputError(`${file}, line ${String(line)}: "${written}" is none of ${MISS_CAUSES.join(', ')}.`);
    }
    causes.set(id, cause ?? null);
  }
  return misses.map(({ what, id, process }) => ({
    what,
    startKind: startKinds(process),
    cause: causes.get(id) ?? causes.get(process.id) ?? null,
  }));
}

/** A judged process of one of the projects of a set. */
export interface JudgedOfProject {
  readonly project: string;
  readonly judged: Judged;
}

/**
 * The judged processes the maintainer checks, by rule 8: those of a set stand in the order of the SHA-256 of their
 * keys, and the first fifth of them, rounded up, is drawn. Two of the same key stand in the order of their projects.
 */
export function drawSample<T extends JudgedOfProject>(judged: readonly T[]): T[] {
  const hash = ({ judged: { listed } }: T): string => createHash('sha256').update(listed.key, 'utf8').digest('hex');
  return judged
    .map((one) => ({ one, hash: hash(one) }))
    .sort((a, b) => byCodeUnit(a.hash, b.hash) || byCodeUnit(a.one.project, b.one.project))
    .slice(0, Math.ceil(judged.length / 5))
    .map(({ one }) => one);
}

const sampleRow = (row: Row): string => `${row['project'] ?? ''} ${row['process'] ?? ''}`;

export function sampleSheet(drawn: readonly JudgedOfProject[]): string {
  return writeCsv(
    SAMPLE,
    drawn.map(({ project, judged: { listed, match, verdict } }) => ({
      project,
      ...described(listed),
      match: match === null ? '' : `${match.id} ${match.name}`,
      verdict: verdict ?? '',
    })),
  );
}

/** The verdicts of the maintainer, by the drawn process. One that is left empty is not in the map: it is not checked. */
export function readSampleSheet<T extends JudgedOfProject>(
  file: string,
  text: string,
  drawn: readonly T[],
): Map<T, Verdict> {
  const nameOf = ({ project, judged }: T): string => sampleRow({ project, process: judged.listed.key });
  const rows = rowsBy(file, text, SAMPLE, sampleRow, drawn.map(nameOf));
  const verdicts = new Map<T, Verdict>();
  for (const one of drawn) {
    const { line, values } = rows.get(nameOf(one)) ?? { line: 0, values: {} };
    if ((values['verdict'] ?? '') !== (one.judged.verdict ?? '')) {
      throw new InputError(
        `${file}, line ${String(line)}: the verdict of the judge is not the one of the judging sheet any more. ` +
          'Take the sheet away to have it drawn and written again.',
      );
    }
    const verdict = verdictOf(file, line, values['your verdict'] ?? '');
    if (verdict !== null) verdicts.set(one, verdict);
  }
  return verdicts;
}
