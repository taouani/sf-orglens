/**
 * The second part of the step "process app" of the live-org workflow (`deploy-process-app.ts`, decision records 0245 and
 * 0249): the finders and the scorer of the trial of process discovery, as this commit holds them, on the reference app
 * as its scratch org handed it out and as its repository holds it, and how the two reports differ.
 *
 * What is read of the folder that a step before this one fetched is data: the app, the manifest `MANIFEST`, the key it
 * names, which can only be `KEY`, and the rows of its configuration objects, which lie below `ROWS`. Any other key and
 * any other place of the rows are refused, and so are the app, the manifest and the key where a link leads to them. The
 * workspace and the source the manifest names stand for nothing: the step gives each run its own (`processInputs`). All
 * of it is checked before a scratch org is created.
 *
 * The runs start when the scratch org is deleted, or when the Dev Hub said that it could not delete it. Before the first,
 * every variable that no command gets is taken out of this process too, those of the login among them. Each run is the
 * command of the trial in a process of its own, which is stopped after a time, so a finder that hangs or throws costs its
 * own run and no other (`runFinders`). The step has failed then, with a sentence that says which run it was. The runs on
 * the snapshot of the scratch org come first. Only then is the snapshot of the app from Git taken, by the command line of
 * OrgLens in a process of its own with a limit of its own, so that what becomes of it hides nothing of those runs.
 *
 * What is printed: numbers, words of the fixed lists of the trial, the ids of the processes of the key where they have
 * the form of one (`P1`), and the names of components that the repository of the app defines. A component of the org that
 * it does not define is counted and not named. The marks of the trial count the runs with Apex. Nothing is judged here,
 * and no file of a run is kept.
 */
import { spawn } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CoverageReport } from '../../src/api/snapshot.ts';
import { readAnswerKey } from '../../../../trial/process/src/answer-key.ts';
import { InputError } from '../../../../trial/process/src/checked.ts';
import { readCsv } from '../../../../trial/process/src/csv.ts';
import { readManifest, type Manifest } from '../../../../trial/process/src/manifest.ts';
import { wholeComponent } from '../../../../trial/process/src/names.ts';
import type { ListedProcess, ProcessReport } from '../../../../trial/process/src/report.ts';
import { readRun, type Run } from '../../../../trial/process/src/run-folder.ts';
import { openSnapshot } from '../../../../trial/process/src/snapshot.ts';
import { differenceOf, type numbersOf } from '../../../../trial/process/src/tally.ts';
import type { PublicLog } from './public-log.ts';
import { isObject, plural, SCRATCH_NAME } from './scratch-org.ts';
import { failureLines } from './test-org.ts';

/** The folder of the repository. */
const ROOT = join(import.meta.dirname, '../../../..');
/** What is read of the fetched folder, by its path in it. The rows are where the manifest says, below their folder. */
const APP_FOLDER = 'reference-sfdx';
const MANIFEST = 'manifests/reference-app.yaml';
const KEY = 'keys/reference-app.yaml';
const ROWS = 'manifests/rows';

/** The finders of the trial, by the name its command knows each by. Each makes four runs. */
const FINDERS: readonly string[] = ['flows', 'lifecycles'];

/** The commands of the trial, and the command line of OrgLens, as its sources in this repository are. */
const RUN_COMMAND = join(ROOT, 'trial/process/src/run.ts');
const NUMBERS_COMMAND = join(ROOT, 'trial/process/src/numbers.ts');
const ORGLENS_COMMAND = join(ROOT, 'packages/cli/src/bin.ts');
const FROM_SOURCE = '--conditions=@sf-orglens/source';
/**
 * How long one run may take, how long its numbers, and how long the snapshot of the app from Git. The app is small: each
 * takes seconds for a project of its size. All of them together stay within the time of the step (`longestMs`).
 */
const RUN_MS = 3 * 60_000;
const NUMBERS_MS = 30_000;
const GIT_SNAPSHOT_MS = 5 * 60_000;
/** How long what an ended command wrote last is waited for, where a process it left behind holds its streams open. */
const STREAMS_MS = 2_000;

/** The source of the app as its repository holds it, in the workspace of the step. */
const GIT_NAME = 'repository';
/** The two sources a finder runs on, and what the lines call each. */
const ORG = { name: SCRATCH_NAME, called: 'the scratch org' } as const;
const GIT = { name: GIT_NAME, called: 'Git' } as const;
type Source = typeof ORG | typeof GIT;

/** With Apex and without it. */
const READINGS: readonly boolean[] = [true, false];

/** The longest the runs can take: each finder with Apex and without it on both sources, with numbers and comparisons. */
export const longestMs = (finders = FINDERS.length): number =>
  finders * READINGS.length * (2 * (RUN_MS + NUMBERS_MS) + NUMBERS_MS) + GIT_SNAPSHOT_MS;

/** How many names, or lines about a process, are shown at most. */
const NAMES_SHOWN = 20;
/** How many places of a file with a mistake in it are named at most. */
const LINES_SHOWN = 10;

/** What the step takes of the fetched folder, checked. */
export interface ProcessInputs {
  /** The folder of the app. */
  readonly app: string;
  /** The manifest, with the absolute paths of the key and of the rows. */
  readonly manifest: Manifest & { readonly key: string };
}

/**
 * What stands at a path that the step reads in the fetched folder: a file or a folder, nothing, or something else where
 * the path itself or a folder above it, up to the fetched one, is a link.
 */
function placeIn(folder: string, path: string): 'file' | 'folder' | 'missing' | 'link' {
  const at = join(folder, path);
  if (!existsSync(at)) return 'missing';
  if (realpathSync(at) !== join(realpathSync(folder), path)) return 'link';
  return statSync(at).isDirectory() ? 'folder' : 'file';
}

/** Whether a path that the manifest names leads to a file with rows, which is one below `ROWS`, links followed. */
function rowsAt(folder: string, path: string): 'file' | 'missing' | 'elsewhere' {
  if (!path.startsWith(join(folder, ROWS) + sep)) return 'elsewhere';
  if (!existsSync(path)) return 'missing';
  if (!realpathSync(path).startsWith(join(realpathSync(folder), ROWS) + sep)) return 'elsewhere';
  return statSync(path).isFile() ? 'file' : 'missing';
}

/** Which lines of a file a mistake in it is in, as the trial names them, and nothing else of its message. */
function linesOf(error: unknown): string {
  if (!(error instanceof InputError)) return 'The error is not one of the trial.';
  const lines = [...new Set([...error.message.matchAll(/\bline (\d{1,6})\b/g)].map(([, line]) => line ?? ''))];
  if (lines.length === 0) return 'The trial names no line of it.';
  const more = lines.length - LINES_SHOWN;
  return `See ${lines.length === 1 ? 'line' : 'lines'} ${lines.slice(0, LINES_SHOWN).join(', ')}${more > 0 ? ` and ${String(more)} more` : ''} of it.`;
}

/** Reads and checks what the step takes of the fetched folder. A sentence says what is wrong with it. */
export function processInputs(fetched: string): ProcessInputs | string {
  const folder = resolve(fetched);
  const app = join(folder, APP_FOLDER);
  const linked = (what: string): string =>
    `The fetched folder holds ${what} as a link, or in a folder that is one. Only files and folders are read.`;
  const atApp = placeIn(folder, APP_FOLDER);
  if (atApp === 'link') return linked(`the folder ${APP_FOLDER}`);
  if (atApp !== 'folder') return `The folder the tool was given holds no folder ${APP_FOLDER}.`;
  const path = join(folder, MANIFEST);
  const atManifest = placeIn(folder, MANIFEST);
  if (atManifest === 'link') return linked(`the manifest ${MANIFEST}`);
  if (atManifest !== 'file') return `The folder the tool was given holds no manifest ${MANIFEST}.`;
  let manifest: Manifest;
  try {
    manifest = readManifest(path, readFileSync(path, 'utf8'));
  } catch (error) {
    return `The manifest ${MANIFEST} is not one the trial reads. ${linesOf(error)}`;
  }
  const { key, configuration } = manifest;
  if (key === null) return `The manifest ${MANIFEST} names no key.`;
  if (!key.startsWith(folder + sep)) return `The manifest ${MANIFEST} names a key outside the fetched folder.`;
  if (key !== join(folder, KEY)) return `The manifest ${MANIFEST} names another key than ${KEY}.`;
  const atKey = placeIn(folder, KEY);
  if (atKey === 'link') return linked(`the key ${KEY}`);
  if (atKey !== 'file') return `The folder the tool was given holds no key ${KEY}.`;
  try {
    if (readAnswerKey(KEY, readFileSync(key, 'utf8')).key.project !== manifest.project) {
      return `The key ${KEY} and the manifest ${MANIFEST} name different projects.`;
    }
  } catch (error) {
    return `The key ${KEY} is not one the trial reads. ${linesOf(error)}`;
  }
  for (const [index, { export: rows }] of configuration.entries()) {
    const which = `the rows of the configuration object number ${String(index + 1)} of the manifest`;
    const place = rowsAt(folder, rows);
    if (place === 'elsewhere') return `The path of ${which} leads to no place below ${ROWS} in the fetched folder.`;
    if (place === 'missing') return `The folder the tool was given does not hold ${which}.`;
    try {
      readCsv('The file', readFileSync(rows, 'utf8'));
    } catch (error) {
      return `The file of ${which} is not one the trial reads. ${linesOf(error)}`;
    }
  }
  return { app, manifest: { ...manifest, key } };
}

/** The variables a command gets of those of this process: where programs and temporary files are, and none of a login. */
const PASSED_ON = /^(?:PATH|SystemRoot|windir|TEMP|TMP|TMPDIR)$/i;

/** The words that name a failure of a command: errors of JavaScript, of Node.js and of the engine, and signals. */
const FAILURES: ReadonlySet<string> = new Set([
  ...['AggregateError', 'AssertionError', 'EngineError', 'Error', 'EvalError', 'RangeError', 'ReferenceError'],
  ...['SyntaxError', 'TypeError', 'URIError'],
  ...['SIGABRT', 'SIGBUS', 'SIGFPE', 'SIGHUP', 'SIGILL', 'SIGINT', 'SIGKILL', 'SIGSEGV', 'SIGTERM', 'SIGTRAP'],
]);
const failureOf = (word: string | null | undefined): string =>
  typeof word === 'string' && FAILURES.has(word) ? word : 'unknown';

/** The name of an error as Node.js writes one that nobody caught, and a place in a file in its stack. */
const ERROR_NAME = /^(?:Uncaught )?(\w*Error)\b/m;
const STACK_PLACE = /^\s+at .*?(file:\/\/[^\s()]+?):(\d{1,6}):\d{1,6}\)?$/gm;
/** What the trial says of a report of a finder that it could not read again, which it then does not write. */
const REPORT_REFUSED = /^The report of the finder has (\d{1,6}) problems?\.$/m;

/**
 * Why a command failed, in words of the step. Of an error that nobody caught its name, where it is one of the list and
 * `unknown` otherwise, and the first place in its stack that is a file of the trial, of the engine or of the command
 * line, by its path in this repository. Of the message, nothing.
 */
function reasonOf(code: number | null, signal: string | null, said: string): string {
  if (code === null) return `was stopped by a signal (${failureOf(signal)})`;
  const places = [...said.matchAll(STACK_PLACE)].flatMap(([, url = '', line = '']) => {
    let path: string;
    try {
      path = relative(realpathSync(ROOT), realpathSync(fileURLToPath(url)))
        .split(sep)
        .join('/');
    } catch {
      return [];
    }
    return /^(?:trial\/process|packages\/(?:cli|engine))\/src\/[\w/-]+\.ts$/.test(path)
      ? [`${path}, line ${line}`]
      : [];
  });
  // A mistake in what a command was given, or in the report it made, is a sentence without a stack.
  if (!/^\s+at /m.test(said)) {
    const problems = REPORT_REFUSED.exec(said)?.[1];
    return problems === undefined
      ? `ended with the exit code ${String(code)} and a message that is not shown here`
      : `made a report that the trial does not read, with ${plural(Number(problems), 'problem', 'problems')}`;
  }
  const name = failureOf(ERROR_NAME.exec(said)?.[1]);
  return `threw an error (${name}${places[0] === undefined ? '' : `, at ${places[0]}`}). Its message is not shown here`;
}

/** How a command ended: `why` it did not end well, or `null`, and what it wrote where that was asked for. */
interface Ended {
  readonly why: string | null;
  readonly wrote: string;
}

/** A command: what Node.js is started with, how long it may take, and whether what it writes is read. */
interface Command {
  readonly args: readonly string[];
  readonly ms: number;
  readonly read?: boolean;
}

/**
 * Runs a command in a process of its own, in the folder of the step. It gets the variables of `PASSED_ON` alone, also
 * where this process still holds others, and its home folder is one of the step that holds no login. The command has
 * ended when its process has: a process that it started and left behind can hold its streams open.
 */
export function commandOf(own: string, { args, ms, read = false }: Command): Promise<Ended> {
  return new Promise((done) => {
    const home = join(own, 'home');
    mkdirSync(home, { recursive: true });
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => PASSED_ON.test(name)));
    const child = spawn(process.execPath, ['--no-warnings', ...args], {
      cwd: own,
      env: { ...env, HOME: home, USERPROFILE: home },
      stdio: ['ignore', read ? 'pipe' : 'ignore', 'pipe'],
    });
    let wrote = '';
    child.stdout?.setEncoding('utf8').on('data', (text: string) => {
      wrote += text;
    });
    let said = '';
    child.stderr?.setEncoding('utf8').on('data', (text: string) => {
      // The end of a long text: the stack of an error is the last thing Node.js writes.
      said = `${said}${text}`.slice(-100_000);
    });
    let late = false;
    let open: ReturnType<typeof setTimeout> | undefined;
    // A finder in an endless loop hears no signal it could handle.
    const timer = setTimeout(() => {
      late = true;
      child.kill('SIGKILL');
    }, ms);
    const end = (why: string | null): void => {
      clearTimeout(timer);
      clearTimeout(open);
      child.stdout?.destroy();
      child.stderr?.destroy();
      done({ why, wrote });
    };
    const ended = (code: number | null, signal: string | null): void => {
      if (late) end(`did not end within ${plural(Math.round(ms / 1000), 'second', 'seconds')} and was stopped`);
      else end(code === 0 ? null : reasonOf(code, signal, said));
    };
    child.on('error', () => {
      end('could not be started');
    });
    child.on('exit', (code, signal) => {
      // What it wrote last is still on its way, for a moment.
      open = setTimeout(ended, late ? 0 : STREAMS_MS, code, signal);
    });
    child.on('close', ended);
  });
}

/** The first of the texts, and how many more there are. */
const firstOf = (texts: readonly string[], shown = NAMES_SHOWN): string[] => [
  ...texts.slice(0, shown),
  ...(texts.length > shown ? [`${String(texts.length - shown)} more`] : []),
];

/** `none`, `one`, `one and two` or `one, two and three`. */
const inWords = (texts: readonly string[]): string =>
  texts.length === 0 ? 'none' : [texts.slice(0, -1).join(', '), texts.at(-1)].filter((one) => one !== '').join(' and ');

/** What the second command of the trial writes, as `numbers.ts` makes it. */
type Numbers = ReturnType<typeof numbersOf> & {
  readonly families: readonly string[];
  readonly run: { readonly seconds: number; readonly peakMiB: number; readonly components: number };
  readonly orgAgainstGit: ReturnType<typeof differenceOf> | null;
};
type Share = NonNullable<Numbers['key']>['processesFound'];

const ofHowMany = ({ count, of }: Pick<Share, 'count' | 'of'>): string => `${String(count)} of ${String(of)}`;
const percent = ({ share }: Share): string => (share === null ? '' : ` (${String(Math.round(share * 1000) / 10)}%)`);

/** Words with how often each stands in the list, the most frequent first: `3 confirmed and 1 possible`. */
function counted(words: readonly (readonly [word: string, count: number])[]): string {
  const counts = new Map<string, number>();
  for (const [word, count] of words) counts.set(word, (counts.get(word) ?? 0) + count);
  return inWords(
    [...counts]
      .filter(([, count]) => count > 0)
      .sort(([one, first], [other, second]) => second - first || (one < other ? -1 : 1))
      .map(([word, count]) => `${String(count)} ${word}`),
  );
}

/** The form of an id of a process of a key that says nothing: `P1`. */
const PLAIN_ID = /^[A-Z]{1,2}\d{1,3}$/;

/** Mark 1 of each family of processes that the run measures. */
const byFamily = ({ families, key }: Numbers): string[] =>
  families.map((family) => {
    const mark1 = (key?.byFamily as Record<string, { mark1: Share } | undefined> | undefined)?.[family]?.mark1;
    return `${family} ${mark1 === undefined || mark1.of === 0 ? 'none in the key' : `${ofHowMany(mark1)}${percent(mark1)}`}`;
  });

/** The lines about one run. `run` holds its report and the key, and `numbers` what the trial counted. */
function runLines(which: string, run: Run, numbers: Numbers): string[] {
  const { processes } = run.report;
  const { listed, key, coverage, run: measured } = numbers;
  const lines = [
    `${which}: ${plural(listed.processes, 'process', 'processes')} listed with ${plural(listed.variants, 'variant', 'variants')}, and ${plural(listed.housekeeping, 'component', 'components')} as housekeeping. ` +
      `It took ${String(measured.seconds)} s and ${String(measured.peakMiB)} MiB, for ${plural(measured.components, 'component', 'components')} of the snapshot.`,
  ];
  if (key !== null && run.scored !== null) {
    const scores = run.scored.score.processes;
    const measuredOnes = scores.filter(({ process }) => run.record.families.includes(process.family));
    const ids = (found: boolean): string =>
      inWords(
        measuredOnes
          .filter(({ listed: match }) => (match !== null) === found)
          .map(({ process }) => (PLAIN_ID.test(process.id) ? process.id : '(an id that is not shown)')),
      );
    const others = scores.length - measuredOnes.length;
    const { families } = numbers;
    const { heldByFoundProcesses, inFields, inWords: inWordsOnly } = key.outcomes;
    lines.push(
      `- Mark 1 over the ${families.length === 1 ? 'family' : 'families'} ${inWords(families)}: ${ofHowMany(key.mark1)}${percent(key.mark1)}, ${ofHowMany(key.processesFound)} processes and ${ofHowMany(key.variantsFound)} variants of the key.`,
      ...(families.length === 1 ? [] : [`- Mark 1 by family: ${inWords(byFamily(numbers))}.`]),
      `- Found of the key: ${ids(true)}. Not found: ${ids(false)}.${others === 0 ? '' : ` Of a family the run does not measure: ${String(others)}.`}`,
      `- Outcomes of the key with a field and a value: ${ofHowMany(heldByFoundProcesses)} found for the processes that were found. For all processes the key has ${String(inFields)}, and ${String(inWordsOnly)} in words, which nothing here can find.`,
    );
  }
  lines.push(
    `- Listed processes by tier: ${counted(processes.map(({ tier }) => [tier, 1]))}. Links of those that match the key, by tier: ${counted(numbers.evidence.map(({ tier = '', count }) => [tier, count]))}.`,
    `- Unknowns by kind: ${counted(Object.entries(numbers.unknowns))}.`,
  );
  if (coverage !== null) {
    const { activeFlows, triggers, callersOfApex } = coverage as Record<string, Share | undefined>;
    const held = (one: Share | undefined): string => (one === undefined ? 'not said' : ofHowMany(one));
    lines.push(
      `- In a listed process: ${held(activeFlows)} active flows, ${held(triggers)} triggers, and ${held(callersOfApex)} components and pages that call Apex.`,
    );
  }
  return lines;
}

/** What the lines of a comparison call the parts of a process, where the word of the trial is not plain. */
const PART_NAMES: Readonly<Record<string, string>> = { mainRecord: 'main record', orderOfSteps: 'order of the steps' };

const differingParts = (parts: Readonly<Record<string, number>>): [string, number][] =>
  Object.entries(parts).flatMap(([part, count]) => (count === 0 ? [] : [[PART_NAMES[part] ?? part, count]]));

/** The components the repository of the app defines, by key, as their files spell them. */
type NamesOfTheApp = ReadonlyMap<string, string>;

/**
 * Where a process starts: the components of the app by type and name, and how many others there are. A name that holds a
 * word of a login or the id of an org is not shown.
 */
export function startsAt(log: PublicLog, app: NamesOfTheApp, { starts }: Pick<ListedProcess, 'starts'>): string {
  const components = [...new Set(starts.map(({ component }) => wholeComponent(component)))];
  const named = components.flatMap((key) => {
    const name = app.get(key);
    if (name === undefined) return [];
    const type = log.name(key.slice(0, key.indexOf(':'))) ?? '(a type that is not shown)';
    return [`${type} ${log.clean(name) ? name : '(a name that is not shown)'}`];
  });
  const others = components.length - named.length;
  return inWords([
    ...firstOf(named),
    ...(others > 0
      ? [`${plural(others, 'component', 'components')} that ${others === 1 ? 'is' : 'are'} not of the app`]
      : []),
  ]);
}

/** The lines about how the report of the scratch org differs from the one of Git: the counts, and the processes. */
function comparisonLines(
  log: PublicLog,
  setting: string,
  app: NamesOfTheApp,
  org: ProcessReport,
  git: ProcessReport,
  all: NonNullable<Numbers['orgAgainstGit']>,
): { counts: string[]; processes: string[] } {
  const parts = differingParts(all.differingIn);
  const counts = [
    `The scratch org against Git, ${setting}: ${ofHowMany({ count: all.inBoth, of: all.inBoth + all.onlyHere })} processes of the scratch org are listed for Git too, and ${ofHowMany({ count: all.inBoth, of: all.inBoth + all.onlyThere })} of Git for the scratch org. ` +
      `${String(all.same)} of them ${all.same === 1 ? 'is' : 'are'} the same.`,
    `- What differs, by the number of processes: ${inWords(parts.map(([part, count]) => `${part} in ${String(count)}`))}.`,
    `- Housekeeping: ${String(all.housekeeping.inBoth)} for both, ${String(all.housekeeping.onlyHere)} only for the scratch org, ${String(all.housekeeping.onlyThere)} only for Git.`,
  ];
  // One process of each side at a time, held against each other as the whole reports are.
  const alone = (report: ProcessReport, listed: ListedProcess): ProcessReport => ({
    ...report,
    processes: [listed],
    housekeeping: [],
  });
  const ofGit = new Map(git.processes.map((listed) => [listed.key, listed]));
  const ofOrg = new Set(org.processes.map(({ key }) => key));
  const differing = [
    ...org.processes.flatMap((listed) => {
      const other = ofGit.get(listed.key);
      if (other === undefined) return [`Only for the scratch org: starts at ${startsAt(log, app, listed)}.`];
      const { differingIn } = differenceOf(alone(org, listed), alone(git, other));
      const words = differingParts(differingIn).map(([part]) => part);
      if (words.length === 0) return [];
      const [here, there] = [startsAt(log, app, listed), startsAt(log, app, other)];
      const at = here === there ? here : `${here} for the scratch org, and at ${there} for Git`;
      return [`Differs in ${inWords(words)}: starts at ${at}.`];
    }),
    ...git.processes
      .filter(({ key }) => !ofOrg.has(key))
      .map((listed) => `Only for Git: starts at ${startsAt(log, app, listed)}.`),
  ];
  return { counts, processes: differing };
}

/** What the command line of OrgLens writes with `--json`, as far as the step reads it. */
interface Answer {
  readonly ok?: unknown;
  readonly data?: CoverageReport | null;
  readonly error?: { readonly code?: unknown } | null;
}

function answerOf(wrote: string): Answer | null {
  try {
    const answer: unknown = JSON.parse(wrote);
    return isObject(answer) ? answer : null;
  } catch {
    return null;
  }
}

/** The folders of the step: its own, which goes when it ends, and in it the workspace with the snapshot of the org. */
export interface RunFolders {
  readonly own: string;
  readonly workspace: string;
}

/** What a test changes. */
export interface RunOptions {
  /** The finders that run. Default: all of the trial. */
  readonly finders?: readonly string[] | undefined;
  /** How long one run may take. Default: 3 minutes. */
  readonly runMs?: number | undefined;
  /** The file that stands in for the first command of the trial. */
  readonly runCommand?: string | undefined;
  /** How long the snapshot of the app from Git may take. Default: 5 minutes. */
  readonly gitSnapshotMs?: number | undefined;
  /** The file that stands in for the command line of OrgLens. */
  readonly orglensCommand?: string | undefined;
}

/**
 * Takes the snapshot of the app as its repository holds it, as a second source of the workspace, and gives the names of
 * the components it defines, or nothing where it was not taken.
 */
async function snapshotOfGit(
  log: PublicLog,
  app: string,
  { own, workspace }: RunFolders,
  errorLines: (report: CoverageReport) => string[],
  options: RunOptions,
): Promise<NamesOfTheApp | undefined> {
  const notTaken = 'The snapshot of the reference app as Git holds it was not taken';
  try {
    // A copy, so that the source lies in the workspace. The app holds no link and no `.forceignore`.
    cpSync(app, join(workspace, APP_FOLDER), { recursive: true });
    appendFileSync(
      join(workspace, 'orglens.toml'),
      `\n[sources.${GIT_NAME}]\nkind = "git"\nrepo = ${JSON.stringify(APP_FOLDER)}\n`,
    );
    const orglens = [FROM_SOURCE, options.orglensCommand ?? ORGLENS_COMMAND];
    const { why, wrote } = await commandOf(own, {
      args: [...orglens, 'snapshot', GIT_NAME, '--workspace', workspace, '--json'],
      ms: options.gitSnapshotMs ?? GIT_SNAPSHOT_MS,
      read: true,
    });
    const answer = answerOf(wrote);
    const report = answer?.ok === true ? answer.data : null;
    if (report === null || report === undefined) {
      const code = log.code(answer?.error?.code);
      log.fail([`${notTaken}: ${code ?? `the command ${why ?? 'gave no answer that the step reads'}`}.`]);
      return undefined;
    }
    const complete = report.snapshot.status === 'complete';
    log.say(
      `The snapshot of the reference app as Git holds it is ${complete ? 'complete' : 'not complete'}. It holds ${plural(report.snapshot.files, 'file', 'files')}.`,
    );
    if (!complete) {
      for (const line of errorLines(report)) log.say(line);
      log.say(
        '::warning::The snapshot of the app as Git holds it is not complete. The lines above say what was not read.',
      );
    }
    const snapshot = openSnapshot(workspace, GIT_NAME);
    try {
      return new Map(
        [...snapshot.components.values()].flatMap(({ key, name, path }) => (path === null ? [] : [[key, name]])),
      );
    } finally {
      snapshot.close();
    }
  } catch (error) {
    log.fail(failureLines(log, notTaken, error));
    return undefined;
  }
}

/** A finder with Apex or without it, and how the lines name it. */
interface Setting {
  readonly finder: string;
  readonly apex: boolean;
  readonly said: string;
}

/** A run that was made and counted. */
interface Made {
  readonly run: Run;
  readonly numbers: Numbers;
  /** What the step said of it, after its first line. */
  readonly lines: readonly string[];
}

/**
 * Runs every finder on both sources, with Apex and without it, scores each run, and holds the report of the scratch org
 * against the one of Git. No org is asked. `errorLines` says what the errors of a reading are about.
 */
export async function runFinders(
  log: PublicLog,
  { app, manifest }: ProcessInputs,
  folders: RunFolders,
  errorLines: (report: CoverageReport) => string[],
  options: RunOptions = {},
): Promise<void> {
  const { own, workspace } = folders;
  // Nothing from here on needs a login. The variables of one are gone before a finder starts, and with them every other
  // that a command does not get.
  for (const name of Object.keys(process.env)) {
    if (!PASSED_ON.test(name)) Reflect.deleteProperty(process.env, name);
  }

  const settings: Setting[] = (options.finders ?? FINDERS).flatMap((finder) =>
    READINGS.map((apex) => ({ finder, apex, said: `the finder "${finder}" ${apex ? 'with' : 'without'} Apex` })),
  );
  const folderOf = ({ finder, apex }: Setting, { name }: Source): string =>
    join(own, `${name}-${finder}-${apex ? 'apex' : 'no-apex'}`);

  /** The numbers of a run, as the trial writes them into its folder, or a sentence that says why there are none. */
  const numbersIn = async (folder: string, against?: string): Promise<Numbers | string> => {
    const { why } = await commandOf(own, {
      args: [NUMBERS_COMMAND, folder, ...(against === undefined ? [] : ['--against', against])],
      ms: NUMBERS_MS,
    });
    return why ?? (JSON.parse(readFileSync(join(folder, 'numbers.json'), 'utf8')) as Numbers);
  };

  /** Makes a run, counts it and says what came of it. Of what was said of the run `before` alike, it says that it is. */
  const make = async (setting: Setting, source: Source, before?: Made): Promise<Made | undefined> => {
    const which = `The run of ${setting.said} on ${source.called}`;
    const path = join(own, `${source.name}.yaml`);
    // YAML reads JSON.
    writeFileSync(path, JSON.stringify({ version: '1', ...manifest, workspace, source: source.name }));
    const folder = folderOf(setting, source);
    const args = [options.runCommand ?? RUN_COMMAND, path, '--finder', setting.finder, '--out', folder];
    const { why } = await commandOf(own, {
      args: setting.apex ? args : [...args, '--no-apex'],
      ms: options.runMs ?? RUN_MS,
    });
    if (why !== null) {
      log.fail([`${which} ${why}.`]);
      return undefined;
    }
    const numbers = await numbersIn(folder);
    if (typeof numbers === 'string') {
      log.fail([`${which} was not counted: the command for its numbers ${numbers}.`]);
      return undefined;
    }
    const run = readRun(folder);
    const [first = '', ...lines] = runLines(which, run, numbers);
    const others = lines.filter((line) => before?.lines.includes(line) !== true);
    for (const line of [first, ...others]) log.say(line);
    if (others.length < lines.length)
      log.say(`- ${others.length === 0 ? 'All else' : 'The rest'} is as on the scratch org.`);
    return { run, numbers, lines };
  };

  const planned = settings.length * 2;
  log.say(
    `${String(planned)} runs of the finders follow: first those on the snapshot of the scratch org, then those on the app as Git holds it, each with what differs between the two. ` +
      'The marks of the trial count the runs with Apex, and those without it stand beside them. No run of this step is judged.',
  );
  const onOrg = new Map<Setting, Made | undefined>();
  for (const setting of settings) onOrg.set(setting, await make(setting, ORG));
  const onGit = new Map<Setting, Made | undefined>();
  let compared = 0;
  // What differs without Apex is mostly what differs with it. It is said once.
  const withApex = new Map<string, string>();
  const names = await snapshotOfGit(log, app, folders, errorLines, options);
  if (names === undefined) log.say('No finder runs on the app as Git holds it, and nothing is compared.');
  for (const setting of names === undefined ? [] : settings) {
    const org = onOrg.get(setting);
    const git = await make(setting, GIT, org);
    onGit.set(setting, git);
    if (names === undefined || org === undefined || git === undefined) {
      log.say(`The scratch org and Git are not compared for ${setting.said}, as a run is missing.`);
      continue;
    }
    const numbers = await numbersIn(folderOf(setting, ORG), folderOf(setting, GIT));
    if (typeof numbers === 'string' || numbers.orgAgainstGit === null) {
      const why = typeof numbers === 'string' ? numbers : 'gave no comparison';
      log.fail([`The scratch org and Git are not compared for ${setting.said}: the command for it ${why}.`]);
      continue;
    }
    compared += 1;
    const [here, there] = [org.run.report, git.run.report];
    const { counts, processes } = comparisonLines(log, setting.said, names, here, there, numbers.orgAgainstGit);
    const known = processes.length > 0 && withApex.get(setting.finder) === processes.join('\n');
    if (setting.apex) withApex.set(setting.finder, processes.join('\n'));
    const same = 'The processes that differ, and in what, are those of the comparison with Apex.';
    for (const line of counts) log.say(line);
    for (const line of known ? [same] : firstOf(processes)) log.say(`- ${line}`);
  }

  const mark1 = (made: Made | undefined): string => {
    const share = made?.numbers.key?.mark1;
    return share === undefined ? 'no run' : `${ofHowMany(share)}${percent(share)}`;
  };
  log.say('Mark 1 of every run:');
  for (const setting of settings) {
    log.say(`- ${setting.said}: ${mark1(onOrg.get(setting))} on the scratch org, ${mark1(onGit.get(setting))} on Git.`);
  }
  const made = [...onOrg.values(), ...onGit.values()].filter((one) => one !== undefined).length;
  log.say(
    `${ofHowMany({ count: made, of: planned })} runs are made and counted, and ${ofHowMany({ count: compared, of: settings.length })} comparisons. The marks of the trial count the runs with Apex, and none of these runs is judged, so mark 2 is left open. No file of a run is kept.`,
  );
}
