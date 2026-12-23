/**
 * A step of the live-org workflow: asks the test org to validate each delete and each change of type of the history
 * of the fixture project, without making it, and holds what Salesforce says against the verdicts of the answer key.
 *
 * The history (`fixtures/history/history.yaml`) has commits that start from the project as it is, and most delete
 * components or change the type of a field. A commit that only changes classes, `change-members`, is not validated:
 * this tool sends no changed class (decision record 0153). The key says of each component that refers to what a commit
 * takes away whether Salesforce refuses the change because of it (`refused`), or saves it and the component breaks or
 * is only reached (`breaks`, `reached`), by rules taken from the documentation of Salesforce (decision record 0107), or
 * that this is not known (`unknown`).
 * Salesforce itself is the proof of a rule: a deploy that is only validated (`checkOnly`) is checked as a deploy would
 * be, and Salesforce makes nothing of it.
 *
 * Each validation takes away one component of a commit with what the commit takes away inside it, as the fixture
 * README says: one component that Salesforce refuses to delete does not hide whether it would delete another. What the
 * commit takes away as well is still in the org then, and a component of it that refers to what a validation takes
 * away can refuse it, as the application of the project refuses the delete of the page it assigns. A file of workflow
 * rules and the file of labels are not deleted as such: their rules, actions and labels are. A folder of email
 * templates is deleted with the templates the commit deletes in it. The change of type sends the one field, as the
 * commit writes it.
 *
 * The step says of each validation whether Salesforce would take it, and of each problem what `deploy-fixture.ts`
 * shows of a problem of a deploy, and which components of the fixture project it names. Those names come from the
 * answer key and not from the problem: a component is named where its name, the last part of its name, or that part
 * in words stands in the problem (`namedIn`). The step compares that with the key. A validation that does not end
 * as the key says is a warning and not a failure: the note of the run says why, and the key takes what Salesforce
 * says where Salesforce is right (decision record 0107). The step fails when a validation could not be made, and
 * when an answer of Salesforce does not say of one that it is only checked: then it asks the org to cancel it and
 * stops at once.
 *
 *   node --no-warnings packages/engine/test/live/validate-changes.ts
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import JSZip from 'jszip';
import { buildKey, parentKey, parseKey, type ComponentKey } from '../../src/core/keys.ts';
import { judgeReference, type ImpactChange } from '../../src/engines/rules.ts';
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
/**
 * After how long no further validation is started, so that the step says how far it came before the time of the
 * step in the workflow (60 minutes) runs out: one more validation may still take `VALIDATION_MS`.
 */
const BUDGET_MS = 45 * 60_000;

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
  /** The components of which the key says that it is not known what happens to them (`unknown`). */
  readonly unknownBy: readonly KeyedComponent[];
  /**
   * The components that refer to it by a reference of the key, and that the commit takes away as well. They have no
   * verdict, and are still in the org when the validation is made.
   */
  readonly alsoBy: readonly KeyedComponent[];
  /**
   * Of `alsoBy`, those that a reference of the key to it makes refuse the change by the rules of the engine
   * (`engines/rules.ts`): while the org holds them, Salesforce refuses the change made alone (decision record 0162).
   */
  readonly alsoRefusing: readonly KeyedComponent[];
  /**
   * Why Salesforce refuses the change whatever refers to the component, as an earlier run showed
   * (`REFUSED_BY_ITSELF`), or `null`. The key says nothing of it: a verdict is of what refers to the component.
   */
  readonly refusedByItself: RefusedByItself | null;
}

/** Why Salesforce refuses to delete a component whatever refers to it, and the words its problem says that with. */
interface RefusedByItself {
  readonly why: string;
  readonly words: RegExp;
}

/**
 * What Salesforce refuses to delete whatever refers to it, with the reason as a run showed it. The words of the
 * problems are not printed, so the reasons are read from the everyday words the step prints of them: "Cannot … record
 * type … API" in runs 39, 51, 55 and 83, and "Cannot … the only …" in run 83.
 */
const REFUSED_BY_ITSELF: ReadonlyMap<ComponentKey, RefusedByItself> = new Map([
  [
    buildKey({ type: 'RecordType', fullName: 'Invoice__c.Credit_Note' }),
    { why: 'the Metadata API does not delete a record type', words: /\bcannot\b.*\brecord type\b.*\bAPI\b/is },
  ],
  [
    buildKey({ type: 'Layout', fullName: 'Invoice__c-Invoice Layout' }),
    { why: 'it is the only page layout of its object', words: /\bcannot\b.*\bthe only\b/is },
  ],
]);

/** The key of the component a key belongs to: itself, or the class of a method, or the flow of an element. */
export function componentOf(of: ComponentKey): ComponentKey {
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
    if (found === undefined) throw new Error(`The answer key has no component ${of}.`);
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

    const judged = (
      covers: readonly ComponentKey[],
      asked: ImpactChange,
    ): Pick<Validation, 'refusedBy' | 'passedBy' | 'unknownBy' | 'alsoBy' | 'alsoRefusing'> => {
      const verdicts = change.verdicts.filter((verdict) => covers.includes(verdict.of));
      const judgedAs = (...wanted: readonly string[]): ComponentKey[] => [
        ...new Set(verdicts.filter((one) => wanted.includes(one.verdict)).map((one) => componentOf(one.from))),
      ];
      const refusedBy = judgedAs('refused');
      const passedBy = judgedAs('breaks', 'reached').filter((one) => !refusedBy.includes(one));
      const unknownBy = judgedAs('unknown').filter((one) => !refusedBy.includes(one) && !passedBy.includes(one));
      const alsoBy = new Set<ComponentKey>();
      const alsoRefusing = new Set<ComponentKey>();
      for (const reference of key.references) {
        if (!isIn(reference.to, covers) || !isIn(reference.from, change.removed) || isIn(reference.from, covers))
          continue;
        alsoBy.add(componentOf(reference.from));
        const shape = { from: reference.from, toType: parseKey(reference.to).type, attrs: { via: reference.via } };
        if (judgeReference(asked, shape).verdict === 'refused') alsoRefusing.add(componentOf(reference.from));
      }
      return {
        refusedBy: refusedBy.sort().map(component),
        passedBy: passedBy.sort().map(component),
        unknownBy: unknownBy.sort().map(component),
        alsoBy: [...alsoBy].sort().map(component),
        alsoRefusing: [...alsoRefusing].sort().map(component),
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
        ...judged([field], { kind: 'type', to: type.to }),
        refusedByItself: null,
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
        ...judged(covered, { kind: 'delete' }),
        refusedByItself: members.map((one) => REFUSED_BY_ITSELF.get(one)).find((why) => why !== undefined) ?? null,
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

/** The name a type has in a manifest, by the Salesforce source library: a folder has the type of what it holds. */
async function manifestTypes(): Promise<(type: string) => string> {
  const { RegistryAccess } = await loadSourceLibrary();
  const registry = new RegistryAccess();
  return (type) => {
    const content = registry.getTypeByName(type).folderContentType;
    return content === undefined ? type : registry.getTypeByName(content).name;
  };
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
async function validationZips(
  validations: readonly Validation[],
  typeOf: (type: string) => string,
): Promise<ValidationZip[]> {
  const { ComponentSet, MetadataConverter } = await loadSourceLibrary();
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
const NAME_CHARACTER = /[\p{L}\p{N}_]/u;
/** A word that may go on a name in words, as the next word of a longer label does: a capital or a digit first. */
const NEXT_WORD = /^ [\p{Lu}\p{N}]/u;
/** The ending Salesforce gives a custom object, field or the like, which the words of a name leave out. */
const SUFFIX = /__[a-z]+$/;
/** A name, or a part of one, that is written as only a name is: with an underscore, a digit, or a capital inside. */
const NAME_LIKE = /[_0-9]|[a-z][A-Z]/;

/** A component that a text names. */
export interface NamedComponent {
  readonly component: KeyedComponent;
  /** It is named in words only, as by a label. */
  readonly inWords: boolean;
  /** Every place that names it names another component as well, as `Billing` names an application and a folder. */
  readonly shared: boolean;
}

/** A text in lower case, letter by letter, so that every place in it is the place in the text. */
const lowered = (text: string): string =>
  text.replace(/[^]/gu, (letter) => {
    const lower = letter.toLowerCase();
    return lower.length === letter.length ? lower : letter;
  });

/**
 * The components of the fixture project that a text names, in the order they first stand in it. A name counts only
 * where it stands as a whole: no letter, digit or underscore before or after it. A component is named where
 *
 * - its full name stands in the text, in any case if it is written as only a name is (`NAME_LIKE`), else in the case
 *   it is written and not followed by a word with a capital, as `Billing` is in `Billing Street`;
 * - the last part of it after a dot or a slash stands without a dot or a slash before it, in any case, if that part
 *   is written as only a name is: `Amount__c` names the field `Invoice__c.Amount__c`, `Opportunity.Amount__c` does
 *   not, and `Default`, the last part of a record of custom metadata, is a word of many a sentence;
 * - that part in words stands in any case, as Salesforce may name a flow by its label, and is not followed by a word
 *   with a capital or a digit: `Invoice Recalculate` names the flow `Invoice_Recalculate`, `Invoice Recalculate Copy`
 *   does not.
 *
 * Where one name stands inside a longer one of another component, as an object stands in the full name of its
 * field, only the longer counts. What comes out are components of the list, and nothing of the text itself.
 */
export function namedIn(text: unknown, components: readonly KeyedComponent[]): NamedComponent[] {
  const written = typeof text === 'string' ? text : '';
  const lower = lowered(written);
  const spans: { component: KeyedComponent; start: number; end: number; inWords: boolean }[] = [];
  for (const component of components) {
    const last = component.fullName.split(/[./]/).at(-1) ?? component.fullName;
    const plain = last.toLowerCase().replace(SUFFIX, '');
    const nameLike = NAME_LIKE.test(component.fullName);
    const candidates: { name: string; inWords: boolean; exact: boolean; unqualified: boolean; alone: boolean }[] = [
      { name: component.fullName, inWords: false, exact: !nameLike, unqualified: false, alone: !nameLike },
      ...(last !== component.fullName && NAME_LIKE.test(last)
        ? [{ name: last, inWords: false, exact: false, unqualified: true, alone: false }]
        : []),
      ...(plain.includes('_') && !plain.split('_').includes('')
        ? [{ name: plain.replace(/_/g, ' '), inWords: true, exact: false, unqualified: false, alone: true }]
        : []),
    ];
    for (const { name, inWords, exact, unqualified, alone } of candidates) {
      const within = exact ? written : lower;
      const sought = exact ? name : name.toLowerCase();
      if (sought === '') continue;
      for (let at = within.indexOf(sought); at !== -1; at = within.indexOf(sought, at + 1)) {
        const end = at + sought.length;
        const before = written.charAt(at - 1);
        if (NAME_CHARACTER.test(before) || NAME_CHARACTER.test(written.charAt(end))) continue;
        if (unqualified && (before === '.' || before === '/')) continue;
        if (alone && NEXT_WORD.test(written.slice(end, end + 2))) continue;
        spans.push({ component, start: at, end, inWords });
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
  const named = new Map<
    ComponentKey,
    { component: KeyedComponent; start: number; inWords: boolean; shared: boolean }
  >();
  for (const span of kept) {
    const shared = kept.some(
      (other) => other.component.key !== span.component.key && other.start === span.start && other.end === span.end,
    );
    const found = named.get(span.component.key);
    named.set(span.component.key, {
      component: span.component,
      start: Math.min(found?.start ?? span.start, span.start),
      inWords: (found?.inWords ?? true) && span.inWords,
      shared: (found?.shared ?? true) && shared,
    });
  }
  return [...named.values()]
    .sort((a, b) => a.start - b.start || (a.component.key < b.component.key ? -1 : 1))
    .map(({ component, inWords, shared }) => ({ component, inWords, shared }));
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

/**
 * How a validation compares with the key: `as` the key says; `unnamed` where Salesforce refuses what the key has a
 * component refuse, or what the commit takes away as well and the rules have refuse it (`alsoRefusing`), and its
 * problems name none of those components; `itself` where it refuses what an earlier run showed that it refuses whatever
 * refers to it, with the words of that run; `not-itself` where it takes such a change, or refuses it otherwise; `not` as
 * the key says.
 */
export type Agreement = 'as' | 'unnamed' | 'itself' | 'not-itself' | 'not';

/**
 * What is printed of one validation once Salesforce has answered, and how it compares with the key. Salesforce
 * answers as the key says where it takes a change that no component refuses in the key, and where it refuses one
 * that a component refuses, its problems name one of those, and none of the components that the key has only break
 * or be reached. A component that the commit takes away as well has no verdict, and is still in the org: where the
 * rules of the engine have it refuse the change, it counts as one that refuses it (decision record 0162). One of which
 * the key does not know what happens to it (`unknown`) refuses nothing in the key. A validation that fails with warnings
 * only, as for a component the org does not hold, is no refusal.
 *
 * Of what Salesforce refuses whatever refers to it (`REFUSED_BY_ITSELF`), the key says nothing: it answers as the
 * earlier run showed where its only problems are in the words of that run and name nothing that refers to the component.
 */
export function verdictLines(
  validation: Validation,
  outcome: { readonly succeeded: boolean; readonly state: string; readonly failures: readonly DeployMessage[] },
  named: readonly KeyedComponent[],
): { lines: string[]; agreement: Agreement } {
  const refused = validation.refusedBy.length;
  const passed = validation.passedBy.length;
  const unknown = validation.unknownBy.length;
  const keys = new Set(named.map((one) => one.key));
  const namedOf = (list: readonly KeyedComponent[]): KeyedComponent[] => list.filter((one) => keys.has(one.key));
  const namedRefusing = namedOf(validation.refusedBy);
  const namedPassing = namedOf(validation.passedBy);
  const namedUnknown = namedOf(validation.unknownBy);
  // What the commit takes away as well and the rules have refuse it, which the org holds while the validation is made.
  const alsoRefusing = validation.alsoRefusing.length;
  const namedAlso = namedOf(validation.alsoRefusing);
  const keyed =
    refused > 0
      ? `the key has ${count(refused, 'component that refuses', 'components that refuse')} it` +
        (passed > 0 ? `, and ${count(passed, 'that breaks or is', 'that break or are')} only reached` : '')
      : passed > 0
        ? `the key has ${count(passed, 'component that refers', 'components that refer')} to it, and ${passed === 1 ? 'it breaks or is' : 'they break or are'} only reached`
        : unknown > 0
          ? `the key has ${count(unknown, 'component that refers', 'components that refer')} to it, and does not know what happens to ${unknown === 1 ? 'it' : 'them'}`
          : validation.alsoBy.length > 0
            ? 'only what the commit takes away as well refers to it in the key'
            : 'nothing refers to it in the key';
  const warningsOnly =
    outcome.failures.length > 0 && outcome.failures.every((failure) => failure.problemType === 'Warning');

  const byItself = validation.refusedByItself;
  const referring = [validation.refusedBy, validation.passedBy, validation.unknownBy, validation.alsoBy].flat();
  let agreement: Agreement = byItself === null ? 'not' : 'not-itself';
  let answer: string;
  if (outcome.succeeded) {
    if (refused === 0 && alsoRefusing === 0 && byItself === null) agreement = 'as';
    answer = 'Salesforce would take it';
  } else if (outcome.state === 'Failed' && !warningsOnly) {
    if (byItself !== null) {
      const problems = outcome.failures.filter((failure) => failure.problemType !== 'Warning');
      const inItsWords =
        problems.length > 0 &&
        problems.every((one) => typeof one.problem === 'string' && byItself.words.test(one.problem));
      if (inItsWords && namedOf(referring).length === 0) agreement = 'itself';
    } else if (refused + alsoRefusing > 0 && namedPassing.length === 0)
      agreement = namedRefusing.length + namedAlso.length > 0 ? 'as' : 'unnamed';
    answer = 'Salesforce would refuse it';
  } else if (outcome.state === 'Failed') {
    answer = 'Salesforce answered with warnings only, as it does for a component the org does not hold';
  } else {
    answer = 'Salesforce neither took nor refused it';
  }
  const opening = {
    as: 'As the key says',
    unnamed: 'In part as the key says',
    itself: 'As an earlier run showed',
    'not-itself': 'Not as an earlier run showed',
    not: 'Not as the key says',
  }[agreement];
  const whatever = agreement === 'itself' && byItself !== null ? ` whatever refers to it: ${byItself.why}` : '';
  const lines = [`${opening}: ${answer}${whatever}, and ${keyed}.`];
  if (validation.alsoBy.length > 0) {
    lines.push(
      `The commit also takes away ${count(validation.alsoBy.length, 'component that refers', 'components that refer')} to it, which the org still holds and which ${validation.alsoBy.length === 1 ? 'has' : 'have'} no verdict: ${listed(validation.alsoBy.map(said))}.` +
        (alsoRefusing > 0
          ? ` By the rules of the engine, ${listed(validation.alsoRefusing.map(said))} ${alsoRefusing === 1 ? 'refuses' : 'refuse'} it.`
          : ''),
    );
  }
  if (outcome.succeeded) return { lines, agreement };

  const notKnown = `${String(namedUnknown.length)} of the ${String(unknown)} of which it does not know what happens to ${unknown === 1 ? 'it' : 'them'}${namedUnknown.length > 0 ? `: ${listed(namedUnknown.map(said))}` : ''}`;
  const passing = `${String(namedPassing.length)} of the ${String(passed)} that break or are only reached${namedPassing.length > 0 ? `: ${listed(namedPassing.map(said))}` : ''}`;
  const byRules =
    alsoRefusing > 0
      ? `${String(namedAlso.length)} of the ${String(alsoRefusing)} that the rules have refuse it${namedAlso.length > 0 ? `: ${listed(namedAlso.map(said))}` : ''}`
      : null;
  const parts = [
    ...(refused > 0 ? [`${String(namedRefusing.length)} of the ${String(refused)} that refuse it in the key`] : []),
    ...(passed > 0 ? [passing] : []),
    ...(unknown > 0 ? [notKnown] : []),
    ...(byRules === null ? [] : [byRules]),
  ];
  if (parts.length > 0) lines.push(`The problems name ${parts.join(', and ')}.`);
  const keyedAs = new Set(referring.map((one) => one.key));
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
  return { lines, agreement };
}

/** The lines that say how the validations made so far compare with the key. */
function summaryLines(agreements: readonly Agreement[], total: number, startedMs: number): string[] {
  const numbers = (wanted: Agreement): string[] =>
    agreements.flatMap((agreement, index) => (agreement === wanted ? [String(index + 1)] : []));
  const unnamed = numbers('unnamed');
  const itself = numbers('itself');
  const astray = numbers('not');
  const notItself = numbers('not-itself');
  const lines = [
    `Validations as the key says: ${String(numbers('as').length)} of ${String(total)}, in ${String(Math.round((Date.now() - startedMs) / 60_000))} minutes.`,
  ];
  if (unnamed.length > 0) {
    lines.push(
      `In part as the key says: ${listed(unnamed)}. Salesforce would refuse ${unnamed.length === 1 ? 'it' : 'them'} as the key says, and the problems name none of the components that refuse ${unnamed.length === 1 ? 'it' : 'them'} in the key or by the rules.`,
    );
  }
  if (itself.length > 0) {
    lines.push(
      `As an earlier run showed: ${listed(itself)}. Salesforce would refuse ${itself.length === 1 ? 'it' : 'them'} whatever refers to ${itself.length === 1 ? 'it' : 'them'}, which the key does not say.`,
    );
  }
  if (astray.length > 0) {
    lines.push(
      `::warning::${count(astray.length, 'validation', 'validations')} did not end as the key says: ${listed(astray)}. The note of the run is to say why, and the key or the rules take what Salesforce says where it is right (decision records 0107 and 0162).`,
    );
  }
  if (notItself.length > 0) {
    lines.push(
      `::warning::${count(notItself.length, 'validation', 'validations')} did not end as an earlier run showed: ${listed(notItself)}. Salesforce refused ${notItself.length === 1 ? 'it' : 'them'} then whatever refers to ${notItself.length === 1 ? 'it' : 'them'} (REFUSED_BY_ITSELF of validate-changes.ts). The note of the run is to say why, and that list takes what Salesforce says.`,
    );
  }
  if (astray.length + notItself.length + unnamed.length === 0 && agreements.length === total) {
    lines.push(`Every ${itself.length > 0 ? 'other ' : ''}validation ended as the key says.`);
  }
  return lines;
}

/**
 * Validates the changes of the history one after the other, and says how each compares with the key. Stops at the
 * first validation that could not be made, and before the next one once `budgetMs` has passed.
 */
export async function validateChanges(
  log: PublicLog,
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    pollMs?: number;
    deployMs?: number;
    budgetMs?: number;
  } = {},
): Promise<void> {
  const env = loginEnvironment(log, options.env);
  if (env === undefined) return;

  // Everything that is sent is worked out before the login, so that a history that does not fit fails first.
  const validations = historyValidations();
  const typeOf = await manifestTypes();
  const zips = await validationZips(validations, typeOf);
  const components: KeyedComponent[] = loadAnswerKey().components.map(({ key, type, fullName }) => ({
    key,
    type,
    fullName,
  }));
  // Salesforce names a folder by the type of what it holds, as a manifest does: `EmailTemplate Billing`.
  const byName = new Map<string, KeyedComponent>();
  for (const one of components) {
    byName.set(`${one.type}:${one.fullName}`, one);
    if (typeOf(one.type) !== one.type) byName.set(`${typeOf(one.type)}:${one.fullName}`, one);
  }
  const fixture = new Set(byName.keys());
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
  const budget = options.budgetMs ?? BUDGET_MS;
  const agreements: Agreement[] = [];
  for (const [index, validation] of validations.entries()) {
    const sent = zips[index];
    if (sent === undefined) break;
    if (Date.now() - started > budget) {
      for (const line of summaryLines(agreements, validations.length, started)) log.say(line);
      log.fail([
        `The time of the step ran out: ${String(index)} of ${String(validations.length)} validations were made, and no further one was sent.`,
      ]);
      return;
    }
    const known: Known = { fixture, entries: sent.entries, words, counted: '' };
    log.say(`Validation ${String(index + 1)} of ${String(validations.length)}, of the commit ${validation.commit}.`);
    const outcome = await deploy(log, metadata, sent.zip, validationTitle(validation), known, {
      ...(options.pollMs === undefined ? {} : { pollMs: options.pollMs }),
      deployMs: options.deployMs ?? VALIDATION_MS,
      checkOnly: true,
    });
    // Not started, not ended, or not only checked: `deploy` said so, and nothing more is sent.
    if (outcome === undefined) return;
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
      const notes = (one: NamedComponent): string =>
        [one.inWords ? 'in words' : '', one.shared ? 'a name of more than one' : '']
          .filter((note) => note !== '')
          .join(', ');
      return inProblem.length === 0
        ? ['   It names no component of the fixture project.']
        : [
            `   It names: ${inProblem.map((one) => `${said(one.component)}${notes(one) === '' ? '' : ` (${notes(one)})`}`).join(', ')}.`,
          ];
    };
    for (const line of [...outcome.lines, ...failureLinesOf(log, outcome.failures, known, more)]) log.say(line);
    const judged = verdictLines(validation, outcome, named);
    for (const line of judged.lines) log.say(line);
    agreements.push(judged.agreement);
  }
  for (const line of summaryLines(agreements, validations.length, started)) log.say(line);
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
