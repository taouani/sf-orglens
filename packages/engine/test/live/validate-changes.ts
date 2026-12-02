/**
 * A step of the live-org workflow: asks the test org to validate each delete and each change of type of the history
 * of the fixture project, without making it, and holds what Salesforce says against the verdicts of answer key v4.
 *
 * The history (`fixtures/history/history.yaml`) has commits that start from the project as it is, and each deletes
 * components or changes the type of a field. Key v4 says of each component that refers to what such a commit takes
 * away whether Salesforce refuses the change because of it (`refused`), or saves it and the component breaks or is
 * only reached (`breaks`, `reached`), by rules taken from the documentation of Salesforce (decision record 0107).
 * Salesforce itself is the proof of a rule: a deploy that is only validated (`checkOnly`) is checked as a deploy would
 * be, and Salesforce makes nothing of it.
 *
 * Each validation takes away one component of a commit with what the commit takes away inside it, as the fixture
 * README says: one component that Salesforce refuses to delete does not hide whether it would delete another. A file
 * of workflow rules and the file of labels are not deleted as such: their rules, actions and labels are. A folder of
 * email templates is deleted with the templates the commit deletes in it. The change of type sends the one field,
 * as the commit writes it.
 *
 * The step says of each validation whether Salesforce would take it, and of each problem what `deploy-fixture.ts`
 * shows of a problem of a deploy, and which components of the fixture project it names. Those names come from the
 * answer key and not from the problem: a component is named where its name, the last part of its name, or that part
 * in words stands in the problem (`namedIn`). The step compares that with the key. A validation that does not end
 * as the key says is a warning and not a failure: the note of the run says why, and the key takes what Salesforce
 * says where Salesforce is right (decision record 0107). The step fails when a validation could not be made, and
 * when Salesforce says of one that it was not a validation: then it stops at once.
 *
 *   node --no-warnings packages/engine/test/live/validate-changes.ts
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import JSZip from 'jszip';
import { buildKey, parentKey, parseKey, type ComponentKey } from '../../src/core/keys.ts';
import { loadSourceLibrary } from '../../src/sources/library.ts';
import { connectToOrg } from '../../src/sources/org.ts';
import { loadAnswerKey } from '../helpers/answer-key.ts';
import { historyTrees, readHistory } from '../helpers/fixture-history.ts';
import {
  deploy,
  failureLinesOf,
  fixtureComponentOf,
  fixtureWords,
  type DeployMessage,
  type Known,
} from './deploy-fixture.ts';
import { asStep } from './own-output.ts';
import type { PublicLog } from './public-log.ts';
import { failureLines, FIXTURE_PROJECT, loginEnvironment, SOURCE } from './test-org.ts';

/** How long one validation may take. A validation of one component takes seconds. */
const VALIDATION_MS = 10 * 60_000;

/** A component of the fixture project, by its key and by its type and name as the project spells them. */
export interface KeyedComponent {
  readonly key: ComponentKey;
  readonly type: string;
  readonly fullName: string;
}

/** One validation: one change that a commit of the history makes, sent as a deploy that is only checked. */
export interface Validation {
  /** The commit of the history. */
  readonly commit: string;
  readonly change: 'delete' | 'type';
  /** What the validation deletes, or the field whose type it changes. */
  readonly members: readonly KeyedComponent[];
  /** For a change of type, the types of the field before and after, as the key names them. */
  readonly types: { readonly from: string; readonly to: string } | null;
  /** The components it takes away or changes, with what is inside them: the verdicts of the key are of these. */
  readonly covers: readonly ComponentKey[];
  /** The components that the key says refuse the change. A verdict of a member or a part is one of its component. */
  readonly refusedBy: readonly KeyedComponent[];
  /** The components that the key says break or are only reached, and that refuse it nowhere. */
  readonly passedBy: readonly KeyedComponent[];
  /**
   * The components that refer to it by a reference of the key, and that the commit takes away as well. They have no
   * verdict, and are still in the org when the validation is made.
   */
  readonly alsoBy: readonly KeyedComponent[];
}

/** The key of the component a key belongs to: itself, or the class of a method, or the flow of an element. */
function componentOf(of: ComponentKey): ComponentKey {
  const { type, name } = parseKey(of);
  return buildKey({ type, fullName: name });
}

/** Whether `of` lies inside `outer`, by the parents of keys: a field inside its object, a rule inside its file. */
function isInside(of: ComponentKey, outer: ComponentKey): boolean {
  for (let at = parentKey(of); at !== undefined; at = parentKey(at)) if (at === outer) return true;
  return false;
}

/** Whether `of` is one of `list`, or lies inside one of them. */
const isIn = (of: ComponentKey, list: readonly ComponentKey[]): boolean =>
  list.some((one) => one === of || isInside(of, one));

/**
 * The validations of the history, in the order of the key: for each commit that deletes components or changes the
 * type of a field, one validation for each component it takes away that lies inside no other it takes away, and one
 * for each field whose type it changes. Two components that come to the same deletes are one validation. Throws if
 * the key and the history do not fit.
 */
export function historyValidations(): Validation[] {
  const key = loadAnswerKey();
  const components = new Map(key.components.map((one) => [one.key, one]));
  const component = (of: ComponentKey): KeyedComponent => {
    const found = components.get(of);
    if (found === undefined) throw new Error(`Answer key v4 has no component ${of}.`);
    return { key: found.key, type: found.type, fullName: found.fullName };
  };
  const parents = new Map(readHistory().map((commit) => [commit.name, commit.parent]));
  const validations: Validation[] = [];
  for (const change of key.changes) {
    const typed = change.changed.filter((one) => one.type !== undefined);
    if (change.removed.length === 0 && typed.length === 0) continue;
    // The test org holds the project as it is, so a validation is of a commit made from it.
    if (parents.get(change.commit) !== 'base')
      throw new Error(`The commit ${change.commit} does not start from the project.`);

    const judged = (covers: readonly ComponentKey[]): Pick<Validation, 'refusedBy' | 'passedBy' | 'alsoBy'> => {
      const verdicts = change.verdicts.filter((verdict) => covers.includes(verdict.of));
      const refusedBy = [
        ...new Set(verdicts.filter((one) => one.verdict === 'refused').map((one) => componentOf(one.from))),
      ];
      const passedBy = [...new Set(verdicts.map((one) => componentOf(one.from)))].filter(
        (one) => !refusedBy.includes(one),
      );
      const alsoBy = new Set<ComponentKey>();
      for (const reference of key.references) {
        if (isIn(reference.to, covers) && isIn(reference.from, change.removed) && !isIn(reference.from, covers))
          alsoBy.add(componentOf(reference.from));
      }
      return {
        refusedBy: refusedBy.sort().map(component),
        passedBy: passedBy.sort().map(component),
        alsoBy: [...alsoBy].sort().map(component),
      };
    };

    for (const { component: field, type } of typed) {
      if (type === undefined) continue;
      validations.push({
        commit: change.commit,
        change: 'type',
        members: [component(field)],
        types: type,
        covers: [field],
        ...judged([field]),
      });
    }

    const removed = change.removed;
    const outermost = removed.filter((one) => !removed.some((other) => other !== one && isInside(one, other)));
    const byMembers = new Map<string, { members: ComponentKey[]; covers: Set<ComponentKey> }>();
    for (const outer of outermost) {
      const { type, name } = parseKey(outer);
      // What a destructive change can name: the rules and actions of a file of workflow rules and the labels of the
      // file of labels, as the file itself is no component that can be deleted; a folder of templates with its
      // templates, as a folder that holds one is not deleted.
      const members =
        type === 'Workflow'
          ? removed.filter((one) => parentKey(one) === outer)
          : type === 'CustomLabels'
            ? removed.filter((one) => parseKey(one).type === 'CustomLabel')
            : type === 'EmailFolder'
              ? [
                  outer,
                  ...removed.filter(
                    (one) => parseKey(one).type === 'EmailTemplate' && parseKey(one).name.startsWith(`${name}/`),
                  ),
                ]
              : [outer];
      if (members.length === 0) throw new Error(`The commit ${change.commit} takes nothing away of ${outer}.`);
      const id = [...members].sort().join(' ');
      const entry = byMembers.get(id) ?? { members, covers: new Set<ComponentKey>() };
      for (const one of [outer, ...members]) {
        entry.covers.add(one);
        for (const inner of removed) if (isInside(inner, one)) entry.covers.add(inner);
      }
      byMembers.set(id, entry);
    }
    for (const { members, covers } of byMembers.values()) {
      const covered = [...covers].sort();
      validations.push({
        commit: change.commit,
        change: 'delete',
        members: members.map(component),
        types: null,
        covers: covered,
        ...judged(covered),
      });
    }
  }
  return validations;
}

const escapeXml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A manifest of the Metadata API (`package.xml`, `destructiveChanges.xml`) that names these components. `typeOf`
 * gives the name a type has in a manifest: a folder of email templates is named as a template.
 */
export function manifestOf(
  members: readonly KeyedComponent[],
  version: string | null,
  typeOf: (type: string) => string = (type) => type,
): string {
  const byType = new Map<string, string[]>();
  for (const { type, fullName } of members) {
    const name = typeOf(type);
    byType.set(name, [...(byType.get(name) ?? []), fullName]);
  }
  const types = [...byType]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(
      ([name, names]) =>
        `    <types>\n${[...names]
          .sort()
          .map((one) => `        <members>${escapeXml(one)}</members>\n`)
          .join('')}        <name>${name}</name>\n    </types>\n`,
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<Package xmlns="http://soap.sforce.com/2006/04/metadata">\n' +
    `${types}${version === null ? '' : `    <version>${version}</version>\n`}</Package>\n`
  );
}

/** The zip file of a validation, and the names of its files. */
interface ValidationZip {
  readonly zip: Buffer;
  readonly entries: ReadonlySet<string>;
}

/**
 * The zip files of the validations, in their order. A delete is an empty `package.xml` and a `destructiveChanges.xml`
 * that names what is deleted. A change of type is the field as the commit writes it, in the form the Metadata API
 * takes: the file of its object, which holds that field and nothing else.
 */
async function validationZips(validations: readonly Validation[]): Promise<ValidationZip[]> {
  const { ComponentSet, MetadataConverter, RegistryAccess } = await loadSourceLibrary();
  const registry = new RegistryAccess();
  const typeOf = (type: string): string => {
    const content = registry.getTypeByName(type).folderContentType;
    return content === undefined ? type : registry.getTypeByName(content).name;
  };
  const project = JSON.parse(readFileSync(join(FIXTURE_PROJECT, 'sfdx-project.json'), 'utf8')) as {
    sourceApiVersion?: string;
  };
  const version = project.sourceApiVersion ?? null;
  const packed = { type: 'nodebuffer', compression: 'DEFLATE' } as const;
  const trees = historyTrees();
  const base = trees.get('base') ?? new Map<string, Buffer>();

  const zips: ValidationZip[] = [];
  for (const validation of validations) {
    if (validation.change === 'delete') {
      const zip = new JSZip()
        .file('package.xml', manifestOf([], version))
        .file('destructiveChanges.xml', manifestOf(validation.members, version, typeOf));
      zips.push({ zip: await zip.generateAsync(packed), entries: new Set(['package.xml', 'destructiveChanges.xml']) });
      continue;
    }
    // The files the commit changes, in a folder of their own that is removed again. They are files of the repository.
    const tree = trees.get(validation.commit) ?? new Map<string, Buffer>();
    const dir = mkdtempSync(join(tmpdir(), 'orglens-validation-'));
    try {
      for (const [path, bytes] of tree) {
        if (base.get(path)?.equals(bytes) === true) continue;
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), bytes);
      }
      const set = ComponentSet.fromSource(join(dir, 'force-app'));
      const found = [...set.getSourceComponents()].map((one) =>
        buildKey({ type: one.type.name, fullName: one.fullName }),
      );
      const wanted = validation.members.map((one) => one.key);
      if (found.join(' ') !== wanted.join(' ')) {
        throw new Error(
          `The commit ${validation.commit} changes ${found.join(', ')}, and the key ${wanted.join(', ')}.`,
        );
      }
      if (version !== null) {
        set.apiVersion = version;
        set.sourceApiVersion = version;
      }
      const converted = await new MetadataConverter().convert(set, 'metadata', { type: 'zip' });
      if (converted.zipBuffer === undefined) throw new Error(`The commit ${validation.commit} could not be converted.`);
      const archive = await JSZip.loadAsync(converted.zipBuffer);
      zips.push({ zip: converted.zipBuffer, entries: new Set(Object.keys(archive.files)) });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return zips;
}

/** A character of a name: a problem names a component only where its name stands as a whole. */
const NAME_CHARACTER = /[a-z0-9_]/;
/** The ending Salesforce gives a custom object, field or the like, which the words of a name leave out. */
const SUFFIX = /__[a-z]+$/;

/** A part of a name that is written as only a name is: with an underscore, a digit, or a capital inside a word. */
const NAME_LIKE = /[_0-9]|[a-z][A-Z]/;

/**
 * The components of the fixture project that a text names, in the order they first stand in it. A component is
 * named where its full name stands in the text, the last part of it after a dot or a slash, or that part in words:
 * `Invoice Recalculate` for the flow `Invoice_Recalculate`, as Salesforce may name a flow by its label. Case does not
 * matter. A last part counts only if it is written as only a name is (`NAME_LIKE`): `Default`, the last part of a
 * record of custom metadata, is a word of many a sentence. Where one name stands inside a longer one of another
 * component, as an object stands in the full name of its field, only the longer counts. `inWords` says that a
 * component is named in words only.
 *
 * What comes out are components of the list, and nothing of the text itself.
 */
export function namedIn(
  text: unknown,
  components: readonly KeyedComponent[],
): { readonly component: KeyedComponent; readonly inWords: boolean }[] {
  const lower = typeof text === 'string' ? text.toLowerCase() : '';
  const spans: { component: KeyedComponent; start: number; end: number; inWords: boolean }[] = [];
  for (const component of components) {
    const full = component.fullName.toLowerCase();
    const written = component.fullName.split(/[./]/).at(-1) ?? component.fullName;
    const last = written.toLowerCase();
    const plain = last.replace(SUFFIX, '');
    const candidates: [string, boolean][] = [
      [full, false],
      ...(last !== full && NAME_LIKE.test(written) ? [[last, false] as [string, boolean]] : []),
      ...(plain.includes('_') && !plain.split('_').includes('')
        ? [[plain.replace(/_/g, ' '), true] as [string, boolean]]
        : []),
    ];
    for (const [name, inWords] of candidates) {
      if (name === '') continue;
      for (let at = lower.indexOf(name); at !== -1; at = lower.indexOf(name, at + 1)) {
        const end = at + name.length;
        if (!NAME_CHARACTER.test(lower.charAt(at - 1)) && !NAME_CHARACTER.test(lower.charAt(end))) {
          spans.push({ component, start: at, end, inWords });
        }
      }
    }
  }
  const kept = spans.filter(
    (span) =>
      !spans.some(
        (other) =>
          other.end - other.start > span.end - span.start && other.start <= span.start && other.end >= span.end,
      ),
  );
  const named = new Map<ComponentKey, { component: KeyedComponent; start: number; inWords: boolean }>();
  for (const span of kept) {
    const found = named.get(span.component.key);
    if (found === undefined)
      named.set(span.component.key, { component: span.component, start: span.start, inWords: span.inWords });
    else
      named.set(span.component.key, {
        ...found,
        start: Math.min(found.start, span.start),
        inWords: found.inWords && span.inWords,
      });
  }
  return [...named.values()]
    .sort((a, b) => a.start - b.start || (a.component.key < b.component.key ? -1 : 1))
    .map(({ component, inWords }) => ({ component, inWords }));
}

/** A component as a sentence names it: its type and its name. */
const said = (component: KeyedComponent): string => `${component.type} ${component.fullName}`;

/** A list in words: `a`, `a and b`, `a, b and c`. */
const listed = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;

/** What a validation sends, in words. */
export function validationTitle(validation: Validation): string {
  const [first] = validation.members;
  if (validation.change === 'type' && first !== undefined) {
    return `the change of ${said(first)} from ${validation.types?.from ?? ''} to ${validation.types?.to ?? ''}`;
  }
  return `the delete of ${listed(validation.members.map(said))}`;
}

/** A number and a noun: `1 component`, `2 components`. */
const count = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** What is printed of one validation once Salesforce has answered, and whether it ended as the key says. */
export function verdictLines(
  validation: Validation,
  outcome: { readonly succeeded: boolean; readonly state: string },
  named: readonly KeyedComponent[],
): { lines: string[]; asKeyed: boolean } {
  const refused = validation.refusedBy.length;
  const passed = validation.passedBy.length;
  const keyed =
    refused > 0
      ? `the key has ${count(refused, 'component that refuses', 'components that refuse')} it` +
        (passed > 0 ? `, and ${count(passed, 'that breaks or is', 'that break or are')} only reached` : '')
      : passed > 0
        ? `the key has ${count(passed, 'component that refers', 'components that refer')} to it, and ${passed === 1 ? 'it breaks or is' : 'they break or are'} only reached`
        : 'nothing refers to it in the key';
  const answer = outcome.succeeded ? 'take' : outcome.state === 'Failed' ? 'refuse' : null;
  const asKeyed = answer === 'take' ? refused === 0 : answer === 'refuse' ? refused > 0 : false;
  const lines = [
    `${asKeyed ? 'As the key says' : 'Not as the key says'}: ${answer === null ? 'Salesforce neither took nor refused it' : `Salesforce would ${answer} it`}, and ${keyed}.`,
  ];
  if (validation.alsoBy.length > 0) {
    lines.push(
      `The commit also takes away ${count(validation.alsoBy.length, 'component that refers', 'components that refer')} to it, which the org still holds and which ${validation.alsoBy.length === 1 ? 'has' : 'have'} no verdict: ${listed(validation.alsoBy.map(said))}.`,
    );
  }
  if (outcome.succeeded) return { lines, asKeyed };

  const keys = new Set(named.map((one) => one.key));
  const namedOf = (list: readonly KeyedComponent[]): KeyedComponent[] => list.filter((one) => keys.has(one.key));
  const namedPassing = namedOf(validation.passedBy);
  if (refused + passed > 0) {
    lines.push(
      `The problems name ${String(namedOf(validation.refusedBy).length)} of the ${String(refused)} that refuse it in the key` +
        (passed > 0
          ? `, and ${String(namedPassing.length)} of the ${String(passed)} that break or are only reached${namedPassing.length > 0 ? `: ${listed(namedPassing.map(said))}` : ''}`
          : '') +
        '.',
    );
  }
  const keyedAs = new Set(
    [...validation.refusedBy, ...validation.passedBy, ...validation.alsoBy].map((one) => one.key),
  );
  // What it takes away and what that lies in, such as the object of a field, is no component that refers to it. Nor
  // is one that a problem may name by the name of what it takes away: the name is taken to be of that.
  const namesOf = (one: KeyedComponent): string[] => {
    const full = one.fullName.toLowerCase();
    return [full, full.split(/[./]/).at(-1) ?? full];
  };
  const own = new Set(validation.members.flatMap(namesOf));
  const itself = (one: KeyedComponent): boolean =>
    namesOf(one).some((name) => own.has(name)) ||
    validation.covers.some(
      (covered) => covered === one.key || isInside(covered, one.key) || isInside(one.key, covered),
    );
  const unkeyed = named.filter((one) => !keyedAs.has(one.key) && !itself(one));
  if (unkeyed.length > 0) {
    lines.push(
      `They name ${count(unkeyed.length, 'component', 'components')} of the fixture project that the key does not have refer to it: ${listed(unkeyed.map(said))}.`,
    );
  }
  return { lines, asKeyed };
}

/**
 * Validates the changes of the history one after the other, and says how each compares with the key. Stops at the
 * first validation that could not be made.
 */
export async function validateChanges(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    pollMs?: number;
    deployMs?: number;
  } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;

  // Everything that is sent is worked out before the login, so that a history that does not fit fails first.
  const validations = historyValidations();
  const zips = await validationZips(validations);
  const components: KeyedComponent[] = loadAnswerKey().components.map(({ key, type, fullName }) => ({
    key,
    type,
    fullName,
  }));
  const fixture = new Set(components.map((one) => `${one.type}:${one.fullName}`));
  const byName = new Map(components.map((one) => [`${one.type}:${one.fullName}`, one]));
  const words = fixtureWords();

  let session: Awaited<ReturnType<typeof connectToOrg>>;
  try {
    session = await connectToOrg(SOURCE, undefined, env);
  } catch (error) {
    log.fail(failureLines(log, 'Nothing was validated, because the login to the test org failed', error));
    return;
  }
  log.forbid(session.instanceUrl, session.orgId, session.orgId.slice(0, 15), session.username);
  const { metadata } = session.connection;

  const commits = new Set(validations.map((one) => one.commit));
  log.say(
    `Validations of the history of the fixture project: ${String(validations.length)}, of ${String(commits.size)} commits. Each is a deploy that Salesforce checks and does not make (checkOnly), without tests.`,
  );
  const started = Date.now();
  const astray: number[] = [];
  for (const [index, validation] of validations.entries()) {
    const sent = zips[index];
    if (sent === undefined) break;
    const known: Known = { fixture, entries: sent.entries, words, counted: '' };
    log.say(`Validation ${String(index + 1)} of ${String(validations.length)}, of the commit ${validation.commit}.`);
    const outcome = await deploy(log, metadata, sent.zip, validationTitle(validation), known, {
      ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
      deployMs: options.deployMs ?? VALIDATION_MS,
      checkOnly: true,
    });
    if (outcome === undefined) return;
    if (!outcome.checkedOnly) {
      log.fail([
        ...outcome.lines,
        `Salesforce says of validation ${String(index + 1)} that it was not only checked. It may have changed the test org: deploy the fixture project again. No further validation was sent.`,
      ]);
      return;
    }
    const named: KeyedComponent[] = [];
    const add = (one: KeyedComponent): void => {
      if (!named.some((other) => other.key === one.key)) named.push(one);
    };
    const more = (failure: DeployMessage): string[] => {
      const own = fixtureComponentOf(log, failure, known);
      const itself = own === null ? undefined : byName.get(own);
      if (itself !== undefined) add(itself);
      const inProblem = namedIn(failure.problem, components);
      for (const { component } of inProblem) add(component);
      return inProblem.length === 0
        ? ['   It names no component of the fixture project.']
        : [
            `   It names: ${inProblem.map(({ component, inWords }) => `${said(component)}${inWords ? ' (in words)' : ''}`).join(', ')}.`,
          ];
    };
    for (const line of [...outcome.lines, ...failureLinesOf(log, outcome.failures, known, more)]) log.say(line);
    const judged = verdictLines(validation, outcome, named);
    for (const line of judged.lines) log.say(line);
    if (!judged.asKeyed) astray.push(index + 1);
  }

  log.say(
    `Validations as the key says: ${String(validations.length - astray.length)} of ${String(validations.length)}, in ${String(Math.round((Date.now() - started) / 60_000))} minutes.`,
  );
  if (astray.length === 0) {
    log.say('Every validation ended as the key says.');
    return;
  }
  log.say(
    `::warning::${String(astray.length)} ${astray.length === 1 ? 'validation' : 'validations'} did not end as the key says: ${listed(astray.map(String))}. The note of the run is to say why, and the key takes what Salesforce says where it is right (decision record 0107).`,
  );
}

if (import.meta.main) {
  const given = process.argv.slice(2);
  await asStep(import.meta.filename, async (log) => {
    if (given.length > 0) {
      log.fail(['The tool that validates takes no argument. Nothing was sent.']);
      return;
    }
    await validateChanges(log);
  });
}
