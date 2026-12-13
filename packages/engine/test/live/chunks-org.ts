/**
 * A step of the live-org workflow: measures what the chunks of a snapshot change in what the test org hands out (the
 * point "What a chunk changes" of work package 1 of the plan of the correctness gate, decision records 0154 and 0161).
 *
 * It takes three whole snapshots of the test org, in a folder that is removed when the step ends: the first and the
 * third with the chunks a snapshot plans, the second with chunks of a smaller weight (`SMALL_WEIGHT`), so that its
 * retrieves ask for the same components in other company. Each plans its chunks by the estimates of the types, not by
 * the sizes of the snapshot before it (`sizedChunks`, decision record 0165), so that the first and the third ask for
 * the same components in the same retrieves. None of them asks the Dependency API. Each asks the org to
 * describe its objects and is analysed, as every snapshot of an org is.
 *
 * The comparison of the engine (`orglens compare`) then holds the second against the first and against the third, and
 * the first against the third. A component that the second holds otherwise than both others, which hold it alike,
 * differs for the chunks alone: the org handed it out otherwise where its retrieve asked for other components with
 * it. A component that the first and the third hold otherwise differs for the org, which handed it out otherwise with
 * the same chunks. The step prints both by type, with the number of differences of their files and what
 * `retrieveDependent` of the comparison counts. A component that the second snapshot lacks, or alone holds, where the
 * first and the third agree, is set apart by the comparison as not read: the step counts it apart from what is not
 * read otherwise. It warns of a type of which a component differs for the chunks alone where `retrieveDependent` does
 * not count it: a type outside `RETRIEVE_DEPENDENT_TYPES`, one that comes or goes outside `RETRIEVE_DEPENDENT_PARTS`,
 * or a translation where each snapshot retrieved its translations again with what they translate, which the comparison
 * then does not count (decision record 0161). It measures, and fails only where a snapshot cannot be taken or the
 * comparison cannot be made.
 *
 * What is printed follows the rule of `public-log.ts`: times, numbers and names of metadata types. No component is
 * named.
 *
 * No snapshot is started once 40 minutes have passed since the start of the step, and none is waited for once 50 have,
 * within the 60 minutes of the step in the workflow. A snapshot that is not waited for goes on until the process ends,
 * 5 seconds after the last line was sent.
 *
 *   node --no-warnings packages/engine/test/live/chunks-org.ts
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ComparisonReport } from '../../src/api/compare.ts';
import { workspacePaths } from '../../src/api/layout.ts';
import { takeOrgSnapshot, type SnapshotProgress } from '../../src/api/org-snapshot.ts';
import { openWorkspace } from '../../src/api/workspace.ts';
import { DEFAULT_CHUNK_WEIGHT, RETRIEVE_DEPENDENT_PARTS, RETRIEVE_DEPENDENT_TYPES } from '../../src/sources/chunks.ts';
import { connectToOrg } from '../../src/sources/org.ts';
import { nodeSqliteDriver } from '../../src/store/node-sqlite.ts';
import { openStore } from '../../src/store/open.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, loginEnvironment, SOURCE, SOURCE_NAME } from './test-org.ts';

/**
 * The weight of the chunks of the second snapshot. The test org listed 1,796 components in runs 45 and 46, which a
 * weight of 3,000 put into 2 chunks: this one puts them into more.
 */
export const SMALL_WEIGHT = 1_000;
/** No snapshot is started once this much time has passed since the start of the step. */
const START_UNTIL_MS = 40 * 60_000;
/** No snapshot is waited for once this much time has passed. */
const WAIT_UNTIL_MS = 50 * 60_000;

const CONFIG = `schema_version = 1\n\n[sources.${SOURCE_NAME}]\nkind = "org"\n`;

const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);
const minutes = (ms: number): string => plural(Math.round(ms / 60_000), 'minute', 'minutes');

/** What the step reads of a comparison of two of its snapshots. */
export type Compared = Pick<ComparisonReport, 'components' | 'notRead' | 'retrieveDependent'>;

/** Each type with how many of the given components are of it, sorted, as `Type 2, Other 1`, with no name shown. */
function byType(log: PublicLog, types: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([type, count]) => `${log.name(type) ?? 'a type not shown'} ${String(count)}`)
    .join(', ');
}

/**
 * Holds the three comparisons against each other: `first` holds the second snapshot against the first, `third` the
 * second against the third, and `org` the third against the first. Returns the lines to print, and the types that
 * differed for the chunks alone and that the comparison does not count as translations.
 */
export function chunksAgainst(
  log: PublicLog,
  compared: { readonly first: Compared; readonly third: Compared; readonly org: Compared },
): { lines: string[]; unlisted: string[] } {
  const keys = (report: Compared): Set<string> =>
    new Set(report.components.filter((one) => one.change !== 'same').map((one) => one.key));
  const fromFirst = keys(compared.first);
  const fromThird = keys(compared.third);
  const byOrg = keys(compared.org);
  const chunks = compared.first.components.filter(
    (one) => fromFirst.has(one.key) && fromThird.has(one.key) && !byOrg.has(one.key),
  );
  // What a comparison sets apart as not read, by key, with the side that holds it.
  const notReadOf = (report: Compared): Map<string, { type: string; heldBy: string }> =>
    new Map(report.notRead.map((one) => [one.key, { type: one.type, heldBy: one.heldBy }]));
  const notReadFirst = notReadOf(compared.first);
  const notReadThird = notReadOf(compared.third);
  const notReadOrg = notReadOf(compared.org);
  // The second snapshot lacks it, or alone holds it, in both comparisons with it, and the first and the third agree.
  const notReadChunks = [...notReadFirst].filter(
    ([key, one]) => notReadThird.get(key)?.heldBy === one.heldBy && !notReadOrg.has(key),
  );
  const ofChunks = new Set(notReadChunks.map(([key]) => key));
  const notReadOther = new Map([...notReadFirst, ...notReadThird, ...notReadOrg].filter(([key]) => !ofChunks.has(key)));
  const other = [...new Set([...fromFirst, ...fromThird])].filter(
    (key) =>
      !byOrg.has(key) && !(fromFirst.has(key) && fromThird.has(key)) && !notReadOther.has(key) && !ofChunks.has(key),
  );
  const differencesOf = (components: Compared['components']): number =>
    components.reduce((sum, one) => sum + one.files.reduce((inFiles, file) => inFiles + file.differences.length, 0), 0);
  const differences = differencesOf(chunks);
  const comesOrGoes = chunks.filter((one) => one.change !== 'changed').length;
  const lines: string[] = [];
  lines.push(
    chunks.length === 0
      ? 'No component differs for the chunks alone: the second snapshot holds each component as the first or the third does.'
      : `${plural(chunks.length, 'component differs', 'components differ')} for the chunks alone, ${plural(differences, 'difference', 'differences')} of ${chunks.length === 1 ? 'its' : 'their'} files in all: the second snapshot holds ${chunks.length === 1 ? 'it' : 'them'} otherwise than the first and the third, which hold ${chunks.length === 1 ? 'it' : 'them'} alike. By type: ${byType(
          log,
          chunks.map((one) => one.type),
        )}.${comesOrGoes > 0 ? ` Of them, ${String(comesOrGoes)} ${comesOrGoes === 1 ? 'is' : 'are'} held by one side only.` : ''}`,
  );
  const counted = compared.first.retrieveDependent;
  lines.push(
    counted.length === 0
      ? 'The comparison of the first and the second snapshot counts no translation that differs.'
      : `The comparison of the first and the second snapshot counts translations that differ, which may differ for the chunks alone: ${counted.map((one) => `${log.name(one.type) ?? 'a type not shown'} ${String(one.components)}`).join(', ')}.`,
  );
  const ofOrg = compared.org.components.filter((one) => one.change !== 'same');
  lines.push(
    ofOrg.length === 0
      ? 'The first and the third snapshot, whose chunks were planned alike, hold every component alike.'
      : `The org handed out ${plural(ofOrg.length, 'component', 'components')} otherwise in the first and the third snapshot, whose chunks were planned alike, ${plural(differencesOf(ofOrg), 'difference', 'differences')} of ${ofOrg.length === 1 ? 'its' : 'their'} files in all. By type: ${byType(
          log,
          ofOrg.map((one) => one.type),
        )}.`,
  );
  if (other.length > 0) {
    lines.push(
      `${plural(other.length, 'component differs', 'components differ')} between the second snapshot and only one of the other two, which hold ${other.length === 1 ? 'it' : 'them'} alike as far as the comparison tells and both read ${other.length === 1 ? 'it' : 'them'}.`,
    );
  }
  if (notReadChunks.length > 0) {
    lines.push(
      `${plural(notReadChunks.length, 'component is', 'components are')} not compared for the chunks alone: the second snapshot lacks ${notReadChunks.length === 1 ? 'it' : 'them'}, or alone holds ${notReadChunks.length === 1 ? 'it' : 'them'}, where the first and the third agree, and the comparison sets ${notReadChunks.length === 1 ? 'it' : 'them'} apart as not read. By type: ${byType(
        log,
        notReadChunks.map(([, one]) => one.type),
      )}.`,
    );
  }
  if (notReadOther.size > 0) {
    lines.push(
      `${plural(notReadOther.size, 'component is', 'components are')} not compared otherwise, held by one snapshot and not read by another. By type: ${byType(
        log,
        [...notReadOther.values()].map((one) => one.type),
      )}.`,
    );
  }
  // A component that `retrieveDependent` does not count: of a type outside the list, one that comes or goes and is no
  // part of the list, or a translation where both snapshots retrieved their translations again with what they
  // translate, and the comparison counts none (decision record 0161).
  const countedTypes = new Set(counted.map((one) => one.type));
  const uncounted = chunks.filter(
    (one) =>
      !RETRIEVE_DEPENDENT_TYPES.has(one.type) ||
      !countedTypes.has(one.type) ||
      (one.change !== 'changed' && !RETRIEVE_DEPENDENT_PARTS.has(one.type)),
  );
  const unlisted = [...new Set(uncounted.map((one) => one.type))];
  return { lines, unlisted: unlisted.sort() };
}

export async function chunksOrg(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    tmp?: string;
    smallWeight?: number;
    startUntilMs?: number;
    waitUntilMs?: number;
  } = {},
): Promise<{ readonly abandoned: readonly Promise<unknown>[] }> {
  const abandoned: Promise<unknown>[] = [];
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return { abandoned };
  const started = Date.now();
  try {
    const session = await connectToOrg(SOURCE, undefined, env);
    log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was read, because the login to the test org failed', error));
    return { abandoned };
  }

  const root = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-live-chunks-'));
  // The folder holds the metadata of the org. It is removed when this function ends, or when a snapshot it did not
  // wait for ends, and also when the process is ended on the way by an error nobody caught.
  const remove = (): void => {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  };
  process.once('exit', remove);
  writeFileSync(join(root, 'orglens.toml'), CONFIG);
  const paths = workspacePaths(root);
  mkdirSync(paths.dataDir, { recursive: true });
  const smallWeight = options.smallWeight ?? SMALL_WEIGHT;
  const startUntilMs = options.startUntilMs ?? START_UNTIL_MS;
  const waitUntilMs = options.waitUntilMs ?? WAIT_UNTIL_MS;

  /** Takes a whole snapshot of the test org with chunks of the given weight. Returns its number, or nothing. */
  const take = async (what: string, weight: number): Promise<number | undefined> => {
    const at = Date.now();
    if (at - started >= startUntilMs) {
      log.fail([`${what} was not taken: ${minutes(startUntilMs)} have passed since the start of the step.`]);
      return undefined;
    }
    let planned: Extract<SnapshotProgress, { step: 'planned' }> | undefined;
    let retrieved: Extract<SnapshotProgress, { step: 'retrieved' }> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const snapshot = takeOrgSnapshot({
        paths,
        source: SOURCE,
        linked: undefined,
        env,
        openStore: () => openStore({ path: paths.databaseFile, driver: nodeSqliteDriver }),
        full: true,
        crossCheck: false,
        onProgress: (event) => {
          if (event.step === 'planned') planned = event;
          if (event.step === 'retrieved') retrieved = event;
        },
        tuning: { chunkWeight: weight, sizedChunks: false },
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
        log.fail([`${what} did not end within ${minutes(waitUntilMs)} of the start of the step.`]);
        return undefined;
      }
      const status = log.name(report.snapshot.status) ?? 'in a state that is not shown';
      log.say(
        `${what}, snapshot #${String(report.snapshot.id)}, is ${status} after ${seconds(Date.now() - at)} s. ` +
          (planned === undefined
            ? 'Its chunks are not known.'
            : `The org lists ${plural(planned.components, 'component', 'components')}, retrieved in ${plural(planned.chunks, 'chunk', 'chunks')} of a weight of ${String(weight)} at most${retrieved !== undefined && retrieved.chunks > planned.chunks ? `, ${String(retrieved.chunks)} after the splits of failed retrieves` : ''}.`),
      );
      return report.snapshot.id;
    } catch (error) {
      log.fail(failureLines(log, `${what} did not end`, error));
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    log.say(
      'What the chunks of a snapshot change in what the test org hands out (decision records 0154 and 0161): three whole snapshots, the second with smaller chunks.',
    );
    const first = await take('The first snapshot', DEFAULT_CHUNK_WEIGHT);
    if (first === undefined) return { abandoned };
    const second = await take('The second snapshot', smallWeight);
    if (second === undefined) return { abandoned };
    const third = await take('The third snapshot', DEFAULT_CHUNK_WEIGHT);
    if (third === undefined) return { abandoned };

    let compared: { first: Compared; third: Compared; org: Compared };
    try {
      const workspace = await openWorkspace({ root, env });
      const side = (snapshot: number): { source: string; snapshot: number } => ({ source: SOURCE_NAME, snapshot });
      compared = {
        first: await workspace.compare(side(first), side(second)),
        third: await workspace.compare(side(third), side(second)),
        org: await workspace.compare(side(first), side(third)),
      };
    } catch (error) {
      log.fail(failureLines(log, 'The snapshots were not compared', error));
      return { abandoned };
    }
    const { lines, unlisted } = chunksAgainst(log, compared);
    log.say('');
    for (const line of lines) log.say(line);
    if (unlisted.length > 0) {
      log.say(
        `::warning::Components of ${unlisted.map((type) => log.name(type) ?? 'a type not shown').join(', ')} differed for the chunks alone where the comparison does not count them as differences that may come from the chunks (RETRIEVE_DEPENDENT_TYPES and RETRIEVE_DEPENDENT_PARTS, decision records 0154 and 0161).`,
      );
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
      log.fail(['The tool that measures the chunks of the test org takes no argument. Nothing was read.']);
      return;
    }
    const { abandoned } = await chunksOrg(log);
    // A snapshot that was not waited for would hold the process until the time limit of the step. Its lines are on
    // their way within 5 seconds.
    if (abandoned.length > 0) setTimeout(() => process.exit(1), 5_000).unref();
  });
}
