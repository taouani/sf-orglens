/**
 * A step of the live-org workflow: refreshes a snapshot of the test org after components of the fixture project
 * changed there, and holds the refresh against a whole snapshot taken right after it (work package 8 of Phase 4,
 * decision records 0106 and 0133, pass mark 4).
 *
 * 1. It takes a snapshot of the test org, in a folder that is removed when the step ends. That snapshot must hold the
 *    components the step changes as the repository holds them: one that holds a change already shows that a run
 *    before stopped between its two deploys, and nothing is sent.
 * 2. It deploys components of the step "dates" changed (`REFRESH_CHANGES` and `changeZips` of `measure-dates.ts`):
 *    one of each type of the project that a refresh could take over but the permission sets and their group, and two
 *    fields (decision records 0174 and 0176).
 * 3. It takes a second snapshot, which refreshes the first: it takes over each component of `DATED_TYPES` that the org
 *    lists with the id and the date of change it had, and retrieves everything else.
 * 4. It takes a whole snapshot (`full`).
 * 5. It logs in again and deploys them as the repository holds them. That is sent whatever became of the steps
 *    before it, once the deploy of the changed files was begun. If the step stops in between, the next deploy of the
 *    fixture project puts them back.
 *
 * None of the three snapshots asks the Dependency API: the step "read" holds the analysis against it. Each asks the org
 * to describe its objects, which the analysis reads.
 *
 * The refresh is then held against the whole snapshot: the files by their paths and contents, the coverage of each
 * type, the status, the number of components and references the analysis found, and the comparison of the engine
 * (`orglens compare`). The first snapshot tells the refresh from the org. A difference in a component the refresh took
 * over is the refresh's fault, and so is one in a component both retrieved where the first and the whole snapshot hold
 * it alike: the org handed it out the same before and after the refresh. Either fails the step. A difference where the
 * first and the whole snapshot differ too is the org's, which changed the component between them, and the run does not
 * show pass mark 4 for it: the step ends with a warning. Each changed component must be in the refresh as changed, and
 * must have been retrieved: one of the types it takes over, since its date moved with the change in runs 39 and 60
 * (decision record 0175), and every other since it takes over no other type. The refresh must take something over, and
 * each other component of the fixture project of those types is expected to be taken over: one that is not is a
 * warning.
 *
 * What is printed follows the rule of `public-log.ts`: times, numbers, codes, names of metadata types, and names and
 * paths of the fixture project. A component of the org outside the project is counted by its type and never named.
 *
 * The deploys run no test, all or nothing, and the step waits 10 minutes at most for each. Nothing is sent once 20
 * minutes have passed, the whole snapshot is not taken once 45 have passed, and a snapshot is not waited for once 60
 * have passed, so that the files are sent back within the 75 minutes of the step in the workflow. A snapshot that is
 * not waited for goes on until the process ends, 5 seconds after the last line was sent.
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
import { getBlob } from '../../src/store/blobs.ts';
import { openStore, type Store } from '../../src/store/open.ts';
import { snapshotTree } from '../../src/store/snapshots.ts';
import { deploy, failureLinesOf, fixtureWords, type Known } from './deploy-fixture.ts';
import { changeZips, REFRESH_CHANGES, sentOf } from './measure-dates.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, fixtureComponents, fixtureFiles, loginEnvironment, SOURCE, SOURCE_NAME } from './test-org.ts';

/** How long the step waits for one of the two deploys. The changed components take seconds. */
const DEPLOY_MS = 10 * 60_000;
/** Nothing is sent once this much time has passed since the start of the step. */
const SEND_UNTIL_MS = 20 * 60_000;
/** The whole snapshot is not taken once this much time has passed, so that the files are sent back in time. */
const WHOLE_UNTIL_MS = 45 * 60_000;
/** A snapshot is not waited for once this much time has passed, so that the deploy back keeps its 10 minutes. */
const WAIT_UNTIL_MS = 60 * 60_000;
/** At most this many names are printed of one list. */
const SHOWN = 40;

const CONFIG = `schema_version = 1\n\n[sources.${SOURCE_NAME}]\nkind = "org"\n`;

/** Why a snapshot did not refresh the one before, as `SNAPSHOT_NOT_REFRESHED` says it (decision record 0133). */
const NOT_REFRESHED: Readonly<Record<string, string>> = {
  org: 'the snapshot before was read from another org',
  engine: 'the snapshot before was taken by another version of OrgLens',
  api: 'the snapshot before was read with another version of the Metadata API',
};

const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);
const minutes = (ms: number): string => plural(Math.round(ms / 60_000), 'minute', 'minutes');
const idOf = (type: string, fullName: string): string => `${type}:${fullName}`;
const listed = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;

/** What planned the chunks of a snapshot: the sizes of a snapshot before it, or the estimates (decision record 0165). */
function sizedBy(report: CoverageReport): string {
  const details = report.issues.find((issue) => issue.code === 'CHUNKS_SIZED')?.details;
  const number = (key: string): number | undefined => {
    const value = details?.[key];
    return typeof value === 'number' ? value : undefined;
  };
  const [snapshot, members, measured] = [number('snapshot'), number('members'), number('measured')];
  return snapshot === undefined || members === undefined || measured === undefined
    ? 'The chunks were planned by the estimates of the types.'
    : `The chunks were planned by the sizes of snapshot #${String(snapshot)}, which held ${String(measured)} of the ${plural(members, 'component', 'components')} retrieved by name.`;
}

/** A snapshot the step took, with the event that planned its chunks and how long it took. */
interface Taken {
  readonly report: CoverageReport;
  readonly planned: Extract<SnapshotProgress, { step: 'planned' }> | undefined;
  readonly ms: number;
}

/**
 * What a snapshot does from an event of its progress to the next that is kept, as a line names it. The first event of
 * each step is kept, but of the listing the last, after which the snapshot plans the chunks, stores the listing and
 * takes over the files of the snapshot before. A part holds whatever the snapshot does between its two events: the
 * part of the access components also reads the flows the snapshot holds, and the part of the descriptions asks for the
 * list of the objects of the org and ends the snapshot. A snapshot of the step starts in a folder of its own, so none
 * is continued (`resumed`).
 */
const PARTS: Readonly<Record<string, string>> = {
  connected: 'to list the org',
  listing: 'to plan the chunks, store the listing and take over files',
  planned: 'to retrieve the chunks',
  resumed: 'to retrieve the chunks',
  access: 'to retrieve the access components and translations again',
  'flow-versions': 'to retrieve the active versions of flows',
  'cross-checking': 'to ask the Dependency API',
  describing: 'to describe and list the objects and end the snapshot',
  analysing: 'to analyse and store',
};

/**
 * The parts of the time of a snapshot, from its start to its end in milliseconds, by the events of its progress that
 * `marks` keeps, in their order: the time before the first is the time to open the workspace and log in, and the last
 * lasts until the end. A step that `PARTS` does not name adds its time to the part before it.
 */
export function partsOf(marks: readonly (readonly [string, number])[], start: number, end: number): string {
  const kept = marks.filter(([step]) => PARTS[step] !== undefined);
  const parts = [`${seconds((kept[0]?.[1] ?? end) - start)} s to open the workspace and log in`];
  kept.forEach(([step, at], index) => {
    parts.push(`${seconds((kept[index + 1]?.[1] ?? end) - at)} s ${PARTS[step] ?? ''}`);
  });
  return parts.join(', ');
}

/** What the store holds of one snapshot: the content of each file by its path, and the components it took over. */
export interface Held {
  /** The blob of each file, by its path. */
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
  if (takenOver.size === 0) return { files, takenOver, takenOverPaths: new Set() };
  const resolution = await resolveTypes(snapshotTree(store, snapshotId), DATED_TYPES);
  const takenOverPaths = new Set(
    resolution.components
      .filter((component) => takenOver.has(idOf(component.type, component.fullName)))
      .flatMap((component) => component.files),
  );
  return { files, takenOver, takenOverPaths };
}

/** The text of each file of the changed components that a snapshot holds, by its path. */
function changedFilesOf(store: Store, snapshotId: number): Map<string, string> {
  const texts = new Map<string, string>();
  for (const one of REFRESH_CHANGES) {
    const [row] = store.all(
      'SELECT blob_id FROM snapshot_file WHERE snapshot_id = ? AND path = ?',
      snapshotId,
      one.path,
    );
    if (row !== undefined) texts.set(one.path, Buffer.from(getBlob(store, Number(row['blob_id']))).toString('utf8'));
  }
  return texts;
}

/** The coverage of each type without its note, which names what a refresh took over, as one line per type. */
const coverageOf = (report: CoverageReport): Map<string, string> =>
  new Map(
    report.types.map((type) => [
      type.type,
      [type.listed, type.retrieved, type.analysed, type.listing, type.packaged].map(String).join(' '),
    ]),
  );

/** A snapshot with what the store holds of it. */
export interface Side {
  readonly report: CoverageReport;
  readonly held: Held;
}

/** What the comparison of the engine says of two snapshots, as far as the step reads it. */
export interface Compared {
  readonly analysis: string;
  /** The components that are not the same, and those that are the same with a difference the comparison lists. */
  readonly components: readonly { readonly type: string; readonly fullName: string }[];
  /** The components one of the two holds and the other did not read. */
  readonly notRead: readonly { readonly type: string; readonly fullName: string }[];
}

/**
 * Holds the refresh against the whole snapshot, with the first snapshot to tell the refresh from the org. `refresh`
 * is the comparison of the whole snapshot with the refresh, `org` that of the first snapshot with the whole one.
 * Returns the lines, the differences that are the refresh's fault, and those of what the org changed between the first
 * and the whole snapshot, each as a short text that may be printed.
 */
export function heldAgainstWhole(
  log: PublicLog,
  snapshots: { readonly first: Side; readonly refresh: Side; readonly whole: Side },
  compared: { readonly refresh: Compared; readonly org: Compared },
  fixture: ReadonlySet<string>,
): { lines: string[]; faults: string[]; others: string[] } {
  const { first, refresh, whole } = snapshots;
  const faults: string[] = [];
  const others: string[] = [];
  const lines: string[] = [];
  const nameOf = (type: string, fullName: string): string | null =>
    fixture.has(idOf(type, fullName)) && log.clean(fullName) ? `${type} ${fullName}` : null;
  const fixturePaths = new Set(fixtureFiles().keys());
  const more = (count: number): string[] => (count > 0 ? [`${String(count)} more of the fixture project`] : []);

  // The files, by path and content.
  const paths = [...new Set([...refresh.held.files.keys(), ...whole.held.files.keys()])].sort();
  const differ = paths.filter((path) => refresh.held.files.get(path) !== whole.held.files.get(path));
  const ofTakenOver = differ.filter((path) => refresh.held.takenOverPaths.has(path));
  const retrieved = differ.filter((path) => !refresh.held.takenOverPaths.has(path));
  const alike = retrieved.filter((path) => first.held.files.get(path) === whole.held.files.get(path));
  const byOrg = retrieved.filter((path) => first.held.files.get(path) !== whole.held.files.get(path));
  lines.push(
    `Files: the refresh holds ${String(refresh.held.files.size)}, the whole snapshot ${String(whole.held.files.size)}. ${plural(differ.length, 'path differs in content or is held by one of them only', 'paths differ in content or are held by one of them only')}: ${String(ofTakenOver.length)} of components the refresh took over, ${String(alike.length)} that the first and the whole snapshot hold alike, ${String(byOrg.length)} that the org handed out otherwise in the first and the whole snapshot.`,
  );
  const shownPaths = (list: readonly string[]): string => {
    const named = list.filter((path) => fixturePaths.has(path) && log.clean(path));
    const rest = list.length - named.length;
    return [
      ...named.slice(0, SHOWN),
      ...more(named.length - SHOWN),
      ...(rest > 0 ? [`${plural(rest, 'path', 'paths')} outside the fixture project`] : []),
    ].join(', ');
  };
  if (ofTakenOver.length > 0) faults.push(`files of components the refresh took over: ${shownPaths(ofTakenOver)}`);
  if (alike.length > 0) faults.push(`files that the first and the whole snapshot hold alike: ${shownPaths(alike)}`);
  if (byOrg.length > 0) {
    others.push(`files the org handed out otherwise in the first and the whole snapshot: ${shownPaths(byOrg)}`);
  }

  // The coverage of each type and the status.
  const before = coverageOf(first.report);
  const after = coverageOf(whole.report);
  const ofRefresh = coverageOf(refresh.report);
  const types = [...new Set([...after.keys(), ...ofRefresh.keys()])]
    .sort()
    .filter((type) => after.get(type) !== ofRefresh.get(type));
  const typeName = (type: string): string => log.name(type) ?? 'a type whose name is not shown';
  lines.push(
    types.length === 0
      ? 'Coverage: each type is listed, retrieved and analysed as in the whole snapshot.'
      : `Coverage: ${plural(types.length, 'type differs', 'types differ')} from the whole snapshot: ${listed(types.map(typeName))}.`,
  );
  const ofDated = types.filter((type) => DATED_TYPES.includes(type));
  const coverageAlike = types.filter((type) => !DATED_TYPES.includes(type) && before.get(type) === after.get(type));
  const coverageByOrg = types.filter((type) => !DATED_TYPES.includes(type) && before.get(type) !== after.get(type));
  if (ofDated.length > 0) faults.push(`the coverage of ${listed(ofDated)}, which the refresh took over`);
  if (coverageAlike.length > 0) {
    faults.push(
      `the coverage of ${listed(coverageAlike.map(typeName))}, which the first and the whole snapshot have alike`,
    );
  }
  if (coverageByOrg.length > 0) {
    others.push(
      `the coverage of ${listed(coverageByOrg.map(typeName))}, which the first and the whole snapshot differ in`,
    );
  }
  const statuses = [refresh.report.snapshot.status, whole.report.snapshot.status].map(
    (status) => log.name(status) ?? 'a state that is not shown',
  );
  lines.push(`Status: the refresh is ${statuses[0] ?? ''}, the whole snapshot ${statuses[1] ?? ''}.`);
  if (refresh.report.snapshot.status !== whole.report.snapshot.status) {
    faults.push('the status, so that the run does not show what the two hold alike');
  }

  // What the analyses found.
  const found = (report: CoverageReport): string =>
    report.analysis === null
      ? 'nothing, since it was not analysed'
      : `${plural(report.analysis.components, 'component', 'components')} and ${plural(report.analysis.references, 'reference', 'references')}`;
  lines.push(`Analysis: of the refresh ${found(refresh.report)}, of the whole snapshot ${found(whole.report)}.`);
  if (refresh.report.analysis === null || whole.report.analysis === null) {
    faults.push('the analysis, which one of them does not have');
  } else if (
    compared.refresh.components.length === 0 &&
    (refresh.report.analysis.components !== whole.report.analysis.components ||
      refresh.report.analysis.references !== whole.report.analysis.references)
  ) {
    faults.push('the number of components or references the analyses found, where no component differs');
  }

  // The comparison of the engine: each component that is not the same in the two, by what its files mean, and each
  // that is the same where the analyses found other references, which is a difference too.
  const orgChanged = new Set(compared.org.components.map((one) => idOf(one.type, one.fullName)));
  const components = compared.refresh.components;
  const tookOver = components.filter((one) => refresh.held.takenOver.has(idOf(one.type, one.fullName)));
  const both = components.filter((one) => !refresh.held.takenOver.has(idOf(one.type, one.fullName)));
  const bothAlike = both.filter((one) => !orgChanged.has(idOf(one.type, one.fullName)));
  const bothByOrg = both.filter((one) => orgChanged.has(idOf(one.type, one.fullName)));
  const shownComponents = (list: readonly { readonly type: string; readonly fullName: string }[]): string => {
    const named = list.flatMap((one) => nameOf(one.type, one.fullName) ?? []);
    const byType = new Map<string, number>();
    for (const one of list) {
      if (nameOf(one.type, one.fullName) !== null) continue;
      const type = typeName(one.type);
      byType.set(type, (byType.get(type) ?? 0) + 1);
    }
    const counted = [...byType]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([type, count]) => `${type} ${String(count)}`);
    return [
      ...named.slice(0, SHOWN),
      ...more(named.length - SHOWN),
      ...(counted.length > 0 ? [`outside the fixture project ${counted.join(', ')}`] : []),
    ].join(', ');
  };
  lines.push(
    `Comparison: the org changed ${plural(orgChanged.size, 'component', 'components')} between the first and the whole snapshot${orgChanged.size === 0 ? '' : `: ${shownComponents(compared.org.components)}`}.`,
  );
  lines.push(
    components.length === 0
      ? 'Comparison: the engine finds no component that differs between the refresh and the whole snapshot.'
      : `Comparison: the engine finds ${plural(components.length, 'component that differs', 'components that differ')} between the refresh and the whole snapshot: ${String(tookOver.length)} the refresh took over, ${String(bothAlike.length)} both retrieved that the org did not change, ${String(bothByOrg.length)} both retrieved that the org changed.`,
  );
  if (tookOver.length > 0) faults.push(`components the refresh took over: ${shownComponents(tookOver)}`);
  if (bothAlike.length > 0) {
    faults.push(`components both retrieved that the org did not change: ${shownComponents(bothAlike)}`);
  }
  if (bothByOrg.length > 0)
    others.push(`components both retrieved that the org changed: ${shownComponents(bothByOrg)}`);
  if (compared.refresh.analysis !== 'compared') {
    lines.push('Comparison: the analyses of the two were not held against each other.');
    faults.push('the analyses, which the comparison did not hold against each other');
  }
  if (compared.refresh.notRead.length > 0) {
    lines.push(
      `Comparison: ${plural(compared.refresh.notRead.length, 'component is', 'components are')} held by one of them and not read by the other.`,
    );
    faults.push(`components one of them did not read: ${shownComponents(compared.refresh.notRead)}`);
  }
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
    waitUntilMs?: number;
  } = {},
): Promise<{ readonly abandoned: readonly Promise<unknown>[] }> {
  const abandoned: Promise<unknown>[] = [];
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return { abandoned };
  const started = Date.now();
  let zips: Awaited<ReturnType<typeof changeZips>>;
  try {
    zips = await changeZips(REFRESH_CHANGES);
  } catch {
    log.fail(['The changed files could not be made from the fixture project. Nothing was read or sent.']);
    return { abandoned };
  }
  const { changed, entries } = zips;
  const fixture = new Set(fixtureComponents().map((one) => idOf(one.type, one.fullName)));
  const known: Known = {
    fixture,
    entries,
    words: fixtureWords(),
    counted: `Components sent: ${String(sentOf(REFRESH_CHANGES).length)}. `,
  };

  let session: OrgSession;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
    log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was read or sent, because the login to the test org failed', error));
    return { abandoned };
  }

  const root = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-live-refresh-'));
  // The folder holds the metadata of the org. It is removed when this function ends, or when a snapshot it did not
  // wait for ends, and also when the process is ended on the way by an error nobody caught.
  const remove = (): void => {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  };
  process.once('exit', remove);
  writeFileSync(join(root, 'orglens.toml'), CONFIG);
  const database = workspacePaths(root).databaseFile;
  const waitUntilMs = options.waitUntilMs ?? WAIT_UNTIL_MS;

  /** Takes a snapshot of the test org, and says how it went. It is not waited for once `waitUntilMs` have passed. */
  const take = async (what: string, full: boolean): Promise<Taken | undefined> => {
    const at = Date.now();
    let planned: Taken['planned'];
    const marks: [string, number][] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const workspace = await openWorkspace({ root, env });
      const snapshot = workspace.snapshot(SOURCE_NAME, {
        full,
        crossCheck: false,
        onProgress: (event) => {
          if (event.step === 'planned') planned = event;
          // The first event of each step, and the last of the listing (`PARTS`).
          const known = marks.find(([step]) => step === event.step);
          if (known === undefined) marks.push([event.step, Date.now()]);
          else if (event.step === 'listing') known[1] = Date.now();
        },
      });
      const late = new Promise<'late'>((resolve) => {
        timer = setTimeout(
          () => {
            resolve('late');
          },
          Math.max(0, started + waitUntilMs - at),
        );
      });
      const report = await Promise.race([snapshot, late]);
      if (report === 'late') {
        // Its end no longer matters, also where it fails.
        abandoned.push(snapshot.catch(() => undefined));
        log.fail([
          `${what} did not end within ${minutes(waitUntilMs)} of the start of the step. It was not waited for, so that the files are sent back in time.`,
        ]);
        return undefined;
      }
      const end = Date.now();
      const ms = end - at;
      const status = log.name(report.snapshot.status) ?? 'in a state that is not shown';
      log.say(
        `${what}, snapshot #${String(report.snapshot.id)}, is ${status} after ${seconds(ms)} s. ` +
          (planned === undefined
            ? 'Its chunks are not known.'
            : `The org lists ${plural(planned.components, 'component', 'components')}. ` +
              (planned.refreshes === null
                ? `They were retrieved in ${plural(planned.chunks, 'chunk', 'chunks')}.`
                : `It refreshes snapshot #${String(planned.refreshes)}: ${String(planned.takenOver)} of them were taken over, the others retrieved in ${plural(planned.chunks, 'chunk', 'chunks')}.`) +
              ` ${sizedBy(report)}`),
      );
      log.say(`Its time: ${partsOf(marks, at, end)}.`);
      return { report, planned, ms };
    } catch (error) {
      log.fail(failureLines(log, `${what} did not end`, error));
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };

  /** Reads what the store holds, or says that it could not. */
  const reading = async <T>(what: string, work: (store: Store) => T | Promise<T>): Promise<T | undefined> => {
    try {
      const store = openStore({ path: database, readOnly: true });
      try {
        return await work(store);
      } finally {
        store.close();
      }
    } catch (error) {
      log.fail(failureLines(log, what, error));
      return undefined;
    }
  };

  try {
    log.say(
      'A refresh of a snapshot of the test org after components of the fixture project changed (decision records 0106, 0133, 0174 and 0176)',
    );
    for (const one of REFRESH_CHANGES) log.say(`- ${one.type} ${one.fullName} (${one.path}): ${one.what}.`);

    const first = await take('The first snapshot', false);
    if (first === undefined) return { abandoned };
    // The org must hold them as the repository does: otherwise a run before stopped between its two deploys.
    const before = await reading('The first snapshot could not be read', (store) =>
      changedFilesOf(store, first.report.snapshot.id),
    );
    if (before === undefined) return { abandoned };
    const absent = REFRESH_CHANGES.filter((one) => !before.has(one.path)).map((one) => `${one.type} ${one.fullName}`);
    const already = REFRESH_CHANGES.filter((one) => before.get(one.path)?.includes(one.marker) === true).map(
      (one) => `${one.type} ${one.fullName}`,
    );
    if (absent.length > 0 || already.length > 0) {
      log.fail([
        ...(absent.length > 0 ? [`The first snapshot does not hold ${listed(absent)}.`] : []),
        ...(already.length > 0
          ? [
              `The test org holds the change of ${listed(already)} already: a run before this one stopped between its two deploys.`,
            ]
          : []),
        'Nothing was sent. Deploy the fixture project again (the step "deploy").',
      ]);
      return { abandoned };
    }
    const sendUntilMs = options.sendUntilMs ?? SEND_UNTIL_MS;
    if (Date.now() - started >= sendUntilMs) {
      log.fail([
        `Nothing was sent: ${minutes(sendUntilMs)} have passed since the start of the step, and the deploys and two more snapshots need the rest of its time limit.`,
      ]);
      return { abandoned };
    }

    // The components changed. Whatever becomes of this deploy and of the snapshots after it, the files are sent back.
    const limits = { ...options, deployMs: options.deployMs ?? DEPLOY_MS };
    let sent: Awaited<ReturnType<typeof deploy>> = undefined;
    try {
      sent = await deploy(log, session.connection.metadata, changed, 'the changed files', known, limits);
    } catch (error) {
      log.fail(failureLines(log, 'The deploy of the changed files did not end', error));
    }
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

    // The login of the first deploy may have expired while the snapshots ran, and it cannot be renewed: a new one.
    let fresh = session;
    try {
      fresh = await connectToOrg(SOURCE, undefined, env);
      log.forbid(fresh.instanceUrl, fresh.orgId, fresh.orgId.slice(0, 15), fresh.username);
    } catch {
      log.say('The login again before the deploy back failed, so that deploy uses the first login.');
    }
    let sentBack: Awaited<ReturnType<typeof deploy>> = undefined;
    try {
      sentBack = await deploy(
        log,
        fresh.connection.metadata,
        zips.back,
        'the files as the repository holds them',
        known,
        limits,
      );
    } catch (error) {
      log.fail(failureLines(log, 'The deploy of the files as the repository holds them did not end', error));
    }
    if (sentBack?.succeeded !== true) {
      log.fail([
        ...(sentBack === undefined ? [] : [...sentBack.lines, ...failureLinesOf(log, sentBack.failures, known)]),
        sent?.succeeded === false
          ? 'The deploy of the changed files was refused as a whole, so the test org holds the files as the repository does.'
          : 'The test org may still hold the changed files. Deploy the fixture project again (the step "deploy").',
      ]);
    } else {
      for (const line of sentBack.lines) log.say(line);
    }
    if (refresh === undefined || whole === undefined) return { abandoned };

    // What the refresh took over, and the changed components.
    log.say('');
    const refreshed = refresh.report.issues.find((issue) => issue.code === 'SNAPSHOT_REFRESHED');
    if (refresh.report.snapshot.refreshedFrom !== first.report.snapshot.id || refreshed === undefined) {
      const notRefreshed = refresh.report.issues.find((issue) => issue.code === 'SNAPSHOT_NOT_REFRESHED');
      const given = notRefreshed?.details['reason'];
      const reason = typeof given === 'string' ? NOT_REFRESHED[given] : undefined;
      log.fail([
        `The second snapshot did not refresh the first${reason === undefined ? '' : `: ${reason}`}. Nothing is held against the whole snapshot.`,
      ]);
      return { abandoned };
    }
    const types = Object.entries((refreshed.details['types'] ?? {}) as Record<string, unknown>).map(
      ([type, count]) => `${log.name(type) ?? 'a type whose name is not shown'} ${log.count(count)}`,
    );
    log.say(
      `The refresh took over ${plural(refresh.report.snapshot.takenOver, 'component', 'components')}${types.length === 0 ? '' : ` (${types.join(', ')})`}. It took ${seconds(refresh.ms)} s, the whole snapshot ${seconds(whole.ms)} s.`,
    );

    const ids = {
      first: first.report.snapshot.id,
      refresh: refresh.report.snapshot.id,
      whole: whole.report.snapshot.id,
    };
    const held = await reading('The three snapshots could not be read', async (store) => ({
      first: await heldOf(store, ids.first),
      refresh: await heldOf(store, ids.refresh),
      whole: await heldOf(store, ids.whole),
      texts: changedFilesOf(store, ids.refresh),
    }));
    if (held === undefined) return { abandoned };

    const missed: string[] = [];
    for (const one of REFRESH_CHANGES) {
      const id = idOf(one.type, one.fullName);
      const takenOver = held.refresh.takenOver.has(id);
      const holdsChange = held.texts.get(one.path)?.includes(one.marker) === true;
      const asWhole = held.refresh.files.get(one.path) === held.whole.files.get(one.path);
      log.say(
        `- ${one.type} ${one.fullName}: ${takenOver ? 'taken over' : 'retrieved'}; its file ${holdsChange ? 'holds' : 'does not hold'} the change, and ${asWhole ? 'is the same as' : 'differs from'} the whole snapshot.`,
      );
      if (takenOver || !holdsChange || !asWhole) missed.push(`${one.type} ${one.fullName}`);
    }
    // Every other component of the fixture project of the types a refresh takes over kept its id and its date.
    const unchanged = fixtureComponents().filter(
      (one) =>
        DATED_TYPES.includes(one.type) &&
        !REFRESH_CHANGES.some((change) => change.type === one.type && change.fullName === one.fullName),
    );
    const notTakenOver = unchanged.filter((one) => !held.refresh.takenOver.has(idOf(one.type, one.fullName)));
    log.say(
      `Of the other ${plural(unchanged.length, 'component', 'components')} of the fixture project of the types a refresh takes over, the refresh took over ${String(unchanged.length - notTakenOver.length)}.`,
    );

    let compared: { refresh: Compared; org: Compared };
    try {
      const workspace = await openWorkspace({ root, env });
      const subset = (report: Compared): Compared => ({
        analysis: report.analysis,
        components: report.components.map(({ type, fullName }) => ({ type, fullName })),
        notRead: report.notRead.map(({ type, fullName }) => ({ type, fullName })),
      });
      compared = {
        refresh: subset(
          await workspace.compare(
            { source: SOURCE_NAME, snapshot: ids.whole },
            { source: SOURCE_NAME, snapshot: ids.refresh },
          ),
        ),
        org: subset(
          await workspace.compare(
            { source: SOURCE_NAME, snapshot: ids.first },
            { source: SOURCE_NAME, snapshot: ids.whole },
          ),
        ),
      };
    } catch (error) {
      log.fail(failureLines(log, 'The refresh was not compared with the whole snapshot', error));
      return { abandoned };
    }
    const { lines, faults, others } = heldAgainstWhole(
      log,
      {
        first: { report: first.report, held: held.first },
        refresh: { report: refresh.report, held: held.refresh },
        whole: { report: whole.report, held: held.whole },
      },
      compared,
      fixture,
    );
    log.say('');
    for (const line of lines) log.say(line);

    if (refresh.report.snapshot.takenOver === 0) {
      log.fail(['The refresh took nothing over, so the run does not show a refresh at work.']);
    } else if (notTakenOver.length > 0) {
      const names = notTakenOver.flatMap((one) => (log.clean(one.fullName) ? [`${one.type} ${one.fullName}`] : []));
      log.say(
        `::warning::The refresh retrieved ${plural(notTakenOver.length, 'component', 'components')} of the fixture project that did not change, of the types it takes over${names.length === 0 ? '' : `: ${listed(names.slice(0, SHOWN))}`}. The org listed ${notTakenOver.length === 1 ? 'it' : 'them'} with another id or date than in the first snapshot.`,
      );
    }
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
        `::warning::The refresh holds what the whole snapshot holds where the org did not change anything between the first and the whole snapshot. Where it did, the run does not show pass mark 4: ${others.join('; ')}.`,
      );
    }
    if (!log.failed && others.length === 0) {
      log.say('The refresh holds what the whole snapshot holds (pass mark 4 of Phase 4).');
    }
    return { abandoned };
  } finally {
    if (abandoned.length === 0) {
      process.off('exit', remove);
      remove();
    } else {
      void Promise.allSettled(abandoned).then(() => {
        process.off('exit', remove);
        remove();
      });
    }
  }
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    if (given.length > 0) {
      log.fail(['The tool that refreshes a snapshot of the test org takes no argument. Nothing was read or sent.']);
      return;
    }
    const { abandoned } = await refreshOrg(log);
    // A snapshot that was not waited for would hold the process until the time limit of the step. Its lines are on
    // their way within 5 seconds.
    if (abandoned.length > 0) setTimeout(() => process.exit(1), 5_000).unref();
  });
}
