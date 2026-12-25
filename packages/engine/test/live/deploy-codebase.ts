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
 * What the step shares with that of the reference app of the process trial is in `scratch-project.ts`. The scratch org
 * is created, logged in to and deleted as `scratch-org.ts` says: with the key of the Dev Hub, by the
 * Salesforce library as the Salesforce CLI creates one, with the app of Salesforce for the signup (decision record
 * 0181). The library keeps its login of the scratch org in a home folder of the tool's own, which is deleted at the
 * end, and the snapshot logs in with it. Record 0182 lists what the library asks the two orgs on the way.
 *
 * What is printed: what is sent, how the creation, the deploy and the snapshot went, whether every component of the
 * codebase came back, and the cross-check as the step "read" prints it of the fixture project (`crossCheckLines` of
 * `read-org.ts`). Where the reading of the Dependency API is partial, the types and the components whose rows may be
 * missing follow (`doubtLines`), and then, whole or partial, how many rows the org filters by another type of target
 * than it writes (`notAsWrittenLines`, decision record 0185). A component is named where every word of its name stands
 * in the files of the codebase (`codebaseNames`): the codebase is public, and a scratch org holds nothing else than it
 * and what Salesforce gives every org. Of any other component only how its name is built is shown, as for the test org.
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
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { workspacePaths } from '../../src/api/layout.ts';
import { buildKey, parseKey } from '../../src/core/keys.ts';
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
import { isObject, onScratchOrg, plural, type Json, type OnScratchOrg, type ScratchOrgOptions } from './scratch-org.ts';
import {
  definitionLine,
  missingLines,
  plainPath,
  projectWords,
  projectZip,
  scratchSnapshot,
  withinSnapshotTime,
  WORD,
  type ProjectComponent,
} from './scratch-project.ts';
import { failureLines } from './test-org.ts';

/** The codebases this step deploys, as `fixtures/corpora.toml` names them (decision record 0147). */
export const CODEBASES: readonly string[] = ['apex-recipes', 'nebula-logger'];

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

/**
 * Deploys a codebase to a scratch org of its own, cross-checks a snapshot of it and deletes it. `codebase` and
 * `scratchOrgs` stand in for the pinned codebase and the Dev Hub in a test.
 */
export async function crossCheckCodebase(
  log: PublicLog,
  name: string,
  options: ScratchOrgOptions & {
    pollMs?: number;
    deployMs?: number;
    /** How long the snapshot is waited for. Default: 30 minutes. */
    snapshotMs?: number;
    codebase?: Codebase;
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
  let sent: Awaited<ReturnType<typeof projectZip>>;
  try {
    project = codebaseProject(codebase);
    sent = await projectZip(codebase, project.apiVersion);
  } catch (error) {
    log.fail(failureLines(log, `${what} was not sent, because it could not be read`, error));
    return;
  }
  const words = projectWords(codebase);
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

  await onScratchOrg(log, `${what} was not deployed`, project.definition, project.apiVersion, options, async (org) => {
    const { scratch, after, abandon } = org;
    const outcome = await deploy(log, scratch.connection.metadata, sent.zip, what, known, options);
    if (outcome === undefined) return;
    if (!outcome.succeeded) {
      log.fail([...outcome.lines, ...failureLinesOf(log, outcome.failures, known)]);
      return;
    }
    for (const line of outcome.lines) log.say(line);
    log.say(`${after()}: ${what} is in the scratch org. No Apex test was run.`);

    await withinSnapshotTime(log, abandon, options.snapshotMs, (listened) =>
      snapshotLines(listened, codebase.name, org, sent.components, named),
    );
  });
}

/** Takes the snapshot of the scratch org and says what came of it, as the step "read" says it of the test org. */
async function snapshotLines(
  log: PublicLog,
  codebase: string,
  org: OnScratchOrg,
  components: readonly ProjectComponent[],
  named: Named,
): Promise<void> {
  const report = await scratchSnapshot(log, org);
  if (report === undefined) return;
  const { snapshot } = report;
  const issues = new Map<string, number>();
  for (const issue of report.issues) {
    if (issue.stage !== 'analysis') continue;
    issues.set(issue.severity, (issues.get(issue.severity) ?? 0) + 1);
  }
  log.say('');
  log.say(
    `${org.after()}: the snapshot of the scratch org is ${log.name(snapshot.status) ?? 'in a state that is not shown'}. ` +
      `Its analysis has ${plural(issues.get('error') ?? 0, 'error', 'errors')} and ${plural(issues.get('warning') ?? 0, 'warning', 'warnings')}.`,
  );
  const databaseFile = workspacePaths(org.work).databaseFile;
  const whole = missingLines(log, databaseFile, snapshot.id, components, `the codebase ${codebase}`);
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
