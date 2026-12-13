/**
 * A step of the live-org workflow: deploys one of two public codebases, apex-recipes or nebula-logger, to a scratch
 * org of its own, takes a snapshot of that org with the engine, says how the rows of the Dependency API of
 * Salesforce compare with the analysis, and deletes the org (decision records 0147 and 0182).
 *
 * The codebase is deployed as `scripts/fetch-corpora.mjs` put it into `.corpora`: at the commit `fixtures/corpora.toml`
 * pins, from the folders it names, without a change and without running tests. The tool checks the commit before it
 * sends anything. The scratch org is created from the Dev Hub with the definition the codebase holds for one: the file
 * `definitionFile` of its package folder in `sfdx-project.json`, else `config/project-scratch-def.json`. It is asked
 * for one day, without a namespace, and is deleted at the end, also after a failure: the tool waits 20 minutes at most
 * for the org, 20 for the deploy and 30 for the snapshot, and logs in to the Dev Hub again for the delete, as the
 * session of the first login can have expired. If the tool is stopped from outside, the org ends with its day.
 *
 * The Dev Hub is logged in to with its key, as the test org is. The scratch org is created by the Salesforce library
 * as the Salesforce CLI creates one (`scratchOrgCreate` of `@salesforce/core`), with the app of Salesforce for the
 * signup (`PlatformCLI`), as the external client app of the Dev Hub does not reach a scratch org (decision record
 * 0181). The library keeps its login of the scratch org in a home folder of the tool's own, which is deleted at the
 * end, and the snapshot logs in with it. Record 0182 lists what the library asks the two orgs on the way.
 *
 * What is printed: what is sent, how the creation, the deploy and the snapshot went, whether every component of the
 * codebase came back, and the cross-check as the step "read" prints it of the fixture project (`crossCheckLines` of
 * `read-org.ts`). Where the reading of the Dependency API is partial, the types and the components whose rows may be
 * missing follow (`doubtLines`), and then, whole or partial, how many rows the org filters by another type of target
 * than it writes (`notAsWrittenLines`, decision record 0185). A component is named where every word of its name stands in the files of the codebase
 * (`codebaseNames`): the codebase is public, and a scratch org holds nothing else than it and what Salesforce gives
 * every org. Of any other component only how its name is built is shown, as for the test org.
 *
 * The step fails when the codebase is not at its commit, when the scratch org is not created, when the deploy or the
 * snapshot does not end well or in time, when the Dev Hub does not delete the org, when nothing was compared, and when the
 * analysis missed a reference that Salesforce reports. A component of the codebase that the snapshot lacks is a
 * warning.
 *
 *   node --no-warnings packages/engine/test/live/deploy-codebase.ts apex-recipes
 *   node --no-warnings packages/engine/test/live/deploy-codebase.ts nebula-logger
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import type { SourceComponent } from '@salesforce/source-deploy-retrieve';
import JSZip from 'jszip';
import { workspacePaths } from '../../src/api/layout.ts';
import type { SnapshotProgress } from '../../src/api/org-snapshot.ts';
import type { CoverageReport } from '../../src/api/snapshot.ts';
import { openWorkspace } from '../../src/api/workspace.ts';
import type { OrgSource } from '../../src/core/config/config.ts';
import { buildKey, parseKey } from '../../src/core/keys.ts';
import { loadCore, loadSourceLibrary } from '../../src/sources/library.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import type { DependencyCut, DependencyRow, FlowVersionIds, NotAsWritten } from '../../src/sources/dependency-api.ts';
import {
  readDependencyReading,
  readDependencyRows,
  readFlowVersionIds,
  readListedIds,
  type ListedId,
  type StoredDependencyReading,
} from '../../src/store/dependencies.ts';
import { openStore } from '../../src/store/open.ts';
import { manifest, root } from '../corpora/apex-proof.ts';
import { deploy, failureLinesOf, type Known, type Place } from './deploy-fixture.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { crossCheckLines, missedOutsideLines, type Named } from './read-org.ts';
import { failureLines, loginEnvironment } from './test-org.ts';

/** The codebases this step deploys, as `fixtures/corpora.toml` names them (decision record 0147). */
export const CODEBASES: readonly string[] = ['apex-recipes', 'nebula-logger'];

/** How long the Salesforce library may take to create the org and send it the settings of the definition. */
const CREATE_MINUTES = 20;
/** The longest a scratch org may live, in days, if nothing deletes it. One is the least the Dev Hub takes. */
const DURATION_DAYS = 1;
/** How many components that did not come back are named at most. */
const MISSING_SHOWN = 20;
/**
 * How long the snapshot of the scratch org is waited for, so that the org is deleted before the workflow stops the step:
 * the step has 90 minutes, of which the creation and the deploy take 20 each at most.
 */
const SNAPSHOT_MS = 30 * 60_000;
/** How long a snapshot that was not waited for may still take to end after the org is deleted. */
const ABANDONED_MS = 60_000;

/** The app of Salesforce the signup of a scratch org can use, and where it sends the login (decision record 0181). */
const SIGNUP_APP = {
  SF_SCRATCH_SIGNUP_CONNECTED_APP: 'PlatformCLI',
  SF_SCRATCH_SIGNUP_CALLBACK_URL: 'http://localhost:1717/OauthRedirect',
};

/** The Dev Hub, as the source whose name gives the variables of its login their names. */
const DEV_HUB: OrgSource = {
  name: 'dev-hub',
  kind: 'org',
  description: null,
  orgId: null,
  loginUrl: null,
  excludeTypes: [],
};
/** The scratch org, as a source of the workspace of the step. It is logged in to with the login the library saved. */
const SCRATCH_NAME = 'scratch-org';
const SCRATCH: OrgSource = { ...DEV_HUB, name: SCRATCH_NAME };

/** A codebase as the step reads it. */
export interface Codebase {
  readonly name: string;
  /** The folder it was fetched into. */
  readonly folder: string;
  readonly commit: string;
  /** The package folders `fixtures/corpora.toml` names, within the folder. */
  readonly paths: readonly string[];
}

/** A codebase this step deploys, as `fixtures/corpora.toml` pins it, or `undefined`. */
export function codebaseOf(name: string): Codebase | undefined {
  const corpus = manifest.find((one) => one.name === name);
  if (!CODEBASES.includes(name) || corpus === undefined) return undefined;
  return { name, folder: join(root, '.corpora', name), commit: corpus.commit, paths: corpus.paths };
}

type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** A path of a project file, as it is compared: forward slashes, without `./` before it or `/` after it. */
const plainPath = (path: string): string =>
  path
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/\/+$/, '');

/** What the step takes from the project file of a codebase: its API version and the file of its scratch org definition. */
export interface CodebaseProject {
  /** `sourceApiVersion`, or `null` where it gives none. */
  readonly apiVersion: string | null;
  /** The path of the definition within the folder of the codebase. */
  readonly definitionFile: string;
  /** The definition of a scratch org, as the file holds it. */
  readonly definition: Json;
}

/**
 * The project file of a codebase: the API version it is deployed with, and the definition of its scratch org. That is
 * the file `definitionFile` of the package folder the step deploys, as `sf org create scratch` takes it, else the
 * file the Salesforce CLI writes into a new project, `config/project-scratch-def.json`. A definition outside the
 * folder of the codebase, or one that is no object, is refused.
 */
export function codebaseProject(codebase: Codebase): CodebaseProject {
  const project: unknown = JSON.parse(readFileSync(join(codebase.folder, 'sfdx-project.json'), 'utf8'));
  if (!isObject(project)) throw new Error('The project file of the codebase holds no object.');
  const version = project['sourceApiVersion'];
  const deployed = new Set(codebase.paths.map(plainPath));
  const folders = Array.isArray(project['packageDirectories']) ? project['packageDirectories'] : [];
  const ofDeployed = folders.find(
    (folder): folder is Json =>
      isObject(folder) &&
      typeof folder['path'] === 'string' &&
      deployed.has(plainPath(folder['path'])) &&
      typeof folder['definitionFile'] === 'string',
  );
  const definitionFile = plainPath(
    ofDeployed === undefined ? 'config/project-scratch-def.json' : String(ofDeployed['definitionFile']),
  );
  const at = resolve(codebase.folder, definitionFile);
  if (!at.startsWith(resolve(codebase.folder) + sep)) {
    throw new Error('The definition of the scratch org lies outside the folder of the codebase.');
  }
  const definition: unknown = JSON.parse(readFileSync(at, 'utf8'));
  if (!isObject(definition)) throw new Error('The definition of the scratch org holds no object.');
  return {
    apiVersion: typeof version === 'string' && /^\d{1,3}\.\d$/.test(version) ? version : null,
    definitionFile,
    definition,
  };
}

/** What a definition of a scratch org asks for, in words that are its own keys and numbers. */
export function definitionLine(log: PublicLog, project: CodebaseProject): string {
  const { definition } = project;
  const edition = log.name(definition['edition']);
  const features = Array.isArray(definition['features'])
    ? definition['features'].length
    : typeof definition['features'] === 'string'
      ? definition['features'].split(/[;,]/).filter((one) => one.trim() !== '').length
      : 0;
  const settings = isObject(definition['settings']) ? Object.keys(definition['settings']).length : 0;
  return (
    `The definition of its scratch org, ${project.definitionFile}, asks for the edition ${edition ?? '(not shown)'}, ` +
    `${plural(features, 'feature', 'features')} and settings of ${plural(settings, 'kind', 'kinds')}` +
    `${definition['hasSampleData'] === true ? ', with the sample data of Salesforce' : ''}.`
  );
}

/** The commit the folder of a codebase is at, and whether a file of it differs from that commit. */
function checkout(folder: string): { readonly commit: string | null; readonly clean: boolean } {
  // Git is started without the variables of a repository it may run for, as the script that fetched the codebase does,
  // and without those of the logins.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:GIT|ORGLENS)_/i.test(name)));
  const git = (...args: string[]): { ok: boolean; out: string } => {
    const result = spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8', env });
    return { ok: result.status === 0, out: result.stdout.trim() };
  };
  const head = git('rev-parse', 'HEAD');
  const status = git('status', '--porcelain');
  return { commit: head.ok ? head.out : null, clean: status.ok && status.out === '' };
}

const WORD = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Every word of the paths and the files of the folders of a codebase that are deployed, in lower case. A file that is
 * no text, such as an image, gives the words of its path only.
 */
export function codebaseWords(codebase: Codebase): Set<string> {
  const words = new Set<string>();
  const text = new TextDecoder('utf-8', { fatal: true });
  const walk = (dir: string, prefix: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, `${prefix}${name}/`);
      else {
        let content = '';
        try {
          const read = text.decode(readFileSync(path));
          if (!read.includes('\0')) content = read;
        } catch {
          // Not a text.
        }
        for (const [word] of `${prefix}${name} ${content}`.matchAll(WORD)) words.add(word.toLowerCase());
      }
    }
  };
  for (const path of codebase.paths) walk(join(codebase.folder, path), `${plainPath(path)}/`);
  return words;
}

/** The most components of the codebase that the lines of what may be missing name. */
const DOUBTFUL_NAMED = 20;
/** The most queries not taken as whole that the lines of what may be missing describe. */
const CUTS_SHOWN = 40;

/**
 * Where the reading of the Dependency API is partial, what of it may be missing (decision record 0179 keeps it with
 * the snapshot): the types of the rows read that were not read to their end as a type, with the rows read of each, the
 * components an answer for them alone left in doubt, by their key where they are of the codebase, and the types whose
 * rows of a component the org did not list may be missing. A type read to its end can still hold such a component. The
 * snapshot names no type of which no row was read, so the lines say that such a type can lack rows too. A component is
 * found by the id the org listed it with, and a flow also by the id of each of its versions, as the reading asks for
 * those. Then each query the reading did not take as whole, with why and what its condition names (decision record
 * 0184). A whole reading gives nothing.
 */
export function doubtLines(
  log: PublicLog,
  reading: Pick<StoredDependencyReading, 'state' | 'scope' | 'cuts'>,
  rows: readonly DependencyRow[],
  listed: readonly ListedId[],
  flows: readonly FlowVersionIds[],
  named: Named,
): string[] {
  if (reading.state !== 'partial') return [];
  if (reading.scope === null) return ['The snapshot keeps no account of which rows may be missing.'];
  const byOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const whole = new Set(reading.scope.wholeTypes);
  const rowsOf = new Map<string, number>();
  for (const { from } of rows) rowsOf.set(from.type, (rowsOf.get(from.type) ?? 0) + 1);
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const inDoubt = [...rowsOf].filter(([type]) => !whole.has(type)).sort(([a], [b]) => byOrder(a, b));
  const unnamed = 'A type of which no row was read is not named here, and can lack rows too.';
  const lines = [
    inDoubt.length === 0
      ? `Every type of which a row was read was read to its end as a type. ${unnamed}`
      : `Types not read to their end, with the rows read of each: ${inDoubt.map(([type, n]) => `${shown(type)} (${plural(n, 'row', 'rows')})`).join(', ')}. ${unnamed}`,
  ];
  // The id of each version of a flow first, so that the id the org listed a component with names it where both do.
  const byId = new Map<string, { type: string; fullName: string }>();
  for (const { flow, active, latest, others } of flows) {
    for (const id of [active, latest, ...others]) {
      if (id !== null) byId.set(id.slice(0, 15), { type: 'Flow', fullName: flow });
    }
  }
  for (const one of listed) if (one.id !== null) byId.set(one.id.slice(0, 15), one);
  const ours = new Set<string>();
  const others = new Set<string>();
  let notListed = 0;
  for (const id of reading.scope.doubtful) {
    const one = byId.get(id.slice(0, 15));
    if (one === undefined) {
      notListed += 1;
      continue;
    }
    const key = buildKey({ type: one.type, fullName: one.fullName });
    (named.has(key) ? ours : others).add(key);
  }
  if (reading.scope.doubtful.length > 0) {
    const keys = [...ours].sort(byOrder);
    const of =
      keys.length === 0
        ? ''
        : `: ${keys.slice(0, DOUBTFUL_NAMED).join(', ')}${keys.length > DOUBTFUL_NAMED ? ', and more' : ''}`;
    const all = ours.size + others.size + notListed;
    lines.push(
      `Components whose rows may be missing, as an answer for them alone was cut off or failed: ${String(all)}, of which ${String(ours.size)} of ${named.project}${of}, and ${String(others.size + notListed)} not of it or not listed.`,
    );
  }
  if (reading.scope.unproven.length > 0) {
    lines.push(
      `Types whose rows of a component the org did not list may be missing: ${reading.scope.unproven.map(shown).join(', ')}.`,
    );
  }
  lines.push(...cutLines(log, reading.cuts));
  return lines;
}

/** What each reason of a query that was not taken as whole means, for the lines of the step (decision record 0184). */
const WHY_SHOWN: Readonly<Record<DependencyCut['why'], string>> = {
  'near-limit': 'near the limit, with no smaller part asked',
  'not-listed': 'near the limit, of a component the org did not list',
  'not-again': 'its rows did not come again per component',
  lacking: 'another answer gave rows it lacks',
  unproven: 'asked per component, for more than one query names',
  failed: 'failed',
  stopped: 'the reading stopped at it',
};

/** The queries a reading did not take as whole, each with why, by the types its condition names and its numbers. */
export function cutLines(log: PublicLog, cuts: readonly DependencyCut[] | null): string[] {
  if (cuts === null) return ['The snapshot keeps no account of why its queries were not taken as whole.'];
  if (cuts.length === 0) return [];
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const lines = [`Queries not taken as whole: ${String(cuts.length)}.`];
  for (const { why, query, rows, total, lacking, code } of cuts.slice(0, CUTS_SHOWN)) {
    const from =
      query.from !== null
        ? `from ${shown(query.from)}`
        : query.notFrom > 0
          ? `from every type but ${String(query.notFrom)}`
          : 'from every type';
    const to =
      query.to !== null ? ` to ${shown(query.to)}` : query.notTo > 0 ? ` to every type but ${String(query.notTo)}` : '';
    const ids =
      query.components > 0
        ? `, ${plural(query.components, 'component', 'components')} by id`
        : query.notComponents > 0
          ? `, all but ${plural(query.notComponents, 'component', 'components')} by id`
          : '';
    const numbers = [
      plural(rows, 'row', 'rows'),
      ...(total > 0 ? [`said ${String(total)}`] : []),
      ...(lacking > 0 ? [`lacks ${String(lacking)}`] : []),
      ...(code === null ? [] : [`code ${log.code(code) ?? '(a code that is not shown)'}`]),
    ];
    lines.push(`- ${WHY_SHOWN[why]}  ${from}${to}${ids}: ${numbers.join(', ')}.`);
  }
  if (cuts.length > CUTS_SHOWN) lines.push(`And ${String(cuts.length - CUTS_SHOWN)} more.`);
  return lines;
}

/**
 * How many rows the org filters by another type of target than it writes, per type (decision record 0185): a query that
 * left their type out gave them, so a query that names it is not held against them. Nothing where the reading met none.
 */
export function notAsWrittenLines(log: PublicLog, counts: readonly NotAsWritten[] | null): string[] {
  if (counts === null) {
    return ['The snapshot keeps no count of the rows the org filters by another type of target than it writes.'];
  }
  if (counts.length === 0) return [];
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const all = counts.reduce((sum, { rows }) => sum + rows, 0);
  return [
    `Rows that a query gave although its condition left the type of their target out, as the org filters them by another type than it writes: ${String(all)} (${counts.map(({ type, rows }) => `${shown(type)} (${String(rows)})`).join(', ')}). A query that names their type is not held against them.`,
  ];
}

/**
 * The components the lines of the step may name: those every word of whose name stands in the files of the codebase,
 * of a type whose name has the form of one, and no word of the logins.
 */
export function codebaseNames(log: PublicLog, words: ReadonlySet<string>, codebase: string): Named {
  return {
    has: (key) => {
      let parsed: ReturnType<typeof parseKey>;
      try {
        parsed = parseKey(key);
      } catch {
        return false;
      }
      const named = parsed.name.match(WORD) ?? [];
      return (
        named.length > 0 &&
        named.every((word) => words.has(word.toLowerCase())) &&
        log.name(parsed.type) !== null &&
        log.clean(key)
      );
    },
    project: `the codebase ${codebase}`,
  };
}

/** The codebase in the form the Metadata API takes, and what it holds. */
async function codebaseZip(
  codebase: Codebase,
  apiVersion: string | null,
): Promise<{
  zip: Buffer;
  entries: Set<string>;
  files: number;
  components: { type: string; fullName: string }[];
}> {
  const { ComponentSet, MetadataConverter } = await loadSourceLibrary();
  const set = ComponentSet.fromSource({ fsPaths: codebase.paths.map((path) => join(codebase.folder, path)) });
  if (apiVersion !== null) {
    set.apiVersion = apiVersion;
    set.sourceApiVersion = apiVersion;
  }
  // Each component with the parts it holds in files of their own, such as the fields of an object, which the org lists
  // on their own.
  const components: { type: string; fullName: string }[] = [];
  const add = (one: SourceComponent): void => {
    components.push({ type: one.type.name, fullName: one.fullName });
    for (const child of one.getChildren()) add(child);
  };
  for (const one of set.getSourceComponents()) add(one);
  components.sort((a, b) => (`${a.type}:${a.fullName}` < `${b.type}:${b.fullName}` ? -1 : 1));
  const converted = await new MetadataConverter().convert(set, 'metadata', { type: 'zip' });
  if (converted.zipBuffer === undefined) throw new Error('The codebase could not be converted.');
  const archive = await JSZip.loadAsync(converted.zipBuffer);
  return {
    zip: converted.zipBuffer,
    entries: new Set(Object.keys(archive.files)),
    files: Object.values(archive.files).filter((one) => !one.dir).length,
    components,
  };
}

/** What the tool asks the Dev Hub to do. A test hands in its own. */
export interface ScratchOrgs {
  /**
   * Creates a scratch org with the definition and returns the user it was signed up with, of whom the Salesforce
   * library saved a login in the home folder of the process. `signedUp` is told that user as soon as the Dev Hub names
   * it, also where the creation fails after that, so that the org can be deleted, and `stage` the stages of the
   * library as they come.
   */
  create(
    hub: OrgSession,
    definition: Json,
    apiVersion: string | null,
    signedUp: (username: string) => void,
    stage: (stage: string) => void,
  ): Promise<string>;
  /** Deletes the scratch org of that user: `deleted`, or `none` where the Dev Hub has no active scratch org of it. */
  remove(hub: OrgSession, username: string): Promise<'deleted' | 'none'>;
}

/**
 * A length of time as the Salesforce library reads it when it creates a scratch org: `minutes` and `milliseconds`
 * (`scratchOrgCreate` and `pollForScratchOrgInfo` of `@salesforce/core` 9.6.0, which does not export its class).
 */
type Wait = NonNullable<Parameters<Awaited<ReturnType<typeof loadCore>>['scratchOrgCreate']>[0]['wait']>;
const minutes = (count: number): Wait => ({ minutes: count, milliseconds: count * 60_000 }) as unknown as Wait;

/** The stages the library reports while it creates a scratch org, which may be printed. */
const STAGES: ReadonlySet<string> = new Set([
  'prepare request',
  'send request',
  'wait for org',
  'available',
  'authenticate',
  'deploy settings',
  'done',
]);

/** The Salesforce library, as `sources/library.ts` loads it. */
type CoreLibrary = Awaited<ReturnType<typeof loadCore>>;

/**
 * Creates a scratch org through the Salesforce library, as `sf org create scratch` does. A test hands in a stand-in of
 * the library as `library`.
 */
export async function createScratchOrg(
  hub: OrgSession,
  definition: Json,
  apiVersion: string | null,
  signedUp: (username: string) => void,
  stage: (stage: string) => void,
  library?: CoreLibrary,
): Promise<string> {
  const core = library ?? (await loadCore());
  // The session of the login with the key, for an org the library takes as a Dev Hub without asking the org, with the
  // version of the API the login found, so that the library does not ask the org for its versions again.
  const authInfo = await core.AuthInfo.create({
    accessTokenOptions: {
      accessToken: hub.connection.accessToken ?? '',
      instanceUrl: hub.instanceUrl,
      loginUrl: hub.instanceUrl,
      username: hub.username,
      orgId: hub.orgId,
      isDevHub: true,
      namespacePrefix: null,
      instanceApiVersion: hub.apiVersion,
      instanceApiVersionLastRetrieved: new Date().toISOString(),
    },
  });
  const connection = await core.Connection.create({ authInfo, connectionOptions: { version: hub.apiVersion } });
  const hubOrg = await core.Org.create({ connection });
  const before = Object.fromEntries(Object.keys(SIGNUP_APP).map((name) => [name, process.env[name]]));
  const lifecycle = core.Lifecycle.getInstance();
  try {
    Object.assign(process.env, SIGNUP_APP);
    lifecycle.on(core.scratchOrgLifecycleEventName, (event: { stage?: unknown; scratchOrgInfo?: unknown }) => {
      if (typeof event.stage === 'string') stage(event.stage);
      const user = isObject(event.scratchOrgInfo) ? event.scratchOrgInfo['SignupUsername'] : undefined;
      if (typeof user === 'string' && user !== '') signedUp(user);
      return Promise.resolve();
    });
    const result = await core.scratchOrgCreate({
      hubOrg,
      orgConfig: definition,
      durationDays: DURATION_DAYS,
      nonamespace: true,
      noancestors: true,
      wait: minutes(CREATE_MINUTES),
      ...(apiVersion === null ? {} : { apiversion: apiVersion }),
      tracksSource: false,
      setDefault: false,
    });
    const username = result.username ?? result.scratchOrgInfo?.SignupUsername;
    if (typeof username !== 'string' || username === '') throw new Error('The library named no user of the org.');
    signedUp(username);
    return username;
  } finally {
    lifecycle.removeAllListeners(core.scratchOrgLifecycleEventName);
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
  }
}

/** A user name that can stand in quotes in a query: letters, digits and `._%+-`, an `@` and a domain. */
const USERNAME_FORM = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/;

/**
 * Deletes the scratch org of a user through the Dev Hub, as `sf org delete scratch` does: the record
 * `ActiveScratchOrg` the Dev Hub holds of it, found by the user it was signed up with, is deleted.
 */
export async function removeScratchOrg(hub: OrgSession, username: string): Promise<'deleted' | 'none'> {
  if (!USERNAME_FORM.test(username))
    throw new Error('The user of the scratch org has no form that can stand in a query.');
  const answer = await hub.connection.query(`SELECT Id FROM ActiveScratchOrg WHERE SignupUsername = '${username}'`);
  const ids = answer.records
    .map((record: Record<string, unknown>) => record['Id'])
    .filter((id): id is string => typeof id === 'string');
  if (ids.length === 0) return 'none';
  for (const id of ids) {
    const result = (await hub.connection.sobject('ActiveScratchOrg').destroy(id)) as { success?: unknown };
    if (result.success !== true) throw new Error('The Dev Hub did not delete the scratch org.');
  }
  return 'deleted';
}

/** The scratch orgs of the Dev Hub, through the Salesforce library. */
export const DEV_HUB_SCRATCH_ORGS: ScratchOrgs = { create: createScratchOrg, remove: removeScratchOrg };

/** The form of a code of a failed signup, such as `C-1016`. */
const SIGNUP_CODE = '([A-Z]{1,2}-\\d{4})';
/** The message the library gives a failed signup whose code it does not know, whole (`SignupFailedError`). */
const UNKNOWN_SIGNUP = new RegExp(`^The request to create a scratch org failed with error code: ${SIGNUP_CODE}\\.$`);

/**
 * The code of a failed signup where the library names one in what it advises, or in the one message it gives a code it
 * does not know. Nothing else of it.
 */
export function signupCode(error: unknown): string | null {
  const actions = (error as { actions?: unknown } | null)?.actions;
  if (Array.isArray(actions)) {
    for (const action of actions) {
      const code =
        typeof action === 'string'
          ? new RegExp(`\\berror code ${SIGNUP_CODE}\\.?$`).exec(action.trim())?.[1]
          : undefined;
      if (code !== undefined) return code;
    }
  }
  const message = error instanceof Error ? error.message : undefined;
  return (message === undefined ? undefined : UNKNOWN_SIGNUP.exec(message)?.[1]) ?? null;
}

const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);

/** The components of the codebase that the snapshot lacks: those the org did not list, and those it did not hand out. */
function missingLines(
  log: PublicLog,
  databaseFile: string,
  snapshotId: number,
  components: readonly { type: string; fullName: string }[],
  codebase: string,
): { lines: string[]; missing: number } {
  const store = openStore({ path: databaseFile, readOnly: true });
  try {
    const states = components.map((component) => {
      const row = store.get(
        'SELECT listed, retrieved FROM inventory_item WHERE snapshot_id = ? AND type = ? AND full_name = ?',
        snapshotId,
        component.type,
        component.fullName,
      );
      return {
        component,
        listed: Number(row?.['listed'] ?? 0) === 1,
        retrieved: Number(row?.['retrieved'] ?? 0) === 1,
      };
    });
    const missing = states.filter((one) => !one.listed || !one.retrieved);
    const lines = [
      `Components of the codebase ${codebase}: ${String(components.length)}. Listed by the scratch org: ${String(states.filter((one) => one.listed).length)}. Retrieved: ${String(states.filter((one) => one.retrieved).length)}.`,
    ];
    for (const { component, listed, retrieved } of missing.slice(0, MISSING_SHOWN)) {
      // A name of the codebase, as the project files of the codebase write it.
      const name = log.clean(component.fullName) ? component.fullName : '(a name that is not shown)';
      lines.push(
        `- ${log.name(component.type) ?? '(a type that is not shown)'} ${name}: ${listed ? 'listed' : 'not listed'}, ${retrieved ? 'retrieved' : 'not retrieved'}`,
      );
    }
    if (missing.length > MISSING_SHOWN) lines.push(`- and ${String(missing.length - MISSING_SHOWN)} more components.`);
    return { lines, missing: missing.length };
  } finally {
    store.close();
  }
}

/**
 * Deploys a codebase to a scratch org of its own, cross-checks a snapshot of it and deletes it. `codebase` and
 * `scratchOrgs` stand in for the pinned codebase and the Dev Hub in a test.
 */
export async function crossCheckCodebase(
  log: PublicLog,
  name: string,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    /** The folder the home folder and the workspace of the step are made in. Default: the one of the system. */
    tmp?: string;
    pollMs?: number;
    deployMs?: number;
    /** How long the snapshot is waited for. Default: 30 minutes. */
    snapshotMs?: number;
    codebase?: Codebase;
    scratchOrgs?: ScratchOrgs;
  } = {},
): Promise<void> {
  const codebase = options.codebase ?? codebaseOf(name);
  if (codebase === undefined) {
    log.fail([`The tool takes the name of one codebase, ${CODEBASES.join(' or ')}. Nothing was sent.`]);
    return;
  }
  const what = `the codebase ${codebase.name}`;

  // Everything that can be worked out without an org comes first, so that a codebase that does not fit fails before
  // anything is sent.
  if (!existsSync(join(codebase.folder, 'sfdx-project.json'))) {
    log.fail([
      `${what} is not in its folder. Nothing was sent.`,
      `node scripts/fetch-corpora.mjs ${codebase.name} fetches it.`,
    ]);
    return;
  }
  const { commit, clean } = checkout(codebase.folder);
  if (commit !== codebase.commit || !clean) {
    log.fail([
      `${what} is not at the commit fixtures/corpora.toml pins, or a file of it was changed. Nothing was sent.`,
      `node scripts/fetch-corpora.mjs ${codebase.name} fetches it again.`,
    ]);
    return;
  }
  let project: CodebaseProject;
  let sent: Awaited<ReturnType<typeof codebaseZip>>;
  try {
    project = codebaseProject(codebase);
    sent = await codebaseZip(codebase, project.apiVersion);
  } catch (error) {
    log.fail(failureLines(log, `${what} was not sent, because it could not be read`, error));
    return;
  }
  const words = codebaseWords(codebase);
  const named = codebaseNames(log, words, codebase.name);
  const place: Place = {
    project: what,
    org: 'the scratch org',
    seen: `A deploy of ${what} to a scratch org of one's own shows it: the step deletes its org.`,
  };
  const known: Known = {
    fixture: new Set(sent.components.map((one) => `${one.type}:${one.fullName}`)),
    entries: sent.entries,
    words,
    counted: `Components of ${what}: ${String(sent.components.length)}. `,
    place,
  };
  log.say(
    `The codebase ${codebase.name} at the commit ${codebase.commit.slice(0, 12)}, from ${codebase.paths.join(', ')}: ` +
      `${plural(sent.components.length, 'component', 'components')} in ${plural(sent.files, 'file', 'files')} of a zip file, ` +
      `API version ${project.apiVersion ?? 'of the library'}.`,
  );
  log.say(definitionLine(log, project));

  const env = loginEnvironment(log, options.env, 'dev-hub');
  if (env === undefined) return;
  const scratchOrgs = options.scratchOrgs ?? DEV_HUB_SCRATCH_ORGS;

  // The library keeps its logins in the home folder: of the Dev Hub, with its session, and of the scratch org. This one
  // is the tool's own and goes when the tool ends, also where the process exits on the way. A signal that stops the
  // process leaves it in the temporary folder of the runner. The engine looks for logins there too.
  const own = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-scratch-'));
  const home = join(own, 'home');
  const work = join(own, 'work');
  // A home folder that holds no login, for the login to the Dev Hub before the delete (`freshHub`).
  const later = join(own, 'later');
  for (const dir of [home, work, later]) mkdirSync(dir);
  const remove = (): void => {
    try {
      rmSync(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    } catch {
      // What is left is in the temporary folder of the system.
    }
  };
  process.once('exit', remove);
  const homeBefore = { HOME: process.env['HOME'], USERPROFILE: process.env['USERPROFILE'] };
  process.env['HOME'] = home;
  process.env['USERPROFILE'] = home;
  // Without a keychain of the system, the library keeps its key in a file of that folder.
  const keychainBefore = process.env['SF_USE_GENERIC_UNIX_KEYCHAIN'];
  process.env['SF_USE_GENERIC_UNIX_KEYCHAIN'] = 'true';
  // What the snapshot is told: nothing of OrgLens, so that it logs in with the login the library saved.
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([variable]) => !/^ORGLENS_/i.test(variable)));

  // A snapshot that was not waited for, which the end of the step waits for a little.
  let abandoned: Promise<unknown> = Promise.resolve();
  const started = Date.now();
  const after = (): string => `After ${seconds(Date.now() - started)} s`;
  try {
    let hub: OrgSession;
    try {
      hub = await connectToOrg(DEV_HUB, undefined, env);
    } catch (error) {
      log.fail(failureLines(log, `${what} was not deployed, because the login to the Dev Hub failed`, error));
      return;
    }
    log.forbid(hub.instanceUrl, hub.orgId, hub.orgId.slice(0, 15), hub.username);
    log.say(`${after()}: logged in to the Dev Hub, with API version ${log.version(hub.apiVersion) ?? 'unknown'}.`);

    // The first user the library names is the one the org is deleted by. Each one is never printed.
    let user: string | undefined;
    const signedUp = (username: string): void => {
      log.forbid(username);
      user ??= username;
    };
    let created = false;
    const stages = new Set<string>();
    const stage = (name: string): void => {
      if (!STAGES.has(name) || stages.has(name)) return;
      stages.add(name);
      log.say(`${after()}: the library reports the stage "${name}" of the creation of the scratch org.`);
    };
    try {
      let username: string;
      try {
        username = await scratchOrgs.create(hub, project.definition, project.apiVersion, signedUp, stage);
      } catch (error) {
        const code = signupCode(error);
        log.fail([
          ...failureLines(log, `${what} was not deployed, because the scratch org was not created`, error),
          ...(code === null ? [] : [`Code of the signup: ${code}`]),
        ]);
        return;
      }
      signedUp(username);
      created = true;
      let scratch: OrgSession;
      try {
        scratch = await connectToOrg(SCRATCH, username, plainEnv);
      } catch (error) {
        log.fail(failureLines(log, `${what} was not deployed, because the login to the scratch org failed`, error));
        return;
      }
      log.forbid(scratch.instanceUrl, scratch.orgId, scratch.orgId.slice(0, 15), scratch.username);
      log.say(
        `${after()}: the scratch org is created and logged in to, with API version ${log.version(scratch.apiVersion) ?? 'unknown'}.`,
      );

      const outcome = await deploy(log, scratch.connection.metadata, sent.zip, what, known, options);
      if (outcome === undefined) return;
      if (!outcome.succeeded) {
        log.fail([...outcome.lines, ...failureLinesOf(log, outcome.failures, known)]);
        return;
      }
      for (const line of outcome.lines) log.say(line);
      log.say(`${after()}: ${what} is in the scratch org. No Apex test was run.`);

      const snapshotMs = options.snapshotMs ?? SNAPSHOT_MS;
      let listening = true;
      const snapshot = snapshotLines(
        until(log, () => listening),
        codebase.name,
        work,
        plainEnv,
        username,
        sent.components,
        named,
        after,
      );
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<'late'>((resolve) => {
        timer = setTimeout(() => {
          resolve('late');
        }, snapshotMs);
      });
      try {
        if ((await Promise.race([snapshot, late])) === 'late') {
          // It goes on until the org is deleted, says nothing more, and is waited for a little after that, before its
          // folder goes.
          listening = false;
          abandoned = snapshot.catch(() => undefined);
          log.fail([
            `The snapshot of the scratch org did not end within ${String(Math.round(snapshotMs / 60_000))} minutes. It was not waited for, so that the org is deleted before the step is stopped.`,
          ]);
        }
      } finally {
        clearTimeout(timer);
      }
    } finally {
      if (user === undefined) {
        log.say(
          `The Dev Hub named no user of a scratch org, so nothing was deleted. An org it creates all the same ends after ${plural(DURATION_DAYS, 'day', 'days')}.`,
        );
      } else {
        try {
          const removed = await scratchOrgs.remove(await freshHub(log, hub, env, later), user);
          log.say(
            removed === 'deleted'
              ? `${after()}: the scratch org is deleted.`
              : `${after()}: the Dev Hub holds no active scratch org of the user it named, so nothing was deleted.` +
                  (created
                    ? ''
                    : ` An org that becomes active after all ends after ${plural(DURATION_DAYS, 'day', 'days')}.`),
          );
        } catch (error) {
          log.fail([
            ...failureLines(log, 'The scratch org was not deleted', error),
            `It ends after ${plural(DURATION_DAYS, 'day', 'days')}. Until then it counts against the scratch orgs the Dev Hub may hold.`,
          ]);
        }
      }
    }
  } finally {
    for (const [variable, value] of Object.entries({ ...homeBefore, SF_USE_GENERIC_UNIX_KEYCHAIN: keychainBefore })) {
      if (value === undefined) Reflect.deleteProperty(process.env, variable);
      else process.env[variable] = value;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      abandoned,
      new Promise((resolve) => {
        timer = setTimeout(resolve, ABANDONED_MS);
      }),
    ]);
    clearTimeout(timer);
    process.off('exit', remove);
    remove();
  }
}

/** The log, as long as the step listens: a snapshot that was not waited for says nothing after that. */
function until(log: PublicLog, listening: () => boolean): PublicLog {
  return Object.assign(Object.create(log) as PublicLog, {
    say: (line: string): void => {
      if (listening()) log.say(line);
    },
    fail: (lines: readonly string[]): void => {
      if (listening()) log.fail(lines);
    },
  });
}

/**
 * The Dev Hub for the delete: a new login with its key, since the session of the first can have expired while the
 * codebase was deployed and read, or that session where the new login fails. The new login is made from a home folder
 * that holds no login, as the library saved one of the Dev Hub in the home folder of the step, and a login with the key
 * refuses a user who has one there.
 */
async function freshHub(
  log: PublicLog,
  hub: OrgSession,
  env: Readonly<Record<string, string | undefined>>,
  home: string,
): Promise<OrgSession> {
  const before = { HOME: process.env['HOME'], USERPROFILE: process.env['USERPROFILE'] };
  process.env['HOME'] = home;
  process.env['USERPROFILE'] = home;
  try {
    const fresh = await connectToOrg(DEV_HUB, undefined, env);
    log.forbid(fresh.instanceUrl, fresh.orgId, fresh.orgId.slice(0, 15), fresh.username);
    return fresh;
  } catch (error) {
    for (const line of failureLines(
      log,
      'The second login to the Dev Hub, for the delete, failed, so the first is used',
      error,
    ))
      log.say(line);
    return hub;
  } finally {
    for (const [variable, value] of Object.entries(before)) {
      if (value === undefined) Reflect.deleteProperty(process.env, variable);
      else process.env[variable] = value;
    }
  }
}

/** Takes the snapshot of the scratch org and says what came of it, as the step "read" says it of the test org. */
async function snapshotLines(
  log: PublicLog,
  codebase: string,
  work: string,
  env: Readonly<Record<string, string | undefined>>,
  username: string,
  components: readonly { type: string; fullName: string }[],
  named: Named,
  after: () => string,
): Promise<void> {
  writeFileSync(join(work, 'orglens.toml'), `schema_version = 1\n\n[sources.${SCRATCH_NAME}]\nkind = "org"\n`);
  const onProgress = (event: SnapshotProgress): void => {
    if (event.step === 'planned') {
      log.say(
        `${after()}: the scratch org lists ${plural(event.components, 'component', 'components')}. They are retrieved in ${plural(event.chunks, 'chunk', 'chunks')}.`,
      );
    } else if (event.step === 'cross-checking' && event.requests === 0) {
      log.say(`${after()}: the Dependency API is asked.`);
    } else if (event.step === 'analysing') {
      log.say(`${after()}: the snapshot is analysed.`);
    }
  };
  let report: CoverageReport;
  try {
    const workspace = await openWorkspace({ root: work, env });
    await workspace.sources.link(SCRATCH_NAME, username);
    report = await workspace.snapshot(SCRATCH_NAME, { onProgress });
  } catch (error) {
    log.fail(failureLines(log, 'The snapshot of the scratch org did not end', error));
    return;
  }
  const { snapshot } = report;
  const issues = new Map<string, number>();
  for (const issue of report.issues) {
    if (issue.stage !== 'analysis') continue;
    issues.set(issue.severity, (issues.get(issue.severity) ?? 0) + 1);
  }
  log.say('');
  log.say(
    `${after()}: the snapshot of the scratch org is ${log.name(snapshot.status) ?? 'in a state that is not shown'}. ` +
      `Its analysis has ${plural(issues.get('error') ?? 0, 'error', 'errors')} and ${plural(issues.get('warning') ?? 0, 'warning', 'warnings')}.`,
  );
  const databaseFile = workspacePaths(work).databaseFile;
  const whole = missingLines(log, databaseFile, snapshot.id, components, codebase);
  for (const line of whole.lines) log.say(line);

  const store = openStore({ path: databaseFile, readOnly: true });
  let compared: ReturnType<typeof crossCheckLines>;
  try {
    const flows = readFlowVersionIds(store, snapshot.id);
    compared = crossCheckLines(
      log,
      report.crossCheck,
      flows,
      (pairs) => missedOutsideLines(log, store, snapshot.id, pairs),
      named,
    );
    const reading = readDependencyReading(store, snapshot.id);
    if (reading !== undefined) {
      const lines = doubtLines(
        log,
        reading,
        readDependencyRows(store, snapshot.id),
        readListedIds(store, snapshot.id),
        flows,
        named,
      );
      for (const line of lines) log.say(line);
      for (const line of notAsWrittenLines(log, reading.notAsWritten)) log.say(line);
    }
  } finally {
    store.close();
  }
  log.say('');
  if (compared === 'not compared') {
    log.fail(['The analysis of the snapshot was not held against the Dependency API. The lines above say why.']);
  } else if (compared === 'missed') {
    log.fail([
      `The analysis missed a reference that Salesforce reports. The lines above name it where it is of the codebase ${codebase}.`,
    ]);
  }
  if (whole.missing > 0) {
    log.say(
      `::warning::${plural(whole.missing, 'component', 'components')} of the codebase ${codebase} ${whole.missing === 1 ? 'is' : 'are'} not in the snapshot of the scratch org. The lines above name them.`,
    );
  }
  if (snapshot.status !== 'complete') {
    log.say(
      '::warning::The snapshot of the scratch org is not complete. A scratch org lists components it does not hand out, as the test org does.',
    );
  }
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    const [name] = given;
    if (given.length !== 1 || name === undefined || !CODEBASES.includes(name)) {
      log.fail([`The tool takes the name of one codebase, ${CODEBASES.join(' or ')}. Nothing was sent.`]);
      return;
    }
    await crossCheckCodebase(log, name);
  });
}
