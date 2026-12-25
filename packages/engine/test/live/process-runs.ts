/**
 * The second part of the step "process app" of the live-org workflow (`deploy-process-app.ts`, decision records 0245 and
 * 0247): the finders and the scorer of the trial of process discovery, as this commit holds them, on the reference app
 * as its scratch org handed it out and as its repository holds it, and how the two reports differ.
 *
 * What is read of the folder that a step before this one fetched is data: the app, the manifest `MANIFEST`, the key it
 * names, which can only be `KEY`, and the rows of its configuration objects, which lie below `ROWS`. Any other key and
 * any other place of the rows are refused, and so are the app, the manifest and the key where a link leads to them. The
 * workspace and the source the manifest names stand for nothing: the step gives each run its own (`processInputs`). All
 * of it is checked before a scratch org is created.
 *
 * The runs start when the scratch org is deleted. Each is the command of the trial in a process of its own, which gets
 * no variable of a login, and is stopped after a time, so a finder that hangs or throws costs its own run and no other
 * (`runFinders`). The step has failed then, with a sentence that says which run it was.
 *
 * What is printed: numbers, words of the fixed lists of the trial, the ids of the processes of the key where they have
 * the form of one (`P1`), and the names of components that the repository of the app defines. A component of the org that
 * it does not define is counted and not named. Nothing is judged, and no file of a run is kept.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CoverageReport } from '../../src/api/snapshot.ts';
import { openWorkspace } from '../../src/api/workspace.ts';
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
import { plural, SCRATCH_NAME } from './scratch-org.ts';
import { failureLines } from './test-org.ts';

/** The folder of the repository. */
const ROOT = join(import.meta.dirname, '../../../..');
/** What is read of the fetched folder, by its path in it. The rows are where the manifest says, below their folder. */
const APP_FOLDER = 'reference-sfdx';
const MANIFEST = 'manifests/reference-app.yaml';
const KEY = 'keys/reference-app.yaml';
const ROWS = 'manifests/rows';

/** The finders of the trial, by the name its command knows each by. Each makes four runs. */
const FINDERS: readonly string[] = ['flows'];

/** The commands of the trial. */
const RUN_COMMAND = join(ROOT, 'trial/process/src/run.ts');
const NUMBERS_COMMAND = join(ROOT, 'trial/process/src/numbers.ts');
/** How long one run may take, and how long its numbers. The app is small: a run of a project of its size takes seconds. */
const RUN_MS = 3 * 60_000;
const NUMBERS_MS = 60_000;

/** The source of the app as its repository holds it, in the workspace of the step. */
const GIT_NAME = 'repository';
/** The two sources a finder runs on, and what the lines call each. */
const SOURCES = [
  { name: SCRATCH_NAME, called: 'the scratch org' },
  { name: GIT_NAME, called: 'Git' },
] as const;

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

/** The variables a command of the trial gets: where programs and temporary files are, and nothing of a login. */
const PASSED_ON = /^(?:PATH|SystemRoot|windir|TEMP|TMP|TMPDIR)$/i;

/** The name of an error as Node.js writes one that nobody caught, and a place in a file in its stack. */
const ERROR_NAME = /^(?:Uncaught )?([A-Z][A-Za-z]{0,38}Error|Error)\b/m;
const STACK_PLACE = /^\s+at .*?(file:\/\/[^\s()]+?):(\d{1,6}):\d{1,6}\)?$/gm;
/** What the trial says of a report of a finder that it could not read again, which it then does not write. */
const REPORT_REFUSED = /^The report of the finder has (\d{1,6}) problems?\.$/m;

/**
 * Why a command failed, in words of the step. Of an error that nobody caught its name, and the first place in its stack
 * that is a file of the trial or of the engine, by its path in this repository. Of the message, nothing.
 */
function reasonOf(code: number | null, signal: string | null, said: string): string {
  if (code === null) return `was stopped by the signal ${/^SIG[A-Z0-9]{1,10}$/.exec(signal ?? '')?.[0] ?? 'unknown'}`;
  const places = [...said.matchAll(STACK_PLACE)].flatMap(([, url = '', line = '']) => {
    let path: string;
    try {
      path = relative(realpathSync(ROOT), realpathSync(fileURLToPath(url)))
        .split(sep)
        .join('/');
    } catch {
      return [];
    }
    return /^(?:trial\/process|packages\/engine)\/src\/[\w/-]+\.ts$/.test(path) ? [`${path}, line ${line}`] : [];
  });
  // A mistake in what a command was given, or in the report it made, is a sentence without a stack.
  if (!/^\s+at /m.test(said)) {
    const problems = REPORT_REFUSED.exec(said)?.[1];
    return problems === undefined
      ? `ended with the exit code ${String(code)} and a message that is not shown here`
      : `made a report that the trial does not read, with ${plural(Number(problems), 'problem', 'problems')}`;
  }
  const name = ERROR_NAME.exec(said)?.[1] ?? 'unknown';
  return `threw an error (${name}${places[0] === undefined ? '' : `, at ${places[0]}`}). Its message is not shown here`;
}

/** Runs a command of the trial in a process of its own. Gives `null` where it ended well, and else why it did not. */
function commandOf(cwd: string, script: string, args: readonly string[], ms: number): Promise<string | null> {
  return new Promise((done) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => PASSED_ON.test(name)));
    const child = spawn(process.execPath, ['--no-warnings', script, ...args], {
      cwd,
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let said = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text: string) => {
      // The end of a long text: the stack of an error is the last thing Node.js writes.
      said = `${said}${text}`.slice(-100_000);
    });
    let late = false;
    // A finder in an endless loop hears no signal it could handle.
    const timer = setTimeout(() => {
      late = true;
      child.kill('SIGKILL');
    }, ms);
    const end = (why: string | null): void => {
      clearTimeout(timer);
      done(why);
    };
    child.on('error', () => {
      end('could not be started');
    });
    child.on('close', (code, signal) => {
      if (late) end(`did not end within ${plural(Math.round(ms / 1000), 'second', 'seconds')} and was stopped`);
      else end(code === 0 ? null : reasonOf(code, signal, said));
    });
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
    lines.push(
      `- Mark 1: ${ofHowMany(key.mark1)}${percent(key.mark1)}, ${ofHowMany(key.processesFound)} processes and ${ofHowMany(key.variantsFound)} variants of the key.`,
      `- Found of the key: ${ids(true)}. Not found: ${ids(false)}.${others === 0 ? '' : ` Of a family the run does not measure: ${String(others)}.`}`,
      `- Outcomes of the key with a field and a value: ${ofHowMany({ count: key.outcomes.heldByFoundProcesses.count, of: key.outcomes.inFields })} found. In words, which nothing here can find: ${String(key.outcomes.inWords)}.`,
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

/** Where a process starts: the components of the app by type and name, and how many others there are. */
function startsAt(log: PublicLog, app: NamesOfTheApp, { starts }: ListedProcess): string {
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

/** The lines about how the report of the scratch org differs from the one of Git. */
function comparisonLines(log: PublicLog, setting: string, app: NamesOfTheApp, org: Run, git: Run, counts: Numbers) {
  const all = counts.orgAgainstGit;
  if (all === null) return [];
  const parts = differingParts(all.differingIn);
  const lines = [
    `The scratch org against Git, ${setting}: ${ofHowMany({ count: all.inBoth, of: org.report.processes.length })} processes of the scratch org are listed for Git too, and ${ofHowMany({ count: all.inBoth, of: git.report.processes.length })} of Git for the scratch org. ` +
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
  const ofGit = new Map(git.report.processes.map((listed) => [listed.key, listed]));
  const ofOrg = new Set(org.report.processes.map(({ key }) => key));
  const differing = [
    ...org.report.processes.flatMap((listed) => {
      const other = ofGit.get(listed.key);
      if (other === undefined) return [`Only for the scratch org: starts at ${startsAt(log, app, listed)}.`];
      const { differingIn } = differenceOf(alone(org.report, listed), alone(git.report, other));
      const words = differingParts(differingIn).map(([part]) => part);
      return words.length === 0 ? [] : [`Differs in ${inWords(words)}: starts at ${startsAt(log, app, listed)}.`];
    }),
    ...git.report.processes
      .filter(({ key }) => !ofOrg.has(key))
      .map((listed) => `Only for Git: starts at ${startsAt(log, app, listed)}.`),
  ];
  return [...lines, ...firstOf(differing).map((line) => `- ${line}`)];
}

/**
 * Takes the snapshot of the app as its repository holds it, as a second source of the workspace, and gives the names of
 * the components it defines, or nothing where it did not end.
 */
async function snapshotOfGit(
  log: PublicLog,
  app: string,
  workspace: string,
  errorLines: (report: CoverageReport) => string[],
): Promise<NamesOfTheApp | undefined> {
  // A copy, so that the source lies in the workspace. The app holds no link and no `.forceignore`.
  cpSync(app, join(workspace, APP_FOLDER), { recursive: true });
  appendFileSync(
    join(workspace, 'orglens.toml'),
    `\n[sources.${GIT_NAME}]\nkind = "git"\nrepo = ${JSON.stringify(APP_FOLDER)}\n`,
  );
  try {
    const report = await (await openWorkspace({ root: workspace, env: {} })).snapshot(GIT_NAME);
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
    log.fail(failureLines(log, 'The snapshot of the reference app as Git holds it did not end', error));
    return undefined;
  }
}

/** The folders of the step: its own, which goes when it ends, and in it the workspace with the snapshot of the org. */
export interface RunFolders {
  readonly own: string;
  readonly workspace: string;
}

/** What a test changes. */
export interface RunOptions {
  /** How long one run may take. Default: 3 minutes. */
  readonly runMs?: number | undefined;
  /** The file that stands in for the first command of the trial. */
  readonly runCommand?: string | undefined;
}

/**
 * Runs every finder on both sources, with Apex and without it, scores each run, and holds the report of the scratch org
 * against the one of Git. No org is asked. `errorLines` says what the errors of a reading are about.
 */
export async function runFinders(
  log: PublicLog,
  { app, manifest }: ProcessInputs,
  { own, workspace }: RunFolders,
  errorLines: (report: CoverageReport) => string[],
  options: RunOptions = {},
): Promise<void> {
  const names = await snapshotOfGit(log, app, workspace, errorLines);
  const manifests = new Map(
    SOURCES.map(({ name }) => {
      const path = join(own, `${name}.yaml`);
      // YAML reads JSON.
      writeFileSync(path, JSON.stringify({ version: '1', ...manifest, workspace, source: name }));
      return [name, path];
    }),
  );
  let made = 0;
  for (const finder of FINDERS) {
    for (const apex of [true, false]) {
      const setting = `the finder "${finder}" ${apex ? 'with' : 'without'} Apex`;
      const folderOf = (source: string): string => join(own, `${source}-${finder}-${apex ? 'apex' : 'no-apex'}`);
      const ended = new Set<string>();
      for (const { name, called } of SOURCES) {
        if (name === GIT_NAME && names === undefined) continue;
        const args = [manifests.get(name) ?? '', '--finder', finder, '--out', folderOf(name)];
        const why = await commandOf(
          own,
          options.runCommand ?? RUN_COMMAND,
          apex ? args : [...args, '--no-apex'],
          options.runMs ?? RUN_MS,
        );
        if (why === null) ended.add(name);
        else log.fail([`The run of ${setting} on ${called} ${why}.`]);
      }
      const both = ended.size === SOURCES.length;
      const runs = new Map<string, { run: Run; numbers: Numbers }>();
      for (const { name, called } of SOURCES) {
        if (!ended.has(name)) continue;
        const folder = folderOf(name);
        const against = both && name === SCRATCH_NAME ? ['--against', folderOf(GIT_NAME)] : [];
        const why = await commandOf(own, NUMBERS_COMMAND, [folder, ...against], NUMBERS_MS);
        if (why !== null) {
          log.fail([`The numbers of the run of ${setting} on ${called} were not made: the command ${why}.`]);
          continue;
        }
        const run = readRun(folder);
        const numbers = JSON.parse(readFileSync(join(folder, 'numbers.json'), 'utf8')) as Numbers;
        runs.set(name, { run, numbers });
        made += 1;
        const which = `The run of ${setting} on ${called}`;
        for (const line of runLines(which, run, numbers)) log.say(line);
      }
      const [org, git] = SOURCES.map(({ name }) => runs.get(name));
      if (org === undefined || git === undefined || names === undefined) {
        log.say(`The scratch org and Git are not compared for ${setting}, as a run is missing.`);
      } else {
        for (const line of comparisonLines(log, setting, names, org.run, git.run, org.numbers)) log.say(line);
      }
    }
  }
  const planned = FINDERS.length * SOURCES.length * 2;
  log.say(
    `${ofHowMany({ count: made, of: planned })} runs are made and counted. Nothing is judged here, so mark 2 is left open. No file of a run is kept.`,
  );
}
