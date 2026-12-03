/**
 * A step of the live-org workflow: refreshes a snapshot of the test org after five components of the fixture project
 * changed there, and holds the refresh against a whole snapshot taken right after it (work package 8 of Phase 4,
 * decision records 0106 and 0133, pass mark 4).
 *
 * 1. It takes a snapshot of the test org, in a folder that is removed when the step ends.
 * 2. It deploys the five components of the step "dates" changed (`changeZips` of `measure-dates.ts`).
 * 3. It takes a second snapshot, which refreshes the first: it takes over each class and Lightning web component that
 *    the org lists with the id and the date of change it had, and retrieves everything else.
 * 4. It takes a whole snapshot (`full`).
 * 5. It deploys the five as the repository holds them. That is sent whatever became of the steps before it, once the
 *    changed files were sent. If the step stops in between, the next deploy of the fixture project puts them back.
 *
 * None of the three snapshots asks the Dependency API: the step "read" holds the analysis against it. Each asks the org
 * to describe its objects, which the analysis reads.
 *
 * The refresh is then held against the whole snapshot: the files by their paths and contents, the coverage of each
 * type, the status, the number of components and references the analysis found, and the comparison of the engine
 * (`orglens compare`). A difference of a component the refresh took over is the refresh's fault, and fails the step. A
 * difference of a component both snapshots retrieved is not: the org handed out another file in two retrieves, and the
 * step ends with a warning. Each of the five must be in the refresh as changed, and the class and the bundle among them
 * must have been retrieved, since their dates moved with the change in run 39.
 *
 * What is printed follows the rule of `public-log.ts`: times, numbers, codes, names of metadata types, and names and
 * paths of the fixture project. A component of the org outside the project is counted by its type and never named.
 *
 * The deploys run no test, all or nothing, and each may take 10 minutes. Nothing is sent once 20 minutes have passed,
 * and the whole snapshot is not taken once 45 have passed, so that the files are sent back within the 75 minutes of
 * the step in the workflow.
 *
 *   node --no-warnings packages/engine/test/live/refresh-org.ts
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workspacePaths } from '../../src/api/layout.ts';
import type { SnapshotProgress } from '../../src/api/org-snapshot.ts';
import { DATED_TYPES } from '../../src/api/refresh.ts';
import type { CoverageReport } from '../../src/api/snapshot.ts';
import { openWorkspace } from '../../src/api/workspace.ts';
import { resolveTypes } from '../../src/sources/resolve.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import { openStore, type Store } from '../../src/store/open.ts';
import { snapshotTree } from '../../src/store/snapshots.ts';
import { deploy, failureLinesOf, fixtureWords, type Known } from './deploy-fixture.ts';
import { changeZips, CHANGES } from './measure-dates.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, fixtureComponents, fixtureFiles, loginEnvironment, SOURCE, SOURCE_NAME } from './test-org.ts';

/** How long one of the two deploys may take. Five components take seconds. */
const DEPLOY_MS = 10 * 60_000;
/** Nothing is sent once this much time has passed since the start of the step. */
const SEND_UNTIL_MS = 20 * 60_000;
/** The whole snapshot is not taken once this much time has passed, so that the files are sent back in time. */
const WHOLE_UNTIL_MS = 45 * 60_000;
/** At most this many names are printed of one list. */
const SHOWN = 40;

const CONFIG = `schema_version = 1\n\n[sources.${SOURCE_NAME}]\nkind = "org"\n`;

const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);
const minutes = (ms: number): string => plural(Math.round(ms / 60_000), 'minute', 'minutes');
const idOf = (type: string, fullName: string): string => `${type}:${fullName}`;
const listed = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;

/** A snapshot the step took, with the event that planned its chunks and how long it took. */
interface Taken {
  readonly report: CoverageReport;
  readonly planned: Extract<SnapshotProgress, { step: 'planned' }> | undefined;
  readonly ms: number;
}

/** What the store holds of one snapshot: the content of each file by its path, and the components it took over. */
interface Held {
  readonly files: ReadonlyMap<string, string>;
  readonly takenOver: ReadonlySet<string>;
  /** The paths of the files of the components it took over. */
  readonly takenOverPaths: ReadonlySet<string>;
}

async function heldOf(store: Store, snapshotId: number): Promise<Held> {
  const files = new Map(
    store
      .all('SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ? ORDER BY path', snapshotId)
      .map((row) => [String(row['path']), String(row['blob_id'])]),
  );
  const takenOver = new Set(
    store
      .all('SELECT type, full_name FROM inventory_item WHERE snapshot_id = ? AND taken_over = 1', snapshotId)
      .map((row) => idOf(String(row['type']), String(row['full_name']))),
  );
  const resolution = await resolveTypes(snapshotTree(store, snapshotId), DATED_TYPES);
  const takenOverPaths = new Set(
    resolution.components
      .filter((component) => takenOver.has(idOf(component.type, component.fullName)))
      .flatMap((component) => component.files),
  );
  return { files, takenOver, takenOverPaths };
}

/** The coverage of each type without its note, which names what a refresh took over, as one line per type. */
const coverageOf = (report: CoverageReport): Map<string, string> =>
  new Map(
    report.types.map((type) => [
      type.type,
      [type.listed, type.retrieved, type.analysed, type.listing, type.packaged].map(String).join(' '),
    ]),
  );

/**
 * Holds the refresh against the whole snapshot. Returns the lines, the differences that are the refresh's fault and
 * those of components both snapshots retrieved, each as a short text that may be printed.
 */
export function heldAgainstWhole(
  log: PublicLog,
  refresh: { readonly report: CoverageReport; readonly held: Held },
  whole: { readonly report: CoverageReport; readonly held: Held },
  compared: readonly { readonly type: string; readonly fullName: string; readonly change: string }[],
  fixture: ReadonlySet<string>,
): { lines: string[]; faults: string[]; others: string[] } {
  const faults: string[] = [];
  const others: string[] = [];
  const nameOf = (type: string, fullName: string): string | null =>
    fixture.has(idOf(type, fullName)) && log.clean(fullName) ? `${type} ${fullName}` : null;
  const lines: string[] = [];

  // The files, by path and content.
  const paths = [...new Set([...refresh.held.files.keys(), ...whole.held.files.keys()])].sort();
  const differ = paths.filter((path) => refresh.held.files.get(path) !== whole.held.files.get(path));
  const fixturePaths = new Set(fixtureFiles().keys());
  const ofTakenOver = differ.filter((path) => refresh.held.takenOverPaths.has(path));
  const ofRetrieved = differ.filter((path) => !refresh.held.takenOverPaths.has(path));
  lines.push(
    `Files: the refresh holds ${String(refresh.held.files.size)}, the whole snapshot ${String(whole.held.files.size)}. ${plural(differ.length, 'path differs', 'paths differ')} in content or is held by one of them only: ${String(ofTakenOver.length)} of components the refresh took over, ${String(ofRetrieved.length)} of components both retrieved.`,
  );
  const shownPaths = (list: readonly string[]): string => {
    const named = list.filter((path) => fixturePaths.has(path) && log.clean(path));
    const rest = list.length - named.length;
    return [
      ...named.slice(0, SHOWN),
      ...(rest > 0 ? [`${plural(rest, 'path', 'paths')} outside the fixture project`] : []),
    ].join(', ');
  };
  if (ofTakenOver.length > 0) faults.push(`files of components the refresh took over: ${shownPaths(ofTakenOver)}`);
  if (ofRetrieved.length > 0) others.push(`files of components both retrieved: ${shownPaths(ofRetrieved)}`);

  // The coverage of each type and the status.
  const before = coverageOf(whole.report);
  const after = coverageOf(refresh.report);
  const types = [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .filter((type) => before.get(type) !== after.get(type));
  const typesNamed = types.map((type) => log.name(type) ?? 'a type whose name is not shown');
  lines.push(
    types.length === 0
      ? 'Coverage: each type is listed, retrieved and analysed as in the whole snapshot.'
      : `Coverage: ${plural(types.length, 'type differs', 'types differ')} from the whole snapshot: ${listed(typesNamed)}.`,
  );
  const datedTypes = types.filter((type) => DATED_TYPES.includes(type));
  if (datedTypes.length > 0) faults.push(`the coverage of ${listed(datedTypes)}, which the refresh took over`);
  if (types.length > datedTypes.length) {
    others.push(
      `the coverage of ${listed(typesNamed.filter((_, index) => !DATED_TYPES.includes(types[index] ?? '')))}`,
    );
  }
  const statuses = [refresh.report.snapshot.status, whole.report.snapshot.status].map(
    (status) => log.name(status) ?? 'a state that is not shown',
  );
  lines.push(`Status: the refresh is ${statuses[0] ?? ''}, the whole snapshot ${statuses[1] ?? ''}.`);
  if (refresh.report.snapshot.status !== whole.report.snapshot.status) faults.push('the status');

  // What the analyses found.
  const found = (report: CoverageReport): string =>
    report.analysis === null
      ? 'nothing, since it was not analysed'
      : `${plural(report.analysis.components, 'component', 'components')} and ${plural(report.analysis.references, 'reference', 'references')}`;
  lines.push(`Analysis: of the refresh ${found(refresh.report)}, of the whole snapshot ${found(whole.report)}.`);
  if (
    refresh.report.analysis?.components !== whole.report.analysis?.components ||
    refresh.report.analysis?.references !== whole.report.analysis?.references
  ) {
    others.push('the number of components or references the analyses found');
  }

  // The comparison of the engine: each component that is not the same in the two, by what its files mean.
  // A component that is the same is here where the analyses found other references, which is a difference too.
  const differing = compared;
  const ofTakenOverComponents = differing.filter((one) => refresh.held.takenOver.has(idOf(one.type, one.fullName)));
  const ofRetrievedComponents = differing.filter((one) => !refresh.held.takenOver.has(idOf(one.type, one.fullName)));
  const shownComponents = (list: typeof compared): string => {
    const named = list.flatMap((one) => nameOf(one.type, one.fullName) ?? []);
    const byType = new Map<string, number>();
    for (const one of list) {
      if (nameOf(one.type, one.fullName) !== null) continue;
      const type = log.name(one.type) ?? 'a type whose name is not shown';
      byType.set(type, (byType.get(type) ?? 0) + 1);
    }
    const counted = [...byType]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([type, count]) => `${type} ${String(count)}`);
    return [
      ...named.slice(0, SHOWN),
      ...(counted.length > 0 ? [`outside the fixture project ${counted.join(', ')}`] : []),
    ].join(', ');
  };
  lines.push(
    differing.length === 0
      ? 'Comparison: the engine finds no component that differs between the refresh and the whole snapshot.'
      : `Comparison: the engine finds ${plural(differing.length, 'component', 'components')} that differ between the refresh and the whole snapshot: ${String(ofTakenOverComponents.length)} the refresh took over, ${String(ofRetrievedComponents.length)} both retrieved.`,
  );
  if (ofTakenOverComponents.length > 0)
    faults.push(`components the refresh took over: ${shownComponents(ofTakenOverComponents)}`);
  if (ofRetrievedComponents.length > 0)
    others.push(`components both retrieved: ${shownComponents(ofRetrievedComponents)}`);
  return { lines, faults, others };
}

export async function refreshOrg(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    /** The folder the temporary workspace is made in. Default: the one of the system. */
    tmp?: string;
    pollMs?: number;
    deployMs?: number;
    sendUntilMs?: number;
    wholeUntilMs?: number;
  } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;
  const started = Date.now();
  let zips: Awaited<ReturnType<typeof changeZips>>;
  try {
    zips = await changeZips();
  } catch {
    log.fail(['The five changed files could not be made from the fixture project. Nothing was read or sent.']);
    return;
  }
  const { changed, back, entries } = zips;
  const fixture = new Set(fixtureComponents().map((one) => idOf(one.type, one.fullName)));
  const known: Known = { fixture, entries, words: fixtureWords(), counted: 'Components sent: 5. ' };

  let session: OrgSession;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
    log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was read or sent, because the login to the test org failed', error));
    return;
  }

  const root = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-live-refresh-'));
  // The folder holds the metadata of the org. It is removed when this function ends, and also when the process is
  // ended on the way by an error nobody caught.
  const remove = (): void => {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  };
  process.once('exit', remove);
  writeFileSync(join(root, 'orglens.toml'), CONFIG);

  /** Takes a snapshot of the test org, and says how it went. */
  const take = async (what: string, full: boolean): Promise<Taken | undefined> => {
    const at = Date.now();
    let planned: Taken['planned'];
    try {
      const workspace = await openWorkspace({ root, env });
      const report = await workspace.snapshot(SOURCE_NAME, {
        full,
        crossCheck: false,
        onProgress: (event) => {
          if (event.step === 'planned') planned = event;
        },
      });
      const ms = Date.now() - at;
      const status = log.name(report.snapshot.status) ?? 'in a state that is not shown';
      log.say(
        `${what}, snapshot #${String(report.snapshot.id)}, is ${status} after ${seconds(ms)} s. ` +
          (planned === undefined
            ? 'Its chunks are not known.'
            : `The org lists ${plural(planned.components, 'component', 'components')}. ` +
              (planned.refreshes === null
                ? `They were retrieved in ${plural(planned.chunks, 'chunk', 'chunks')}.`
                : `It refreshes snapshot #${String(planned.refreshes)}: ${String(planned.takenOver)} of them were taken over, the others retrieved in ${plural(planned.chunks, 'chunk', 'chunks')}.`)),
      );
      return { report, planned, ms };
    } catch (error) {
      log.fail(failureLines(log, `${what} did not end`, error));
      return undefined;
    }
  };

  try {
    log.say(
      'A refresh of a snapshot of the test org after five components of the fixture project changed (decision records 0106 and 0133)',
    );
    for (const one of CHANGES) log.say(`- ${one.type} ${one.fullName} (${one.path}): ${one.what}.`);

    const first = await take('The first snapshot', false);
    if (first === undefined) return;
    const sendUntilMs = options.sendUntilMs ?? SEND_UNTIL_MS;
    if (Date.now() - started >= sendUntilMs) {
      log.fail([
        `Nothing was sent: ${minutes(sendUntilMs)} have passed since the start of the step, and the deploys and two more snapshots need the rest of its time limit.`,
      ]);
      return;
    }

    // The five changed. Whatever becomes of this deploy and of the snapshots after it, the files are sent back.
    const limits = { ...options, deployMs: options.deployMs ?? DEPLOY_MS };
    const sent = await deploy(log, session.connection.metadata, changed, 'the five changed files', known, limits);
    if (sent !== undefined) {
      if (sent.succeeded) for (const line of sent.lines) log.say(line);
      else log.fail([...sent.lines, ...failureLinesOf(log, sent.failures, known)]);
    }
    let refresh: Taken | undefined;
    let whole: Taken | undefined;
    if (sent?.succeeded === true) {
      refresh = await take('The refresh', false);
      const wholeUntilMs = options.wholeUntilMs ?? WHOLE_UNTIL_MS;
      if (refresh !== undefined && Date.now() - started >= wholeUntilMs) {
        log.fail([
          `The whole snapshot was not taken: ${minutes(wholeUntilMs)} have passed since the start of the step, and the files are sent back first.`,
        ]);
      } else if (refresh !== undefined) {
        whole = await take('The whole snapshot', true);
      }
    }

    const sentBack = await deploy(
      log,
      session.connection.metadata,
      back,
      'the five files as the repository holds them',
      known,
      limits,
    );
    if (sentBack?.succeeded !== true) {
      log.fail([
        ...(sentBack === undefined ? [] : [...sentBack.lines, ...failureLinesOf(log, sentBack.failures, known)]),
        sent?.succeeded === false
          ? 'The deploy of the five changed files was refused as a whole, so the test org holds the five as the repository does.'
          : 'The test org may still hold the five changed files. Deploy the fixture project again (the step "deploy").',
      ]);
    } else {
      for (const line of sentBack.lines) log.say(line);
    }
    if (refresh === undefined || whole === undefined) return;

    // What the refresh took over, and the five.
    log.say('');
    const refreshed = refresh.report.issues.find((issue) => issue.code === 'SNAPSHOT_REFRESHED');
    if (refresh.report.snapshot.refreshedFrom !== first.report.snapshot.id || refreshed === undefined) {
      const notRefreshed = refresh.report.issues.find((issue) => issue.code === 'SNAPSHOT_NOT_REFRESHED');
      const reason = log.code(notRefreshed?.details['reason']);
      log.fail([
        `The second snapshot did not refresh the first${reason === null ? '' : ` (the reason is "${reason}")`}. Nothing is held against the whole snapshot.`,
      ]);
      return;
    }
    const types = Object.entries((refreshed.details['types'] ?? {}) as Record<string, unknown>).map(
      ([type, count]) => `${log.name(type) ?? 'a type whose name is not shown'} ${log.count(count)}`,
    );
    log.say(
      `The refresh took over ${plural(refresh.report.snapshot.takenOver, 'component', 'components')}${types.length === 0 ? '' : ` (${types.join(', ')})`}. It took ${seconds(refresh.ms)} s, the whole snapshot ${seconds(whole.ms)} s.`,
    );

    const database = workspacePaths(root).databaseFile;
    const store = openStore({ path: database, readOnly: true });
    let held: { first: Held; refresh: Held; whole: Held };
    try {
      held = {
        first: await heldOf(store, first.report.snapshot.id),
        refresh: await heldOf(store, refresh.report.snapshot.id),
        whole: await heldOf(store, whole.report.snapshot.id),
      };
    } finally {
      store.close();
    }

    const missed: string[] = [];
    for (const one of CHANGES) {
      const id = idOf(one.type, one.fullName);
      const takenOver = held.refresh.takenOver.has(id);
      const changedNow = held.refresh.files.get(one.path) !== held.first.files.get(one.path);
      const asWhole = held.refresh.files.get(one.path) === held.whole.files.get(one.path);
      log.say(
        `- ${one.type} ${one.fullName}: ${takenOver ? 'taken over' : 'retrieved'}; its file ${changedNow ? 'differs from' : 'is the same as'} the first snapshot, and ${asWhole ? 'is the same as' : 'differs from'} the whole snapshot.`,
      );
      if (takenOver || !changedNow || !asWhole) missed.push(`${one.type} ${one.fullName}`);
    }

    let compared: { type: string; fullName: string; change: string }[] = [];
    try {
      const workspace = await openWorkspace({ root, env });
      const comparison = await workspace.compare(
        { source: SOURCE_NAME, snapshot: whole.report.snapshot.id },
        { source: SOURCE_NAME, snapshot: refresh.report.snapshot.id },
      );
      compared = comparison.components.map(({ type, fullName, change }) => ({ type, fullName, change }));
    } catch (error) {
      log.fail(failureLines(log, 'The refresh was not compared with the whole snapshot', error));
      return;
    }
    const { lines, faults, others } = heldAgainstWhole(
      log,
      { report: refresh.report, held: held.refresh },
      { report: whole.report, held: held.whole },
      compared,
      fixture,
    );
    log.say('');
    for (const line of lines) log.say(line);

    if (missed.length > 0) {
      log.fail([
        `The refresh does not hold the change of ${listed(missed)} as the whole snapshot does. The lines above say what it holds.`,
      ]);
    }
    if (faults.length > 0) {
      log.fail([
        `The refresh does not hold what the whole snapshot holds (pass mark 4 of Phase 4): ${faults.join('; ')}.`,
      ]);
    } else if (others.length > 0) {
      log.say(
        `::warning::The refresh holds what the whole snapshot holds where it took a component over, but the org handed out other files in the two retrieves of what both retrieved: ${others.join('; ')}.`,
      );
    }
    if (!log.failed) {
      log.say('The refresh holds what the whole snapshot holds (pass mark 4 of Phase 4).');
    }
  } finally {
    process.off('exit', remove);
    remove();
  }
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    if (given.length > 0) {
      log.fail(['The tool that refreshes a snapshot of the test org takes no argument. Nothing was read or sent.']);
      return;
    }
    await refreshOrg(log);
  });
}
