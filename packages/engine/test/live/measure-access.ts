/**
 * A step of the live-org workflow: measures how the test org hands out profiles, permission sets, permission set
 * groups and muting permission sets, for decision record 0105 (work package 2 of Phase 4).
 *
 * The documentation of the Metadata API says that a retrieve of a profile or a permission set holds only the
 * permissions on components of the same retrieve. A snapshot retrieves in chunks, so it holds such a file in part
 * (the warning `ACCESS_INCOMPLETE`). The maintainer chose that a snapshot retrieves every profile, permission set,
 * permission set group and muting permission set in a retrieve of its own, with every component they can give
 * access to (record 0105). This step measures on the test org:
 *
 * - retrieve 1: the access components of the fixture project alone, and what each holds against the repository;
 * - retrieve 2: the retrieve of record 0105, with every access component the org lists and every object, class,
 *   page, tab, application, custom permission, flow and record type it lists, and, as a snapshot does, every object
 *   that only a listed field or record type names: how long it takes, how many files and bytes it gives, and what
 *   each access component of the fixture project holds then;
 * - of the access components of the org that are not of the fixture project, what retrieve 2 gives, in numbers;
 * - which rows of the Dependency API have an end of one of the four types.
 *
 * Nothing is written to the org. The files are read in memory and not kept: of retrieve 2 only those of the four
 * types are held, the others are counted. What is printed follows the rule of `public-log.ts`: of a file, the names
 * of its elements, numbers of entries, whether the target of an entry is a component of the fixture project, the
 * targets of the entries of the repository, which the repository writes, which child elements of such an entry the
 * org writes otherwise, beside them or not at all, and whether an element with one value is as the repository writes
 * it. No value of a file of the org is printed, and no name of a component that is not of the fixture project.
 *
 * The step fails when the org cannot be asked, does not list a type, or a retrieve does not end as succeeded: then a
 * measure is missing. It ends with a warning where retrieve 2 does not give an access component of the fixture
 * project as the repository writes it, since record 0105 expects it to. An entry of the repository that gives nothing
 * and is not in the file of the org is said apart and does not count: record 0105 reads no reference from it.
 *
 * The step has 60 minutes in the workflow. A retrieve is waited for 20 minutes at most, and both together 40 minutes
 * from the start; the zip file of each takes at most 10 minutes more to fetch. After 45 minutes the Dependency API is
 * not read, so the last lines are printed in time.
 *
 *   node --no-warnings packages/engine/test/live/measure-access.ts
 */
import JSZip from 'jszip';
import { readXml, type XmlElement } from '../../src/extraction/xml.ts';
import { readDependencies, type DependencyEnd } from '../../src/sources/dependency-api.ts';
import {
  metadataApi,
  MetadataRequestError,
  notFoundIn,
  type ListedComponent,
  type Member,
  type MetadataApi,
} from '../../src/sources/metadata-api.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import { codeOf } from './deploy-fixture.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, fixtureComponents, fixtureFiles, loginEnvironment, SOURCE } from './test-org.ts';

/** The first pause before the state of a retrieve is asked for, and the longest one. */
const POLL_FIRST_MS = 250;
const POLL_MS = 5_000;
/** How long one retrieve is waited for, and both together from the start of the step. */
const RETRIEVE_MS = 20 * 60_000;
const RETRIEVES_MS = 40 * 60_000;
/** After this long from the start of the step, the Dependency API is not read. */
const ROWS_UNTIL_MS = 45 * 60_000;
/** At most this many lines are printed of one list. */
const SHOWN = 40;

/** The four types of record 0105, with the folder of their files in a retrieve and the ending of a file. */
export const ACCESS_TYPES = [
  { type: 'Profile', folder: 'profiles', ending: '.profile' },
  { type: 'PermissionSet', folder: 'permissionsets', ending: '.permissionset' },
  { type: 'PermissionSetGroup', folder: 'permissionsetgroups', ending: '.permissionsetgroup' },
  { type: 'MutingPermissionSet', folder: 'mutingpermissionsets', ending: '.mutingpermissionset' },
] as const;

/** The types of what they can give access to, as record 0105 lists them. A custom metadata type is an object. */
export const GRANTED_TYPES = [
  'CustomObject',
  'ApexClass',
  'ApexPage',
  'CustomTab',
  'CustomApplication',
  'CustomPermission',
  'Flow',
  'RecordType',
] as const;

/**
 * The elements of such a file that give access to a component: the child element that names it, or `null` where the
 * element itself holds the name, as in a permission set group, and the type of the component.
 */
const TARGETS: Readonly<Record<string, { readonly child: string | null; readonly type: string | null }>> = {
  applicationVisibilities: { child: 'application', type: 'CustomApplication' },
  classAccesses: { child: 'apexClass', type: 'ApexClass' },
  customMetadataTypeAccesses: { child: 'name', type: 'CustomObject' },
  customPermissions: { child: 'name', type: 'CustomPermission' },
  customSettingAccesses: { child: 'name', type: 'CustomObject' },
  fieldPermissions: { child: 'field', type: 'CustomField' },
  flowAccesses: { child: 'flow', type: 'Flow' },
  objectPermissions: { child: 'object', type: 'CustomObject' },
  pageAccesses: { child: 'apexPage', type: 'ApexPage' },
  recordTypeVisibilities: { child: 'recordType', type: 'RecordType' },
  tabSettings: { child: 'tab', type: 'CustomTab' },
  tabVisibilities: { child: 'tab', type: 'CustomTab' },
  userPermissions: { child: 'name', type: null },
  permissionSets: { child: null, type: 'PermissionSet' },
  mutingPermissionSets: { child: null, type: 'MutingPermissionSet' },
};

/** The elements that give access to a tab by its visibility, and the visibilities that give none. */
const TAB_ELEMENTS: ReadonlySet<string> = new Set(['tabSettings', 'tabVisibilities']);
const HIDDEN_TABS: ReadonlySet<string> = new Set(['None', 'Hidden']);

/** One entry of a file: an element of the file that gives access, or that has elements of its own. */
export interface Entry {
  readonly element: string;
  /** What it gives access to, as the file names it, or `null` where it names nothing that is known. */
  readonly target: string | null;
  /**
   * The entry within its file: the element and the target, or else the element and all it holds. So an entry
   * without a target, such as the layout of a record type, of which the org writes a child element more or less,
   * counts as missing and not as written otherwise.
   */
  readonly id: string;
  /**
   * Its child elements and their values, trimmed. A child with elements of its own holds them as text. A child that
   * stands more than once holds its values one after the other, in the order of the file.
   */
  readonly values: ReadonlyMap<string, string>;
  /**
   * Whether it gives access: `false` where every flag is false or a tab is hidden, `null` where it has neither. In a
   * muting permission set a flag that is true takes access away, so there `false` means that it mutes nothing.
   */
  readonly grants: boolean | null;
}

/** A file of one of the four types, as far as it is measured. */
export interface AccessFile {
  readonly entries: readonly Entry[];
  /** The elements that hold one value and give no access, with their values. */
  readonly scalars: ReadonlyMap<string, readonly string[]>;
}

/** The text of an element, trimmed, or of its children, one after the other. */
function valueOf(element: XmlElement): string {
  if (element.text !== null) return element.text.value.trim();
  return element.children.map((child) => `${child.local}=${valueOf(child)}`).join(';');
}

/** Reads a file of one of the four types. `null` for a file that is no XML. */
export function readAccessFile(bytes: Uint8Array): AccessFile | null {
  const { document } = readXml(bytes);
  if (document === null) return null;
  const entries: Entry[] = [];
  const scalars = new Map<string, string[]>();
  for (const child of document.root.children) {
    const target = TARGETS[child.local];
    if (child.children.length === 0 && target?.child !== null) {
      scalars.set(child.local, [...(scalars.get(child.local) ?? []), valueOf(child)]);
      continue;
    }
    const values = new Map<string, string>();
    for (const inner of child.children) {
      const before = values.get(inner.local);
      values.set(inner.local, before === undefined ? valueOf(inner) : `${before}\u0000${valueOf(inner)}`);
    }
    const named =
      target === undefined ? null : target.child === null ? valueOf(child) : (values.get(target.child) ?? null);
    const flags = [...values.values()].filter((value) => value === 'true' || value === 'false');
    const visibility = TAB_ELEMENTS.has(child.local) ? values.get('visibility') : undefined;
    const grants =
      visibility !== undefined ? !HIDDEN_TABS.has(visibility) : flags.length > 0 ? flags.includes('true') : null;
    const all = [...values].map(([name, value]) => `${name}=${value}`).sort();
    entries.push({
      element: child.local,
      target: named,
      id: `${child.local}\u0000${named ?? all.join('\u0000')}`,
      values,
      grants,
    });
  }
  return { entries, scalars };
}

/** How an entry of the repository stands in a file of the org. */
export interface EntryState {
  readonly entry: Entry;
  /**
   * `missing` where the org has no such entry, else the child elements whose values the org writes otherwise or not at
   * all, and those it writes beside the ones of the repository.
   */
  readonly state: 'missing' | { readonly differs: readonly string[]; readonly adds: readonly string[] };
}

/** What a file of the org holds against the file of the repository. */
export interface Comparison {
  /**
   * Per element: entries of the repository, of the org, of the repository as it writes them, of the org that give
   * access to a component of the fixture project, and of the org that give nothing.
   */
  readonly elements: ReadonlyMap<
    string,
    { here: number; there: number; asHere: number; ofFixture: number; nothing: number }
  >;
  /** The entries of the repository that the org does not write as the repository does. */
  readonly otherwise: readonly EntryState[];
  /** The child elements the org writes in an entry of the repository beside those the repository writes. */
  readonly added: ReadonlySet<string>;
  /** Per element that holds one value: `same`, `differs`, `missing` or `added`. */
  readonly scalars: ReadonlyMap<string, 'same' | 'differs' | 'missing' | 'added'>;
}

/**
 * Holds a file of the org against the file of the repository. An entry of the repository is as the repository
 * writes it where the org has it with every child element of the repository and the same values: a child element the
 * org adds is said apart, since Salesforce writes values the repository leaves out. `isFixture` says whether a
 * target of the org is a component of the fixture project.
 */
export function compareAccess(
  here: AccessFile,
  there: AccessFile,
  isFixture: (type: string, name: string) => boolean,
): Comparison {
  const elements = new Map<
    string,
    { here: number; there: number; asHere: number; ofFixture: number; nothing: number }
  >();
  const row = (
    element: string,
  ): { here: number; there: number; asHere: number; ofFixture: number; nothing: number } => {
    let found = elements.get(element);
    if (found === undefined) {
      found = { here: 0, there: 0, asHere: 0, ofFixture: 0, nothing: 0 };
      elements.set(element, found);
    }
    return found;
  };
  const ofOrg = new Map(there.entries.map((entry) => [entry.id, entry]));
  for (const entry of there.entries) {
    const counts = row(entry.element);
    counts.there += 1;
    const type = TARGETS[entry.element]?.type ?? null;
    if (entry.grants === false) counts.nothing += 1;
    else if (type !== null && entry.target !== null && isFixture(type, entry.target)) counts.ofFixture += 1;
  }
  const otherwise: EntryState[] = [];
  const added = new Set<string>();
  for (const entry of here.entries) {
    const counts = row(entry.element);
    counts.here += 1;
    const theirs = ofOrg.get(entry.id);
    if (theirs === undefined) {
      otherwise.push({ entry, state: 'missing' });
      continue;
    }
    const differs = [...entry.values]
      .filter(([name, value]) => theirs.values.get(name) !== value)
      .map(([name]) => name);
    const adds = [...theirs.values.keys()].filter((name) => !entry.values.has(name));
    for (const name of adds) added.add(name);
    if (differs.length === 0) counts.asHere += 1;
    if (differs.length > 0 || adds.length > 0) otherwise.push({ entry, state: { differs, adds } });
  }
  const scalars = new Map<string, 'same' | 'differs' | 'missing' | 'added'>();
  for (const name of new Set([...here.scalars.keys(), ...there.scalars.keys()])) {
    const mine = here.scalars.get(name);
    const theirs = there.scalars.get(name);
    scalars.set(
      name,
      mine === undefined
        ? 'added'
        : theirs === undefined
          ? 'missing'
          : mine.join('\u0000') === theirs.join('\u0000')
            ? 'same'
            : 'differs',
    );
  }
  return { elements, otherwise, added, scalars };
}

/**
 * Whether an entry of the repository that the org does not write as the repository does counts against the file. One
 * that gives nothing and is not in the file does not: record 0105 reads no reference from it, and an org may write no
 * entry for what a permission set does not give.
 */
const matters = ({ entry, state }: EntryState): boolean =>
  state === 'missing' ? entry.grants !== false : state.differs.length > 0;

/** Whether every entry of the repository came back as the repository writes it, but for those that do not count. */
export const isWhole = (comparison: Comparison): boolean => !comparison.otherwise.some(matters);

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

const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;
const listed = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (ms: number): string => (ms / 1000).toFixed(1);

/** The lines about one access component of the fixture project, as the two retrieves gave it. */
export function comparisonLines(
  log: PublicLog,
  title: string,
  alone: Comparison | null,
  withAll: Comparison | null,
): string[] {
  const element = (name: string): string => log.name(name) ?? '(an element that is not shown)';
  const lines = [title];
  const names = [...new Set([...(alone?.elements.keys() ?? []), ...(withAll?.elements.keys() ?? [])])].sort();
  const count = (
    comparison: Comparison | null,
    name: string,
    column: 'there' | 'asHere' | 'ofFixture' | 'nothing',
  ): string => (comparison === null ? '-' : String(comparison.elements.get(name)?.[column] ?? 0));
  if (names.length > 0) {
    lines.push(
      ...table([
        ['ELEMENT', 'HERE', 'ALONE', 'AS HERE', 'WITH ALL', 'AS HERE', 'OF THE FIXTURE', 'GIVE NOTHING'],
        ...names.map((name) => [
          element(name),
          String(alone?.elements.get(name)?.here ?? withAll?.elements.get(name)?.here ?? 0),
          count(alone, name, 'there'),
          count(alone, name, 'asHere'),
          count(withAll, name, 'there'),
          count(withAll, name, 'asHere'),
          count(withAll, name, 'ofFixture'),
          count(withAll, name, 'nothing'),
        ]),
      ]),
    );
  }
  const scalars = [...new Set([...(alone?.scalars.keys() ?? []), ...(withAll?.scalars.keys() ?? [])])].sort();
  if (scalars.length > 0) {
    const said = (comparison: Comparison | null, name: string): string =>
      comparison === null
        ? 'not known'
        : {
            same: 'the same',
            differs: 'with another value',
            missing: 'not there',
            added: 'only in the file of the org',
          }[comparison.scalars.get(name) ?? 'missing'];
    lines.push(
      `Elements with one value: ${scalars.map((name) => `${element(name)} ${said(alone, name)} alone and ${said(withAll, name)} with all`).join('; ')}.`,
    );
  }
  const what = ({ entry }: EntryState): string =>
    `${element(entry.element)}${entry.target === null ? '' : ` ${entry.target}`}`;
  for (const [which, comparison] of [
    ['alone', alone],
    ['with all', withAll],
  ] as const) {
    if (comparison === null) continue;
    const counted = comparison.otherwise.filter(matters);
    const empty = comparison.otherwise.filter((one) => one.state === 'missing' && !matters(one));
    if (counted.length === 0) {
      lines.push(
        `Retrieved ${which}, every ${empty.length === 0 ? '' : 'other '}entry of the repository came back as the repository writes it.`,
      );
    } else {
      lines.push(
        `Retrieved ${which}, ${plural(counted.length, 'entry', 'entries')} of the repository did not come back as the repository writes ${counted.length === 1 ? 'it' : 'them'}:`,
      );
      // Those that are not in the file first, then those the org writes otherwise.
      const ordered = [
        ...counted.filter((one) => one.state === 'missing'),
        ...counted.filter((one) => one.state !== 'missing'),
      ];
      for (const one of ordered.slice(0, SHOWN)) {
        lines.push(
          one.state === 'missing'
            ? `- ${what(one)}: not in the file.`
            : `- ${what(one)}: the org writes ${listed(one.state.differs.map(element))} otherwise or not at all.`,
        );
      }
      if (ordered.length > SHOWN) lines.push(`- and ${String(ordered.length - SHOWN)} more.`);
    }
    if (empty.length > 0) {
      const named = empty.slice(0, SHOWN).map(what);
      if (empty.length > SHOWN) named.push(`${String(empty.length - SHOWN)} more`);
      lines.push(
        `Retrieved ${which}, ${plural(empty.length, 'entry', 'entries')} of the repository that ${empty.length === 1 ? 'gives nothing is' : 'give nothing are'} not in the file, which does not count: ${listed(named)}.`,
      );
    }
    const added = [...comparison.added].sort();
    if (added.length > 0) {
      lines.push(
        `In entries of the repository, retrieved ${which}, the org also writes ${listed(added.map(element))}, which the repository leaves out.`,
      );
    }
  }
  return lines;
}

/** Entries of one element in the files of the org: all, those that give access to the fixture project, and those that give nothing. */
interface Counts {
  entries: number;
  fixture: number;
  nothing: number;
}

/** What a retrieve gave: how it went, and the files of the four types by their path below `unpackaged`. */
interface Retrieved {
  /** `null` where it ended as succeeded and its zip file was read, else the end of a sentence that says what went wrong. */
  readonly failed: string | null;
  readonly ms: number;
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** How many files it gave, `package.xml` not counted. */
  readonly count: number;
  readonly zipped: number;
  readonly unzipped: number;
  /** The members Salesforce says it cannot find, by their type as it is shown. */
  readonly notFound: ReadonlyMap<string, number>;
  readonly otherRemarks: number;
}

/** A time as it is said: in minutes from one minute on. */
const duration = (ms: number): string =>
  ms >= 60_000 ? plural(Math.round(ms / 60_000), 'minute', 'minutes') : `${seconds(ms)} s`;

/** Asks for the members in one retrieve, and reads what comes back. It is not waited for after the deadline. */
async function retrieve(
  log: PublicLog,
  api: MetadataApi,
  members: readonly Member[],
  wait: { readonly deadline: number; readonly limits: string; readonly pollMs: number },
  counter: { requests: number },
): Promise<Retrieved> {
  const started = Date.now();
  const nothing = { files: new Map<string, Uint8Array>(), count: 0, zipped: 0, unzipped: 0, otherRemarks: 0 };
  let state: Awaited<ReturnType<MetadataApi['retrieveState']>>;
  try {
    counter.requests += 1;
    const job = await api.startRetrieve(members);
    for (let pauseMs = Math.min(POLL_FIRST_MS, wait.pollMs); ; pauseMs = Math.min(pauseMs * 2, wait.pollMs)) {
      await pause(pauseMs);
      counter.requests += 1;
      if ((await api.retrieveState(job, false)).done) break;
      if (Date.now() >= wait.deadline) {
        return {
          ...nothing,
          notFound: new Map(),
          ms: Date.now() - started,
          failed: `had not ended, and was not waited for any longer: ${wait.limits}`,
        };
      }
    }
    counter.requests += 1;
    state = await api.retrieveState(job, true);
  } catch (error) {
    const code = error instanceof MetadataRequestError ? log.code(error.code) : codeOf(log, error);
    return {
      ...nothing,
      notFound: new Map(),
      ms: Date.now() - started,
      failed: `was refused or not answered (${code ?? 'NO_CODE'})`,
    };
  }
  const ms = Date.now() - started;
  const notFound = new Map<string, number>();
  const missing = notFoundIn(state.problems);
  for (const { type } of missing) {
    const shown = log.name(type) ?? '(a type that is not shown)';
    notFound.set(shown, (notFound.get(shown) ?? 0) + 1);
  }
  const remarks = { notFound, otherRemarks: state.problems.length - missing.length };
  const code = log.code(state.errorCode);
  if (!state.succeeded || state.zip === null) {
    const status = log.name(state.status) ?? 'a state that is not shown';
    return {
      ...nothing,
      ...remarks,
      ms,
      failed: `ended as ${status}${code === null ? '' : ` (${code})`}${state.succeeded ? ', and gave no zip file' : ''}`,
    };
  }
  // Only the files of the four types are kept. The others are counted.
  const files = new Map<string, Uint8Array>();
  let count = 0;
  let unzipped = 0;
  try {
    const zip = await JSZip.loadAsync(state.zip);
    for (const [name, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const bytes = await entry.async('uint8array');
      unzipped += bytes.length;
      const path = name.replace(/^unpackaged\//, '');
      if (path !== 'package.xml') count += 1;
      if (accessOf(path) !== null) files.set(path, bytes);
    }
  } catch {
    return { ...nothing, ...remarks, ms, failed: 'ended as Succeeded, and its zip file could not be read' };
  }
  return { failed: null, ms, files, count, zipped: state.zip.length, unzipped, ...remarks };
}

/** The sentence about a retrieve that ended. */
function retrieveLine(title: string, members: number, types: number, got: Retrieved): string {
  const head = `${title}: ${plural(members, 'member', 'members')} of ${plural(types, 'type', 'types')}.`;
  if (got.failed !== null) return `${head} After ${seconds(got.ms)} s, the retrieve ${got.failed}.`;
  const notFound = [...got.notFound.values()].reduce((sum, one) => sum + one, 0);
  const byType = [...got.notFound]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, one]) => `${type} ${String(one)}`)
    .join(', ');
  const remarks =
    notFound + got.otherRemarks === 0
      ? 'Salesforce made no remark.'
      : `Salesforce remarked of ${plural(notFound, 'member', 'members')} that it cannot find ${notFound === 1 ? 'it' : 'them'}${notFound === 0 ? '' : ` (${byType})`}, and made ${plural(got.otherRemarks, 'other remark', 'other remarks')}.`;
  return `${head} The retrieve ended as Succeeded after ${seconds(got.ms)} s, with ${plural(got.count, 'file', 'files')}, ${String(got.zipped)} bytes zipped and ${String(got.unzipped)} unzipped. ${remarks}`;
}

/**
 * The type and the name of a file of one of the four types, by its path below `unpackaged`, or `null`. The name is
 * decoded, as the org encodes a profile such as `Custom%3A Sales`.
 */
export function accessOf(path: string): { type: string; name: string } | null {
  for (const { type, folder, ending } of ACCESS_TYPES) {
    if (path.startsWith(`${folder}/`) && path.endsWith(ending) && !path.slice(folder.length + 1).includes('/')) {
      let name = path.slice(folder.length + 1, -ending.length);
      try {
        name = decodeURIComponent(name);
      } catch {
        // A name that is not encoded stays as it is.
      }
      return { type, name };
    }
  }
  return null;
}

/** The lines about the rows of the Dependency API with an end of one of the four types. */
export function accessRowLines(
  log: PublicLog,
  rows: readonly { readonly from: DependencyEnd; readonly to: DependencyEnd }[],
  isFixture: (type: string, name: string) => boolean,
): string[] {
  const types = new Set<string>(ACCESS_TYPES.map(({ type }) => type));
  const ofAccess = rows.filter((row) => types.has(row.from.type) || types.has(row.to.type));
  if (ofAccess.length === 0) {
    return [`None of the ${String(rows.length)} rows has an end of one of the four types.`];
  }
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const counted = new Map<string, { rows: number; fixture: number }>();
  for (const { from, to } of ofAccess) {
    const id = `${shown(from.type)}\u0000${shown(to.type)}`;
    const counts = counted.get(id) ?? { rows: 0, fixture: 0 };
    counts.rows += 1;
    // A row is of the fixture project where its end of the four types is a component of the fixture project.
    const access = types.has(from.type) ? from : to;
    if (isFixture(access.type, access.name)) counts.fixture += 1;
    counted.set(id, counts);
  }
  return [
    `Rows with an end of one of the four types: ${String(ofAccess.length)} of ${String(rows.length)}.`,
    ...table([
      ['FROM', 'TO', 'ROWS', 'OF THE FIXTURE PROJECT'],
      ...[...counted]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, counts]) => [...id.split('\u0000'), String(counts.rows), String(counts.fixture)]),
    ]),
    'A row is counted as of the fixture project where its end of the four types is a component of it.',
  ];
}

export async function measureAccess(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    pollMs?: number;
    /** How long one retrieve is waited for, and both together from the start. */
    retrieveMs?: number;
    retrievesMs?: number;
    /** After this long from the start, the Dependency API is not read. */
    rowsUntilMs?: number;
  } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;
  const started = Date.now();
  let session: OrgSession;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was measured, because the login to the test org failed', error));
    return;
  }
  log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);

  const fixture = new Set(fixtureComponents().map(({ type, fullName }) => `${type}:${fullName}`.toLowerCase()));
  const isFixture = (type: string, name: string): boolean => fixture.has(`${type}:${name}`.toLowerCase());
  const ofFixture = ACCESS_TYPES.flatMap(({ type }) =>
    fixtureComponents()
      .filter((one) => one.type === type)
      .map((one) => ({ type, fullName: one.fullName })),
  );
  const repository = fixtureFiles();
  const counter = { requests: 0 };
  const retrieveMs = options.retrieveMs ?? RETRIEVE_MS;
  const retrievesMs = options.retrievesMs ?? RETRIEVES_MS;
  const waitFor = (from: number): { deadline: number; limits: string; pollMs: number } => ({
    deadline: Math.min(from + retrieveMs, started + retrievesMs),
    limits: `one retrieve is waited for ${duration(retrieveMs)}, and both together ${duration(retrievesMs)} from the start of the step`,
    pollMs: options.pollMs ?? POLL_MS,
  });

  log.say(
    'How the test org hands out profiles, permission sets, permission set groups and muting permission sets (decision record 0105)',
  );
  let api: MetadataApi;
  try {
    api = await metadataApi(session.connection, session.apiVersion);
  } catch (error) {
    log.fail([`The Metadata API could not be asked (${codeOf(log, error) ?? 'NO_CODE'}). Nothing was measured.`]);
    return;
  }
  try {
    const version = log.version(api.apiVersion);
    log.say(
      `After ${seconds(Date.now() - started)} s: logged in.${version === null ? '' : ` The org is read with API version ${version}.`}`,
    );

    // What the org lists of the four types, of what they can give access to, and of fields, whose objects a
    // snapshot asks for where the org does not list them. A type the org does not list is left out of retrieve 2.
    const listings = new Map<string, ListedComponent[]>();
    const refused: string[] = [];
    for (const type of [...ACCESS_TYPES.map((one) => one.type), ...GRANTED_TYPES, 'CustomField']) {
      try {
        counter.requests += 1;
        listings.set(type, await api.list(type));
      } catch (error) {
        const code = error instanceof MetadataRequestError ? log.code(error.code) : codeOf(log, error);
        refused.push(type);
        log.say(
          `The org did not list the components of the type ${type} (${code ?? 'NO_CODE'}). Retrieve 2 is asked without what it would have added, and the step fails at its end.`,
        );
      }
    }
    const listedOf = (types: readonly string[]): string =>
      types
        .map((type) => `${type} ${listings.has(type) ? String(listings.get(type)?.length ?? 0) : 'not listed'}`)
        .join(', ');
    log.say(`The org lists of the four types: ${listedOf(ACCESS_TYPES.map((one) => one.type))}.`);
    log.say(`It lists of what they can give access to: ${listedOf(GRANTED_TYPES)}.`);
    // A field or a record type is named with its object. An object the org does not list is asked for by that name.
    const objects = new Set((listings.get('CustomObject') ?? []).map((one) => one.fullName));
    const parents = new Set<string>();
    for (const type of ['CustomField', 'RecordType']) {
      for (const { fullName } of listings.get(type) ?? []) {
        const dot = fullName.indexOf('.');
        if (dot > 0 && !objects.has(fullName.slice(0, dot))) parents.add(fullName.slice(0, dot));
      }
    }
    log.say(
      `Fields it lists: ${String(listings.get('CustomField')?.length ?? 'none, since it did not list them')}. Objects that only a listed field or record type names, which retrieve 2 asks for as well: ${String(parents.size)}.`,
    );
    const isListed = (type: string, name: string): boolean =>
      (listings.get(type) ?? []).some((one) => one.fullName === name);
    const unlisted = ofFixture.filter((one) => !isListed(one.type, one.fullName));
    log.say(
      `Access components of the fixture project: ${String(ofFixture.length)}. Listed by the org: ${String(ofFixture.length - unlisted.length)}.` +
        (unlisted.length === 0
          ? ''
          : ` Not listed: ${unlisted.map((one) => `${one.type} ${one.fullName}`).join(', ')}.`),
    );

    // Retrieve 1: the access components of the fixture project alone. It needs no listing.
    const alone = await retrieve(log, api, ofFixture, waitFor(Date.now()), counter);
    log.say(
      retrieveLine(
        'Retrieve 1, the access components of the fixture project alone',
        ofFixture.length,
        new Set(ofFixture.map((one) => one.type)).size,
        alone,
      ),
    );

    // Retrieve 2: every access component the org lists, with every component they can give access to.
    const members: Member[] = [
      ...[...ACCESS_TYPES.map((one) => one.type), ...GRANTED_TYPES].flatMap((type) =>
        (listings.get(type) ?? []).map((one) => ({ type, fullName: one.fullName })),
      ),
      ...[...parents].sort().map((fullName) => ({ type: 'CustomObject', fullName })),
    ];
    const withAll = await retrieve(log, api, members, waitFor(Date.now()), counter);
    const types = new Set(members.map((one) => one.type)).size;
    log.say(
      retrieveLine(
        'Retrieve 2, every access component the org lists with every component they can give access to',
        members.length,
        types,
        withAll,
      ),
    );
    if (withAll.failed === null) {
      log.say(
        `Of its files, ${String(withAll.files.size)} are of the four types. The limits of a retrieve are 10,000 files, 39 MB zipped and 600 MB unzipped, taken here as 39,000,000 and 600,000,000 bytes: it holds ${String(Math.round((withAll.count / 10_000) * 100))} %, ${String(Math.round((withAll.zipped / 39_000_000) * 100))} % and ${String(Math.round((withAll.unzipped / 600_000_000) * 100))} % of them.`,
      );
    }

    // Each access component of the fixture project, as the repository holds it and as the two retrieves gave it.
    const whole = { alone: 0, withAll: 0 };
    const notWhole: string[] = [];
    for (const { type, fullName } of ofFixture) {
      const spec = ACCESS_TYPES.find((one) => one.type === type);
      if (spec === undefined) continue;
      const path = `${spec.folder}/${fullName}${spec.ending}`;
      log.say('');
      const here = repository.get(`${path}-meta.xml`);
      const mine = here === undefined ? null : readAccessFile(here);
      if (mine === null) {
        log.say(`${type} ${fullName}: the repository holds no file of it that can be read. Nothing is compared.`);
        continue;
      }
      const compared = (got: Retrieved): Comparison | null => {
        const bytes = got.failed === null ? got.files.get(path) : undefined;
        const theirs = bytes === undefined ? null : readAccessFile(bytes);
        return theirs === null ? null : compareAccess(mine, theirs, isFixture);
      };
      const first = compared(alone);
      const second = compared(withAll);
      if (first !== null && isWhole(first)) whole.alone += 1;
      if (second !== null && isWhole(second)) whole.withAll += 1;
      else notWhole.push(`${type} ${fullName}`);
      const missing = [first === null ? 'retrieve 1' : null, second === null ? 'retrieve 2' : null].filter(
        (one) => one !== null,
      );
      const title =
        `${type} ${fullName} (${path}): ${plural(mine.entries.length, 'entry', 'entries')} in the repository.` +
        (missing.length === 0 ? '' : ` No file of it that can be read came back in ${listed(missing)}.`);
      for (const line of comparisonLines(log, title, first, second)) log.say(line);
    }
    if (ofFixture.length > 0) {
      log.say('');
      log.say(
        'HERE counts the entries of the repository, ALONE and WITH ALL those of the file of retrieve 1 and 2, AS HERE those of the repository that came back with the values it writes, OF THE FIXTURE those of retrieve 2 that give access to a component of the fixture project, and GIVE NOTHING those of retrieve 2 whose every flag is false or whose tab is hidden. In a muting permission set a flag that is true takes access away: there OF THE FIXTURE counts the entries that mute something of the fixture project, and GIVE NOTHING those that mute nothing.',
      );
    }

    // The other access components of the org, in numbers.
    if (withAll.failed === null) {
      const others = new Map<string, { files: number; elements: Map<string, Counts> }>();
      let unread = 0;
      for (const [path, bytes] of withAll.files) {
        const access = accessOf(path);
        if (access === null || isFixture(access.type, access.name)) continue;
        const file = readAccessFile(bytes);
        if (file === null) {
          unread += 1;
          continue;
        }
        const ofType = others.get(access.type) ?? { files: 0, elements: new Map<string, Counts>() };
        ofType.files += 1;
        for (const entry of file.entries) {
          const counts = ofType.elements.get(entry.element) ?? { entries: 0, fixture: 0, nothing: 0 };
          counts.entries += 1;
          const target = TARGETS[entry.element]?.type ?? null;
          if (entry.grants === false) counts.nothing += 1;
          else if (target !== null && entry.target !== null && isFixture(target, entry.target)) counts.fixture += 1;
          ofType.elements.set(entry.element, counts);
        }
        others.set(access.type, ofType);
      }
      log.say('');
      log.say(
        `The access components of the org that are not of the fixture project, as retrieve 2 gave them, in numbers: ${ACCESS_TYPES.map(({ type }) => `${type} ${String(others.get(type)?.files ?? 0)}`).join(', ')}.` +
          (unread === 0 ? '' : ` Files that could not be read: ${String(unread)}.`),
      );
      const rows = ACCESS_TYPES.flatMap(({ type }) =>
        [...(others.get(type)?.elements ?? new Map<string, Counts>())]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([element, counts]) => [
            type,
            log.name(element) ?? '(an element that is not shown)',
            String(counts.entries),
            String(counts.fixture),
            String(counts.nothing),
          ]),
      );
      if (rows.length > 0) {
        for (const line of table([['TYPE', 'ELEMENT', 'ENTRIES', 'OF THE FIXTURE', 'GIVE NOTHING'], ...rows]))
          log.say(line);
      }
    }

    // The rows of the Dependency API with an end of one of the four types. The reading is given no ids of the
    // components, as in the probe step: a query near the limit of rows that has no smaller part is counted as cut
    // off, and not asked again per component. The test org is far from that limit.
    log.say('');
    log.say('The Dependency API (MetadataComponentDependency)');
    const rowsUntilMs = options.rowsUntilMs ?? ROWS_UNTIL_MS;
    let rowsRead = false;
    if (Date.now() - started >= rowsUntilMs) {
      log.say(
        `Not read: ${duration(rowsUntilMs)} have passed since the start of the step, and the step has to end within its time limit.`,
      );
    } else {
      const reading = await readDependencies(session);
      counter.requests += reading.requests;
      if (reading.state === 'none') {
        log.say(
          `No query of the Dependency API was answered (${log.code(reading.code) ?? 'a code that is not shown'}).`,
        );
      } else {
        rowsRead = true;
        for (const line of accessRowLines(log, reading.rows, isFixture)) log.say(line);
        if (reading.state === 'partial') {
          log.say('Rows are missing, or may be: the numbers are a lower bound.');
        }
      }
    }

    log.say('');
    log.say(`Requests to the org: ${String(counter.requests)}. The step took ${seconds(Date.now() - started)} s.`);
    log.say(
      `Of the ${String(ofFixture.length)} access components of the fixture project, retrieve 1 gave ${String(whole.alone)} with every entry of the repository as the repository writes it, and retrieve 2 gave ${String(whole.withAll)}. An entry that gives nothing and is not in the file of the org does not count.`,
    );
    if (!rowsRead) log.say('::warning::The rows of the Dependency API were not read. The lines above say why.');
    const failed = [alone.failed === null ? null : 'Retrieve 1', withAll.failed === null ? null : 'retrieve 2'].filter(
      (one) => one !== null,
    );
    const lost = [
      ...(failed.length === 0 ? [] : [`${listed(failed)} did not end as succeeded.`]),
      ...(refused.length === 0
        ? []
        : [
            `The org did not list ${listed(refused)}, so retrieve 2 was asked without what ${refused.length === 1 ? 'it' : 'they'} would have added.`,
          ]),
    ];
    if (lost.length > 0) {
      const said = lost.join(' ');
      log.fail([`${said.charAt(0).toUpperCase()}${said.slice(1)} So a measure is missing. The lines above say how.`]);
    } else if (notWhole.length > 0) {
      log.say(
        `::warning::Retrieve 2 did not give ${listed(notWhole)} as the repository writes ${notWhole.length === 1 ? 'it' : 'them'}, though decision record 0105 expects it to. The lines above say which entries.`,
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
      log.fail(['The tool that measures access takes no argument. Nothing was asked.']);
      return;
    }
    await measureAccess(log);
  });
}
