/**
 * A step of the live-org workflow: measures which dates of change the listing of the test org moves when a component
 * changes, for decision record 0106 (work package 2 of Phase 4).
 *
 * A refresh of a snapshot retrieves what the org lists with another date of change than before, and trusts the date
 * only for the types where the test org shows that it moves (record 0106). Nothing in the test org changes otherwise,
 * so this step changes five files of the fixture project there and puts them back:
 *
 * 1. It lists the org as a snapshot does (`takeInventory`).
 * 2. It deploys the five files changed, and lists the org again.
 * 3. It deploys the five files as the repository holds them, and lists the org a third time.
 *
 * The five files, and why each:
 *
 * - `classes/InvoiceService.cls`, a comment line at its end: code, a component of its own, the most common change.
 * - `objects/Invoice__c/fields/Amount__c.field-meta.xml`, its label: a field, a part of a custom object. Whether the
 *   date of the object moves with it is measured too.
 * - `objects/Account/fields/Credit_Limit__c.field-meta.xml`, its label: a field of a standard object. Record 0106
 *   expects that the date of a standard object does not follow its fields `[unverified]`.
 * - `objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml`, its error message: a part of
 *   an object that is not a field. Objects are most of an org, and a part comes with its object in a retrieve.
 * - `lwc/invoiceBadge/invoiceBadge.js`, a comment line at its end: one file of a bundle of several files.
 *
 * No flow is among them, since every deploy of a flow leaves a version of it in the org, and no profile or permission
 * set, since a snapshot retrieves those every time (record 0105). The Salesforce library writes the two fields and the
 * rule into the file of their object, with what the object's own file holds; the manifest names only the five.
 *
 * Both deploys run no test, all or nothing, as the deploy of the fixture project does, and each may take 10 minutes:
 * the step has 40 in the workflow. The second one is sent whatever became of the first, so that the org holds the
 * project as before. If the step stops in between, the next deploy of the fixture project puts the files back.
 *
 * What is printed follows the rule of `public-log.ts`: of the listing, for each type how many components the org
 * lists, how many have a date of change, and how many dates moved; of a component of the fixture project, its name
 * and whether its date moved. No date is printed, and no name of a component that is not of the fixture project.
 *
 * The step fails when the org cannot be listed, does not list the five components, or a deploy fails. It ends with a
 * warning where the date of one of the five did not move with a deploy that changed it.
 *
 *   node --no-warnings packages/engine/test/live/measure-dates.ts
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { takeInventory, type Inventory } from '../../src/sources/inventory.ts';
import { loadSourceLibrary } from '../../src/sources/library.ts';
import { metadataApi, MetadataRequestError, type MetadataApi } from '../../src/sources/metadata-api.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import { changedOnce, codeOf, deploy, failureLinesOf, fixtureWords, type Known } from './deploy-fixture.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, FIXTURE_DIR, FIXTURE_PROJECT, fixtureComponents, loginEnvironment, SOURCE } from './test-org.ts';

/** At most this many names are printed of one list. */
const SHOWN = 40;
/** How long one of the two deploys may take. Five components take seconds; the step has 40 minutes. */
const DEPLOY_MS = 10 * 60_000;

/** What a changed file says of itself. */
const NOTE =
  'Changed by the step "dates" of the live-org workflow, which sends the file back as the repository holds it.';

/** One of the five files: the component it is of, its path below `main/default`, why it is one, and its change. */
export interface Change {
  readonly type: string;
  readonly fullName: string;
  readonly path: string;
  readonly why: string;
  readonly what: string;
  readonly change: (text: string) => string;
}

const appended = (text: string): string => `${text}${text.endsWith('\n') ? '' : '\n'}// ${NOTE}\n`;

export const CHANGES: readonly Change[] = [
  {
    type: 'ApexClass',
    fullName: 'InvoiceService',
    path: 'classes/InvoiceService.cls',
    why: 'code, a component of its own',
    what: 'a comment line is added at its end',
    change: appended,
  },
  {
    type: 'CustomField',
    fullName: 'Invoice__c.Amount__c',
    path: 'objects/Invoice__c/fields/Amount__c.field-meta.xml',
    why: 'a field of a custom object',
    what: 'its label is changed',
    change: (text) => changedOnce(text, '<label>Amount</label>', '<label>Amount (changed)</label>', 'Amount__c'),
  },
  {
    type: 'CustomField',
    fullName: 'Account.Credit_Limit__c',
    path: 'objects/Account/fields/Credit_Limit__c.field-meta.xml',
    why: 'a field of a standard object',
    what: 'its label is changed',
    change: (text) =>
      changedOnce(text, '<label>Credit Limit</label>', '<label>Credit Limit (changed)</label>', 'Credit_Limit__c'),
  },
  {
    type: 'ValidationRule',
    fullName: 'Invoice__c.Paid_Requires_Paid_Date',
    path: 'objects/Invoice__c/validationRules/Paid_Requires_Paid_Date.validationRule-meta.xml',
    why: 'a part of an object that is not a field',
    what: 'its error message is changed',
    change: (text) =>
      changedOnce(
        text,
        '<errorMessage>A paid invoice needs a paid date.</errorMessage>',
        '<errorMessage>A paid invoice needs a paid date (changed).</errorMessage>',
        'Paid_Requires_Paid_Date',
      ),
  },
  {
    type: 'LightningComponentBundle',
    fullName: 'invoiceBadge',
    path: 'lwc/invoiceBadge/invoiceBadge.js',
    why: 'one file of a bundle of several files',
    what: 'a comment line is added at its end',
    change: appended,
  },
];

/** The objects of the changed parts, whose dates are watched as well. */
export const PARENTS: readonly string[] = ['Invoice__c', 'Account'];

const idOf = (type: string, fullName: string): string => `${type}:${fullName}`;
const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const listed = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
const seconds = (ms: number): string => (ms / 1000).toFixed(1);

/** The members a manifest names, as `Type:FullName`, sorted. */
export function membersOf(manifest: string): string[] {
  const members: string[] = [];
  for (const [, inner = ''] of manifest.matchAll(/<types>([^]*?)<\/types>/g)) {
    const type = /<name>([^<]*)<\/name>/.exec(inner)?.[1] ?? '';
    for (const [, name = ''] of inner.matchAll(/<members>([^<]*)<\/members>/g)) members.push(idOf(type, name));
  }
  return members.sort();
}

/**
 * The two zip files: the five files changed, and as the repository holds them. Both are made before the login, so
 * that a project that does not fit fails before anything is sent.
 */
export async function changeZips(): Promise<{ changed: Buffer; back: Buffer; entries: Set<string> }> {
  const { ComponentSet, MetadataConverter } = await loadSourceLibrary();
  const project = JSON.parse(readFileSync(join(FIXTURE_PROJECT, 'sfdx-project.json'), 'utf8')) as {
    sourceApiVersion?: string;
  };
  const expected = CHANGES.map((one) => idOf(one.type, one.fullName)).sort();
  const zipOf = async (dir: string): Promise<{ zip: Buffer; entries: string[] }> => {
    const set = ComponentSet.fromSource({ fsPaths: CHANGES.map((one) => join(dir, 'main/default', one.path)) });
    if (project.sourceApiVersion !== undefined) {
      set.apiVersion = project.sourceApiVersion;
      set.sourceApiVersion = project.sourceApiVersion;
    }
    const converted = await new MetadataConverter().convert(set, 'metadata', { type: 'zip' });
    if (converted.zipBuffer === undefined) throw new Error('The five files could not be converted.');
    const archive = await JSZip.loadAsync(converted.zipBuffer);
    const named = membersOf((await archive.file('package.xml')?.async('string')) ?? '');
    if (named.join('\n') !== expected.join('\n')) throw new Error('The manifest does not name the five components.');
    return { zip: converted.zipBuffer, entries: Object.keys(archive.files) };
  };
  const back = await zipOf(FIXTURE_DIR);
  const copy = mkdtempSync(join(tmpdir(), 'orglens-dates-'));
  try {
    cpSync(FIXTURE_DIR, copy, { recursive: true });
    for (const one of CHANGES) {
      const file = join(copy, 'main/default', one.path);
      writeFileSync(file, one.change(readFileSync(file, 'utf8')));
    }
    const changed = await zipOf(copy);
    return { changed: changed.zip, back: back.zip, entries: new Set([...changed.entries, ...back.entries]) };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** A listing of the org: each component, as `Type:FullName`, with its id and its date of change. */
type Listing = ReadonlyMap<string, { readonly type: string; readonly id: string | null; readonly at: string | null }>;

const listingOf = (inventory: Inventory): Listing =>
  new Map(
    inventory.items.map((item) => [
      idOf(item.type, item.fullName),
      { type: item.type, id: item.id, at: item.lastModifiedAt },
    ]),
  );

/** What moved between two listings, per type, and the components of the fixture project whose date moved. */
export interface Moves {
  readonly types: ReadonlyMap<string, { listed: number; moved: number; newId: number; added: number; gone: number }>;
  /** The components whose date moved, as `Type:FullName`, sorted. */
  readonly moved: readonly string[];
}

export function movesOf(before: Listing, after: Listing): Moves {
  const types = new Map<string, { listed: number; moved: number; newId: number; added: number; gone: number }>();
  const row = (type: string): { listed: number; moved: number; newId: number; added: number; gone: number } => {
    let found = types.get(type);
    if (found === undefined) {
      found = { listed: 0, moved: 0, newId: 0, added: 0, gone: 0 };
      types.set(type, found);
    }
    return found;
  };
  const moved: string[] = [];
  for (const [id, now] of after) {
    const counts = row(now.type);
    counts.listed += 1;
    const then = before.get(id);
    if (then === undefined) {
      counts.added += 1;
      continue;
    }
    if (then.at !== now.at) {
      counts.moved += 1;
      moved.push(id);
    }
    if (then.id !== now.id) counts.newId += 1;
  }
  for (const [id, then] of before) if (!after.has(id)) row(then.type).gone += 1;
  return { types, moved: moved.sort() };
}

/** Lines of a table: the columns are as wide as their widest cell. */
function table(rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = [];
  for (const row of rows) row.forEach((cell, index) => (widths[index] = Math.max(widths[index] ?? 0, cell.length)));
  return rows.map((row) =>
    row
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join('  ')
      .trimEnd(),
  );
}

/** The lines about what moved between two listings. */
export function moveLines(log: PublicLog, title: string, moves: Moves, isFixture: (id: string) => boolean): string[] {
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const rows = [...moves.types]
    .filter(([, counts]) => counts.moved + counts.newId + counts.added + counts.gone > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, counts]) => {
      const fixture = moves.moved.filter((id) => id.startsWith(`${type}:`) && isFixture(id)).length;
      return [
        shown(type),
        String(counts.listed),
        String(counts.moved),
        String(fixture),
        String(counts.newId),
        String(counts.added),
        String(counts.gone),
      ];
    });
  if (rows.length === 0) return [`${title}: no date moved, and no component is new or gone.`];
  const ours = moves.moved.filter(isFixture);
  const others = moves.moved.length - ours.length;
  const named = ours.slice(0, SHOWN);
  if (ours.length > SHOWN) named.push(`${String(ours.length - SHOWN)} more`);
  return [
    `${title}: ${plural(moves.moved.length, 'date', 'dates')} moved.`,
    ...table([['TYPE', 'LISTED', 'MOVED', 'OF THE FIXTURE', 'NEW ID', 'NEW', 'GONE'], ...rows]),
    ...(ours.length === 0
      ? []
      : [`Components of the fixture project whose date moved: ${listed(named.map((id) => id.replace(':', ' ')))}.`]),
    ...(others === 0
      ? []
      : [
          `Components that are not of the fixture project whose date moved: ${String(others)}. Their names are not shown.`,
        ]),
  ];
}

/** Lists the org as a snapshot does. `undefined` where it could not, which is said as a failure of the step. */
async function listOrg(
  log: PublicLog,
  api: MetadataApi,
  when: string,
  counter: { requests: number },
): Promise<Listing | undefined> {
  const started = Date.now();
  let inventory: Inventory;
  try {
    inventory = await takeInventory(api);
  } catch (error) {
    const code = error instanceof MetadataRequestError ? log.code(error.code) : codeOf(log, error);
    log.fail([`The org could not be listed ${when} (${code ?? 'NO_CODE'}).`]);
    return undefined;
  }
  counter.requests += inventory.requests;
  const listing = listingOf(inventory);
  const failed = inventory.types.filter((type) => type.listing === 'failed').length;
  const dated = [...listing.values()].filter((one) => one.at !== null).length;
  log.say(
    `Listed ${when} in ${seconds(Date.now() - started)} s: ${plural(listing.size, 'component', 'components')} of ${plural(inventory.types.length, 'type', 'types')}, ${String(dated)} with a date of change.` +
      (failed === 0 ? '' : ` The org refused to list ${plural(failed, 'type', 'types')}.`),
  );
  return listing;
}

/** Whether the date of a component moved between two listings: `null` where one of them does not list it. */
function movedIn(before: Listing | undefined, after: Listing | undefined, id: string): boolean | null {
  const then = before?.get(id);
  const now = after?.get(id);
  return then === undefined || now === undefined ? null : then.at !== now.at;
}

const movedWords = (moved: boolean | null, deploy: string): string =>
  moved === null ? `is not known for ${deploy}` : moved ? `moved with ${deploy}` : `did not move with ${deploy}`;

export async function measureDates(
  log: PublicLog,
  options: { env?: Readonly<Record<string, string | undefined>>; pollMs?: number; deployMs?: number } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;
  const started = Date.now();
  let zips: Awaited<ReturnType<typeof changeZips>>;
  try {
    zips = await changeZips();
  } catch {
    log.fail(['The five changed files could not be made from the fixture project. Nothing was sent.']);
    return;
  }
  const { changed, back, entries } = zips;
  const fixture = new Set(fixtureComponents().map((one) => idOf(one.type, one.fullName)));
  const isFixture = (id: string): boolean => fixture.has(id) && log.clean(id);
  const known: Known = { fixture, entries, words: fixtureWords(), counted: 'Components sent: 5. ' };

  let session: OrgSession;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was sent, because the login to the test org failed', error));
    return;
  }
  log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  let api: MetadataApi;
  try {
    api = await metadataApi(session.connection, session.apiVersion);
  } catch (error) {
    log.fail([`The Metadata API could not be asked (${codeOf(log, error) ?? 'NO_CODE'}). Nothing was sent.`]);
    return;
  }
  const counter = { requests: 0 };
  try {
    log.say('Which dates of change the listing of the test org moves when a component changes (decision record 0106)');
    for (const one of CHANGES) {
      log.say(`- ${one.type} ${one.fullName} (${one.path}), ${one.why}: ${one.what}.`);
    }

    const before = await listOrg(log, api, 'before the change', counter);
    if (before === undefined) return;
    const absent = CHANGES.filter((one) => !before.has(idOf(one.type, one.fullName)));
    if (absent.length > 0) {
      log.fail([
        `The org does not list ${listed(absent.map((one) => `${one.type} ${one.fullName}`))}. Nothing was sent: deploy the fixture project first.`,
      ]);
      return;
    }

    // The five files changed. Whatever becomes of this deploy, the files are sent back after it.
    const limits = { ...options, deployMs: options.deployMs ?? DEPLOY_MS };
    const first = await deploy(log, session.connection.metadata, changed, 'the five changed files', known, limits);
    if (first !== undefined) {
      if (first.succeeded) for (const line of first.lines) log.say(line);
      else log.fail([...first.lines, ...failureLinesOf(log, first.failures, known)]);
    }
    const madeFirst = first?.succeeded === true;
    const afterChange = madeFirst ? await listOrg(log, api, 'after the change', counter) : undefined;

    const second = await deploy(
      log,
      session.connection.metadata,
      back,
      'the five files as the repository holds them',
      known,
      limits,
    );
    if (second?.succeeded !== true) {
      log.fail([
        ...(second === undefined ? [] : [...second.lines, ...failureLinesOf(log, second.failures, known)]),
        'The test org may still hold the five changed files. Deploy the fixture project again (the step "deploy").',
      ]);
      return;
    }
    for (const line of second.lines) log.say(line);
    if (!madeFirst) {
      log.say('The five files are in the test org as the repository holds them. Nothing was measured.');
      return;
    }
    const afterBack = await listOrg(log, api, 'after the files were sent back', counter);

    // What moved, in the whole org and for the five.
    log.say('');
    if (afterChange !== undefined) {
      for (const line of moveLines(
        log,
        'From the listing before to the one after the change',
        movesOf(before, afterChange),
        isFixture,
      )) {
        log.say(line);
      }
    }
    if (afterChange !== undefined && afterBack !== undefined) {
      for (const line of moveLines(
        log,
        'From the listing after the change to the one after the files were sent back',
        movesOf(afterChange, afterBack),
        isFixture,
      )) {
        log.say(line);
      }
    }
    log.say('');
    const still: string[] = [];
    const byType = new Map<string, boolean>();
    for (const one of CHANGES) {
      const id = idOf(one.type, one.fullName);
      const withChange = movedIn(before, afterChange, id);
      const withBack = movedIn(afterChange, afterBack, id);
      log.say(
        `${one.type} ${one.fullName} (${one.why}): its date ${movedWords(withChange, 'the change')}, and ${movedWords(withBack, 'the files sent back')}.`,
      );
      const moves = withChange === true && withBack === true;
      byType.set(one.type, (byType.get(one.type) ?? true) && moves);
      if (!moves) still.push(`${one.type} ${one.fullName}`);
    }
    for (const object of PARENTS) {
      const id = idOf('CustomObject', object);
      log.say(
        `CustomObject ${object}, the object of a changed part: its date ${movedWords(movedIn(before, afterChange, id), 'the change')}, and ${movedWords(movedIn(afterChange, afterBack, id), 'the files sent back')}.`,
      );
    }
    const moving = [...byType].filter(([, moves]) => moves).map(([type]) => type);
    const staying = [...byType].filter(([, moves]) => !moves).map(([type]) => type);
    log.say('');
    log.say(`Requests to the org: ${String(counter.requests)}. The step took ${seconds(Date.now() - started)} s.`);
    log.say(
      `Of the types of the five files, the date moved with both deploys for ${moving.length === 0 ? 'none' : listed(moving)}` +
        (staying.length === 0 ? '.' : `, and not for ${listed(staying)}.`),
    );
    if (still.length > 0) {
      log.say(
        `::warning::The date of ${listed(still)} did not move with each deploy that changed ${still.length === 1 ? 'it' : 'them'}. Record 0106 retrieves such a type every time.`,
      );
    }
  } finally {
    // An error of the end of the connections is no result of the measurement.
    await api.close().catch(() => undefined);
  }
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    if (given.length > 0) {
      log.fail(['The tool that measures the dates of change takes no argument. Nothing was sent.']);
      return;
    }
    await measureDates(log);
  });
}
