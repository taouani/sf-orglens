/**
 * A step of the live-org workflow: deploys the reference app of the trial of process discovery to a scratch org of its
 * own, takes a snapshot of that org with the engine, says whether it is complete, deletes the org, and then runs the
 * finders and the scorer of the trial on that snapshot and on the app as Git holds it (decision records 0245, 0246 and
 * 0249).
 * This file deploys the app, and `process-runs.ts` makes the runs.
 *
 * The app is an invented project that waited on a branch of its own during the trial. The branch is kept, and a step
 * before this one fetches the app from it as data (`scripts/fetch-process-app.mjs`), with the key and the manifest of its
 * runs. This tool, as `main` holds it, takes the folder. A key or a manifest that does not fit is said before anything is sent. It reads of
 * the project file the package folders and the API version, and refuses a project file that would have files changed
 * on the way, a folder that holds a link, and a `.forceignore` in the folder or above it. It holds the files on the disk
 * against those the Salesforce library takes, and sends nothing where a file of a package folder would be left out, or
 * where two files define one component, of which the library sends one (`leftOut`). The files outside the package
 * folders are named and not sent. The scratch org is created from the Dev Hub with the definition of this repository,
 * `trial/process/scratch-def.json`, not with one of the app. The app goes there as its files are, in one deploy without
 * tests, and no record is loaded.
 *
 * The scratch org is created, logged in to and deleted as `scratch-org.ts` says, also after a failure, with the same
 * waits as in the step of the public codebases, with which this one shares `scratch-project.ts`. The snapshot does not
 * ask the Dependency API, whose rows the trial does not read.
 *
 * What is printed: what is sent, how the creation, the deploy and the snapshot went, and which components of the app the
 * snapshot lacks. An app that does not deploy is mended by someone who sees this log and nothing else, so of every
 * problem the type and the name of the component are printed, the file, the line and the column, and the text of
 * Salesforce, in which every word is masked that is neither an everyday word nor one of the metadata of Salesforce nor
 * one of the files of the app (`problemText` here, `maskedText` in `public-log.ts`, which says what is masked by its form
 * whatever its words are). The app is invented and public, and the org holds nothing else. A message that is not of the
 * deploy is never printed: of one of the Salesforce library about a file it cannot convert, only which file it names.
 *
 * The step fails when the folder does not hold the app, its key and its manifest, when a file of the app cannot be
 * converted or would be left out, when the scratch org is not created, when the deploy or the snapshot does not end well
 * or in time, when the Dev Hub does not delete the org, when a finder throws or takes too long, and when the snapshot of
 * the app from Git is not taken. After four deploys that Salesforce refused the app is read from Git only (decision
 * record 0245). Only a deploy that ended with at least one problem of a component counts as one, and the last line about
 * the deploy says whether it does: a run whose org was not created does not, nor does a deploy that was cancelled or that
 * Salesforce ended with an error of its own. A snapshot that is not complete, and a component of the app that it lacks,
 * are warnings.
 *
 *   node --no-warnings packages/engine/test/live/deploy-process-app.ts <fetched folder>
 */
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { workspacePaths } from '../../src/api/layout.ts';
import type { CoverageReport } from '../../src/api/snapshot.ts';
import { shippedStandardModel } from '../../src/api/standard-model.ts';
import { loadSourceLibrary } from '../../src/sources/library.ts';
import { declaredNames } from '../helpers/library-types.ts';
import { deploy, failureLinesOf, placesOf, PLATFORM_WORDS, type Known } from './deploy-fixture.ts';
import { DEPLOY_WORDS } from './deploy-words.ts';
import { asStep } from './own-output.ts';
import { processInputs, runFinders, type RunOptions } from './process-runs.ts';
import { maskedText, type PublicLog } from './public-log.ts';
import { isObject, onScratchOrg, plural, type Json, type OnScratchOrg, type ScratchOrgOptions } from './scratch-org.ts';
import {
  definitionLine,
  missingLines,
  plainPath,
  projectWords,
  projectZip,
  scratchSnapshot,
  withinSnapshotTime,
  type ProjectComponent,
  type ProjectFolders,
  type ProjectZip,
} from './scratch-project.ts';
import { failureLines } from './test-org.ts';

/** The folder of the repository. */
const ROOT = join(import.meta.dirname, '../../../..');
/** The definition of the scratch org, as this repository holds it. */
export const DEFINITION_FILE = 'trial/process/scratch-def.json';

/** How many files of the app that are not sent are named at most. */
const NAMES_SHOWN = 20;

/** The app, as the lines of the step name it. */
const APP = 'the reference app';
/** Where record 0245 says after how many deploys the app is read from Git only. */
const COUNTED = 'decision record 0245, point 5';

/**
 * The keys of a project file with which the Salesforce library sends something else than the files of the project: texts
 * replaced by the content of a file or by a variable of the environment, which here holds the key of the Dev Hub, and
 * other rules of what makes a component. The library reads them of the project it is started in, which is not the app.
 */
const CHANGES_FILES: readonly string[] = [
  'replacements',
  'registryCustomizations',
  'registryPresets',
  'sourceBehaviorOptions',
];

/** How a deploy that did not end well ended, by whether it counts as a failed one: only one that was refused does. */
const ENDED = {
  cancelled: `the deploy of ${APP} was cancelled`,
  'no problem': `the deploy of ${APP} failed without a problem of a component`,
  refused: `Salesforce refused ${APP}`,
} as const;

/** The app as the step sends it. */
export interface ProcessApp extends ProjectFolders {
  /** `sourceApiVersion` of its project file, or `null` where it gives none. */
  readonly apiVersion: string | null;
}

/** Whether a folder holds something that is neither a file nor a folder, such as a link, which can lead out of it. */
function holdsLink(dir: string): boolean {
  return readdirSync(dir).some((name) => {
    const at = lstatSync(join(dir, name));
    return at.isDirectory() ? holdsLink(join(dir, name)) : !at.isFile();
  });
}

/** The files below a folder, as sorted paths in it with forward slashes. */
function filesBelow(dir: string, prefix = ''): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) =>
      lstatSync(join(dir, name)).isDirectory()
        ? filesBelow(join(dir, name), `${prefix}${name}/`)
        : [`${prefix}${name}`],
    );
}

/** The file with which the Salesforce library leaves files of a project out. */
const IGNORE_FILE = '.forceignore';

/** Whether a folder above this one holds the file: the library looks for it from a package folder up to the root. */
function ignoreFileAbove(folder: string): boolean {
  for (let at = dirname(resolve(folder)); ; at = dirname(at)) {
    if (existsSync(join(at, IGNORE_FILE))) return true;
    if (dirname(at) === at) return false;
  }
}

/** The app in a folder, or a sentence that says why the folder does not hold one that can be sent. */
export function processAppOf(folder: string): ProcessApp | string {
  const projectFile = join(folder, 'sfdx-project.json');
  if (!existsSync(projectFile)) return 'The folder the tool was given holds no sfdx-project.json.';
  if (holdsLink(folder)) return 'The folder of the app holds a link. Only files and folders are sent.';
  if (filesBelow(folder).some((file) => file.split('/').at(-1) === IGNORE_FILE)) {
    return `The folder of the app holds a ${IGNORE_FILE}, with which the Salesforce library leaves files out.`;
  }
  if (ignoreFileAbove(folder)) {
    return `A folder above the folder of the app holds a ${IGNORE_FILE}, with which the Salesforce library leaves files out.`;
  }
  let project: unknown;
  try {
    project = JSON.parse(readFileSync(projectFile, 'utf8'));
  } catch {
    return 'The project file of the app is no JSON.';
  }
  if (!isObject(project)) return 'The project file of the app holds no object.';
  const changes = CHANGES_FILES.filter((key) => project[key] !== undefined);
  if (changes.length > 0) {
    return `The project file of the app has ${changes.join(' and ')}, with which the files are not sent as they are.`;
  }
  const directories = Array.isArray(project['packageDirectories']) ? project['packageDirectories'] : [];
  const paths = directories.map((one) => (isObject(one) && typeof one['path'] === 'string' ? one['path'] : ''));
  if (paths.length === 0) return 'The project file of the app names no package folder.';
  const inside = paths.every((path) => {
    const at = resolve(folder, plainPath(path));
    return path !== '' && at.startsWith(resolve(folder) + sep) && existsSync(at) && statSync(at).isDirectory();
  });
  if (!inside) return 'A package folder of the project file of the app is not a folder in it.';
  const version = project['sourceApiVersion'];
  return {
    folder,
    paths: paths.map(plainPath),
    apiVersion: typeof version === 'string' && /^\d{1,3}\.\d$/.test(version) ? version : null,
  };
}

/** What a field of the standard objects is called that holds a user permission: `PermissionsViewSetup`. */
const USER_PERMISSION = /^Permissions(?=[A-Z])/;

/**
 * The words of a problem that are of Salesforce and not of a project, in lower case: the words of the problems of a
 * deploy that are of this step (`DEPLOY_WORDS`), those of Apex and of formulas a problem may name (`PLATFORM_WORDS`),
 * the names of the metadata types, of their elements and of the enums, as the Salesforce library declares them
 * (`declaredNames`), and those of the standard objects, of their fields and of their relationships, as the model holds
 * them that OrgLens ships (decision record 0187). A user permission is in the model as a field of a profile or a
 * permission set, and a problem names it without the beginning of that field, as their files do.
 */
export async function metadataWords(): Promise<Set<string>> {
  const words = new Set([...DEPLOY_WORDS, ...PLATFORM_WORDS]);
  const add = (name: string | null): void => {
    if (name !== null) words.add(name.toLowerCase());
  };
  for (const name of declaredNames()) add(name);
  const { registry } = await loadSourceLibrary();
  for (const type of Object.values(registry.types)) {
    add(type.name);
    for (const child of Object.values(type.children?.types ?? {})) add(child.name);
  }
  for (const object of shippedStandardModel().objects) {
    add(object.name);
    for (const field of object.fields) {
      add(field.name);
      add(field.relationshipName);
      if (USER_PERMISSION.test(field.name)) add(field.name.replace(USER_PERMISSION, ''));
    }
    for (const child of object.childRelationships) add(child.relationshipName);
  }
  return words;
}

/** The name of a file of the app, as its folder holds it. */
const shownName = (log: PublicLog, name: string): string => (log.clean(name) ? name : '(a name that is not shown)');

/** The first of the names, on a line each or in one, and how many more there are. */
function firstOf(names: readonly string[], more: string): string[] {
  const left = names.length - NAMES_SHOWN;
  return [...names.slice(0, NAMES_SHOWN), ...(left > 0 ? [`and ${String(left)} more ${more}`] : [])];
}

/**
 * What of the package folders the zip file does not hold, a line each: a file the Salesforce library does not take, such
 * as a class without its `-meta.xml`, and a component that several files define, of which the library sends one. The file
 * of the custom labels is the one component that it puts together from several files.
 */
function leftOut(log: PublicLog, app: ProcessApp, sources: ProjectZip['sources']): string[] {
  // Both sides as paths below the folder of the app, so that they are compared as the system compares paths.
  const inApp = (file: string): string => relative(app.folder, file).split(sep).join('/');
  const taken = new Set([...sources.keys()].map(inApp));
  const files = app.paths.flatMap((path) =>
    filesBelow(join(app.folder, path)).map((file) => inApp(join(app.folder, path, file))),
  );
  const by = new Map<string, string[]>();
  for (const [file, components] of sources) {
    for (const component of new Set(components)) by.set(component, [...(by.get(component) ?? []), inApp(file)]);
  }
  by.delete('CustomLabels:CustomLabels');
  return [
    ...files.filter((file) => !taken.has(file)).map((file) => `not taken: ${shownName(log, file)}`),
    ...[...by]
      .filter(([, defining]) => defining.length > 1)
      .map(([component, defining]) => {
        const [type = '', name = ''] = component.split(/:(.*)/s);
        const named = [...defining].sort().map((file) => shownName(log, file));
        return `defined by several files, of which one is sent: ${type} ${shownName(log, name)}, by ${named.join(' and ')}`;
      }),
  ];
}

/**
 * The file of the app that a message of the Salesforce library names, with the line where it says one, or the folder of
 * a file that is not there. Nothing else of the message.
 */
function namedInMessage(log: PublicLog, app: ProcessApp, error: unknown): string {
  const said = error instanceof Error ? error.message : '';
  const places = filesBelow(app.folder).flatMap((file) =>
    file.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/')),
  );
  const [named] = places.filter((place) => said.includes(join(app.folder, place))).sort((a, b) => b.length - a.length);
  if (named === undefined) return 'Its message names no file of the app.';
  const line = /\bline: (\d{1,6})\b/.exec(said)?.[1];
  return `Its message names ${shownName(log, named)}${line === undefined ? '' : `, line ${line}`}.`;
}

/** What Salesforce writes before the problem of another class, where a class cannot be compiled for it. */
const DEPENDENT = /^(Dependent class is invalid and needs recompilation: ?(?:Class )?)(\S+)( ?: ?)(.+)$/;

/**
 * What Salesforce says of a component, or of the deploy, as it may be printed. Where the text has a form the step of the
 * fixture project lists (`placesOf`), the words of the form are shown, and what stands at its names is masked as any
 * other text is: word for word, but for the words of `words`, which are in lower case, and the everyday ones. How many
 * words are masked is said, and where none is left, that too.
 */
export function problemText(log: PublicLog, said: unknown, words: ReadonlySet<string>): string {
  let masked = 0;
  let shown = 0;
  const part = (text: string): string => {
    const one = maskedText(log, text, words);
    masked += one.masked;
    shown += one.shown;
    // `maskedText` leaves out the white space around a text, which here parts it from the next.
    return `${/^\s/.test(text) ? ' ' : ''}${one.text}${/\S\s+$/.test(text) ? ' ' : ''}`;
  };
  const whole = (text: string): string => {
    const dependent = DEPENDENT.exec(text);
    if (dependent !== null) {
      const [, before = '', name = '', between = '', problem = ''] = dependent;
      shown += 1;
      return `${before}${part(name)}${between}${whole(problem)}`;
    }
    const places = placesOf(text);
    if (places === undefined) return part(text);
    shown += 1;
    let line = '';
    let at = 0;
    for (const [from, to] of places) {
      line += `${text.slice(at, from)}${part(text.slice(from, to))}`;
      at = to;
    }
    return line + text.slice(at);
  };
  const text = (typeof said === 'string' ? said : '').replace(/\s+/g, ' ').trim();
  if (text === '') return '(Salesforce gave none)';
  const line = whole(text);
  if (shown === 0) return `(not shown: ${plural(masked, 'word', 'words')}, of which none may be)`;
  if (!log.clean(line)) return '(not shown: it holds a word of the settings of a login)';
  return masked === 0 ? line : `${line} (${plural(masked, 'word', 'words')} masked)`;
}

/** What the errors of the reading of the org are about, by their code, with the metadata types they name. */
function readErrorLines(log: PublicLog, report: CoverageReport): string[] {
  const byCode = new Map<string, { count: number; types: Set<string> }>();
  for (const issue of report.issues) {
    if (issue.stage !== 'read' || issue.severity !== 'error') continue;
    const code = log.code(issue.code) ?? '(a code that is not shown)';
    const group = byCode.get(code) ?? { count: 0, types: new Set<string>() };
    byCode.set(code, group);
    group.count += 1;
    const { type, types } = issue.details;
    for (const one of [type, ...(Array.isArray(types) ? (types as unknown[]) : [])]) {
      const name = log.name(one);
      if (name !== null) group.types.add(name);
    }
  }
  return [...byCode].map(
    ([code, { count, types }]) =>
      `- ${code}: ${plural(count, 'error', 'errors')} of the reading${types.size === 0 ? '' : `, about ${[...types].sort().join(', ')}`}.`,
  );
}

/**
 * Takes the snapshot of the scratch org into the folder `work` of `org`, and says whether it is complete and holds the
 * app. Gives false where the snapshot did not end, which is said as a failure of the step.
 */
async function snapshotLines(
  log: PublicLog,
  org: Pick<OnScratchOrg, 'work' | 'env' | 'username' | 'after'>,
  components: readonly ProjectComponent[],
): Promise<boolean> {
  const report = await scratchSnapshot(log, org, { crossCheck: false });
  if (report === undefined) return false;
  const { snapshot } = report;
  const complete = snapshot.status === 'complete';
  log.say(
    `${org.after()}: the snapshot of the scratch org is ${complete ? 'complete' : 'not complete'}. It holds ${plural(snapshot.files, 'file', 'files')}.`,
  );
  if (!complete) for (const line of readErrorLines(log, report)) log.say(line);
  const whole = missingLines(log, workspacePaths(org.work).databaseFile, snapshot.id, components, APP);
  for (const line of whole.lines) log.say(line);
  if (whole.missing > 0) {
    log.say(
      `::warning::${plural(whole.missing, 'component', 'components')} of ${APP} ${whole.missing === 1 ? 'is' : 'are'} not in the snapshot of the scratch org. The lines above name them.`,
    );
  }
  if (!complete) {
    log.say('::warning::The snapshot of the scratch org is not complete. The lines above say what was not read.');
  }
  return true;
}

/** What a test changes of the deploy, and where the snapshot goes. */
interface DeployOptions extends ScratchOrgOptions {
  readonly pollMs?: number;
  readonly deployMs?: number;
  /** How long the snapshot is waited for. Default: 30 minutes. */
  readonly snapshotMs?: number;
  /** The text of the definition. Default: the file of this repository. */
  readonly definition?: string;
  /** The folder of the workspace the snapshot is written to. Default: one that goes with the scratch org. */
  readonly workspace?: string;
}

/**
 * Deploys the app in the folder to a scratch org of its own, takes a snapshot of it and deletes it. `definition` and
 * the options of the scratch org stand in for the file of this repository and for the Dev Hub in a test. Gives true
 * where the snapshot ended, complete or not.
 */
export async function deployProcessApp(log: PublicLog, folder: string, options: DeployOptions = {}): Promise<boolean> {
  // Everything that can be worked out without an org comes first, so that an app that does not fit fails before
  // anything is sent.
  const app = processAppOf(resolve(folder));
  if (typeof app === 'string') {
    log.fail([`${app} Nothing was sent.`]);
    return false;
  }
  let definition: Json;
  try {
    const parsed: unknown = JSON.parse(options.definition ?? readFileSync(join(ROOT, DEFINITION_FILE), 'utf8'));
    if (!isObject(parsed)) throw new Error('The definition holds no object.');
    definition = parsed;
  } catch {
    log.fail([`The definition ${DEFINITION_FILE} could not be read. Nothing was sent.`]);
    return false;
  }
  let sent: ProjectZip;
  try {
    sent = await projectZip(app, app.apiVersion);
  } catch (error) {
    log.fail([
      ...failureLines(log, 'The reference app was not sent, because its files could not be converted', error),
      namedInMessage(log, app, error),
    ]);
    return false;
  }
  const lost = leftOut(log, app, sent.sources);
  if (lost.length > 0) {
    log.fail([
      'The reference app was not sent, because the Salesforce library would leave files of its package folders out.',
      ...firstOf(lost, 'of them').map((line) => `- ${line}`),
    ]);
    return false;
  }
  if (sent.components.length === 0) {
    log.fail(['The package folders of the app hold no component. Nothing was sent.']);
    return false;
  }
  const words = projectWords(app);
  for (const word of await metadataWords()) words.add(word);
  const shown = (said: unknown): string => problemText(log, said, words);
  const known: Known = {
    fixture: new Set(sent.components.map((one) => `${one.type}:${one.fullName}`)),
    entries: sent.entries,
    words,
    counted: `Components of ${APP}: ${String(sent.components.length)}. `,
    place: { project: APP, org: 'the scratch org', seen: '' },
    shown,
  };
  log.say(
    `The reference app: ${plural(sent.components.length, 'component', 'components')} in ${plural(sent.files, 'file', 'files')} of a zip file, ` +
      `API version ${app.apiVersion ?? 'of the library'}.`,
  );
  const outside = filesBelow(app.folder).filter((file) => !app.paths.some((path) => file.startsWith(`${path}/`)));
  log.say(
    `Not sent, as they are outside the package folders of the app: ${plural(outside.length, 'file', 'files')} (${firstOf(
      outside.map((file) => shownName(log, file)),
      'files',
    ).join(', ')}).`,
  );
  log.say(definitionLine(log, { definitionFile: DEFINITION_FILE, definition }));

  /**
   * How far the app came: not to an org, to one of which the step saw no end of the deploy, to a deploy that was
   * cancelled or that ended badly without a problem of a component, refused, or deployed.
   */
  const came: { to: 'no org' | 'no end' | 'cancelled' | 'no problem' | 'refused' | 'deployed' } = { to: 'no org' };
  let snapshotEnded = false;
  await onScratchOrg(log, 'The reference app was not deployed', definition, app.apiVersion, options, async (org) => {
    came.to = 'no end';
    const outcome = await deploy(log, org.scratch.connection.metadata, sent.zip, APP, known, options);
    if (outcome === undefined) return;
    if (!outcome.succeeded) {
      const cancelled = outcome.state === 'Canceled' || outcome.state === 'Canceling';
      const problems = outcome.failures.filter((one) => one.problemType !== 'Warning');
      came.to = cancelled ? 'cancelled' : problems.length === 0 ? 'no problem' : 'refused';
      const whole = typeof outcome.message === 'string' && outcome.message.trim() !== '';
      log.fail([
        `The scratch org was created, and ${ENDED[came.to]}.`,
        ...outcome.lines,
        ...(whole ? [`What Salesforce says of the deploy as a whole: ${shown(outcome.message)}`] : []),
        `${plural(outcome.failures.length, 'problem', 'problems')} of components. A file is named as the zip file holds it, where an object is one file with its fields. In a text, … stands for a word that is masked: it is no everyday word, none of the metadata of Salesforce and none of the files of the app.`,
        ...failureLinesOf(log, outcome.failures, known),
      ]);
      return;
    }
    came.to = 'deployed';
    for (const line of outcome.lines) log.say(line);
    log.say(`${org.after()}: ${APP} is in the scratch org. No Apex test was run, and no record was loaded.`);
    const taken = { snapshot: false };
    await withinSnapshotTime(log, org.abandon, options.snapshotMs, async (listened) => {
      taken.snapshot = await snapshotLines(listened, { ...org, work: options.workspace ?? org.work }, sent.components);
    });
    // Read here, since a snapshot that is not waited for can still end while the org is deleted.
    snapshotEnded = taken.snapshot;
  });
  const counts: Record<typeof came.to, string> = {
    'no org': `Nothing of the app was sent to an org, so this run does not count as a failed deploy of it (${COUNTED}).`,
    'no end': `The step saw no end of the deploy, so this run does not count as a failed deploy of the app (${COUNTED}).`,
    cancelled: `The deploy was cancelled, so this run does not count as a failed deploy of the app (${COUNTED}).`,
    'no problem': `Salesforce named no problem of a component, so this run does not count as a failed deploy of the app (${COUNTED}).`,
    refused: `This run counts as one failed deploy of the app (${COUNTED}).`,
    deployed: 'Salesforce took every file of the package folders of the app as it is.',
  };
  log.say(counts[came.to]);
  return snapshotEnded;
}

/**
 * The whole step, on the folder that the step before it fetched: checks the key and the manifest of the runs, deploys
 * the app, and runs the finders once the scratch org is deleted, or could not be. The workspace is in a folder of the
 * step's own, which goes when the step ends. A run without a snapshot of the scratch org runs no finder.
 */
export async function processAppStep(
  log: PublicLog,
  fetched: string,
  options: DeployOptions & RunOptions = {},
): Promise<void> {
  const inputs = processInputs(fetched);
  if (typeof inputs === 'string') {
    log.fail([`${inputs} Nothing was sent.`]);
    return;
  }
  const own = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-process-runs-'));
  const workspace = join(own, 'workspace');
  mkdirSync(workspace);
  const remove = (): void => {
    try {
      rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    } catch {
      // What is left is in the temporary folder of the system.
    }
  };
  process.once('exit', remove);
  try {
    if (await deployProcessApp(log, inputs.app, { ...options, workspace })) {
      await runFinders(log, inputs, { own, workspace }, (report) => readErrorLines(log, report), options);
    }
  } finally {
    process.off('exit', remove);
    remove();
  }
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    const [folder] = given;
    if (given.length !== 1 || folder === undefined || folder === '') {
      log.fail(['The tool takes the folder that was fetched. Nothing was sent.']);
      return;
    }
    await processAppStep(log, folder);
  });
}
