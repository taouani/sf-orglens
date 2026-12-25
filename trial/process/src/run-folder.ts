/**
 * The folder of a run: what the first command writes, and what the second reads once the two sheets are filled in.
 *
 *   process-report.json   the report of the finder
 *   judging-sheet.csv     one row per listed process, for the judge
 *   misses.csv            one row per process or variant of the key that was not found, for the runner
 *   key.yaml              the answer key as the run used it
 *   run.json              what was measured of the run itself
 *   numbers.json          the file of numbers, written by the second command
 *
 * A run without a key has neither `key.yaml` nor `misses.csv`.
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { FAMILIES, readAnswerKey, type AnswerKey, type Family } from './answer-key.ts';
import { checkedJson, InputError } from './checked.ts';
import type { Manifest } from './manifest.ts';
import { readReport, type ProcessReport } from './report.ts';
import { score, type Score } from './score.ts';
import { judgingSheet, missesSheet } from './sheets.ts';

const RUN_SCHEMA = 'process-run/0-trial';

/** What is measured of a run itself, which no report holds, since two runs never take the same time. */
export interface RunRecord {
  readonly project: string;
  /** The families of processes the run measures. */
  readonly families: readonly Family[];
  readonly seconds: number;
  readonly peakMiB: number;
  /** The components of the snapshot. */
  readonly components: number;
  /** The selecting fields that the manifest names, because Apex reads the rows. */
  readonly variantHints: number;
}

export interface Run {
  readonly folder: string;
  readonly record: RunRecord;
  readonly report: ProcessReport;
  readonly scored: { readonly key: AnswerKey; readonly score: Score } | null;
  readonly judgingSheet: string;
  readonly missesSheet: string | null;
}

/** The path with every link in it followed, as far as it exists. */
function realPath(path: string): string {
  if (existsSync(path)) return realpathSync.native(path);
  const parent = dirname(path);
  return parent === path ? path : join(realPath(parent), basename(path));
}

/**
 * The absolute path of a folder to write into. A folder of the repository is refused: a run on a snapshot of a real org
 * must not leave anything where a commit could take it.
 */
export function outputFolder(path: string): string {
  const folder = realPath(resolve(path));
  const repository = realPath(resolve(import.meta.dirname, '../../..'));
  const below = relative(repository, folder);
  if (below === '' || (below !== '..' && !below.startsWith(`..${sep}`) && !isAbsolute(below))) {
    throw new InputError(`${path} is inside the repository. A run writes to a folder outside it.`);
  }
  return folder;
}

export const writeJson = (path: string, value: unknown): void => {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

/**
 * Scores the report of a run and writes its folder. A folder that holds a run is refused: its sheets may be filled in.
 * So is a report that `readRun` could not read again, before anything is written.
 */
export function writeRun(
  path: string,
  manifest: Manifest,
  made: ProcessReport,
  measured: Pick<RunRecord, 'seconds' | 'peakMiB' | 'components'>,
): void {
  const folder = outputFolder(path);
  if (existsSync(join(folder, 'process-report.json'))) {
    throw new InputError(`${path} already holds a run. Give this one a folder of its own.`);
  }
  const report = readReport('The report of the finder', JSON.stringify(made));
  const keyText = manifest.key === null ? null : readFileSync(manifest.key, 'utf8');
  const key = keyText === null || manifest.key === null ? null : readAnswerKey(manifest.key, keyText).key;
  if (key !== null && key.project !== manifest.project) {
    throw new InputError(`The key is of the project "${key.project}", and the manifest of "${manifest.project}".`);
  }
  const scored = key === null ? null : { key, score: score(key, report) };
  mkdirSync(folder, { recursive: true });
  writeJson(join(folder, 'process-report.json'), report);
  writeFileSync(join(folder, 'judging-sheet.csv'), judgingSheet(report, scored));
  if (scored !== null && keyText !== null) {
    writeFileSync(join(folder, 'misses.csv'), missesSheet(scored.score, manifest.families));
    writeFileSync(join(folder, 'key.yaml'), keyText);
  }
  writeJson(join(folder, 'run.json'), {
    schema: RUN_SCHEMA,
    project: manifest.project,
    families: manifest.families,
    ...measured,
    variantHints: manifest.configuration.reduce((sum, { selects }) => sum + selects.length, 0),
  });
}

function readRecord(name: string, text: string): RunRecord {
  const file = checkedJson(name, text);
  const root = file.fields(
    file.value,
    [],
    ['schema', 'project', 'families', 'seconds', 'peakMiB', 'components', 'variantHints'],
  );
  file.oneOf(root['schema'], ['schema'], [RUN_SCHEMA]);
  const amount = (field: 'seconds' | 'peakMiB'): number => {
    const value = root[field];
    if (typeof value === 'number' && value >= 0) return value;
    file.problem([field], 'Expected a number that is not negative.');
    return 0;
  };
  const record = {
    project: file.text(root['project'], ['project']),
    families: file.list(root['families'], ['families'], (one, path) => file.oneOf(one, path, FAMILIES)),
    seconds: amount('seconds'),
    peakMiB: amount('peakMiB'),
    components: file.count(root['components'], ['components']),
    variantHints: file.count(root['variantHints'], ['variantHints']),
  };
  file.finish();
  return record;
}

/** Reads the folder of a run and scores its report again, so that the numbers rest on what the folder holds. */
export function readRun(path: string): Run {
  const folder = resolve(path);
  const text = (name: string): string | null => {
    const file = join(folder, name);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  };
  const needed = (name: string): string => {
    const found = text(name);
    if (found === null) throw new InputError(`${path} is not the folder of a run: it holds no ${name}.`);
    return found;
  };
  const report = readReport(join(path, 'process-report.json'), needed('process-report.json'));
  const keyText = text('key.yaml');
  const key = keyText === null ? null : readAnswerKey(join(path, 'key.yaml'), keyText).key;
  return {
    folder,
    record: readRecord(join(path, 'run.json'), needed('run.json')),
    report,
    scored: key === null ? null : { key, score: score(key, report) },
    judgingSheet: needed('judging-sheet.csv'),
    missesSheet: key === null ? null : needed('misses.csv'),
  };
}
