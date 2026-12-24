/**
 * A step of the live-org workflow: takes a snapshot of the test org with
 * the engine, as `orglens snapshot` does, and says in numbers what came of
 * it.
 *
 * The snapshot goes to a workspace in a temporary folder, which is deleted
 * at the end, unless the process is killed from outside: then the folder
 * goes with the machine of the run. Nothing of it is kept or uploaded: the files of a real org
 * stay out of everything a reader of the repository can get at. What is
 * printed is counted from the database of that workspace:
 *
 * - per metadata type: how many components the org listed and handed out,
 * - what was observed, by code, and of each file the analysis could not read as XML, where it lies, where the reader
 *   stopped and in everyday words why, and the form of its text: empty, `(hidden)`, what it starts with, whether a
 *   `<` stands in it, how many bytes and lines it has, and nothing else of what it holds,
 * - the retrieves: how many, how large, how long,
 * - the components the org listed and did not hand out, and the other way
 *   round: how many, and how their names are built, without a name,
 * - what it holds of the standard objects Account and Contact, and of
 *   person accounts: how many standard and custom fields have a file, and
 *   in how many files the child relationship `Contacts` stands, by the
 *   element of metadata or the folder,
 * - the components and the files of the fixture project: whether they are
 *   in the snapshot, and where a file that came back differs from the file
 *   of the repository in what it means (decision records 0103, 0113 and 0117):
 *   the type and the element, whether the org added it, left it out or
 *   wrote another value or another order, and whether the table of
 *   defaults of the engine explains it, and never a value. Of a text that
 *   differs as a whole, whether only in white space, or how many lines each
 *   side has and which is the first that differs,
 * - the test org held against a snapshot of the fixture project by the
 *   comparison of the engine (decision records 0114 and 0115): the change
 *   of each component of the fixture project, with the elements of its
 *   differences and the references and parts only one side holds. An end
 *   or a part the fixture project holds is always named, as it is a name of
 *   the project. One the org holds is named only where it is a key of the
 *   project, of what its analysis holds or a target of its answer key. Of
 *   what only the org holds, a count per type, without a name. A comparison
 *   that fails is a warning,
 * - the descriptions of the objects that the org gave the snapshot: how
 *   many objects were asked for and described, and whether they hold the
 *   fields of the fixture project and those the mock org of the tests
 *   writes, with the same type, the same objects of a lookup and the same
 *   name of its relationship, and its child relationships. A name only the
 *   org has is counted and not shown,
 * - the cross-check: what the Dependency API of Salesforce reports for the
 *   org, held by the engine against its analysis of the snapshot, and how
 *   many versions of flows the org named for it. A pair of components, and
 *   a flow, is named only if it is of the fixture project,
 * - the entries of Phases 2 and 3 of the answer key of the fixture
 *   project: which of their pairs the Dependency API reports, by the ids
 *   the org listed, by kind and by the type that refers, with the pairs a
 *   phase adds apart, and which version of each flow the org handed out,
 * - the rows read twice more, as the snapshot reads them and then with
 *   every answer cut off at a few rows, to see that the parts the engine
 *   asks for then give every row, and that the org answers each way of
 *   asking. Of a
 *   request that failed, the condition of its query is shown: the names of
 *   the types, and the number of ids in the place of the ids.
 *
 * The step fails when the snapshot does not end, when the fixture project
 * is not whole in it, when the org described no object of the fixture
 * project, when the Dependency API gave nothing to compare, when
 * the analysis missed a reference that Salesforce reports, when answers of
 * the Dependency API do not agree with each other, when the parts give a
 * row that the reading just before did not give, or when a reading in
 * parts that the engine calls whole lacks a row of that reading. A real
 * org lists components it does not hand out, so a snapshot that is partial
 * for that reason is a warning, and so is a field of the fixture project
 * that a description lacks, a file of the fixture project that differs
 * from the repository where the table of defaults does not explain it, and
 * a component of the fixture project that the comparison does not find the
 * same, but for the user of the outbound message. A component that differs
 * only by entries the snapshot reads in part gets a warning of its own.
 *
 *   node --no-warnings packages/engine/test/live/read-org.ts
 */
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registry } from '@salesforce/source-deploy-retrieve';
import { workspacePaths } from '../../src/api/layout.ts';
import type { CrossCheckReport } from '../../src/api/analysis.ts';
import type { ComparisonReport } from '../../src/api/compare.ts';
import type { SnapshotProgress } from '../../src/api/org-snapshot.ts';
import type { CoverageReport, DescriptionsReport, ObjectListReport } from '../../src/api/snapshot.ts';
import { openWorkspace } from '../../src/api/workspace.ts';
import { buildKey, parseKey, type ComponentKey } from '../../src/core/keys.ts';
import { isReferenceKind, RESOLUTIONS } from '../../src/core/references.ts';
import { holdsNoMetadata, listedMatcher, type CrossCheckPair } from '../../src/engines/cross-check.ts';
import { setFor } from '../../src/engines/defaults.ts';
import { compareFiles, fileMeaning, recordTypeContext, type Difference } from '../../src/engines/meaning.ts';
import {
  dependencyLimits,
  readDependencies,
  type DependencyRow,
  type FlowVersionIds,
} from '../../src/sources/dependency-api.ts';
import { notFoundIn } from '../../src/sources/metadata-api.ts';
import type { ObjectDescription } from '../../src/sources/describe.ts';
import { requestFailure } from '../../src/sources/org-http.ts';
import { connectToOrg, type OrgSession } from '../../src/sources/org.ts';
import { getBlob } from '../../src/store/blobs.ts';
import { readDependencyRows, readFlowVersionIds, readListedIds, type ListedId } from '../../src/store/dependencies.ts';
import { readSnapshotContents } from '../../src/store/contents.ts';
import { readDescriptions, readObjectList } from '../../src/store/descriptions.ts';
import { sqlGraph, type GraphReference } from '../../src/store/graph.ts';
import { openStore, type Store } from '../../src/store/open.ts';
import { readPackages } from '../../src/store/packages.ts';
import { descriptionsOfFolder, objectsOfDescriptions } from '../helpers/mock-descriptions.ts';
import { draftPlaces, FLOW_WITH_DRAFT, MADE_UP_USER } from './deploy-fixture.ts';
import { asStep } from './own-output.ts';
import { everydayWords, type PublicLog } from './public-log.ts';
import {
  answerKey,
  type AnswerKey,
  failureLines,
  fixtureComponents,
  FIXTURE_DIR,
  FIXTURE_PROJECT,
  fixtureFiles,
  loginEnvironment,
  SOURCE,
  SOURCE_NAME,
} from './test-org.ts';

/** The fixture project as a source of the workspace of the step, which the snapshot of the org is held against. */
const PROJECT = 'project';
const CONFIG = `schema_version = 1\n\n[sources.${SOURCE_NAME}]\nkind = "org"\n\n[sources.${PROJECT}]\nkind = "git"\nrepo = "${PROJECT}"\n`;

/** At most this many lines are printed about files of the fixture project that differ. */
const DIFFERENCES_SHOWN = 80;
/** At most this many components or files of the fixture project are named as missing. */
const MISSING_SHOWN = 20;
/** At most this many chunks get a line of their own. */
const CHUNKS_SHOWN = 120;
/** At most this many pairs of one list of the cross-check are named. */
const PAIRS_SHOWN = 60;
/** How many forms of a condition are listed for the requests that failed. */
const CONDITIONS_SHOWN = 40;
/**
 * The rows of the Dependency API are read a second time with every answer cut off at this many rows. The test
 * org holds fewer rows than half the 2,000 a query really gives, so the parts the engine asks for near that limit
 * are never asked for there otherwise. The engine is told twice this number: it takes an answer as near the limit
 * from half of it on (decision record 0069). So it asks in parts where an answer holds this many rows, which is
 * where it was cut off here or held exactly as many, and where the org says that an answer holds this many or
 * more (`totalSize`). The step counts the answers that say that they hold more rows than they gave, whatever the
 * number: whether Salesforce ever says so is not known.
 */
const PRETENDED_LIMIT = 30;
/** The heading of the lines about the cross-check, with the three objects of the Tooling API it reads. */
const CROSS_CHECK_HEADING =
  'The cross-check with the Dependency API of Salesforce (MetadataComponentDependency, and FlowDefinition and Flow for the versions of flows)';

const seconds = (ms: number): string => (ms / 1000).toFixed(1);
const plural = (count: number, one: string, many: string): string => `${String(count)} ${count === 1 ? one : many}`;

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

const count = (value: unknown): number => (typeof value === 'number' ? value : Number(value ?? 0));
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The words of a line for how the file of the org differs from the repository. */
const CHANGES: Readonly<Record<Difference['change'], string>> = {
  added: 'the org added',
  removed: 'the org left out',
  changed: 'another value',
  order: 'another order',
};

/**
 * The types whose components a snapshot read in part before decision record 0126 (`ACCESS_INCOMPLETE`): an entry the
 * org left out of one of their lists of permissions is one the chunk of the snapshot did not let through. Since that
 * record a snapshot retrieves them again with what they can give access to, so such an entry is left out only of a
 * component that did not come back in that retrieve, and a run of this version is expected to count none. It is still
 * counted apart, with a warning of its own, so that a run says how far the retrieve of their own reaches.
 */
const READ_IN_PART = new Set(['MutingPermissionSet', 'PermissionSet', 'Profile']);

/**
 * The types whose files hold user permissions, each in an entry named by the permission: an entry of a profile or a
 * permission set grants it, and one of a muting permission set mutes it. They are the types of `READ_IN_PART` today,
 * and are kept apart because the two sets say different things.
 */
const WITH_USER_PERMISSIONS = new Set(['MutingPermissionSet', 'PermissionSet', 'Profile']);

/**
 * Where a difference is, by the names of its elements, and no value. Of an entry of the user permissions of a profile,
 * a permission set or a muting permission set, it names the permission too, where it has the form of a name: a user
 * permission is a name of Salesforce, the same in every org, and not of the org (the maintainer's answer of 2 December
 * 2026, decision record 0117). No other name of an entry is shown: it can be the name of a component of the org.
 */
function shownElement(log: PublicLog, difference: Pick<Difference, 'type' | 'at' | 'element'>): string {
  if (difference.element === '') return '(the whole file)';
  const names = difference.element.split('/').map((name) => log.name(name));
  if (!names.every((name) => name !== null)) return '(an element that is not shown)';
  // An entry of the user permissions at the root of the file, and below it only names: a place by number is no name,
  // and a name with a bracket in it has not the form of one.
  const permission = WITH_USER_PERMISSIONS.has(difference.type)
    ? /^userPermissions\[([^\]]*)\](?:\/[^[\]]*)?$/.exec(difference.at)?.[1]
    : undefined;
  const shown = permission === undefined ? null : log.name(permission);
  return shown === null ? names.join('/') : [`userPermissions[${shown}]`, ...names.slice(1)].join('/');
}

/**
 * How a text differs from the text of the repository as a whole, in numbers alone: only in white space, or by its lines,
 * how many each side has and the first that differs. Both texts are as the comparison reads them: with the line ends of
 * Unix, and none at the end. Run 54 showed the text of an email template of the fixture project differing as a whole,
 * and the log could not say how.
 */
export function textShape(ours: string, theirs: string): string {
  if (ours.replace(/\s+/g, '') === theirs.replace(/\s+/g, '')) return 'only in white space';
  // An empty text has no line.
  const linesOf = (text: string): string[] => (text === '' ? [] : text.split('\n'));
  const [here, there] = [linesOf(ours), linesOf(theirs)];
  let first = 0;
  while (first < here.length && first < there.length && here[first] === there[first]) first += 1;
  const lines = (count: number): string => `${String(count)} ${count === 1 ? 'line' : 'lines'}`;
  return `${lines(here.length)} here and ${lines(there.length)} from the org, the first that differs is line ${String(first + 1)}`;
}

/** How a difference is counted: the table explains it, it is one the tools of the tests make, or neither. */
function kindOf(
  difference: Pick<Difference, 'type' | 'element' | 'change' | 'first'> & { readonly explained: unknown },
): 'explained' | 'user' | 'in part' | 'other' {
  if (difference.explained !== null) return 'explained';
  if (
    difference.type === 'WorkflowOutboundMessage' &&
    difference.element === 'outboundMessages/integrationUser' &&
    difference.change === 'changed' &&
    difference.first === MADE_UP_USER
  ) {
    return 'user';
  }
  // A snapshot reads every user permission of a file: it names no component, which a chunk of the snapshot could leave
  // out (docs/research/phase-4/real-org.md, section 1). An entry of one that the org left out is a difference.
  const entry =
    difference.change === 'removed' &&
    difference.element !== 'userPermissions' &&
    setFor(difference.type, [difference.element]) !== undefined;
  return READ_IN_PART.has(difference.type) && entry ? 'in part' : 'other';
}

/**
 * How the files of the fixture project that came back from the org differ from the repository in what they mean
 * (decision records 0103, 0113 and 0117), in lines that name types and elements, and no value. `theirs` gives the bytes
 * of a file of the snapshot, or `null` where it holds none. `defines` says whether the fixture project defines a
 * component, so that an entry of a profile the org writes for a component of the org alone is explained. `unexplained`
 * counts the files that differ where neither the table of defaults nor the tools of the tests explain it.
 */
export function meaningLines(
  log: PublicLog,
  ours: ReadonlyMap<string, Uint8Array>,
  theirs: (path: string) => Uint8Array | null,
  defines: (type: string, fullName: string) => boolean = () => true,
): { readonly lines: string[]; readonly unexplained: number } {
  // A file that neither side reads as XML is said by how both sides read it: as text, as bytes, or one and the other.
  const typeName = (difference: Difference, forms: string): string =>
    difference.type === '' ? `(${forms})` : (log.name(difference.type) ?? '(a type that is not shown)');
  const rows = new Map<string, { files: Set<string>; entries: number; explained: number; mayBe: number }>();
  const files = { same: 0, defaults: 0, user: 0, inPart: 0, other: [] as string[] };
  const mine = (path: string): Uint8Array | null => ours.get(path) ?? null;
  for (const [path, content] of ours) {
    const other = theirs(path);
    if (other === null) continue;
    const [here, there] = [fileMeaning(path, content), fileMeaning(path, other)];
    const forms = here.form === there.form ? here.form : `${here.form} here, ${there.form} from the org`;
    const differences = compareFiles(here, there, {
      first: { ...recordTypeContext(path, mine), defines },
      second: { ...recordTypeContext(path, theirs), fromOrg: true },
    });
    for (const difference of differences) {
      const key = [typeName(difference, forms), shownElement(log, difference), CHANGES[difference.change]].join('\t');
      const row = rows.get(key) ?? { files: new Set(), entries: 0, explained: 0, mayBe: 0 };
      row.files.add(path);
      row.entries += 1;
      if (difference.explained !== null) row.explained += 1;
      if (difference.mayBeDefault) row.mayBe += 1;
      rows.set(key, row);
    }
    const kinds = new Set(differences.map(kindOf));
    kinds.delete('explained');
    if (differences.length === 0) files.same += 1;
    else if (kinds.size === 0) files.defaults += 1;
    else if (kinds.has('other')) {
      const said = differences
        .filter((difference) => kindOf(difference) === 'other')
        .map((difference) => {
          const shape =
            difference.element === '' && here.form === 'text' && there.form === 'text'
              ? `, ${textShape(here.text, there.text)}`
              : '';
          const how = `${CHANGES[difference.change]}${difference.mayBeDefault ? ', may be a default' : ''}${shape}`;
          return `${typeName(difference, forms)} ${shownElement(log, difference)} (${how})`;
        });
      files.other.push(`- ${path}: ${[...new Set(said)].join('; ')}`);
    } else if (kinds.has('in part')) files.inPart += 1;
    else files.user += 1;
  }
  const lines = [
    'What the files of the fixture project mean, held against the repository (decision records 0103, 0113 and 0117):',
    `The same: ${String(files.same)}. The same but for defaults the table of the engine explains: ${String(files.defaults)}. ` +
      `Different only by the user of the outbound message, which the tool of the tests changes on the way: ${String(files.user)}. ` +
      `Different only by entries the snapshot reads in part: ${String(files.inPart)}. Different otherwise: ${String(files.other.length)}.`,
  ];
  if (rows.size > 0) {
    lines.push(
      ...table([
        ['TYPE', 'ELEMENT', 'CHANGE', 'FILES', 'ENTRIES', 'EXPLAINED', 'MAY BE A DEFAULT'],
        ...[...rows]
          .sort(([one], [other]) => (one < other ? -1 : one > other ? 1 : 0))
          .map(([key, row]) => [
            ...key.split('\t'),
            String(row.files.size),
            String(row.entries),
            String(row.explained),
            String(row.mayBe),
          ]),
      ]),
    );
  }
  lines.push(...files.other.slice(0, DIFFERENCES_SHOWN));
  if (files.other.length > DIFFERENCES_SHOWN) {
    lines.push(`- and ${String(files.other.length - DIFFERENCES_SHOWN)} more files that differ.`);
  }
  return { lines, unexplained: files.other.length };
}

/** The words of a line for why a component of the fixture project is not compared. */
const NOT_READ_BECAUSE: Readonly<Record<ComparisonReport['notRead'][number]['reason'], string>> = {
  notRetrieved: 'the org listed it and did not hand it out',
  typeNotRead: 'the org did not list or read its type',
  readErrors: 'the reading of the org had errors',
};

/**
 * The test org held against a snapshot of the fixture project by the comparison of the engine (decision records 0114
 * and 0115): the fixture project is the first side, the org the second. Each component of the fixture project that is
 * not the same is named, with the type and the elements of each difference, never a value, and the kinds of the
 * references and the parts only one side holds. An end or a part of the fixture project is always shown, as it is a
 * name of the project. A name the org gives is shown only where `named` holds its key: the keys of the fixture project,
 * of what its analysis holds, and the targets its answer key names. Of what only the org holds, a count per type.
 * `unexplained` counts the components of the fixture project that are not the same as in the repository, but for the
 * user of the outbound message, which the tool of the tests changes on the way, and but for those that differ only by
 * entries the snapshot reads in part. Those are counted apart (`inPart`), as only a component that did not come back
 * in the retrieve of their own of decision record 0126 should have them. The pass mark of work package 3 of Phase 4 excepts only the user, so it is met when both are 0. Each has a
 * warning of its own. A component that is the same and holds references that only one analysis found is named with
 * the kinds of those references, and is no difference (decision record 0117). A component whose file holds parts, such
 * as a file of workflow rules, differs as its parts do (decision record 0118): the file that holds the outbound message
 * differs only by the user where the message does. Run 42 counted two components changed only by the user, one more
 * than run 41, which fits this. Its log does not name them.
 */
export function comparisonLines(
  log: PublicLog,
  report: ComparisonReport,
  named: ReadonlySet<string>,
): { readonly lines: string[]; readonly unexplained: number; readonly inPart: number } {
  const keyShown = (key: string, side: 'first' | 'second'): string =>
    side === 'first' || named.has(key) ? key : '(a name of the org that is not shown)';
  const typeName = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const counts = { user: 0, inPart: 0 };
  const other: string[] = [];
  const referring: string[] = [];
  const referenceSaid = (reference: ComparisonReport['components'][number]['references'][number]): string =>
    `a reference only ${reference.side === 'first' ? 'the repository' : 'the org'} holds: ${keyShown(reference.from, reference.side)} ${reference.kind} ${keyShown(reference.to, reference.side)}`;
  /** The kinds of the differences of a component, and what is said of those of the kind `other`. */
  const differencesOf = (
    component: ComparisonReport['components'][number],
  ): { readonly kinds: Set<string>; readonly said: string[] } => {
    const said: string[] = [];
    const kinds = new Set<string>();
    for (const file of component.files) {
      if (file.first === null || file.second === null) {
        said.push(file.first === null ? 'a file only the org holds' : 'a file the org does not hold');
        kinds.add('other');
      }
      for (const difference of file.differences) {
        const kind = kindOf(difference);
        kinds.add(kind);
        if (kind !== 'other') continue;
        const how = `${CHANGES[difference.change]}${difference.mayBeDefault ? ', may be a default' : ''}`;
        said.push(
          `${difference.type === '' ? '(not XML)' : typeName(difference.type)} ${shownElement(log, difference)} (${how})`,
        );
      }
    }
    // A reference does not make a component changed, and is said where something else does.
    for (const reference of component.references) said.push(referenceSaid(reference));
    for (const part of component.analysed) {
      kinds.add('other');
      said.push(
        `a part only ${part.side === 'first' ? 'the repository' : 'the org'} holds: ${keyShown(part.key, part.side)}`,
      );
    }
    kinds.delete('explained');
    return { kinds, said };
  };
  const byKey = new Map(report.components.map((component) => [component.key, component]));
  for (const component of report.components) {
    const name = `${typeName(component.type)} ${named.has(component.key) ? component.fullName : '(a name that is not shown)'}`;
    if (component.change === 'same' && component.references.length > 0) {
      referring.push(`- ${name}: ${[...new Set(component.references.map(referenceSaid))].join('; ')}`);
    }
    // The same but for defaults are counted by type, and what only the org holds below.
    if (component.change === 'added' || component.change === 'same') continue;
    if (component.change === 'removed') {
      other.push(`- ${name}: not in the org`);
      continue;
    }
    const { kinds, said } = differencesOf(component);
    // A component whose file holds parts differs as they do (decision record 0118). Each part is named on its own.
    for (const part of component.parts) {
      const held = byKey.get(part.key);
      const theirs = part.change === 'changed' && held !== undefined ? differencesOf(held).kinds : new Set(['other']);
      for (const kind of theirs) kinds.add(kind);
      if (!theirs.has('other')) continue;
      said.push(
        part.change === 'changed'
          ? `a part inside its file that differs: ${keyShown(part.key, 'first')}`
          : `a part inside its file only ${part.change === 'added' ? 'the org' : 'the repository'} holds: ${keyShown(part.key, part.change === 'added' ? 'second' : 'first')}`,
      );
    }
    if (kinds.has('other')) other.push(`- ${name}: ${[...new Set(said)].join('; ')}`);
    else if (kinds.has('in part')) counts.inPart += 1;
    else if (kinds.has('user')) counts.user += 1;
    else other.push(`- ${name}: changed where no difference is named`);
  }
  for (const one of report.notRead) {
    if (one.heldBy !== 'first') continue;
    const name = `${typeName(one.type)} ${named.has(one.key) ? one.fullName : '(a name that is not shown)'}`;
    other.push(`- ${name}: not compared, ${NOT_READ_BECAUSE[one.reason]}`);
  }
  const total = (field: 'same' | 'sameButForDefaults' | 'sameButForReferences'): number =>
    report.types.reduce((sum, type) => sum + type[field], 0);
  // A component of the fixture project is one the first side holds: the same, changed, removed or not read by the org.
  const fixture =
    total('same') +
    report.types.reduce((sum, type) => sum + type.changed + type.removed, 0) +
    report.notRead.filter((one) => one.heldBy === 'first').length;
  const changed = report.components.filter((one) => one.change === 'changed').length;
  const otherChanged = changed - counts.user - counts.inPart;
  const notInOrg = report.components.filter((one) => one.change === 'removed').length;
  const notReadByOrg = report.notRead.filter((one) => one.heldBy === 'first').length;

  const gaps: string[] = [];
  for (const [side, label] of [
    ['first', 'the fixture project'],
    ['second', 'the test org'],
  ] as const) {
    const snapshot = report[side];
    if (snapshot.status === 'partial') gaps.push(`the snapshot of ${label} is partial`);
    if (snapshot.filesNotPlaced + snapshot.componentsNotPlaced > 0) {
      gaps.push(
        `${plural(snapshot.filesNotPlaced, 'file', 'files')} and ${plural(snapshot.componentsNotPlaced, 'component', 'components')} of ${label} cannot be placed`,
      );
    }
    if (report.analysis === 'compared' && snapshot.analysisErrors > 0) {
      gaps.push(`the analysis of ${label} had ${plural(snapshot.analysisErrors, 'error', 'errors')}`);
    }
  }
  const lines = [
    'The test org held against the fixture project, component by component, by the comparison of the engine (decision records 0114 and 0115):',
    report.complete ? 'The comparison is complete.' : `The comparison is not complete: ${gaps.join(', and ')}.`,
    report.analysis === 'compared'
      ? 'What the analyses found is compared too.'
      : `Only the files are compared: ${report.analysis === 'notAnalysed' ? 'a snapshot is not analysed' : 'two versions of the engine analysed them'}.`,
    `Components of the fixture project: ${String(fixture)}. The same: ${String(total('same') - total('sameButForDefaults'))}. ` +
      `The same but for defaults the table of the engine explains: ${String(total('sameButForDefaults'))}. ` +
      `Changed only by the user of the outbound message: ${String(counts.user)}. ` +
      `Changed only by entries the snapshot reads in part: ${String(counts.inPart)}. ` +
      `Changed otherwise: ${String(otherChanged)}. Not in the org: ${String(notInOrg)}. Not read by the org: ${String(notReadByOrg)}.`,
  ];
  lines.push(...other.slice(0, DIFFERENCES_SHOWN));
  if (other.length > DIFFERENCES_SHOWN) {
    lines.push(`- and ${String(other.length - DIFFERENCES_SHOWN)} more components that differ.`);
  }
  if (total('sameButForReferences') > 0) {
    lines.push(
      `Of the same, with references that only one analysis found, which make no difference (decision record 0117): ${String(total('sameButForReferences'))}.`,
      ...referring.slice(0, DIFFERENCES_SHOWN),
    );
    if (referring.length > DIFFERENCES_SHOWN) {
      lines.push(`- and ${String(referring.length - DIFFERENCES_SHOWN)} more components.`);
    }
  }
  const onlyOrg = new Map<string, number>();
  for (const component of report.components) {
    if (component.change !== 'added') continue;
    const type = typeName(component.type);
    onlyOrg.set(type, (onlyOrg.get(type) ?? 0) + 1);
  }
  for (const one of report.notRead) {
    if (one.heldBy !== 'second') continue;
    const type = typeName(one.type);
    onlyOrg.set(type, (onlyOrg.get(type) ?? 0) + 1);
  }
  const onlyOrgTotal = [...onlyOrg.values()].reduce((sum, one) => sum + one, 0);
  lines.push(
    `Components only the org holds: ${String(onlyOrgTotal)}${
      onlyOrg.size === 0
        ? '.'
        : `, by type: ${[...onlyOrg]
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([type, many]) => `${type} ${String(many)}`)
            .join(', ')}.`
    }`,
  );
  const unkeyed = (side: 'first' | 'second'): number => report.notCompared.filter((one) => one.side === side).length;
  if (report.notCompared.length > 0) {
    lines.push(
      `Components whose name no key can hold, not compared: of the fixture project ${String(unkeyed('first'))}, of the org ${String(unkeyed('second'))}.`,
    );
  }
  return {
    lines,
    unexplained: otherChanged + notInOrg + notReadByOrg + unkeyed('first'),
    inPart: counts.inPart,
  };
}

/**
 * A remark of Salesforce about a retrieve, as it may be printed: its form,
 * without the name of the component it is about. A remark of a form that
 * is not known is shown in everyday words.
 */
export function remarkForm(log: PublicLog, remark: unknown, names: ReadonlySet<string> = new Set()): string {
  const said = text(remark).trim();
  const notFound = /^Entity of type '([^']*)' named '[^']*' cannot be found$/.exec(said);
  if (notFound !== null) {
    return `Entity of type '${log.name(notFound[1]) ?? '(not shown)'}' named '(a name)' cannot be found`;
  }
  return `a remark of a form that is not known. Its everyday words: ${everydayWords(said, names)}`;
}

/**
 * The form of a name: every run of letters, digits and underscores is written as `a`, and what stands between
 * them stays. `Account.My_View` and `Contact.Other` both have the form `a.a`. It says how a name is built and
 * nothing of the name.
 */
export function nameForm(name: string): string {
  // The folder of unfiled items has the same name in every org.
  const form = name
    .split('unfiled$public')
    .map((part) =>
      part
        .replace(/%[0-9A-Fa-f]{2}/g, '%')
        .replace(/[A-Za-z0-9_]+/g, 'a')
        .replace(/[^a%./$ ()&'+,:-]/g, '?'),
    )
    .join('unfiled$public');
  return form.length > 40 ? `${form.slice(0, 40)}…` : form;
}

/** The words of the source format, which are the same in every org: its folders, the endings of its files, its types. */
let format: { folders: Set<string>; endings: Set<string>; types: Set<string> } | undefined;
function sourceFormat(): { folders: Set<string>; endings: Set<string>; types: Set<string> } {
  if (format !== undefined) return format;
  interface Type {
    readonly name?: string;
    readonly directoryName?: string;
    readonly suffix?: string;
    readonly children?: { readonly types?: Readonly<Record<string, Type>> };
  }
  const found = {
    folders: new Set<string>(),
    // Endings a file has whatever it is about.
    endings: new Set('xml txt json js css html htm png jpg jpeg gif svg ico pdf zip csv md'.split(' ')),
    types: new Set<string>(),
  };
  const add = (type: Type): void => {
    if (type.name !== undefined) found.types.add(type.name);
    if (type.directoryName !== undefined) found.folders.add(type.directoryName);
    if (type.suffix !== undefined) found.endings.add(type.suffix);
    for (const child of Object.values(type.children?.types ?? {})) add(child);
  };
  for (const type of Object.values(registry.types as Readonly<Record<string, Type>>)) add(type);
  for (const ending of Object.keys(registry.suffixes)) found.endings.add(ending);
  format = found;
  return found;
}

/**
 * The place of something that could not be read as metadata, without a name of the org. The place is a path in
 * what the org handed out, or a type and the name of a component. Of a path, the first folder and the ending of
 * the file are shown if they are words of the source format, which the org cannot choose. Of a component, the
 * type and the form of the name.
 */
export function placeForm(log: PublicLog, at: string): string {
  const known = sourceFormat();
  const component = /^([A-Za-z][A-Za-z0-9]*) (.+)$/.exec(at);
  if (component !== null) {
    const type = component[1] ?? '';
    return `a component of the type ${known.types.has(type) ? (log.name(type) ?? '(not shown)') : '(not shown)'}, with a name of the form ${nameForm(component[2] ?? '')}`;
  }
  const parts = at.split('/');
  const folder = parts[0] ?? '';
  const [, ending = '', meta = ''] = /\.([A-Za-z0-9]+)(-meta\.xml)?$/.exec(parts.at(-1) ?? '') ?? [];
  return (
    `in ${parts.length > 1 && known.folders.has(folder) ? (log.name(folder) ?? '(a folder that is not shown)') : '(a folder that is not shown)'}, ` +
    `${String(parts.length - 1)} ${parts.length === 2 ? 'level' : 'levels'} deep, ` +
    `a name that ends in ${known.endings.has(ending) ? `.${ending}${meta}` : '(an ending that is not shown)'}`
  );
}

/** A name without what an org is known to write in two ways: case, encoded characters, the prefix of a package. */
const ALIKE: readonly { readonly how: string; readonly of: (name: string) => string }[] = [
  { how: 'only in upper and lower case', of: (name) => name.toLowerCase() },
  {
    how: 'only in how a character is encoded',
    of: (name) => {
      try {
        return decodeURIComponent(name).toLowerCase();
      } catch {
        return name.toLowerCase();
      }
    },
  },
  {
    how: 'only in the prefix of a package',
    // `ns__Name__c` and `Name__c`, not `Name__c` and `c`.
    of: (name) => name.toLowerCase().replace(/(^|[./])[a-z0-9]+__(?![a-z]{1,7}(?:$|[./]))/g, '$1'),
  },
  {
    how: 'in what stands before its last dot or slash',
    of: (name) => name.toLowerCase().split(/[./]/).at(-1) ?? '',
  },
];

/** The most forms of names that are shown for one type. */
const FORMS_SHOWN = 4;

/** The endings Salesforce gives the name of an object by its kind. No org chooses them. */
const OBJECT_ENDINGS: ReadonlySet<string> = new Set([
  '__c',
  '__mdt',
  '__e',
  '__b',
  '__x',
  '__kav',
  '__ka',
  '__dlm',
  '__dll',
  '__chn',
]);

/** The types whose components are parts of an object, so that an object stands before the dot of their name. */
let partsOfObject: ReadonlySet<string> | undefined;
function isPartOfObject(type: string): boolean {
  partsOfObject ??= new Set(
    Object.values(registry.types['customobject']?.children?.types ?? {}).map((part) => part.name),
  );
  return partsOfObject.has(type);
}

/**
 * How the name of an object ends: with an ending Salesforce gives a kind of custom object, or with none, as the
 * name of a standard object does. It says what kind of object it is and nothing of its name. It is asked only
 * of the name of an object: of a component of the type `CustomObject`, and of what stands before the dot in the
 * name of a part of one.
 */
export function objectKind(name: string): string {
  const ending = /__[A-Za-z]{1,8}$/.exec(name)?.[0];
  if (ending === undefined) return 'no ending of a custom object';
  return OBJECT_ENDINGS.has(ending) ? `ends in ${ending}` : 'an ending that is not shown';
}

/** The names Salesforce said it cannot find in a retrieve, by type. The names are compared and never shown. */
function notFoundNames(remarks: readonly string[]): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const { type, fullName } of notFoundIn(remarks)) {
    found.set(type, (found.get(type) ?? new Set<string>()).add(fullName));
  }
  return found;
}

/** A letter, a digit or an underscore, of any script. */
const WORD = '[\\p{L}\\p{N}_]';

/**
 * A remark with a name cut out wherever it stands as a name of its own, or `null` if it stands nowhere so. A
 * name of its own has no letter, digit or underscore before or after it, and is not one side of a longer name
 * with a dot: `Plan` stands in neither `Plans` nor `Plan.Field__c` nor `My.Plan`. Upper and lower case count.
 */
function withoutName(remark: string, name: string): string | null {
  if (name === '') return null;
  const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alone = new RegExp(`(?<!${WORD})(?<!${WORD}\\.)${literal}(?!${WORD})(?!\\.${WORD})`, 'gu');
  const cut = remark.replace(alone, ' … ');
  return cut === remark ? null : cut;
}

const tallied = (counts: ReadonlyMap<string, number>, most = Infinity): string =>
  [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, most)
    .map(([name, times]) => `${name} (${String(times)})`)
    .join(', ') + (counts.size > most ? `, and ${String(counts.size - most)} more` : '');

/** A component as the inventory of a snapshot has it. */
export interface InventoryRow {
  readonly type: string;
  readonly fullName: string;
  readonly listed: boolean;
  readonly retrieved: boolean;
  readonly namespacePrefix: string | null;
  readonly manageableState: string | null;
}

/**
 * What can be said about the components the org listed and did not hand out, and about the ones it handed out
 * and had not listed, without a name: how many, of which package state, how their names are built, whether the
 * object or the folder they belong to came back, whether they came back under a name that is nearly the same,
 * of how many Salesforce remarked that it cannot find them, and how many a remark of another form names.
 *
 * `remarks`: what Salesforce remarked about the retrieves, as the engine kept it. `remarksMade`: how many
 * remarks Salesforce made. The engine keeps the first of each retrieve, so the lines say when a count of what
 * Salesforce remarked can be too low.
 */
export function missingLines(
  log: PublicLog,
  items: readonly InventoryRow[],
  remarks: readonly string[] = [],
  remarksMade = remarks.length,
): string[] {
  interface Item {
    readonly name: string;
    readonly packaged: boolean;
    readonly prefix: string;
    readonly state: string;
  }
  const notFound = notFoundNames(remarks);
  /** The remarks that do not say "cannot be found". */
  const otherRemarks = remarks.filter((remark) => notFoundIn([remark]).length === 0);
  /** The names of the remarks "cannot be found" that a line has spoken of, as type and name. */
  const spokenOf = new Set<string>();
  const remarked = (type: string, names: readonly string[]): number => {
    const said = notFound.get(type);
    const hit = names.filter((name) => said?.has(name) === true);
    for (const name of hit) spokenOf.add(`${type}\u0000${name}`);
    return hit.length;
  };
  const types = new Map<string, { listed: number; missing: Item[]; unlisted: Item[] }>();
  const states = new Map<string, 'retrieved' | 'not retrieved'>();
  for (const row of items) {
    const group = types.get(row.type) ?? { listed: 0, missing: [], unlisted: [] };
    types.set(row.type, group);
    states.set(`${row.type}\u0000${row.fullName}`, row.retrieved ? 'retrieved' : 'not retrieved');
    const item: Item = {
      name: row.fullName,
      packaged: (row.namespacePrefix ?? '') !== '',
      prefix: row.namespacePrefix ?? '',
      state: log.name(row.manageableState) ?? 'none',
    };
    if (row.listed) group.listed += 1;
    if (row.listed && !row.retrieved) group.missing.push(item);
    if (!row.listed && row.retrieved) group.unlisted.push(item);
  }
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const tally = (values: readonly string[]): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return counts;
  };
  /** Whether what a name belongs to, an object or a folder, is in the snapshot. */
  const owners = (type: string, names: readonly Item[], mark: string, ownerType: string): string | null => {
    // A name in a folder can hold a dot of its own. It belongs to the folder, not to an object.
    const owned = names.filter((item) => item.name.includes(mark) && (mark === '/' || !item.name.includes('/')));
    if (owned.length === 0) return null;
    const found = tally(
      owned.map((item) => {
        const owner = item.name.slice(0, item.name.indexOf(mark));
        if (owner === 'unfiled$public') return 'is the folder of unfiled items';
        const state = states.get(`${ownerType}\u0000${owner}`);
        return state === undefined ? 'is not in the list' : state === 'retrieved' ? 'came back' : 'did not come back';
      }),
    );
    const said = `${mark === '.' ? 'What stands before the dot, as' : 'The folder before the slash, as'} ${shown(ownerType)}: ${tallied(found)}`;
    // The objects the org does not list: how many they are, of what kind, and whether Salesforce cannot find them.
    const strangers = [
      ...new Set(
        owned
          .map((item) => item.name.slice(0, item.name.indexOf(mark)))
          .filter((owner) => owner !== 'unfiled$public' && !states.has(`${ownerType}\u0000${owner}`)),
      ),
    ];
    // What stands before the dot is the name of an object only for a part of an object.
    if (mark !== '.' || strangers.length === 0 || !isPartOfObject(type)) return said;
    const cannot = remarked(ownerType, strangers);
    return (
      `${said}. Not in the list: ${plural(strangers.length, 'object', 'different objects')}, by how the name ends: ${tallied(tally(strangers.map(objectKind)))}` +
      (notFound.size > 0 ? `. Salesforce remarked of ${String(cannot)} of them that it cannot be found` : '')
    );
  };
  const about = (type: string, names: readonly Item[]): string[] => {
    const parts: string[] = [];
    const packaged = names.filter((item) => item.packaged).length;
    if (packaged > 0) parts.push(`Of a package: ${String(packaged)}`);
    const stated = tally(names.map((item) => item.state));
    if (stated.size > 1 || !stated.has('none')) parts.push(`State: ${tallied(stated)}`);
    parts.push(`Forms of the names: ${tallied(tally(names.map((item) => nameForm(item.name))), FORMS_SHOWN)}`);
    if (type === 'CustomObject')
      parts.push(`By how the name ends: ${tallied(tally(names.map((item) => objectKind(item.name))))}`);
    const object = owners(type, names, '.', 'CustomObject');
    if (object !== null) parts.push(object);
    const folder = owners(type, names, '/', type === 'EmailTemplate' ? 'EmailFolder' : `${type}Folder`);
    if (folder !== null) parts.push(folder);
    return parts;
  };

  const lines: string[] = [];
  const byName = ([a]: [string, unknown], [b]: [string, unknown]): number => a.localeCompare(b);
  const withMissing = [...types].filter(([, group]) => group.missing.length > 0).sort(byName);
  if (withMissing.length > 0) {
    lines.push(
      '',
      'Components the org listed and did not hand out, by type. A name is shown as its form only: "a" stands for letters, digits and underscores.',
    );
    for (const [type, group] of withMissing) {
      const parts = [
        `${String(group.missing.length)} of ${String(group.listed)} did not come back`,
        ...about(type, group.missing),
      ];
      if (notFound.size > 0) {
        const cannot = remarked(
          type,
          group.missing.map((item) => item.name),
        );
        if (cannot > 0) parts.push(`Salesforce remarked of ${String(cannot)} that it cannot be found`);
      }
      // A remark of another form that holds the name of a missing component. It can be about the component, or
      // hold a word that is the same as its name. The remark is shown with the name cut out: a name can be an
      // everyday word, and then the line would say which of the words shown is a name.
      const forms = new Map<string, number>();
      let held = 0;
      for (const item of group.missing) {
        const about = new Set(
          otherRemarks
            .map((remark) => withoutName(remark, item.name))
            .filter((cut) => cut !== null)
            .map((cut) => everydayWords(cut)),
        );
        if (about.size > 0) held += 1;
        for (const form of about) forms.set(form, (forms.get(form) ?? 0) + 1);
      }
      if (held > 0) {
        parts.push(
          `A remark of Salesforce of another form holds the name of ${String(held)}. In everyday words, without the name: ${tallied(forms)}`,
        );
      }
      // A component that came back under a name that is nearly the one the org listed.
      const twins = new Map<string, number>();
      for (const item of group.missing) {
        // The prefix the org states for the component says more than the form of the name: a short name after a
        // prefix looks like the ending of a custom object.
        const short =
          item.prefix !== '' && item.name.startsWith(`${item.prefix}__`)
            ? item.name.slice(item.prefix.length + 2)
            : null;
        if (short !== null && group.unlisted.some((other) => other.name.toLowerCase() === short.toLowerCase())) {
          const how = 'only in the prefix of its package';
          twins.set(how, (twins.get(how) ?? 0) + 1);
          continue;
        }
        const rule = ALIKE.find(({ of }) => group.unlisted.some((other) => of(other.name) === of(item.name)));
        if (rule !== undefined) twins.set(rule.how, (twins.get(rule.how) ?? 0) + 1);
      }
      if (twins.size > 0) parts.push(`Came back, not listed, under a name that differs ${tallied(twins)}`);
      lines.push(`- ${shown(type)}: ${parts.join('. ')}.`);
    }
  }
  const withUnlisted = [...types].filter(([, group]) => group.unlisted.length > 0).sort(byName);
  if (withUnlisted.length > 0) {
    lines.push('', 'Components the org handed out and had not listed, by type:');
    for (const [type, group] of withUnlisted) {
      lines.push(`- ${shown(type)}: ${[String(group.unlisted.length), ...about(type, group.unlisted)].join('. ')}.`);
    }
  }
  // What Salesforce cannot find and no line above has spoken of.
  const rest = new Map<string, number>();
  for (const [type, names] of notFound) {
    for (const name of names) {
      if (spokenOf.has(`${type}\u0000${name}`)) continue;
      const state = states.get(`${type}\u0000${name}`);
      const what = `${shown(type)}, ${state === undefined ? 'a name the org did not list' : state === 'retrieved' ? 'a component that came back all the same' : 'a component that did not come back'}`;
      rest.set(what, (rest.get(what) ?? 0) + 1);
    }
  }
  if (rest.size > 0) {
    lines.push('', `Other names Salesforce remarked it cannot find, by type: ${tallied(rest)}.`);
  }
  if (lines.length > 0 && remarksMade > remarks.length) {
    lines.push(
      '',
      `Salesforce made ${String(remarksMade)} remarks about the retrieves, and the snapshot keeps ${String(remarks.length)} of them. The counts above of what Salesforce remarked can be too low.`,
    );
  }
  return lines;
}

/**
 * What the retrieve of the profiles, permission sets, groups and muting permission sets said in its note (decision
 * record 0126), in numbers only: how many of the four types were asked for with how many other components and, since
 * decision record 0128, how many definitions of flows, in how many retrieves and seconds, and how many of those the
 * snapshot holds came back whole, since decision record 0161 how many translations the org listed, the snapshot holds
 * and came back with what they translate, and since decision record 0178 how many settings of profiles the org listed,
 * the snapshot holds and came back with the profiles.
 */
function accessRetrievedLine(details: Readonly<Record<string, unknown>>): string {
  const number = (key: string): string => {
    const value = details[key];
    return typeof value === 'number' ? String(value) : '?';
  };
  const [startedAt, endedAt] = [Date.parse(text(details['startedAt'])), Date.parse(text(details['endedAt']))];
  const took = Number.isNaN(startedAt) || Number.isNaN(endedAt) ? '?' : seconds(endedAt - startedAt);
  return (
    `The retrieve of the access components (decision record 0126): ${number('asked')} of the four types with ` +
    `${number('granted')} components they can give access to` +
    (typeof details['translations'] === 'number' && details['translations'] > 0 ? ' or translate' : '') +
    (typeof details['definitions'] === 'number'
      ? ` and ${plural(details['definitions'], 'definition of a flow', 'definitions of flows')}`
      : '') +
    `, in ${typeof details['retrieves'] === 'number' ? plural(details['retrieves'], 'retrieve', 'retrieves') : '? retrieves'} and ${took} s. ` +
    `Of the ${number('held')} the snapshot holds, ${number('whole')} came back whole.` +
    (typeof details['translations'] === 'number'
      ? ` Translations (decision record 0161): ${number('translations')} listed, ${number('translationsHeld')} held, ${number('translationsWhole')} came back with what they translate.`
      : '') +
    (typeof details['settings'] === 'number'
      ? ` Settings of profiles (decision record 0178): ${number('settings')} listed, ${number('settingsHeld')} held, ${number('settingsWhole')} came back with the profiles.`
      : '')
  );
}

/**
 * What the warning that the org did not name the versions of its flows says of the two queries behind it (decision
 * record 0078): how the org answered each, and the code of its failure. The issue alone shows only the code of the
 * first one, and the line of the versions counts no other version both where there is none and where the org did
 * not answer.
 */
export function flowVersionsNotReadLine(log: PublicLog, details: Record<string, unknown>): string {
  const answered = (state: unknown, code: unknown): string => {
    const why = code === null || code === undefined ? '' : ` (${log.code(code) ?? 'a code that is not shown'})`;
    if (state === 'whole') return `answered in whole${why}`;
    if (state === 'partial') return `answered in part${why}`;
    if (state === 'none') return why === '' ? 'not asked' : `not answered${why}`;
    return 'of a state that is not known';
  };
  return (
    `The warning FLOW_VERSIONS_NOT_READ: the query of FlowDefinition was ${answered(details['state'], details['code'])}, ` +
    `the query of Flow ${answered(details['versionsState'], details['versionsCode'])}. ` +
    `Flows the org listed and named no version of: ${log.count(details['notNamed'])}.`
  );
}

/**
 * The standard objects whose files a snapshot is counted for (finding 11 of the plan of Phase 3). The documentation
 * says that a retrieve of a standard object brings its custom fields and the standard fields that can be
 * customised, without the fields of the system (`docs/research/phase-0/salesforce-libs.md`). With person accounts
 * on, an org lists their fields under `Account` and hands them out under `PersonAccount` (decision record 0071), so
 * that folder is counted too.
 */
const STANDARD_OBJECTS: readonly string[] = ['Account', 'Contact', 'PersonAccount'];
/**
 * The child relationship that stands for those of the standard lookups: `Contacts`, which Salesforce gives `Account`
 * through the standard field `Contact.AccountId` and which the Apex of the fixture project uses.
 */
const CHILD_RELATIONSHIP = 'Contacts';

/** The codes the reader of XML of the engine refuses a file with (`extraction/xml.ts`). */
const XML_CODES: ReadonlySet<string> = new Set(['XML_MALFORMED', 'XML_NOT_UTF8', 'XML_UNSUPPORTED']);

/** A refusal of the reader of XML, as the store keeps it: its code, its message and its details. */
export interface XmlRefusal {
  readonly code: string;
  readonly message: string;
  readonly details: Record<string, unknown>;
}

/** The white space of XML: space, tab, carriage return and line feed. Other white space of Unicode is no such. */
const XML_SPACE = /^[ \t\r\n]+/;

/**
 * The form of the text of a file, in words of the step: whether it is empty, only a byte order mark, only white space
 * or `(hidden)`, which Salesforce hands out for the code of a class of a managed package, what it starts with, after a
 * byte order mark of UTF-8 or white space of XML, whether a `<` stands in it, and how many bytes and lines it has.
 * Nothing of what it holds is shown.
 */
export function textForm(bytes: Uint8Array | null): string {
  if (bytes === null) return 'the snapshot holds no file at that path';
  if (bytes.length === 0) return 'the file is empty';
  const written = Buffer.from(bytes).toString('utf8');
  // Lines as the reader of XML counts them, so that they agree with the line it stopped at.
  const lines = written.split(/\r\n|\r|\n/).length;
  const size = `${String(bytes.length)} ${bytes.length === 1 ? 'byte' : 'bytes'}, ${String(lines)} ${lines === 1 ? 'line' : 'lines'}`;
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    return `the file starts with a byte order mark of UTF-16 or UTF-32 (${size})`;
  }
  const marked = written.startsWith('\uFEFF');
  const unmarked = marked ? written.slice(1) : written;
  if (unmarked === '') return `the file holds only a byte order mark (${size})`;
  const spaced = XML_SPACE.exec(unmarked) !== null;
  const rest = unmarked.replace(XML_SPACE, '');
  const after = [marked ? 'a byte order mark' : null, spaced ? 'white space' : null].filter((one) => one !== null);
  const before = after.length === 0 ? '' : `, after ${after.join(' and ')}`;
  if (rest === '') return `the file holds only white space${marked ? ', after a byte order mark' : ''} (${size})`;
  if (rest.replace(/[ \t\r\n]+$/, '') === '(hidden)') return `the file holds only "(hidden)"${before} (${size})`;
  const start = /^<\?xml[ \t\r\n]/.test(rest)
    ? 'starts with the declaration of XML'
    : rest.startsWith('<')
      ? 'starts with "<"'
      : `starts with a character that is not "<"${/^\s/.test(rest) ? ', which XML does not take for white space' : ''}, and holds ${rest.includes('<') ? 'a' : 'no'} "<"`;
  return `the file ${start}${before} (${size})`;
}

/**
 * Each file the analysis could not read as XML, counted by its code, its place, where the reader stopped, the words of
 * the reader that are everyday words, and the form of its text (`textForm`), the most frequent first and at most
 * `MISSING_SHOWN` forms. Run 75 of "Live org" showed 7 such errors that the log could not place.
 *
 * `bytesOf`: the bytes of a file of the snapshot. `names`: the names of metadata types, which `everydayWords` keeps
 * after the word "type".
 */
export function notXmlLines(
  log: PublicLog,
  refusals: readonly XmlRefusal[],
  bytesOf: (path: string) => Uint8Array | null,
  names: ReadonlySet<string>,
): string[] {
  const forms = new Map<string, number>();
  for (const { code, message, details } of refusals) {
    const path = text(details['path']);
    const at =
      typeof details['line'] === 'number' && typeof details['column'] === 'number'
        ? `line ${String(details['line'])}, column ${String(details['column'])}`
        : 'no line';
    // The message starts with the path, which is left out. A message that does not is shown as none.
    const said = message.startsWith(`${path}: `) ? everydayWords(message.slice(path.length + 2), names) : '';
    const form = `${log.code(code) ?? 'UNKNOWN'} ${placeForm(log, path)}, ${at}. In everyday words: ${said.replace(/\.$/, '') || '(none)'}. Its text: ${textForm(bytesOf(path))}.`;
    forms.set(form, (forms.get(form) ?? 0) + 1);
  }
  if (forms.size === 0) return [];
  const sorted = [...forms].sort(([a, timesA], [b, timesB]) => timesB - timesA || a.localeCompare(b));
  const more = sorted.slice(MISSING_SHOWN).reduce((sum, [, times]) => sum + times, 0);
  return [
    'What the analysis could not read as XML:',
    ...sorted.slice(0, MISSING_SHOWN).map(([form, times]) => `- ${plural(times, 'time', 'times')}: ${form}`),
    ...(more > 0 ? [`- and ${plural(more, 'file', 'files')} more, in other forms.`] : []),
  ];
}

/**
 * What a snapshot holds of the standard objects above, in numbers: the file of each object, its fields, standard
 * and custom, those that name a relationship, and its other files. Then where the child relationship above stands:
 * in a file of metadata (`-meta.xml`) as the whole text of an element, counted by the name of the element, which is
 * a word of the Metadata API, so that a definition (`relationshipName`) is told from a use (`relationship` of a
 * report type) and from a label; and as a word in any other file, such as Apex or a page, counted by the first
 * folder of its path. Nothing of a file of the org is shown but these numbers and names.
 *
 * `paths`: the paths of the snapshot. `textOf`: the text of one of them. `ours`: the paths of the fixture project.
 */
export function standardObjectLines(
  log: PublicLog,
  paths: readonly string[],
  textOf: (path: string) => string,
  ours: ReadonlySet<string>,
): string[] {
  const names = (path: string): boolean => textOf(path).includes('<relationshipName>');
  const rows = STANDARD_OBJECTS.map((object) => {
    const folder = `objects/${object}/`;
    const below = paths.filter((path) => path.startsWith(folder));
    const own = below.includes(`${folder}${object}.object-meta.xml`);
    const fields = below.filter((path) => path.startsWith(`${folder}fields/`));
    const standard = fields.filter((path) => !path.slice(`${folder}fields/`.length).includes('__'));
    return [
      object,
      own ? 'yes' : 'no',
      String(standard.length),
      String(fields.length - standard.length),
      String(fields.filter(names).length),
      String(below.length - fields.length - (own ? 1 : 0)),
    ];
  });
  const standardFields = paths.filter((path) => {
    const field = /^objects\/[^/]+\/fields\/([^/]+)\.field-meta\.xml$/.exec(path)?.[1];
    return field !== undefined && !field.includes('__');
  });

  const element = new RegExp(`<([A-Za-z][A-Za-z0-9]*)(?:\\s[^>]*)?>\\s*${CHILD_RELATIONSHIP}\\s*</\\1>`, 'g');
  const word = new RegExp(`\\b${CHILD_RELATIONSHIP}\\b`);
  const byElement = new Map<string, number>();
  const byFolder = new Map<string, number>();
  const found = { metadata: 0, metadataOfOurs: 0, other: 0, otherOfOurs: 0 };
  for (const path of paths) {
    const text = textOf(path);
    if (path.endsWith('-meta.xml')) {
      const elements = new Set(
        [...text.matchAll(element)].map((one) => log.name(one[1]) ?? '(an element that is not shown)'),
      );
      if (elements.size === 0) continue;
      found.metadata += 1;
      if (ours.has(path)) found.metadataOfOurs += 1;
      for (const name of elements) byElement.set(name, (byElement.get(name) ?? 0) + 1);
    } else if (word.test(text)) {
      found.other += 1;
      if (ours.has(path)) found.otherOfOurs += 1;
      const folder = log.name(path.split('/')[0]) ?? '(a folder that is not shown)';
      byFolder.set(folder, (byFolder.get(folder) ?? 0) + 1);
    }
  }
  const listed = (counts: ReadonlyMap<string, number>): string =>
    counts.size === 0
      ? 'none'
      : [...counts]
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([name, times]) => `${name} ${String(times)}`)
          .join(', ');
  const objects = `${STANDARD_OBJECTS.slice(0, -1).join(', ')} and ${STANDARD_OBJECTS.at(-1) ?? ''}`;
  return [
    '',
    `What the snapshot holds of the standard objects ${objects}:`,
    ...table([
      [
        'OBJECT',
        'FILE OF THE OBJECT',
        'STANDARD FIELDS',
        'CUSTOM FIELDS',
        'FIELDS THAT NAME A RELATIONSHIP',
        'OTHER FILES',
      ],
      ...rows,
    ]),
    `Files of standard fields of any object: ${String(standardFields.length)}. Of them, files that name a relationship (relationshipName): ${String(standardFields.filter(names).length)}.`,
    `The child relationship ${CHILD_RELATIONSHIP} of the standard field Contact.AccountId, as the whole text of an element of a file of metadata: in ${plural(found.metadata, 'file', 'files')}, of which ${String(found.metadataOfOurs)} of the fixture project. Files by the element: ${listed(byElement)}.`,
    `The word ${CHILD_RELATIONSHIP} in another file: in ${plural(found.other, 'file', 'files')}, of which ${String(found.otherOfOurs)} of the fixture project. Files by the first folder: ${listed(byFolder)}.`,
  ];
}

/** Says what the database holds of a snapshot. Returns whether every component and file of the fixture project is in it. */
function describe(log: PublicLog, store: Store, snapshotId: number): boolean {
  const files = store.get(
    `SELECT COUNT(*) AS files, COALESCE(SUM(b.raw_size), 0) AS bytes
       FROM snapshot_file f JOIN blob b ON b.id = f.blob_id WHERE f.snapshot_id = ?`,
    snapshotId,
  );
  const inventory = store.get(
    `SELECT COUNT(*) AS items, COALESCE(SUM(listed), 0) AS listed,
            COALESCE(SUM(listed = 1 AND retrieved = 1), 0) AS retrieved, COALESCE(SUM(listed = 0), 0) AS unlisted, COALESCE(SUM(namespace_prefix IS NOT NULL AND namespace_prefix <> ''), 0) AS packaged
       FROM inventory_item WHERE snapshot_id = ?`,
    snapshotId,
  );
  log.say(
    `Components: ${log.count(count(inventory?.['listed']))} listed by the org, ${log.count(count(inventory?.['retrieved']))} of them retrieved, ` +
      `${log.count(count(inventory?.['unlisted']))} retrieved that the org had not listed, ${log.count(count(inventory?.['packaged']))} of a package with a namespace.`,
  );
  log.say(`Files: ${log.count(count(files?.['files']))}, together ${log.count(count(files?.['bytes']))} bytes.`);

  // The retrieves.
  const chunks = store.all(
    `SELECT seq, status, attempts, json_array_length(members) AS types,
            (SELECT COALESCE(SUM(json_array_length(g.value, '$.members')), 0) FROM json_each(members) g) AS members,
            (julianday(finished_at) - julianday(started_at)) * 86400.0 AS took
       FROM retrieve_chunk WHERE snapshot_id = ? ORDER BY seq`,
    snapshotId,
  );
  if (chunks.length > 0) {
    const by = (status: string): number => chunks.filter((chunk) => chunk['status'] === status).length;
    const took = chunks
      .map((chunk) => chunk['took'])
      .filter((value): value is number => typeof value === 'number')
      .sort((a, b) => a - b);
    const members = chunks.map((chunk) => count(chunk['members']));
    log.say(
      `Retrieves: ${plural(chunks.length, 'chunk', 'chunks')}, ${String(by('done'))} stored, ${String(by('failed'))} failed, ` +
        `${String(by('pending') + by('running'))} not ended. Started more than once: ${String(chunks.filter((chunk) => count(chunk['attempts']) > 1).length)}.`,
    );
    log.say(
      `Components asked for per chunk: ${String(Math.min(...members))} to ${String(Math.max(...members))}.` +
        (took.length > 0
          ? ` Seconds per chunk: shortest ${(took[0] ?? 0).toFixed(1)}, median ${(took[Math.floor(took.length / 2)] ?? 0).toFixed(1)}, longest ${(took.at(-1) ?? 0).toFixed(1)}.`
          : ''),
    );
    for (const line of table([
      ['CHUNK', 'COMPONENTS', 'TYPES', 'SECONDS', 'STARTS', 'STATE'],
      ...chunks
        .slice(0, CHUNKS_SHOWN)
        .map((chunk) => [
          String(count(chunk['seq'])),
          String(count(chunk['members'])),
          String(count(chunk['types'])),
          typeof chunk['took'] === 'number' ? chunk['took'].toFixed(1) : '',
          String(count(chunk['attempts'])),
          log.name(chunk['status']) ?? 'unknown',
        ]),
    ])) {
      log.say(line);
    }
    if (chunks.length > CHUNKS_SHOWN) log.say(`and ${String(chunks.length - CHUNKS_SHOWN)} more chunks.`);
  }

  // The types.
  const types = store.all(
    'SELECT type, listed, retrieved, listing FROM snapshot_type_coverage WHERE snapshot_id = ? ORDER BY type',
    snapshotId,
  );
  const shown = (type: unknown): string => log.name(type) ?? '(a type that is not shown)';
  const withSomething = types.filter(
    (type) => count(type['listed']) > 0 || count(type['retrieved']) > 0 || type['listing'] !== 'ok',
  );
  const empty = types.filter((type) => !withSomething.includes(type));
  if (types.length > 0) {
    log.say('');
    log.say(
      `Metadata types: ${String(types.length)}. With a component or with a listing that is not ok: ${String(withSomething.length)}.`,
    );
    for (const line of table([
      ['TYPE', 'LISTED', 'RETRIEVED', 'LISTING'],
      ...withSomething.map((type) => [
        shown(type['type']),
        String(count(type['listed'])),
        String(count(type['retrieved'])),
        log.name(type['listing']) ?? 'unknown',
      ]),
    ])) {
      log.say(line);
    }
    if (empty.length > 0) {
      log.say(
        `Types the org describes and lists no component of (${String(empty.length)}): ${empty.map((type) => shown(type['type'])).join(', ')}`,
      );
    }
  }

  // What was observed.
  const issues = store.all(
    'SELECT severity, code, message, details FROM snapshot_issue WHERE snapshot_id = ? ORDER BY id',
    snapshotId,
  );
  log.say('');
  log.say(`Observations: ${String(issues.length)}.`);
  const groups = new Map<
    string,
    { issues: number; components: number; types: Set<string>; codes: Map<string, number> }
  >();
  const remarks = new Map<string, number>();
  const allRemarks: string[] = [];
  const unread = new Map<string, number>();
  const versionReadings: string[] = [];
  const accessReadings: string[] = [];
  const notXml: XmlRefusal[] = [];
  const typeNames = new Set(types.map((type) => log.name(type['type'])).filter((name) => name !== null));
  let remarksInAll = 0;
  for (const issue of issues) {
    const code = log.code(issue['code']) ?? 'UNKNOWN';
    const id = `${log.name(issue['severity']) ?? 'unknown'} ${code}`;
    const group = groups.get(id) ?? {
      issues: 0,
      components: 0,
      types: new Set<string>(),
      codes: new Map<string, number>(),
    };
    groups.set(id, group);
    let details: Record<string, unknown> = {};
    try {
      details = JSON.parse(text(issue['details']) || '{}') as Record<string, unknown>;
    } catch {
      // Details that cannot be read are counted as none.
    }
    group.issues += 1;
    if (typeof details['count'] === 'number') group.components += details['count'];
    for (const type of [details['type'], ...(Array.isArray(details['types']) ? (details['types'] as unknown[]) : [])]) {
      const name = log.name(type);
      if (name !== null) group.types.add(name);
    }
    // What Salesforce said is kept by the engine in a text. Only its code is shown, which the engine keeps apart.
    const said = log.code(details['code']);
    if (said !== null) group.codes.set(said, (group.codes.get(said) ?? 0) + 1);
    if (code === 'RETRIEVE_MESSAGES') {
      remarksInAll += count(details['count']);
      for (const remark of Array.isArray(details['messages']) ? (details['messages'] as unknown[]) : []) {
        const form = remarkForm(log, remark, typeNames);
        remarks.set(form, (remarks.get(form) ?? 0) + 1);
        allRemarks.push(text(remark));
      }
    }
    if (code === 'FLOW_VERSIONS_NOT_READ') versionReadings.push(flowVersionsNotReadLine(log, details));
    if (code === 'ACCESS_RETRIEVED') accessReadings.push(accessRetrievedLine(details));
    if (XML_CODES.has(code)) notXml.push({ code, message: text(issue['message']), details });
    if (code === 'RESOLVE_FAILED') {
      const place = `${placeForm(log, text(details['at']))}. In everyday words: ${everydayWords(text(issue['message']).split(' could not be read as metadata: ')[1] ?? '', typeNames)}`;
      unread.set(place, (unread.get(place) ?? 0) + 1);
    }
  }
  for (const [id, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    log.say(
      `- ${id}: ${plural(group.issues, 'observation', 'observations')}` +
        (group.components > 0 ? `, about ${String(group.components)} components, files or remarks` : '') +
        (group.types.size > 0 ? `. Types: ${[...group.types].sort().join(', ')}` : '') +
        (group.codes.size > 0
          ? `. Codes of Salesforce: ${[...group.codes]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([code, times]) => `${code} (${String(times)})`)
              .join(', ')}`
          : ''),
    );
  }
  for (const line of versionReadings) log.say(line);
  for (const line of accessReadings) log.say(line);
  if (remarksInAll > 0) {
    log.say(`Remarks of Salesforce about retrieves: ${String(remarksInAll)}. By form, of the ones that were kept:`);
    for (const [form, times] of [...remarks].sort(([, a], [, b]) => b - a)) {
      log.say(`- ${plural(times, 'time', 'times')}: ${form}`);
    }
  }
  if (unread.size > 0) {
    log.say('What could not be read as metadata (RESOLVE_FAILED):');
    for (const [place, times] of [...unread].sort(([, a], [, b]) => b - a)) {
      log.say(`- ${plural(times, 'time', 'times')}: ${place}`);
    }
  }
  const items = store.all(
    'SELECT type, full_name, listed, retrieved, namespace_prefix, manageable_state FROM inventory_item WHERE snapshot_id = ?',
    snapshotId,
  );
  for (const line of missingLines(
    log,
    items.map((row) => ({
      type: text(row['type']),
      fullName: text(row['full_name']),
      listed: count(row['listed']) === 1,
      retrieved: count(row['retrieved']) === 1,
      namespacePrefix: text(row['namespace_prefix']) || null,
      manageableState: text(row['manageable_state']) || null,
    })),
    allRemarks,
    remarksInAll,
  )) {
    log.say(line);
  }

  // The files, by the folder of the source format they are in.
  const folders = new Map<string, number>();
  const paths = store.all('SELECT path, blob_id FROM snapshot_file WHERE snapshot_id = ? ORDER BY path', snapshotId);
  for (const { path } of paths) {
    const folder = log.name(text(path).split('/')[0]) ?? '(a folder that is not shown)';
    folders.set(folder, (folders.get(folder) ?? 0) + 1);
  }
  if (folders.size > 0) {
    log.say('');
    log.say(`Files by folder: ${[...folders].map(([folder, files]) => `${folder} ${String(files)}`).join(', ')}`);
  }
  const inSnapshot = new Map(paths.map((row) => [text(row['path']), count(row['blob_id'])]));
  const bytesOf = (path: string): Uint8Array | null => {
    const blob = inSnapshot.get(path);
    return blob === undefined ? null : getBlob(store, blob);
  };
  const notXmlSaid = notXmlLines(log, notXml, bytesOf, typeNames);
  if (notXmlSaid.length > 0) log.say('');
  for (const line of notXmlSaid) log.say(line);
  const fileText = (path: string): string => {
    const blob = inSnapshot.get(path);
    return blob === undefined ? '' : Buffer.from(getBlob(store, blob)).toString('utf8');
  };
  const ours = fixtureFiles();
  for (const line of standardObjectLines(log, [...inSnapshot.keys()], fileText, new Set(ours.keys()))) log.say(line);

  // The fixture project.
  const expected = fixtureComponents();
  const state = (component: { type: string; fullName: string }): { listed: boolean; retrieved: boolean } => {
    const row = store.get(
      'SELECT listed, retrieved FROM inventory_item WHERE snapshot_id = ? AND type = ? AND full_name = ?',
      snapshotId,
      component.type,
      component.fullName,
    );
    return { listed: count(row?.['listed']) === 1, retrieved: count(row?.['retrieved']) === 1 };
  };
  const states = expected.map((component) => ({ component, ...state(component) }));
  log.say('');
  log.say(
    `Fixture project: ${String(expected.length)} components. Listed by the org: ${String(states.filter((one) => one.listed).length)}. Retrieved: ${String(states.filter((one) => one.retrieved).length)}.`,
  );
  const incomplete = states.filter((one) => !one.listed || !one.retrieved);
  for (const { component, listed, retrieved } of incomplete.slice(0, MISSING_SHOWN)) {
    const name = `${component.type} ${component.fullName}`;
    log.say(`- ${name}: ${listed ? 'listed' : 'not listed'}, ${retrieved ? 'retrieved' : 'not retrieved'}`);
  }
  if (incomplete.length > MISSING_SHOWN) log.say(`- and ${String(incomplete.length - MISSING_SHOWN)} more components.`);

  const missing: string[] = [];
  let same = 0;
  const theirs = (path: string): Uint8Array | null => {
    const blob = inSnapshot.get(path);
    return blob === undefined ? null : getBlob(store, blob);
  };
  for (const [path, content] of ours) {
    const other = theirs(path);
    if (other === null) missing.push(path);
    else if (Buffer.compare(content, other) === 0) same += 1;
  }
  log.say(
    `Files of the fixture project: ${String(ours.size)}. In the snapshot: ${String(ours.size - missing.length)}. ` +
      `The same byte for byte: ${String(same)}. Different: ${String(ours.size - missing.length - same)}.`,
  );
  for (const path of missing.slice(0, MISSING_SHOWN)) log.say(`- ${path}: not in the snapshot`);
  if (missing.length > MISSING_SHOWN)
    log.say(`- and ${String(missing.length - MISSING_SHOWN)} more files that are not in the snapshot.`);
  // What the fixture project defines, as the comparison of the engine says it: not what only its analysis holds.
  const keys = definedKeys();
  const meant = meaningLines(log, ours, theirs, (type, fullName) => {
    try {
      return keys.has(buildKey({ type, fullName }));
    } catch {
      return true;
    }
  });
  for (const line of meant.lines) log.say(line);
  if (meant.unexplained > 0) {
    log.say(
      `::warning::${plural(meant.unexplained, 'file', 'files')} of the fixture project ${meant.unexplained === 1 ? 'differs' : 'differ'} from the repository in what ${meant.unexplained === 1 ? 'it means' : 'they mean'}, where the table of defaults of the engine does not explain it. The lines above name the elements.`,
    );
  }
  for (const line of flowLines(log, (path) => (inSnapshot.has(path) ? fileText(path) : null))) {
    log.say(line);
  }
  return incomplete.length === 0 && missing.length === 0;
}

/** The keys of the components of the fixture project, which it defines with files or an entry in the file of another. */
function definedKeys(): Set<string> {
  const keys = new Set<string>();
  for (const component of fixtureComponents()) {
    try {
      keys.add(buildKey(component));
    } catch {
      // A component the engine has no key for is of no pair.
    }
  }
  return keys;
}

/** The keys of the fixture project: its components, and the targets of Salesforce its answer key names. */
function fixtureKeys(): Set<string> {
  return new Set<string>([...(answerKey().standard ?? []), ...definedKeys()]);
}

/**
 * The components the lines about the cross-check may name, and what the lines call the project they are of: the
 * fixture project in the step "read", a codebase in the step "codebases" (`deploy-codebase.ts`).
 */
export interface Named {
  readonly has: (key: string) => boolean;
  readonly project: string;
}

/** The fixture project: its keys and the targets of Salesforce its answer key names. */
function fixtureNamed(): Named {
  const keys = fixtureKeys();
  return { has: (key) => keys.has(key), project: 'the fixture project' };
}

/**
 * The roadmap phases whose entries are held against the rows. Of Phase 2, a file of workflow rules gives only the
 * fields the formula of a field update reads (decision record 0063), and a row from a flow can be from a version of
 * it that the snapshot does not hold (decision record 0067). The analysers of Phase 3 are not built yet, so the
 * cross-check leaves its rows out.
 */
export const PHASES_MEASURED: readonly number[] = [2, 3];

/** A pair of a component and a component it refers to, of one entry of the answer key. */
interface KeyEntry {
  readonly from: string;
  readonly to: string;
  /** The phase of the entry: that of its file, unless it names another. */
  readonly phase: number;
  readonly via: string;
  readonly kind: string;
}

/** The entries of an answer key, component to component. An entry within one component is left out. */
function keyEntries(key: AnswerKey): KeyEntry[] {
  const entries: KeyEntry[] = [];
  for (const file of key.references ?? []) {
    for (const member of file.members) {
      const from = member.from.split('#')[0] ?? '';
      for (const ref of member.refs) {
        const to = ref.to.split('#')[0] ?? '';
        if (from !== to) entries.push({ from, to, phase: ref.phase ?? file.phase ?? 0, via: ref.via, kind: ref.kind });
      }
    }
  }
  return entries;
}

/**
 * What the id of a row of the Dependency API is the id of: the rows by the type a row writes for an end and the
 * type the org listed the id with. A row from a flow can carry the id of a version of the flow, which the org may
 * not list.
 */
export function rowIdLines(log: PublicLog, rows: readonly DependencyRow[], listed: readonly ListedId[]): string[] {
  const lines = ['', 'The rows of the Dependency API, by what the id of each end is the id of'];
  // A row writes the name of a custom metadata type as the type of a record of it. That name is not shown.
  const shownType = (type: string): string =>
    log.name(type) ?? (/__mdt$/i.test(type) ? '(the name of a custom metadata type)' : '(a type that is not shown)');
  const typesOfId = new Map<string, Set<string>>();
  for (const item of listed) {
    if (item.id === null || item.id === '') continue;
    const id = item.id.slice(0, 15);
    typesOfId.set(
      id,
      (typesOfId.get(id) ?? new Set<string>()).add(log.name(item.type) ?? '(a type that is not shown)'),
    );
  }
  const listedAs = (id: string): string =>
    [...(typesOfId.get(id.slice(0, 15)) ?? [])].sort().join(' and ') || 'not listed';
  for (const end of ['from', 'to'] as const) {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const group = `${shownType(row[end].type)}\u0000${listedAs(row[end].id)}`;
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    lines.push(
      end === 'from'
        ? 'Rows by the type the row writes for the component that refers, and by the type the org listed its id with:'
        : 'The same for the component that is referred to. A standard object has its name in the place of an id:',
      ...table([
        ['TYPE OF THE ROW', 'ID LISTED AS', 'ROWS'],
        ...[...counts]
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([group, times]) => [...group.split('\u0000'), String(times)]),
      ]),
    );
  }
  return lines;
}

/**
 * What the Dependency API reports for the entries of a phase of the fixture project: the pairs of components the
 * answer key has for them, held against the rows. An entry is of the phase of its file, unless it names another
 * (`phase` on the entry). A pair can have entries of two phases, such as a flow and the class of its generic action,
 * and is then counted with both. A pair the key of the version before the phase already held is said to be so, so
 * that the pairs the phase adds can be told apart. An end of a row is matched to a component by the id the org
 * listed the component with, as the cross-check did before it asked for the versions of flows, so that the runs
 * can be held against each other: a row from the active version of a flow that has a newer one is matched to
 * nothing, and a row from the newer one is matched to the flow. The cross-check of the engine matches such a row by
 * the version (decision record 0067).
 */
export function phaseLines(
  log: PublicLog,
  rows: readonly DependencyRow[],
  listed: readonly ListedId[],
  phase: number,
): string[] {
  const lines = [
    '',
    `The entries of Phase ${String(phase)} of the answer key of the fixture project in the rows of the Dependency API`,
  ];
  const match = listedMatcher(listed);
  const typeOf = (key: string): string => key.slice(0, key.indexOf(':'));
  const before = phase - 1;

  // The pairs of the key for the entries of the phase, component to component.
  interface Pair {
    readonly from: string;
    readonly to: string;
    readonly via: Set<string>;
    readonly kind: Set<string>;
  }
  const key = answerKey();
  const pairs = new Map<string, Pair>();
  const ofEveryPhase = new Set<string>();
  const ofOtherPhases = new Set<string>();
  for (const entry of keyEntries(key)) {
    const id = `${entry.from} -> ${entry.to}`;
    ofEveryPhase.add(id);
    if (entry.phase !== phase) {
      ofOtherPhases.add(id);
      continue;
    }
    const pair = pairs.get(id) ?? { from: entry.from, to: entry.to, via: new Set<string>(), kind: new Set<string>() };
    pair.via.add(entry.via);
    pair.kind.add(entry.kind);
    pairs.set(id, pair);
  }
  const heldBefore = new Set(keyEntries(answerKey(before)).map((entry) => `${entry.from} -> ${entry.to}`));
  const types = new Set<string>();
  const otherTypes = new Set<string>();
  for (const file of key.references ?? []) {
    for (const member of file.members) (file.phase === phase ? types : otherTypes).add(typeOf(member.from));
  }
  const reported = new Set<string>();
  for (const row of rows) {
    const from = match(row.from);
    const to = match(row.to);
    if (from !== null && to !== null && from !== to) reported.add(`${from} -> ${to}`);
  }
  const expected = [...pairs].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const added = expected.filter(([id]) => !heldBefore.has(id));
  const reportedOf = (some: readonly (readonly [string, Pair])[]): string =>
    String(some.filter(([id]) => reported.has(id)).length);
  const shared = expected.filter(([id]) => ofOtherPhases.has(id));
  // The pairs the phase adds are counted apart only where the key before it held some of the pairs.
  const apart = added.length < expected.length;
  lines.push(
    '',
    `The answer key holds ${plural(expected.length, 'pair', 'pairs')} of a component and a component it refers to for these entries. The Dependency API reports ${reportedOf(expected)} of them.`,
    (apart
      ? `Of them, ${plural(added.length, 'pair is', 'pairs are')} not in key v${String(before)}, and the Dependency API reports ${reportedOf(added)} of those. `
      : `None of them is in key v${String(before)}. `) +
      `${plural(shared.length, 'pair has', 'pairs have')} entries of another phase too, and ${shared.length === 1 ? 'is' : 'are'} counted there as well.`,
  );
  const tally = (group: (pair: Pair) => string[]): string[][] => {
    const groups = new Map<string, { inKey: number; reported: number; added: number; addedReported: number }>();
    for (const [id, pair] of expected) {
      for (const name of group(pair)) {
        const one = groups.get(name) ?? { inKey: 0, reported: 0, added: 0, addedReported: 0 };
        one.inKey += 1;
        if (reported.has(id)) one.reported += 1;
        if (!heldBefore.has(id)) {
          one.added += 1;
          if (reported.has(id)) one.addedReported += 1;
        }
        groups.set(name, one);
      }
    }
    return [...groups]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, one]) => [
        ...name.split('\u0000'),
        String(one.inKey),
        String(one.reported),
        ...(apart ? [String(one.added), String(one.addedReported)] : []),
      ]);
  };
  const counts = ['IN THE KEY', 'REPORTED', ...(apart ? [`NOT IN KEY V${String(before)}`, 'OF THEM REPORTED'] : [])];
  lines.push(
    ...table([['FROM', 'TO', ...counts], ...tally((pair) => [`${typeOf(pair.from)}\u0000${typeOf(pair.to)}`])]),
    'By the way the source names the target. A pair is counted under every way the key has for it:',
    ...table([['WAY', ...counts], ...tally((pair) => [...pair.via])]),
    'By the type that refers and the kind of reference. A pair is counted under every kind the key has for it:',
    ...table([
      ['FROM', 'KIND', ...counts],
      ...tally((pair) => [...pair.kind].map((kind) => `${typeOf(pair.from)}\u0000${kind}`)),
    ]),
    'Every pair of these entries, with the ways and the kinds of the key:',
    ...expected.map(
      ([id, pair]) =>
        `- ${reported.has(id) ? 'reported' : 'missing '}  ${id}  (${[...pair.via].sort().join(', ')}; ${[...pair.kind].sort().join(', ')}${heldBefore.has(id) ? `; in key v${String(before)}` : ''})`,
    ),
  );

  // What Salesforce reports from a component of a type that only these files have, and the key does not hold.
  const fixture = fixtureKeys();
  const only = new Set([...types].filter((type) => !otherTypes.has(type)));
  const extra = [...reported].filter((id) => !ofEveryPhase.has(id) && only.has(typeOf(id))).sort();
  const ours = extra.filter((id) => {
    const [from = '', to = ''] = id.split(' -> ');
    return fixture.has(from) && fixture.has(to) && log.clean(id);
  });
  // A pair to a type of Apex that holds no metadata ends at a name of the short list of the engine, not at a
  // component of the org (decision record 0110). The step names the component of the project it is from.
  const toNoMetadata = extra.filter((id) => {
    const [from = '', to = ''] = id.split(' -> ');
    return holdsNoMetadata(to) && fixture.has(from) && log.clean(from);
  });
  lines.push(
    `Pairs the Dependency API reports from a component of the types ${[...only].sort().join(', ')} that the answer key does not hold: ${String(extra.length)}.`,
    ...ours.slice(0, PAIRS_SHOWN).map((id) => `- ${id}`),
  );
  if (ours.length > PAIRS_SHOWN)
    lines.push(`- and ${String(ours.length - PAIRS_SHOWN)} more pairs of the fixture project.`);
  lines.push(...toNoMetadata.map((id) => `- ${id.split(' -> ')[0] ?? ''} -> a type of Apex that holds no metadata`));
  const unnamed = extra.length - ours.length - toNoMetadata.length;
  if (unnamed > 0) {
    lines.push(
      `- ${plural(unnamed, 'pair has', 'pairs have')} a component that is not of the fixture project, and ${unnamed === 1 ? 'is' : 'are'} not named.`,
    );
  }
  return lines;
}

/**
 * Which version of each flow of the fixture project the org handed out: the state its file names, beside the
 * state the file of the repository names. The tool that deploys can send one flow once more as a draft
 * (`deploy-fixture.ts draft`). After that the org holds an active version of it and a newer draft, as run 21 of
 * the workflow showed on the test org. Of that flow it is said which of the two the file from the org is, by the
 * places in which the draft differs.
 *
 * `fileOf`: the text of a file of the snapshot, or `null` if the snapshot does not hold it.
 */
export function flowLines(log: PublicLog, fileOf: (path: string) => string | null): string[] {
  const flows = (answerKey().components?.['Flow'] ?? []).filter((name) => /^[A-Za-z][A-Za-z0-9_]*$/.test(name));
  if (flows.length === 0) return [];
  const ours = fixtureFiles();
  const state = (text: string | null): string =>
    text === null ? 'no file' : (log.name(/<status>([A-Za-z]+)<\/status>/.exec(text)?.[1]) ?? 'no state');
  const rows = [['FLOW', 'STATE HERE', 'STATE FROM THE ORG']];
  let draft: string | null = null;
  for (const name of flows) {
    const path = `flows/${name}.flow-meta.xml`;
    const theirs = fileOf(path);
    rows.push([name, state(ours.get(path)?.toString('utf8') ?? null), state(theirs)]);
    if (name === FLOW_WITH_DRAFT) draft = theirs;
  }
  const lines = ['', 'The flows of the fixture project, by the state the file names:', ...table(rows)];
  if (draft !== null) {
    const { ofDraft, ofActive, all } = draftPlaces(draft);
    lines.push(
      `${FLOW_WITH_DRAFT} is the flow that the step "draft" sends once more as a draft, which differs in ${String(all)} places. ` +
        (ofDraft === all && ofActive === 0
          ? 'The file from the org is the draft.'
          : ofActive === all && ofDraft === 0
            ? 'The file from the org is the version that was sent as active.'
            : `The file from the org has ${String(ofDraft)} of them as the draft has them and ${String(ofActive)} as the version that was sent as active.`),
    );
  }
  return lines;
}

/** A word of the engine for a kind of reference, such as `lookup-filter`, or a marker. */
const reasonWord = (value: string): string => (/^[a-z][a-z-]{0,39}$/.test(value) ? value : '(not shown)');

/**
 * Says which versions of its flows the org named for the cross-check (decision records 0067 and 0078): how many
 * flows, of how many the active version is not the latest or none is active, and how many versions are neither
 * active nor the latest, of how many flows. A flow of the project (`named`, the fixture project where nothing else is
 * said) is named, any other is counted. No id is shown.
 */
export function flowVersionLines(
  log: PublicLog,
  versions: readonly FlowVersionIds[],
  ours: Named = fixtureNamed(),
): string[] {
  if (versions.length === 0) {
    return [
      'The snapshot holds no version of a flow. A row from a flow is matched by the id the org listed the flow with.',
    ];
  }
  const named = (flows: readonly FlowVersionIds[]): string => {
    const shown = flows
      .filter(({ flow }) => {
        try {
          return ours.has(buildKey({ type: 'Flow', fullName: flow })) && log.clean(flow);
        } catch {
          // A name the engine has no key for is of no flow of the project.
          return false;
        }
      })
      .map(({ flow }) => flow);
    const others = flows.length - shown.length;
    return ` (${[...shown, ...(others > 0 ? [`${plural(others, 'flow', 'flows')} not of ${ours.project}`] : [])].join(', ')})`;
  };
  const newer = versions.filter(({ active, latest }) => active !== null && latest !== null && active !== latest);
  const inactive = versions.filter(({ active }) => active === null);
  const withOthers = versions.filter(({ others }) => others.length > 0);
  const others = withOthers.reduce((sum, { others: ids }) => sum + ids.length, 0);
  return [
    `The org named the active and the latest version of ${plural(versions.length, 'flow', 'flows')}. ` +
      `Flows whose active version is not the latest: ${String(newer.length)}${newer.length > 0 ? named(newer) : ''}. ` +
      `Flows with no active version: ${String(inactive.length)}${inactive.length > 0 ? named(inactive) : ''}. ` +
      `Versions that are neither active nor the latest: ${String(others)}` +
      `${others > 0 ? `, of ${plural(withOthers.length, 'flow', 'flows')}${named(withOthers)}` : ''}.`,
  ];
}

/** The heading of the lines about the descriptions of the objects, with the request of the REST API. */
export const DESCRIPTIONS_HEADING =
  'The descriptions of the objects of the snapshot (REST API, sobjects/<object>/describe)';

/** A field as a description of the mock org or of the org gives it. */
interface FieldShape {
  readonly name: string;
  readonly type: string;
  readonly referenceTo: readonly string[];
  readonly relationshipName: string | null;
}

/** A child relationship as a description of the mock org or of the org gives it. */
interface ChildShape {
  readonly relationshipName: string;
  readonly childSObject: string;
  readonly field: string;
}

const fieldsOf = (description: Record<string, unknown>): FieldShape[] =>
  (Array.isArray(description['fields']) ? (description['fields'] as Record<string, unknown>[]) : []).map((field) => ({
    name: text(field['name']),
    type: text(field['type']),
    referenceTo: Array.isArray(field['referenceTo']) ? (field['referenceTo'] as unknown[]).map(text).sort() : [],
    relationshipName: typeof field['relationshipName'] === 'string' ? field['relationshipName'] : null,
  }));
const childrenOf = (description: Record<string, unknown>): ChildShape[] =>
  (Array.isArray(description['childRelationships'])
    ? (description['childRelationships'] as Record<string, unknown>[])
    : []
  ).map((child) => ({
    relationshipName: text(child['relationshipName']),
    childSObject: text(child['childSObject']),
    field: text(child['field']),
  }));

/**
 * Says how the org described the objects of the snapshot, and holds the descriptions of the objects of the fixture
 * project against what the mock org of the tests gives for them (`helpers/mock-descriptions.ts`): every field of
 * the fixture project with a file, the fields the mock org writes for the purpose, their types, the objects of a
 * lookup and the names of relationships, and the child relationships. A name is printed only where the mock org
 * writes it, which this repository holds. What only the org has is counted. Returns what the step makes of it:
 * `ok`, `fields missing` where a field of the fixture project with a file is not in the description of its object,
 * and `none` where no object of the fixture project is described.
 */
export function descriptionLines(
  log: PublicLog,
  report: DescriptionsReport | null,
  held: readonly ObjectDescription[],
  expected: ReadonlyMap<string, Record<string, unknown>>,
  withFile: ReadonlySet<string>,
): { readonly lines: string[]; readonly verdict: 'ok' | 'fields missing' | 'none' } {
  const lines = ['', DESCRIPTIONS_HEADING];
  if (report === null) {
    lines.push('The snapshot holds no reading of the descriptions: the org was not asked for them.');
    return { lines, verdict: 'none' };
  }
  const code = report.code === null ? '' : ` (${log.code(report.code) ?? 'a code that is not shown'})`;
  lines.push(
    `Objects asked for: ${String(report.asked)}, with ${plural(report.requests, 'request', 'requests')}, in ${seconds(Date.parse(report.readAt) - Date.parse(report.startedAt))} s. ` +
      `Described: ${String(report.described)}. Not known to the org: ${String(report.unknown)}. No description for another reason: ${String(report.failed)}${code}.`,
  );
  const allFields = held.flatMap((one) => one.fields);
  const lookups = allFields.filter((field) => field.referenceTo.length > 0);
  lines.push(
    `Fields in the descriptions: ${String(allFields.length)}. Lookups: ${String(lookups.length)}, of which to more than one object: ${String(lookups.filter((field) => field.referenceTo.length > 1).length)}. ` +
      `Child relationships with a name: ${String(held.reduce((sum, one) => sum + one.childRelationships.length, 0))}.`,
  );

  const byName = new Map(held.map((one) => [one.name, one]));
  /** Names this repository holds: the objects the mock org describes and those its lookups point at. */
  const known = new Set<string>([...expected.keys()]);
  for (const description of expected.values())
    for (const field of fieldsOf(description)) for (const to of field.referenceTo) known.add(to);
  const objects = (names: readonly string[]): string =>
    names.length === 0
      ? 'none'
      : names.map((name) => (known.has(name) ? name : 'an object of another name')).join(', ');

  const notDescribed = [...expected.keys()].filter((object) => !byName.has(object));
  lines.push(
    `Objects of the fixture project: ${String(expected.size)}. Described: ${String(expected.size - notDescribed.length)}${notDescribed.length > 0 ? ` (not: ${notDescribed.join(', ')})` : ''}.`,
  );
  const missingFixture: string[] = [];
  const missingWritten: string[] = [];
  const differing: string[] = [];
  let written = 0;
  let childrenWritten = 0;
  const missingChildren: string[] = [];
  for (const [object, description] of expected) {
    const own = byName.get(object);
    if (own === undefined) continue;
    const fields = new Map(own.fields.map((field) => [field.name, field]));
    for (const field of fieldsOf(description)) {
      const name = `${object}.${field.name}`;
      const fixture = withFile.has(name);
      if (!fixture) written += 1;
      const theirs = fields.get(field.name);
      if (theirs === undefined) {
        (fixture ? missingFixture : missingWritten).push(name);
        continue;
      }
      const differences: string[] = [];
      if (theirs.type !== field.type) {
        differences.push(`type ${field.type} here, ${log.name(theirs.type) ?? 'a type that is not shown'} in the org`);
      }
      if (theirs.referenceTo.join(',') !== field.referenceTo.join(',')) {
        differences.push(`points at ${objects(field.referenceTo)} here, at ${objects(theirs.referenceTo)} in the org`);
      }
      if (theirs.relationshipName !== field.relationshipName) {
        const shown = (relationship: string | null): string =>
          relationship === null ? 'none' : relationship === field.relationshipName ? relationship : 'another name';
        differences.push(
          `relationship ${field.relationshipName ?? 'none'} here, ${theirs.relationshipName === null ? 'none' : shown(theirs.relationshipName)} in the org`,
        );
      }
      if (differences.length > 0) differing.push(`- ${name}: ${differences.join('; ')}`);
    }
    const children = new Map(own.childRelationships.map((child) => [child.relationshipName, child]));
    for (const child of childrenOf(description)) {
      childrenWritten += 1;
      const theirs = children.get(child.relationshipName);
      const at = `${object}.${child.relationshipName} (${child.childSObject}.${child.field})`;
      if (theirs === undefined) missingChildren.push(`- ${at}: not in the description`);
      else if (theirs.childSObject !== child.childSObject || theirs.field !== child.field) {
        missingChildren.push(`- ${at}: of another object or field in the org`);
      }
    }
  }
  const named = (names: readonly string[]): string[] => [
    ...names.slice(0, MISSING_SHOWN).map((name) => `- ${name}: not in the description`),
    ...(names.length > MISSING_SHOWN ? [`- and ${String(names.length - MISSING_SHOWN)} more fields.`] : []),
  ];
  const fixtureHeld = [...withFile].filter((name) => byName.has(name.slice(0, name.indexOf('.')))).length;
  lines.push(
    `Fields of the fixture project with a file, of the objects that are described: ${String(fixtureHeld)}. In the descriptions: ${String(fixtureHeld - missingFixture.length)}.`,
    ...named(missingFixture),
    `Fields the mock org of the tests writes for the purpose (those of every object of its kind, and standard fields of Account and User): ${String(written)}. In the descriptions: ${String(written - missingWritten.length)}.`,
    ...named(missingWritten),
    `Fields whose type, objects or relationship differ from what the mock org writes: ${String(differing.length)}.`,
    ...differing.slice(0, DIFFERENCES_SHOWN),
    ...(differing.length > DIFFERENCES_SHOWN
      ? [`- and ${String(differing.length - DIFFERENCES_SHOWN)} more fields.`]
      : []),
    `Child relationships the mock org writes: ${String(childrenWritten)}. In the descriptions as written: ${String(childrenWritten - missingChildren.length)}.`,
    ...missingChildren.slice(0, MISSING_SHOWN),
  );
  const verdict = notDescribed.length === expected.size ? 'none' : missingFixture.length > 0 ? 'fields missing' : 'ok';
  return { lines, verdict };
}

/** The heading of the lines about the list of the objects of the org, with the request of the REST API. */
export const OBJECT_LIST_HEADING = 'The list of the objects of the org (REST API, sobjects)';

/**
 * Says how the org listed its objects (decision record 0168), and holds the list against the objects the mock org of
 * the tests lists (`objectsOfDescriptions` in `helpers/mock-descriptions.ts`): those of the fixture project, and those
 * their lookups and child relationships name. A name is printed only where the mock org writes it, which this
 * repository holds. What only the org lists is counted. Returns what the step makes of it: `ok`, `objects missing`
 * where an object the mock org lists is not on the list of the org, and `none` where the org gave no list or was not
 * asked for it. It says too whether the list holds `AggregateResult`, without its name (decision record 0172).
 */
export function objectListLines(
  log: PublicLog,
  report: ObjectListReport | null,
  listed: readonly string[],
  expected: readonly string[],
): { readonly lines: string[]; readonly verdict: 'ok' | 'objects missing' | 'none' } {
  const lines = ['', OBJECT_LIST_HEADING];
  if (report === null) {
    lines.push('The snapshot holds no list of the objects: the org was not asked for it.');
    return { lines, verdict: 'none' };
  }
  const took = `with ${plural(report.requests, 'request', 'requests')}, in ${seconds(Date.parse(report.readAt) - Date.parse(report.startedAt))} s`;
  if (report.state !== 'whole') {
    const code = report.code === null ? 'no code' : (log.code(report.code) ?? 'a code that is not shown');
    lines.push(`The org gave no list of its objects (${code}), ${took}.`);
    return { lines, verdict: 'none' };
  }
  const on = new Set(listed);
  const missing = [...new Set(expected)].sort().filter((name) => !on.has(name));
  const ours = new Set(expected);
  lines.push(
    `Objects listed: ${String(report.objects)}, ${took}.`,
    `Objects the mock org of the tests lists (those of the fixture project, and those their lookups and child relationships name): ${String(ours.size)}. On the list of the org: ${String(ours.size - missing.length)}.`,
    ...missing.slice(0, MISSING_SHOWN).map((name) => `- ${name}: not on the list`),
    ...(missing.length > MISSING_SHOWN ? [`- and ${String(missing.length - MISSING_SHOWN)} more objects.`] : []),
    `Objects only the org lists: ${String(listed.filter((name) => !ours.has(name)).length)}.`,
    // Whether the org lists `AggregateResult`, which the analysis takes for no object all the same (decision record
    // 0172). The name is not printed, as the step prints only names the mock org writes into its descriptions.
    `The list holds the type of the rows of a query with an aggregate function, which the analysis takes for no object: ${listed.some((name) => name.toLowerCase() === 'aggregateresult') ? 'yes' : 'no'}.`,
  );
  return { lines, verdict: missing.length > 0 ? 'objects missing' : 'ok' };
}

/** How many of the pairs the analysis missed that have a component outside the fixture project are described. */
const MISSED_DESCRIBED = 10;

/**
 * How many times a name stands in the code of Apex as a word of its own, in any case: in all, in quotes and in a
 * comment, and, of all of them, before a dot and after the word `FROM`, also on the line before. One pass over the
 * code tells apart a text in quotes, with its escapes, a comment to the end of a line and a block comment. A text in
 * quotes ends with its line, as in Apex.
 */
export function namePlaces(
  text: string,
  name: string,
): { word: number; beforeDot: number; inQuotes: number; inComments: number; afterFrom: number } {
  const places = { word: 0, beforeDot: 0, inQuotes: 0, inComments: 0, afterFrom: 0 };
  if (name === '') return places;
  // What each character of the code is in: 0 nothing, 1 quotes, 2 a comment.
  const within = new Uint8Array(text.length);
  let state: 'code' | 'quotes' | 'line' | 'block' = 'code';
  for (let at = 0; at < text.length; at += 1) {
    const one = text[at];
    const next = text[at + 1];
    if (state === 'code') {
      if (one === "'") state = 'quotes';
      else if (one === '/' && (next === '/' || next === '*')) {
        state = next === '/' ? 'line' : 'block';
        within[at] = 2;
        at += 1;
      }
      within[at] = state === 'quotes' ? 1 : state === 'code' ? 0 : 2;
    } else if (state === 'quotes') {
      within[at] = 1;
      if (one === '\\' && next !== undefined && next !== '\n') {
        within[at + 1] = 1;
        at += 1;
      } else if (one === "'" || one === '\n') state = 'code';
    } else if (state === 'line') {
      if (one === '\n') state = 'code';
      else within[at] = 2;
    } else {
      within[at] = 2;
      if (one === '*' && next === '/') {
        within[at + 1] = 2;
        at += 1;
        state = 'code';
      }
    }
  }
  const pattern = new RegExp(`(?<!${WORD})${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${WORD})`, 'giu');
  for (const match of text.matchAll(pattern)) {
    places.word += 1;
    if (within[match.index] === 1) places.inQuotes += 1;
    else if (within[match.index] === 2) places.inComments += 1;
    if (text[match.index + match[0].length] === '.') places.beforeDot += 1;
    // `FROM` as a word of its own, then white space, also the end of a line.
    let end = match.index;
    while (end > 0 && /\s/u.test(text[end - 1] ?? '')) end -= 1;
    const word = text.slice(Math.max(0, end - 4), end);
    if (end < match.index && /^from$/iu.test(word) && !new RegExp(WORD, 'u').test(text[end - 5] ?? '')) {
      places.afterFrom += 1;
    }
  }
  return places;
}

/** How many lines a text has: a line end at its end starts no line. */
const linesOf = (text: string): number => {
  const parts = text.split(/\r\n|\r|\n/);
  return parts.at(-1) === '' ? parts.length - 1 : parts.length;
};

/** The last part of the name of a key, folded: the object of an object, the field of a field. */
const lastName = (key: string): string => {
  const { name } = parseKey(key);
  return name.slice(name.lastIndexOf('.') + 1);
};

/** A word of the vocabulary of references of OrgLens (`core/references.ts`), which may be printed, or `null`. */
const vocabularyWord = (value: string): string | null =>
  isReferenceKind(value) || (RESOLUTIONS as readonly string[]).includes(value) ? value : null;

/**
 * Of each pair the analysis missed that has a component outside the fixture project, what can be said of it
 * without a name: of the component that refers, whether it is of a package, whether the snapshot holds its file and
 * how long that is, how many components are below it and the codes of the issues of the analysis on them; of the one
 * referred to, its type, how its name ends if it is an object, and whether the snapshot holds it; how often the
 * name of the one referred to stands in the code, and where (`namePlaces`); and the references of the analysis from
 * the component and the components below it, by kind and type, among them those to a name that ends as the name of
 * the one referred to. The names are compared and counted, and never shown (`public-log.ts`).
 */
export function missedOutsideLines(
  log: PublicLog,
  store: Store,
  snapshotId: number,
  pairs: readonly CrossCheckPair[],
): string[] {
  const graph = sqlGraph(store, snapshotId);
  const packages = readPackages(store, snapshotId);
  // A type is shown only where it is a type of the Metadata API, which an org cannot name.
  const types = sourceFormat().types;
  const shown = (type: string): string => (types.has(type) ? log.name(type) : null) ?? '(a type that is not shown)';
  // The issues of the analysis, by the key of their component.
  const issuesOf = new Map<string, string[]>();
  for (const row of store.all(
    `SELECT code, component_key FROM snapshot_issue WHERE snapshot_id = ? AND stage = 'analysis'`,
    snapshotId,
  )) {
    const key = row['component_key'];
    if (typeof key !== 'string') continue;
    issuesOf.set(key, [...(issuesOf.get(key) ?? []), String(row['code'])]);
  }
  const fileText = (path: string): string | null => {
    const row = store.get('SELECT blob_id FROM snapshot_file WHERE snapshot_id = ? AND path = ?', snapshotId, path);
    return row === undefined ? null : Buffer.from(getBlob(store, count(row['blob_id']))).toString('utf8');
  };
  const lines: string[] = [];
  for (const [at, { from, to }] of pairs.slice(0, MISSED_DESCRIBED).entries()) {
    const source = graph.find(from as ComponentKey);
    const target = graph.find(to as ComponentKey);
    const name = lastName(to);
    const toType = parseKey(to).type;
    // The component that refers.
    const said: string[] = [
      `${shown(parseKey(from).type)} ${packages.of(from as ComponentKey) === null ? 'of the org itself' : 'of an installed package'}`,
    ];
    const path = source?.version?.path ?? null;
    const code = path === null ? null : (fileText(path.replace(/-meta\.xml$/, '')) ?? fileText(path));
    said.push(
      source?.version === null || source === undefined
        ? 'which the snapshot does not hold'
        : code === null
          ? 'of which the snapshot holds no file of code'
          : `whose file has ${plural(linesOf(code), 'line', 'lines')}`,
    );
    const below = source === undefined ? [] : graph.below(source.id);
    said.push(`with ${plural(below.length, 'component', 'components')} below it`);
    // The component referred to.
    const kind = toType === 'CustomObject' ? `, ${objectKind(name)}` : '';
    const held = target?.version === null || target === undefined ? 'does not hold' : 'holds';
    lines.push(`  ${String(at + 1)}. ${said.join(', ')}, to ${shown(toType)}${kind}, which the snapshot ${held}.`);
    const issues = new Map<string, number>();
    for (const key of [from, ...graph.components(below).map((one) => one.key)]) {
      for (const code of issuesOf.get(key) ?? []) {
        const issue = log.code(code) ?? '(a code that is not shown)';
        issues.set(issue, (issues.get(issue) ?? 0) + 1);
      }
    }
    lines.push(
      `     Issues of the analysis on it and the components below it: ${issues.size === 0 ? 'none' : tallied(issues)}.`,
    );
    if (code !== null) {
      const places = namePlaces(code, name);
      lines.push(
        `     The name of the one referred to stands in that file ${plural(places.word, 'time', 'times')} as a word of its own, ` +
          `${String(places.inQuotes)} of them in quotes and ${String(places.inComments)} in a comment. ` +
          `Of all of them, ${String(places.beforeDot)} stand before a dot and ${String(places.afterFrom)} after FROM.`,
      );
    }
    // What the analysis has from the component and the components below it.
    const references: GraphReference[] = [];
    if (source !== undefined) for (const id of [source.id, ...below]) references.push(...graph.referencesFrom(id));
    const byKind = new Map<string, number>();
    const alike = new Map<string, number>();
    for (const reference of references) {
      const way = `${vocabularyWord(reference.kind) ?? '(a kind that is not shown)'} ${shown(reference.toType)}`;
      byKind.set(way, (byKind.get(way) ?? 0) + 1);
      const raw = reference.toNameRaw;
      if (raw.slice(raw.lastIndexOf('.') + 1).toLowerCase() === name.toLowerCase()) {
        const like = `${shown(reference.toType)} ${vocabularyWord(reference.resolution) ?? '(not shown)'}`;
        alike.set(like, (alike.get(like) ?? 0) + 1);
      }
    }
    const alikeCount = [...alike.values()].reduce((sum, one) => sum + one, 0);
    lines.push(
      `     The analysis has ${plural(references.length, 'reference', 'references')} from them` +
        (byKind.size > 0 ? ` (${tallied(byKind, 12)})` : '') +
        `, ${String(alikeCount)} of them to a name that ends as the name of the one referred to` +
        (alike.size > 0 ? ` (${tallied(alike)}).` : '.'),
    );
  }
  if (pairs.length > MISSED_DESCRIBED) {
    lines.push(`  The other ${plural(pairs.length - MISSED_DESCRIBED, 'pair is', 'pairs are')} not described.`);
  }
  return lines;
}

/**
 * Says what the cross-check of the snapshot found. A pair is named if both of its components are of the project
 * (`ours`, the fixture project where nothing else is said), and counted otherwise. `versions`: the versions of flows
 * the snapshot holds. Returns what the step makes of it: `ok`, or why it fails.
 */
export function crossCheckLines(
  log: PublicLog,
  crossCheck: CrossCheckReport | null,
  versions: readonly FlowVersionIds[],
  outside: (pairs: readonly CrossCheckPair[]) => string[] = () => [],
  ours: Named = fixtureNamed(),
): 'ok' | 'not compared' | 'missed' {
  log.say('');
  log.say(CROSS_CHECK_HEADING);
  if (crossCheck === null) {
    log.say('The snapshot holds nothing of the Dependency API: it was not asked.');
    return 'not compared';
  }
  if (crossCheck.state === 'none') {
    log.say(
      `The Dependency API gave no answer (${log.code(crossCheck.code) ?? 'a code that is not shown'}), after ${plural(crossCheck.requests, 'request', 'requests')}. Nothing was compared.`,
    );
    return 'not compared';
  }
  // The code is of the first query that failed, also one whose rows other queries gave. Without a failure there
  // is none.
  const code =
    crossCheck.code === null
      ? ''
      : ` The code of the first failure: ${log.code(crossCheck.code) ?? 'a code that is not shown'}.`;
  log.say(
    `Rows: ${String(crossCheck.rows)}, read with ${plural(crossCheck.requests, 'request', 'requests')}. ` +
      (crossCheck.state === 'whole'
        ? 'No answer shows that a row is missing.'
        : `Rows are missing, or may be: ${plural(crossCheck.queriesCutOff, 'query was', 'queries were')} cut off, ${String(crossCheck.queriesFailed)} failed, and ${String(crossCheck.queriesNotProven)} asked again per component for more components than one query names.${code}`),
  );
  for (const line of flowVersionLines(log, versions, ours)) log.say(line);
  const { comparison } = crossCheck;
  if (comparison === null) {
    log.say('The rows were not compared: the snapshot has no analysis with a comparison.');
    return 'not compared';
  }

  // The type of a row is the name of a metadata type, or what the API writes in its place. Only a name of a
  // metadata type is shown.
  const byType = new Map<string, number>();
  for (const { type, rows } of comparison.notAnalysed) {
    const shown = log.name(type) ?? '(a type that is not shown)';
    byType.set(shown, (byType.get(shown) ?? 0) + rows);
  }
  log.say(
    `Rows that are not compared, from a component of a type that is not analysed: ${String(comparison.rowsNotAnalysed)}` +
      (byType.size > 0 ? ` (${tallied(byType)}).` : '.'),
  );
  log.say(
    `Rows with an end that is no component the org listed: ${String(comparison.rowsNotMatched)}. ` +
      `Rows from a component the snapshot does not hold or that was not analysed: ${String(comparison.rowsNotHeld)}.`,
  );
  // The components of an analysed type that rows are from and that the org did not list: the snapshot holds none of
  // them, and an answer names those that refer to what it is about (decision record 0226). Only their types are shown.
  if (comparison.notListed.length > 0) {
    const components = new Map<string, number>();
    for (const { type, components: count } of comparison.notListed) {
      const shown = log.name(type) ?? '(a type that is not shown)';
      components.set(shown, (components.get(shown) ?? 0) + count);
    }
    const rows = comparison.notListed.reduce((sum, one) => sum + one.rows, 0);
    const cutOff = comparison.notListed.filter((one) => !one.whole).length;
    log.say(
      `Of the rows with an end that is no component the org listed, ${String(rows)} are from components of an analysed type that the org did not list (${tallied(components)}). ` +
        `Salesforce reports ${plural(comparison.fromNotListed.length, 'pair', 'pairs')} from them to a component the org listed. ` +
        `Types of which the reading does not show that it read every row of such components: ${String(cutOff)}.`,
    );
  }
  log.say(
    `Rows from a version of a flow that the snapshot does not hold, such as a draft, which are not compared: ${String(comparison.rowsOtherVersion)}.`,
  );
  log.say(
    `Rows compared: ${String(comparison.rowsCompared)}, which are ${plural(comparison.pairs, 'pair', 'pairs')} of components. ` +
      `The analysis has ${String(comparison.agreed)} of them, has ${String(comparison.coveredByPart)} as a reference to a part of the object Salesforce names, ` +
      `does not read ${String(comparison.notRead.length)} that an expression of a Visualforce page, a Visualforce component or an Aura component names, or of a Visualforce component that an email template holds, ` +
      `has ${String(comparison.throughComponent.length)} from an email template, a page or a Visualforce component through a Visualforce component it holds or a page it includes, ` +
      `has ${String(comparison.throughBundle.length)} from an Aura component through the components it holds, extends or names, ` +
      `gives nothing on purpose for ${String(comparison.noMetadata.length)} to a type of Apex that holds no metadata, ` +
      `has ${String(comparison.throughLookup.length)} from a flow through a lookup field that leads to the object, ` +
      `has ${String(comparison.byApplication.length)} from an object to a page through an application that assigns it, ` +
      `counts apart ${String(comparison.ofAggregate.length)} to a field of the object of an aggregate query, which the code does not read, ` +
      `counts apart ${String(comparison.polymorphic.length)} from a flow to an object that a lookup of several objects can lead to, ` +
      `counts apart ${String(comparison.recordPage.length)} from a knowledge article type to its record page, ` +
      `counts apart ${String(comparison.notFollowed.length)} to an object behind a relationship that it did not follow, and missed ${String(comparison.missed.length)}.`,
  );

  const list = (pairs: readonly CrossCheckPair[], what: string, describe = false): void => {
    const shown = pairs.filter(({ from, to }) => ours.has(from) && ours.has(to) && log.clean(`${from} ${to}`));
    for (const { from, to } of shown.slice(0, PAIRS_SHOWN)) log.say(`- ${what}  ${from} -> ${to}`);
    if (shown.length > PAIRS_SHOWN)
      log.say(`- and ${String(shown.length - PAIRS_SHOWN)} more pairs of ${ours.project}.`);
    if (shown.length < pairs.length) {
      // The types of the two ends are shown, not the names, so that a pair of the org can be told apart by kind.
      const kinds = new Map<string, number>();
      for (const { from, to } of pairs.filter((pair) => !shown.includes(pair))) {
        const kind = [from, to].map((key) => log.name(parseKey(key).type) ?? '(a type that is not shown)').join(' to ');
        kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      }
      const unnamed = pairs.length - shown.length;
      log.say(
        `- ${plural(unnamed, 'pair has', 'pairs have')} a component that is not of ${ours.project}, and ${unnamed === 1 ? 'is' : 'are'} not named. ` +
          `By the types of ${unnamed === 1 ? 'its' : 'their'} two ends: ${tallied(kinds)}.`,
      );
      if (describe) for (const line of outside(pairs.filter((pair) => !shown.includes(pair)))) log.say(line);
    }
  };
  list(comparison.notRead, 'not read');
  // A pair from an email template, a page or a Visualforce component to what a Visualforce component it holds or a page
  // it includes refers to (decision records 0198 and 0208).
  list(comparison.throughComponent, 'through a component');
  // A pair from an Aura component to what the components it holds, extends or names refer to (decision record 0199).
  list(comparison.throughBundle, 'through a bundle');
  // A pair to a type of Apex that holds no metadata, such as the rows of a query with an aggregate function, ends at a
  // name of the short list of the engine, not at a component the org holds (decision record 0110). The step names the
  // component of the project it is from, and not the type.
  const fromOurs = comparison.noMetadata.filter(({ from }) => ours.has(from) && log.clean(from));
  for (const { from } of fromOurs) log.say(`- no metadata  ${from} -> a type of Apex that holds no metadata`);
  if (fromOurs.length < comparison.noMetadata.length) {
    const others = comparison.noMetadata.length - fromOurs.length;
    log.say(
      `- ${plural(others, 'pair to such a type is', 'pairs to such a type are')} from a component that is not of ${ours.project}, and ${others === 1 ? 'is' : 'are'} not named.`,
    );
  }
  list(comparison.throughLookup, 'through a lookup');
  // A pair from an object to the page that an application assigns to its records (decision record 0160).
  list(comparison.byApplication, 'through an application');
  // A pair to a field of the object of a query with an aggregate function, whose name the query reads through a
  // relationship (decision record 0172).
  list(comparison.ofAggregate, 'of an aggregate query');
  // A pair from a flow to one of the objects a lookup of several objects leads to, and one from a knowledge article type
  // to its record page, which no file names (decision record 0193).
  list(comparison.polymorphic, 'of several objects');
  list(comparison.recordPage, 'a record page');
  // A pair from a class or a trigger to an object, behind a relationship whose end the analysis does not know (decision
  // record 0183).
  list(comparison.notFollowed, 'not followed');
  list(comparison.missed, 'missed', true);
  log.say(
    `References of the analysis of a kind Salesforce reports, for which it has no row: ${String(comparison.onlyOrgLens.length)}.`,
  );
  list(comparison.onlyOrgLens, 'only OrgLens');
  const reasons = new Map(comparison.notReported.map(({ reason, pairs }) => [reasonWord(reason), pairs]));
  log.say(
    `References of the analysis of kinds the API does not report: ${String([...reasons.values()].reduce((sum, pairs) => sum + pairs, 0))}` +
      (reasons.size > 0 ? ` (${tallied(reasons)}).` : '.'),
  );
  if (crossCheck.state === 'partial') {
    log.say(
      '::warning::Rows of the Dependency API are missing, or may be. A reference the analysis missed can go unseen.',
    );
  }
  return comparison.missed.length > 0 ? 'missed' : 'ok';
}

const rowIdentity = ({ from, to }: DependencyRow): string =>
  [from.type, from.id, from.name, from.namespace ?? '', to.type, to.id, to.name, to.namespace ?? ''].join('\u0000');

/**
 * What the answers of a reading said of themselves: how many answers came in one page, and how many of those
 * said that they hold more rows than they gave (`totalSize`). Whether Salesforce counts there the rows it leaves
 * out of an answer it cut off is not known (decision record 0069).
 */
interface Answers {
  inOnePage: number;
  saidMore: number;
}

/**
 * Whether a reading counts a query as cut off that the rows do not explain: no query failed, and the reading holds
 * too few rows for an answer near the limit. Only two things are known to cause that: an answer lacks a row that
 * another query gave, or an answer says that it holds more rows than it gave. After a query that failed this does
 * not tell: the rows are then asked for in another way, which can count a query as well.
 */
const countedWithoutRows = (cutOff: number, code: string | null, rows: number): boolean =>
  cutOff > 0 && code === null && 2 * rows < dependencyLimits().rowsPerQuery;

/**
 * What the step says where the snapshot counts a query that its rows do not explain. A snapshot keeps the number
 * of queries that were cut off, and not how many of them another answer showed to be.
 */
const snapshotCounted = (cutOff: number): string =>
  `The snapshot counted ${plural(cutOff, 'query', 'queries')} of the Dependency API as cut off, though no query failed and it holds fewer rows than half of what one answer gives at most. ` +
  'Only an answer that lacks a row another query gave, or one that says that it holds more rows than it gave, is known to cause that, and a snapshot does not keep which. If the org was changed in that moment, a second run tells.';

/** What the step says of a reading it made itself, where another query gave a row that an answer lacks. */
const disagreement = (reading: string, disagreed: number): string =>
  `Answers of the Dependency API do not agree: ${reading} counted ${plural(disagreed, 'query', 'queries')} whose answer lacks a row that another query gave. If the org was changed in that moment, a second run tells.`;

/**
 * The session of an org that gives at most `limit` rows for a query and says that the answer has ended, as
 * Salesforce does at 2,000 rows. Every request goes to the org as it is. Only the answer is shortened: what it says
 * it holds stays as the org wrote it. A request that fails is told to `failed` and fails as it did. `answers`
 * counts the answers as the org gave them, before one is shortened.
 */
function cutOffAt(
  session: OrgSession,
  limit: number,
  failed: (url: string, error: unknown) => void,
  answers: Answers,
): OrgSession {
  const request = async (url: string, options: unknown): Promise<unknown> => {
    let page: { records?: unknown; done?: unknown; totalSize?: unknown } | null;
    try {
      page = await session.connection.request<typeof page>(url, options as never);
    } catch (error) {
      try {
        failed(url, error);
      } catch {
        // What the log is told must not change what the reader sees: the request fails as it did.
      }
      throw error;
    }
    if (page === null || !Array.isArray(page.records)) return page;
    // An answer over several pages says on each page how many rows it holds in all. Only an answer in one page
    // can be held against that number.
    if (url.includes('/tooling/query?q=') && page.done === true) {
      answers.inOnePage += 1;
      if (typeof page.totalSize === 'number' && page.totalSize > page.records.length) answers.saidMore += 1;
    }
    return page.records.length > limit ? { ...page, records: page.records.slice(0, limit), done: true } : page;
  };
  // What the engine sends the request with asks the connection for the proof of a session that is bound to a key.
  const { connection } = session;
  const proving: Pick<OrgSession['connection'], 'getAuthHeaders' | 'recordDpopNonce'> = {
    getAuthHeaders: (...of) => connection.getAuthHeaders(...of),
    recordDpopNonce: (...of) => {
      connection.recordDpopNonce(...of);
    },
  };
  return { ...session, connection: { request, ...proving } as never };
}

/** What a reading was told by its answers about the rows they hold, as a sentence. */
const saidMoreLine = ({ inOnePage, saidMore }: Answers): string =>
  `Answers in one page: ${String(inOnePage)}. Of them, ${plural(saidMore, 'answer', 'answers')} said that ${saidMore === 1 ? 'it holds' : 'they hold'} more rows than ${saidMore === 1 ? 'it' : 'they'} gave (totalSize).`;

/** A query of the reader: what it selects, the one object, and a condition or none. */
const QUERY = /^SELECT [A-Za-z, ]+ FROM MetadataComponentDependency(?: WHERE (.+))?$/;
/**
 * A part of a condition as the reader of the engine writes it: one of three fields, and one value in quotes
 * or a list of them in brackets.
 */
const CONDITION =
  /^(MetadataComponentType|RefMetadataComponentType|MetadataComponentId) (?:(=) ('[^']*')|(IN|NOT IN) \(('[^']*'(?:, '[^']*')*)\))$/;
/** The request for the next page of an answer. It holds no query. */
const NEXT_PAGE = /^\/services\/data\/v\d{1,3}\.\d\/tooling\/query\/[A-Za-z0-9_-]+$/;

/**
 * The condition of a query of the reader, as the log may show it. The name of a type is shown where it has the
 * form of a word of the Metadata API. In the place of the ids stands their number. Nothing else of a request
 * is shown: a request that is no query of the reader, or a part of a condition in another form, is only said
 * to be there.
 */
export function conditionForm(log: PublicLog, url: string): string {
  let soql: string | null;
  let path: string;
  try {
    const address = new URL(url, 'https://org.invalid');
    soql = address.searchParams.get('q');
    path = address.pathname;
  } catch {
    return '(a request that is not shown)';
  }
  if (soql === null) return NEXT_PAGE.test(path) ? '(the next page of an answer)' : '(a request that is not shown)';
  const query = QUERY.exec(soql);
  if (query === null) return '(a request that is not shown)';
  const where = query[1];
  if (where === undefined) return 'no condition';
  return where
    .split(' AND ')
    .map((condition) => {
      const [, field, equals, value, operator, values] = CONDITION.exec(condition) ?? [];
      if (field === undefined) return '(a condition that is not shown)';
      const quoted = [...(value ?? values ?? '').matchAll(/'([^']*)'/g)].map((one) => one[1] ?? '');
      const sign = equals ?? operator ?? '';
      if (field === 'MetadataComponentId') return `${field} ${sign} (${plural(quoted.length, 'id', 'ids')})`;
      const names = quoted.map((one) => log.name(one) ?? '(a type that is not shown)');
      return equals === undefined ? `${field} ${sign} (${names.join(', ')})` : `${field} = ${names.join(', ')}`;
    })
    .join(' AND ');
}

/** A request that failed: its address, and what was thrown. */
export interface FailedRequest {
  readonly url: string;
  readonly error: unknown;
}

/**
 * The lines about the requests of a reading that failed, or none: by the form of the condition and the code of
 * the failure, how many different queries had it and how often they were sent. The reader sends a request
 * again when it got no answer, so one query can be several requests.
 */
export function failedRequestLines(log: PublicLog, failures: readonly FailedRequest[]): string[] {
  const byForm = new Map<string, { readonly queries: Set<string>; requests: number }>();
  for (const { url, error } of failures) {
    const code = log.code(requestFailure(error).code) ?? 'a code that is not shown';
    const form = `${conditionForm(log, url)}: ${code}`;
    const ofForm = byForm.get(form) ?? { queries: new Set<string>(), requests: 0 };
    ofForm.queries.add(url);
    ofForm.requests += 1;
    byForm.set(form, ofForm);
  }
  if (byForm.size === 0) return [];
  const forms = [...byForm].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const queries = forms.reduce((sum, [, ofForm]) => sum + ofForm.queries.size, 0);
  // This is not the number of queries that failed in the line before: a request that is answered when it is
  // sent again is counted here, and a query whose rows other queries gave is not counted there.
  const lines = [
    `Requests of this reading that failed: ${String(failures.length)}, for ${plural(queries, 'different query', 'different queries')}. A request that was answered when it was sent again is among them. ` +
      'By the condition of the query, with the number of ids in the place of the ids, and the code of the failure:',
  ];
  for (const [form, ofForm] of forms.slice(0, CONDITIONS_SHOWN)) {
    lines.push(`- ${form}. Queries: ${String(ofForm.queries.size)}. Requests: ${String(ofForm.requests)}.`);
  }
  if (forms.length > CONDITIONS_SHOWN) {
    lines.push(`- and ${String(forms.length - CONDITIONS_SHOWN)} more forms of a condition.`);
  }
  return lines;
}

/** Rows counted by the types of their two ends, as the log may show them. */
export function rowsByTypes(log: PublicLog, rows: readonly DependencyRow[]): string {
  const shown = (type: string): string => log.name(type) ?? '(a type that is not shown)';
  const pairs = new Map<string, number>();
  for (const { from, to } of rows) {
    const pair = `${shown(from.type)} to ${shown(to.type)}`;
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  return [...pairs]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([pair, count]) => `${pair} ${String(count)}`)
    .join(', ');
}

/**
 * Reads the rows of the Dependency API twice more: as the snapshot did, with the query for every row and one for
 * each type of component that refers (decision record 0069), and then through a session that cuts every answer
 * off at a few rows. So the engine has to ask per pair of types and per component as well, and the org has to
 * answer each of those queries. The two readings follow each other at once, so that the org has no time to change
 * between them: the rows of the snapshot are minutes old.
 *
 * Both readings are given the ids the snapshot asked with. So the first asks for a part that is near the limit per
 * group of components, as the snapshot does, and does not count it at once. It has the whole limit of requests,
 * where the snapshot had that limit less the requests for the versions of the flows.
 *
 * Returns:
 * - `disagreeing` if one of the two readings counts a query whose answer lacks a row that another query gave. The
 *   reader says how many it counted for that (`disagreed`), so a query it counts for another reason is not taken
 *   for one: a part near the limit that cannot be asked for per component, because a row comes from a component
 *   the org did not list, such as a version of a flow, or one component alone that is near the limit.
 * - `counted` if the reading as the snapshot does it counts a query that neither that nor its rows explain.
 * - `other rows` if the reading in parts gives a row the first reading did not give, or if the engine calls it
 *   whole and it lacks one.
 */
export async function readInParts(
  log: PublicLog,
  session: OrgSession,
  store: Store,
  snapshotId: number,
  apiVersion: string | null,
  limit = PRETENDED_LIMIT,
): Promise<'same' | 'other rows' | 'disagreeing' | 'counted'> {
  const version = apiVersion === null ? {} : { apiVersion };
  // The ids the snapshot asked with: those the org listed, and those of the versions of flows it named.
  const ids = new Map<string, string[]>();
  const add = (type: string, id: string): void => {
    const ofType = ids.get(type);
    if (ofType === undefined) ids.set(type, [id]);
    else ofType.push(id);
  };
  for (const item of readListedIds(store, snapshotId)) if (item.id !== null) add(item.type, item.id);
  for (const flow of readFlowVersionIds(store, snapshotId)) {
    for (const id of [flow.active, flow.latest, ...flow.others]) if (id !== null) add('Flow', id);
  }
  const idsOfType = (type: string): readonly string[] => ids.get(type) ?? [];
  const said: Answers = { inOnePage: 0, saidMore: 0 };
  const one = await readDependencies(
    cutOffAt(session, Number.POSITIVE_INFINITY, () => undefined, said),
    { ...version, idsOfType },
  );
  log.say(
    `Read once more as the snapshot does it: ${plural(one.requests, 'request', 'requests')}, ${plural(one.rows.length, 'row', 'rows')}. ${saidMoreLine(said)}`,
  );
  if (one.disagreed > 0) {
    log.say(disagreement('the reading as the snapshot does it', one.disagreed));
    return 'disagreeing';
  }
  if (one.state !== 'whole') {
    const numbers =
      `${plural(one.cutOff, 'query', 'queries')} cut off, ${String(one.failed)} failed` +
      (one.code === null
        ? ''
        : ` (the code of the first failure: ${log.code(one.code) ?? 'a code that is not shown'})`);
    if (countedWithoutRows(one.cutOff, one.code, one.rows.length)) {
      log.say(
        `The reading as the snapshot does it says that rows are missing, or may be: ${numbers}. No query failed, no answer lacks a row that another query gave, and the reading holds fewer rows than half of what one answer gives at most. The line before says how many answers said that they hold more rows than they gave.`,
      );
      return 'counted';
    }
    log.say(
      `The reading as the snapshot does it says this time that rows are missing, or may be: ${numbers}. So reading them in parts was not tried.`,
    );
    return 'same';
  }
  if (one.rows.length < limit) {
    log.say(`The org holds fewer than ${String(limit)} rows, so reading them in parts was not tried.`);
    return 'same';
  }
  const failures: FailedRequest[] = [];
  const saidInParts: Answers = { inOnePage: 0, saidMore: 0 };
  const again = await readDependencies(
    cutOffAt(
      session,
      limit,
      (url, error) => {
        failures.push({ url, error });
      },
      saidInParts,
    ),
    { ...version, limits: { rowsPerQuery: 2 * limit }, idsOfType },
  );
  const whole = new Set(one.rows.map(rowIdentity));
  const parts = new Set(again.rows.map(rowIdentity));
  const lackingRows = one.rows.filter((row) => !parts.has(rowIdentity(row)));
  const moreRows = again.rows.filter((row) => !whole.has(rowIdentity(row)));
  const lacking = lackingRows.length;
  const more = moreRows.length;
  log.say(
    `Read once more with every answer cut off at ${String(limit)} rows: ${plural(again.requests, 'request', 'requests')}, ${plural(again.rows.length, 'row', 'rows')}, and the engine calls the reading ${log.name(again.state) ?? 'something that is not shown'}. ` +
      `Queries counted as cut off: ${String(again.cutOff)}. Of them, still at that number of rows with no smaller part to ask for: ${String(again.cutOff - again.disagreed)}, and with an answer that lacks a row another query gave: ${String(again.disagreed)}. ` +
      `Queries that failed: ${String(again.failed)}${again.failed > 0 ? ` (${log.code(again.code) ?? 'a code that is not shown'})` : ''}. ` +
      `Queries asked again per component, for more components than one query names: ${String(again.unproven)}. ` +
      `As the org gave them, before one was cut off: ${saidMoreLine(saidInParts)}`,
  );
  for (const line of failedRequestLines(log, failures)) log.say(line);
  if (failures.length === 0 && again.failed > 0) {
    log.say('No request of this reading failed. The queries that failed ended for another reason.');
  }
  log.say(
    lacking === 0 && more === 0
      ? 'The parts give the same rows as the reading just before.'
      : `The parts lack ${plural(lacking, 'row', 'rows')} of the reading just before, and give ${plural(more, 'row', 'rows')} it does not have.`,
  );
  if (lacking > 0)
    log.say(`The rows the parts lack, by the types of their two ends: ${rowsByTypes(log, lackingRows)}.`);
  if (more > 0) log.say(`The rows only the parts give, by the types of their two ends: ${rowsByTypes(log, moreRows)}.`);
  if (again.failed > 0) {
    log.say('::warning::The org refused a query the engine asks when a query is near the limit of rows.');
  }
  // A query that is still at the number the answers are cut off at, with no smaller part to ask for, is counted
  // as cut off, and that is no fault: one component alone can hold that many rows, and a part cannot be asked for
  // per component where a row comes from a component the org did not list, such as a version of a flow. A query
  // whose answer lacks a row that another query gave is one: no answer below that number was cut off here.
  if (again.disagreed > 0) {
    log.say(disagreement('the reading in parts', again.disagreed));
    return 'disagreeing';
  }
  // A reading that says that rows are missing may lack rows. One that says it is whole may not.
  return (again.state === 'whole' ? lacking === 0 && more === 0 : more === 0) ? 'same' : 'other rows';
}

export async function readOrg(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    /** The folder the temporary workspace is made in. Default: the one of the system. */
    tmp?: string;
  } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;

  // A login of its own, before the snapshot logs in: it tells this tool the address and the id of the org and the
  // user, which the engine hands to no client. Nothing that holds a word of them is printed from here on.
  let session: OrgSession;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
    log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  } catch (error) {
    log.fail(failureLines(log, 'The test org was not read, because the login to it failed', error));
    return;
  }

  const root = mkdtempSync(join(options.tmp ?? tmpdir(), 'orglens-live-org-'));
  // The folder holds the metadata of the org. It is removed when this function ends, and also when the process
  // is ended on the way by an error nobody caught.
  const remove = (): void => {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  };
  process.once('exit', remove);
  writeFileSync(join(root, 'orglens.toml'), CONFIG);

  // Every request the engine sends to the Metadata API, counted where the HTTP library announces it.
  let requests = 0;
  const counted = (message: unknown): void => {
    const path = (message as { request?: { path?: unknown } } | null)?.request?.path;
    if (typeof path === 'string' && path.startsWith('/services/Soap/m/')) requests += 1;
  };
  subscribe('undici:request:create', counted);

  const started = Date.now();
  const at: { connected?: number; planned?: number } = {};
  let listings = 0;
  let version: string | null = null;
  const onProgress = (event: SnapshotProgress): void => {
    const elapsed = seconds(Date.now() - started);
    if (event.step === 'connected') {
      at.connected = Date.now();
      version = log.version(event.apiVersion);
      log.say(`After ${elapsed} s: logged in. The org is read with API version ${version ?? 'unknown'}.`);
    } else if (event.step === 'listing') {
      listings = event.total;
    } else if (event.step === 'planned') {
      at.planned = Date.now();
      log.say(
        `After ${elapsed} s: the org answered ${String(listings)} requests for what it holds. It lists ${String(event.components)} components. They are retrieved in ${plural(event.chunks, 'chunk', 'chunks')}.`,
      );
    } else if (event.step === 'retrieved') {
      log.say(`After ${elapsed} s: ${String(event.done)} of ${plural(event.chunks, 'chunk', 'chunks')} ended.`);
    } else if (event.step === 'access') {
      log.say(
        `After ${elapsed} s: ${plural(event.components, 'profile, permission set or group is', 'profiles, permission sets and groups are')} retrieved again, with ${plural(event.granted, 'component', 'components')} ${event.components === 1 ? 'it' : 'they'} can give access to${event.settings > 0 ? `, and ${plural(event.settings, 'setting of a profile', 'settings of profiles')} with the profiles` : ''}.`,
      );
    } else if (event.step === 'flow-versions') {
      log.say(
        `After ${elapsed} s: ${plural(event.flows, 'flow has', 'flows have')} a latest version that is not active. The active version of each is asked for by its number.`,
      );
    } else if (event.step === 'describing' && event.done === 0) {
      log.say(`After ${elapsed} s: the org is asked to describe ${plural(event.total, 'object', 'objects')}.`);
    }
  };

  try {
    cpSync(FIXTURE_PROJECT, join(root, PROJECT), { recursive: true });
    let failure: unknown;
    let taken: CoverageReport['snapshot'] | undefined;
    let crossCheck: CrossCheckReport | null = null;
    let descriptions: DescriptionsReport | null = null;
    try {
      const workspace = await openWorkspace({ root, env });
      const report = await workspace.snapshot(SOURCE_NAME, { onProgress });
      taken = report.snapshot;
      crossCheck = report.crossCheck;
      descriptions = report.descriptions;
    } catch (error) {
      failure = error;
    }
    const ended = Date.now();
    // The memory of the snapshot, before the snapshot of the fixture project and the comparison.
    const memory = process.resourceUsage().maxRSS;

    // The fixture project as a repository, which the snapshot of the org is held against, after the time is taken.
    let comparison: ComparisonReport | undefined;
    let comparisonFailure: unknown;
    if (taken !== undefined) {
      try {
        const workspace = await openWorkspace({ root, env });
        await workspace.snapshot(PROJECT);
        comparison = await workspace.compare({ source: PROJECT }, { source: SOURCE_NAME, snapshot: taken.id });
      } catch (error) {
        comparisonFailure = error;
      }
    }

    const database = workspacePaths(root).databaseFile;
    log.say('');
    if (taken !== undefined) {
      log.say(
        `The snapshot of the test org is ${log.name(taken.status) ?? 'in a state that is not shown'}. It took ${seconds(ended - started)} s` +
          (at.connected !== undefined && at.planned !== undefined
            ? `: ${seconds(at.connected - started)} s to log in, ${seconds(at.planned - at.connected)} s to ask what the org holds, ${seconds(ended - at.planned)} s to retrieve it.`
            : '.'),
      );
    }
    log.say(
      `Requests to the Metadata API: ${String(requests)}. Largest memory of the process: ${String(Math.round(memory / 1024))} MB.`,
    );

    let fixtureWhole = false;
    let described: ReturnType<typeof descriptionLines>['verdict'] = 'ok';
    let listedObjects: ReturnType<typeof objectListLines>['verdict'] = 'ok';
    let compared: ReturnType<typeof crossCheckLines> = 'ok';
    let inParts: Awaited<ReturnType<typeof readInParts>> = 'same';
    if (existsSync(database)) {
      const store = openStore({ path: database, readOnly: true });
      try {
        const row = store.get(
          `SELECT s.id FROM snapshot s JOIN source o ON o.id = s.source_id WHERE o.name = ? ORDER BY s.id DESC LIMIT 1`,
          SOURCE_NAME,
        );
        if (row !== undefined) fixtureWhole = describe(log, store, count(row['id']));
        if (comparison !== undefined) {
          // What the analysis of the project holds is of the repository, and may be named.
          const named = new Set<string>([
            ...fixtureKeys(),
            ...readSnapshotContents(store, comparison.first.id).components.keys(),
          ]);
          const held = comparisonLines(log, comparison, named);
          log.say('');
          for (const line of held.lines) log.say(line);
          if (held.unexplained > 0) {
            log.say(
              `::warning::${plural(held.unexplained, 'component', 'components')} of the fixture project ${held.unexplained === 1 ? 'is' : 'are'} not the same in the test org as in the repository, but for the user of the outbound message and entries read in part. The lines above name ${held.unexplained === 1 ? 'it' : 'them'}.`,
            );
          }
          if (held.inPart > 0) {
            log.say(
              `::warning::${plural(held.inPart, 'component', 'components')} of the fixture project ${held.inPart === 1 ? 'differs' : 'differ'} from the repository only by entries the snapshot reads in part. The pass mark of work package 3 of Phase 4 excepts only the user of the outbound message: a snapshot retrieves the permissions again with what they can give access to (decision record 0126), so ${held.inPart === 1 ? 'it' : 'they'} should be the same.`,
            );
          }
          if (comparison.analysis !== 'compared') {
            log.say(
              '::warning::What the analyses found is not compared, so a reference only one side holds is not shown. The line above says why.',
            );
          }
        } else if (comparisonFailure !== undefined) {
          const [first = '', ...others] = failureLines(
            log,
            'The test org was not held against the fixture project',
            comparisonFailure,
          );
          log.say('');
          log.say(`::warning::${first}`);
          for (const line of others) log.say(line);
        }
        // The cross-check is of a snapshot that ended. One that did not end has not asked the API yet.
        if (row !== undefined && taken !== undefined) {
          // How the org described the objects, before the cross-check, whose lines end what the step prints.
          const withFile = new Set(
            fixtureComponents()
              .filter((component) => component.type === 'CustomField')
              .map((component) => component.fullName),
          );
          const said = descriptionLines(
            log,
            descriptions,
            readDescriptions(store, taken.id),
            descriptionsOfFolder(FIXTURE_DIR),
            withFile,
          );
          for (const line of said.lines) log.say(line);
          described = said.verdict;
          // How the org listed its objects (decision record 0168).
          const list = objectListLines(
            log,
            descriptions?.list ?? null,
            readObjectList(store, taken.id)?.objects ?? [],
            objectsOfDescriptions(descriptionsOfFolder(FIXTURE_DIR)),
          );
          for (const line of list.lines) log.say(line);
          listedObjects = list.verdict;
          // What Salesforce reports for the entries of Phases 2 and 3, most of which the cross-check leaves out.
          if (crossCheck !== null && crossCheck.state !== 'none') {
            const rows = readDependencyRows(store, taken.id);
            const listed = readListedIds(store, taken.id);
            for (const line of rowIdLines(log, rows, listed)) log.say(line);
            for (const phase of PHASES_MEASURED) for (const line of phaseLines(log, rows, listed, phase)) log.say(line);
          }
          compared = crossCheckLines(log, crossCheck, readFlowVersionIds(store, taken.id), (pairs) =>
            missedOutsideLines(log, store, taken.id, pairs),
          );
          if (crossCheck !== null && crossCheck.state !== 'none') {
            // Also where the reading of the snapshot is not whole: the reading after it says what the answers
            // say of themselves, and how many queries it counts because answers do not agree, which a snapshot
            // does not keep.
            if (crossCheck.state === 'partial') {
              log.say('The reading of the snapshot is not whole. The rows are read again all the same.');
            }
            inParts = await readInParts(log, session, store, taken.id, taken.apiVersion);
          }
        }
      } finally {
        store.close();
      }
    }

    if (failure !== undefined) {
      log.say('');
      log.fail(failureLines(log, 'The snapshot of the test org did not end', failure));
    } else if (!fixtureWhole) {
      log.say('');
      log.fail([
        'The fixture project is not whole in the snapshot of the test org. The lines above say what is missing.',
      ]);
    } else if (described === 'none') {
      log.say('');
      log.fail(['The org described no object of the fixture project. The lines above say what the snapshot asked.']);
    } else if (compared === 'not compared') {
      log.say('');
      log.fail(['The analysis of the snapshot was not held against the Dependency API. The lines above say why.']);
    } else if (compared === 'missed') {
      log.say('');
      log.fail([
        'The analysis missed a reference that Salesforce reports. The lines above name it where it is of the fixture project.',
      ]);
    } else if (crossCheck !== null && countedWithoutRows(crossCheck.queriesCutOff, crossCheck.code, crossCheck.rows)) {
      // Before the rows were always asked for per type, the step saw this when it read them again in parts. Now
      // the reading of the snapshot sees it itself, and is not whole: that is no warning on the test org.
      log.say('');
      log.fail([snapshotCounted(crossCheck.queriesCutOff)]);
    } else if (inParts === 'disagreeing') {
      log.say('');
      log.fail([
        'The answers of the Dependency API did not agree with each other when it was read again. The lines above say how many queries are counted for it.',
      ]);
    } else if (inParts === 'counted') {
      log.say('');
      log.fail([
        'The Dependency API was read again as the snapshot does it, and a query is counted as cut off though the reading holds too few rows for an answer near the limit. The lines above say how many, and what the answers said that they hold.',
      ]);
    } else if (inParts === 'other rows') {
      log.say('');
      log.fail([
        'Reading the Dependency API in parts gave other rows than the reading just before. The lines above say how many. If the org was changed in that moment, a second run tells.',
      ]);
    } else if (taken?.status !== 'complete') {
      // A real org lists components it does not hand out. The step says so and does not fail for it: it fails
      // when the snapshot did not end or when the fixture project is not whole in it.
      log.say('');
      log.say(
        '::warning::The snapshot of the test org is not complete, and the fixture project is whole in it. The observations above say what is missing.',
      );
    }
    if (!log.failed && listedObjects !== 'ok') {
      log.say('');
      log.say(
        listedObjects === 'none'
          ? '::warning::The test org gave no list of its objects. The lines above say why.'
          : '::warning::Objects the mock org of the tests lists are not on the list of the objects of the test org. The lines above name them. The user the run logs in as may not see them.',
      );
    }
    if (!log.failed && described === 'fields missing') {
      log.say('');
      log.say(
        '::warning::Fields of the fixture project are not in the descriptions the test org gave of their objects. The lines above name them. The user the run logs in as may not see them.',
      );
    }
  } finally {
    unsubscribe('undici:request:create', counted);
    process.off('exit', remove);
    remove();
  }
}

if (import.meta.main) await asStep(import.meta.filename, readOrg);
