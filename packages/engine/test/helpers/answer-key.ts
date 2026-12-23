/**
 * Reads the answer key of the fixture project (`fixtures/expected/answer-key.v5.yaml`).
 *
 * The older versions are kept. Version 0 (`answer-key.v0.yaml`) is the key the Apex trial of Phase 0 was scored
 * with, version 1 the key Phase 1 was scored with, version 2 the key of Phase 2, version 3 the key of Phase 3 and
 * version 4 the key of Phase 4. They can still be read here, and `fixture-key.test.ts` holds that every entry of an
 * older version is in version 5 as it is there.
 *
 * The key is written by hand, so it is read strictly: an unknown field, a wrong value or a place that the text of the
 * project does not contain is a problem, and all problems are reported together. A place is written as a line and a
 * word, and the column is worked out here, so that nobody counts columns by hand.
 *
 * The format and the rules of what is keyed are described in `fixtures/README.md`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { shippedStandardModel } from '../../src/api/standard-model.ts';
import { buildKey, parseKey, type ComponentKey } from '../../src/core/keys.ts';
import { isConfidenceTier, type ConfidenceTier } from '../../src/core/references.ts';

const here = dirname(fileURLToPath(import.meta.url));

/** The folder `fixtures` of the repository. */
export const FIXTURES_DIR = join(here, '../../../../fixtures');

/** The versions of the key that exist. The newest one describes the whole project. */
export type KeyVersion = 0 | 1 | 2 | 3 | 4 | 5;
const keyFile = (version: KeyVersion): string => join(FIXTURES_DIR, `expected/answer-key.v${String(version)}.yaml`);

/**
 * The kinds of reference the key uses. Versions 0 to 2 key a call only where a flow starts another flow or an Apex
 * class. Version 3 keys calls between Apex methods, interfaces and uses of a type as well, and version 4 what a
 * profile, a permission set and a muting permission set grant.
 */
const KEY_KINDS = [
  'reads',
  'writes',
  'references',
  'extends',
  'implements',
  'uses-type',
  'triggers-on',
  'calls',
  'grants',
] as const;
type KeyKind = (typeof KEY_KINDS)[number];

/** How the source names the target. */
const KEY_VIAS = [
  'formula',
  'filter',
  'summary',
  'lookup',
  'display-field',
  'controlling-field',
  'value-set',
  'object',
  'record',
  'sort',
  'output',
  'assignment',
  'path',
  'merge-field',
  'time',
  'action',
  'template',
  'listed-field',
  'value',
  'record-of',
  'join',
  'field',
  'soql',
  'sosl',
  'dml',
  'token',
  'text',
  'declaration',
  // Version 3.
  'call',
  'new',
  'type',
  'credential',
  'import',
  'tag',
  'attribute',
  'parameter',
  // Version 4: an element of a profile or of a permission set that gives access, and a permission set of a group.
  'permission',
  'group',
  // Version 5: what an application assigns in an override of an action, and a tab it shows.
  'action-override',
  'tab',
  // Version 5: what a page layout shows besides fields: the lookup field that makes a related list, the lookup field
  // whose record the mini view shows, and a page in a section.
  'related-list',
  'related-record',
  'layout-item',
  // Version 5: the layout a profile assigns to the records of an object or of a record type.
  'layout',
] as const;
type KeyVia = (typeof KEY_VIAS)[number];

/**
 * What a DML statement does to an object, `publish` for `EventBus.publish` of a platform event, and what a record
 * element of a flow does: `lookup`, `create`.
 */
const DML_OPS = ['insert', 'update', 'upsert', 'delete', 'undelete', 'merge', 'publish', 'lookup', 'create'] as const;
type DmlOp = (typeof DML_OPS)[number];

/**
 * What a grant gives (version 4). Of an object its actions, of a field read and edit, of a tab, an application and a
 * record type how it is shown. A grant of a class, a page, a custom permission, a flow or a custom metadata type gives
 * the one access there is, and has no list.
 */
const ACCESS = [
  'create',
  'read',
  'edit',
  'delete',
  'view-all',
  'modify-all',
  'view-all-fields',
  'visible',
  'available',
  'default',
  'default-on',
  'default-off',
] as const;
type KeyAccess = (typeof ACCESS)[number];

/** How a query or a DML statement runs (decision record 0108), and by what. */
const RUNS = ['user', 'checked', 'system'] as const;
const HOWS = [
  'user-mode',
  'access-level',
  'security-enforced',
  'strip-inaccessible',
  'as-user',
  'check',
  'system-mode',
] as const;
/** The keywords of sharing an Apex class can declare, and `none` for a class that declares none. */
const SHARINGS = ['with', 'without', 'inherited', 'none'] as const;
/**
 * What Salesforce does with a component that refers to what a change deletes or changes the type of (record 0107):
 * it does not save the change, the component fails when it runs, or it does not break. `unknown` (version 5) where
 * neither a run nor a document that was found says it.
 */
const VERDICTS = ['refused', 'breaks', 'unknown', 'reached'] as const;

/** A place in a file of the project: the word, and where it starts. Lines and columns start at 1. */
interface KeyPlace {
  /** Path inside the project, with forward slashes. */
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly match: string;
}

interface KeyComponent {
  readonly key: ComponentKey;
  readonly type: string;
  readonly fullName: string;
}

export interface KeyReference extends KeyPlace {
  /** File, line, column, kind and target. No two references share it. */
  readonly id: string;
  readonly from: ComponentKey;
  readonly to: ComponentKey;
  readonly kind: KeyKind;
  readonly tier: ConfidenceTier;
  readonly via: KeyVia;
  readonly op: DmlOp | undefined;
  /** The roadmap phase whose analyser must find the reference: that of its file, or a later one the entry names. */
  readonly phase: number;
  /** A stretch reference counts neither against recall when it is missed nor against precision when it is found. */
  readonly stretch: boolean;
  readonly note: string | undefined;
  /** What a grant gives, in the order of `ACCESS`. Empty for any other kind, and for a grant with one access. */
  readonly access: readonly KeyAccess[];
  /** Whether the grant is one that a muting permission set takes away. */
  readonly muted: boolean;
}

interface KeyNegative extends KeyPlace {
  /** No reference to this target may be reported on the line. */
  readonly not: ComponentKey;
  /**
   * The last roadmap phase the negative holds for: its place is a reference that no analyser up to that phase reads,
   * and a later version of the key may key it as one. `undefined` for a negative that holds in every phase.
   */
  readonly until: number | undefined;
  readonly why: string;
}

interface KeyUnknown extends KeyPlace {
  readonly from: ComponentKey;
  readonly why: string;
}

/** The keyword of sharing a class declares (version 4), at the name of the class where it is declared. */
interface KeySharing extends KeyPlace {
  readonly class: ComponentKey;
  readonly sharing: (typeof SHARINGS)[number];
}

/**
 * How a query or a DML statement runs (version 4), at the place of the reference to its object. `mark` is the place
 * of what makes it run so, or of what could be taken for that.
 */
interface KeyMode extends KeyPlace {
  readonly from: ComponentKey;
  readonly runs: (typeof RUNS)[number];
  readonly how: (typeof HOWS)[number] | undefined;
  readonly mark: KeyPlace;
  readonly why: string | undefined;
}

/** A component that a commit of the history changes (version 4). */
interface KeyChanged {
  readonly component: ComponentKey;
  /** The members of a class or a trigger and the elements of a flow whose own text changes, or that come or go. */
  readonly parts: readonly ComponentKey[];
  /** The parts the commit takes away (version 5). */
  readonly removed: readonly ComponentKey[];
  /** The data types of a field whose type the commit changes. */
  readonly type: { readonly from: string; readonly to: string } | undefined;
  readonly what: string;
}

/**
 * What Salesforce does with a component that refers to what a commit deletes, changes the type of (version 4) or takes
 * away from a component it changes (version 5).
 */
interface KeyVerdict {
  readonly of: ComponentKey;
  readonly from: ComponentKey;
  readonly verdict: (typeof VERDICTS)[number];
  /**
   * The verdict of the change asked about alone, without the second commit, where it differs from `verdict` (version
   * 5). Only a part that a changed component loses has one.
   */
  readonly alone: (typeof VERDICTS)[number] | undefined;
  readonly why: string;
}

/** What a commit of the history of the project changes (version 4), by the key of each component. */
interface KeyChange {
  readonly commit: string;
  readonly added: readonly ComponentKey[];
  readonly removed: readonly ComponentKey[];
  readonly changed: readonly KeyChanged[];
  /** Components whose files the commit touches without changing what they mean. */
  readonly same: readonly { readonly component: ComponentKey; readonly what: string }[];
  readonly verdicts: readonly KeyVerdict[];
}

interface AnswerKey {
  readonly version: number;
  /** The folder of the project inside `fixtures`. */
  readonly project: string;
  readonly components: readonly KeyComponent[];
  readonly standard: readonly ComponentKey[];
  readonly unreferenced: readonly ComponentKey[];
  readonly references: readonly KeyReference[];
  readonly negatives: readonly KeyNegative[];
  readonly unknowns: readonly KeyUnknown[];
  /** Empty before version 4. */
  readonly sharing: readonly KeySharing[];
  /** Empty before version 4. */
  readonly modes: readonly KeyMode[];
  /** Empty before version 4. */
  readonly changes: readonly KeyChange[];
}

type Dict = Readonly<Record<string, unknown>>;

const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value);
const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (values as readonly string[]).includes(value);

const WORD = /[A-Za-z0-9_]/;

/** The column of the nth whole word `match` in a line, or `undefined`. A word is not part of a longer name. */
export function columnOf(line: string, match: string, nth: number): number | undefined {
  let seen = 0;
  for (let at = line.indexOf(match); at !== -1; at = line.indexOf(match, at + 1)) {
    const before = at === 0 ? '' : line.charAt(at - 1);
    const after = line.charAt(at + match.length);
    if (WORD.test(before) || WORD.test(after)) continue;
    seen += 1;
    if (seen === nth) return at + 1;
  }
  return undefined;
}

/**
 * Reads and checks the answer key. Throws one error that lists every problem.
 *
 * Without a version it reads the newest key. An older version lists only the components the project had in its
 * phase.
 */
export function loadAnswerKey(wanted: KeyVersion = 5): AnswerKey {
  const problems: string[] = [];
  const root: unknown = parse(readFileSync(keyFile(wanted), 'utf8'));
  if (!isDict(root)) throw new Error('The answer key is not a mapping.');

  /** Reports the fields of a mapping that are not allowed. */
  const onlyFields = (where: string, value: Dict, allowed: readonly string[]): void => {
    for (const field of Object.keys(value)) {
      if (!allowed.includes(field)) problems.push(`${where}: unknown field "${field}".`);
    }
  };
  const text = (where: string, value: unknown): string => {
    if (typeof value === 'string' && value !== '') return value;
    problems.push(`${where}: a text is expected.`);
    return '';
  };
  const count = (where: string, value: unknown): number => {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
    problems.push(`${where}: a whole number is expected.`);
    return 0;
  };
  const list = (where: string, value: unknown): readonly unknown[] => {
    if (Array.isArray(value)) return value as readonly unknown[];
    problems.push(`${where}: a list is expected.`);
    return [];
  };
  const dict = (where: string, value: unknown): Dict => {
    if (isDict(value)) return value;
    problems.push(`${where}: a mapping is expected.`);
    return {};
  };
  /** A component key in exactly the spelling `buildKey` gives it. */
  const key = (where: string, value: unknown): ComponentKey => {
    const written = text(where, value);
    try {
      const parsed = parseKey(written);
      const canonical = buildKey({ type: parsed.type, fullName: parsed.name, subs: parsed.subs });
      if (canonical !== written) problems.push(`${where}: "${written}" must be written as "${canonical}".`);
      return canonical;
    } catch (error) {
      problems.push(`${where}: "${written}" is not a component key (${(error as Error).message}).`);
      return written as ComponentKey;
    }
  };

  onlyFields('key', root, [
    'version',
    'project',
    'components',
    'standard',
    'unreferenced',
    'references',
    'negatives',
    'unknowns',
    'sharing',
    'modes',
    'changes',
  ]);
  const version = count('version', root['version']);
  if (version !== wanted) problems.push(`version: the file of version ${String(wanted)} says ${String(version)}.`);
  const project = text('project', root['project']);
  const projectDir = join(FIXTURES_DIR, project);

  const components: KeyComponent[] = [];
  for (const [type, names] of Object.entries(dict('components', root['components']))) {
    for (const name of list(`components.${type}`, names)) {
      const fullName = text(`components.${type}`, name);
      try {
        components.push({ key: buildKey({ type, fullName }), type, fullName });
      } catch (error) {
        problems.push(`components.${type}: "${fullName}" gives no key (${(error as Error).message}).`);
      }
    }
  }
  const standard = list('standard', root['standard']).map((value, index) => key(`standard[${String(index)}]`, value));
  const unreferenced = list('unreferenced', root['unreferenced']).map((value, index) =>
    key(`unreferenced[${String(index)}]`, value),
  );

  const linesOf = new Map<string, readonly string[] | undefined>();
  /** Works out the column of a place, and reports a place the file does not contain. */
  const place = (where: string, file: string, entry: Dict): KeyPlace => {
    const line = count(`${where}.line`, entry['line']);
    const match = text(`${where}.match`, entry['match']);
    const nth = entry['nth'] === undefined ? 1 : count(`${where}.nth`, entry['nth']);
    if (!linesOf.has(file)) {
      let lines: readonly string[] | undefined;
      try {
        lines = readFileSync(join(projectDir, file), 'utf8').split('\n');
      } catch {
        problems.push(`${where}: the file ${file} cannot be read.`);
      }
      linesOf.set(file, lines);
    }
    const lines = linesOf.get(file);
    let column = 0;
    if (lines !== undefined && match !== '') {
      const found = columnOf(lines[line - 1] ?? '', match, nth);
      if (found === undefined) {
        problems.push(`${where}: line ${String(line)} of ${file} has no ${String(nth)}. word "${match}".`);
      } else {
        column = found;
      }
    }
    return { file, line, column, match };
  };
  const filePath = (where: string, value: unknown): string => {
    const file = text(where, value);
    if (file.includes('\\') || file.startsWith('/') || file.split('/').includes('..')) {
      problems.push(`${where}: "${file}" must be a path inside the project, with forward slashes.`);
    }
    return file;
  };

  const references: KeyReference[] = [];
  const ids = new Set<string>();
  list('references', root['references']).forEach((value, groupIndex) => {
    const group = dict(`references[${String(groupIndex)}]`, value);
    const file = filePath(`references[${String(groupIndex)}].file`, group['file']);
    onlyFields(`references(${file})`, group, ['file', 'phase', 'members']);
    const phase = count(`references(${file}).phase`, group['phase']);
    for (const memberValue of list(`references(${file}).members`, group['members'])) {
      const member = dict(`references(${file}).members`, memberValue);
      onlyFields(`references(${file}).members`, member, ['from', 'refs']);
      const from = key(`references(${file}).from`, member['from']);
      list(`references(${file}) ${from}`, member['refs']).forEach((refValue, refIndex) => {
        const where = `${file} ${from} [${String(refIndex)}]`;
        const entry = dict(where, refValue);
        onlyFields(where, entry, [
          'line',
          'match',
          'nth',
          'kind',
          'to',
          'via',
          'tier',
          'op',
          'stretch',
          'phase',
          'note',
          'access',
          'muted',
        ]);
        const at = place(where, file, entry);
        const to = key(`${where}.to`, entry['to']);
        const kind = isOneOf(KEY_KINDS, entry['kind']) ? entry['kind'] : undefined;
        if (kind === undefined) problems.push(`${where}: kind must be one of ${KEY_KINDS.join(', ')}.`);
        const via = isOneOf(KEY_VIAS, entry['via']) ? entry['via'] : undefined;
        if (via === undefined) problems.push(`${where}: via must be one of ${KEY_VIAS.join(', ')}.`);
        const tier = entry['tier'] === undefined ? 'confirmed' : entry['tier'];
        if (!isConfidenceTier(tier)) problems.push(`${where}: ${JSON.stringify(tier)} is not a confidence tier.`);
        const op = entry['op'];
        if (op !== undefined && !isOneOf(DML_OPS, op))
          problems.push(`${where}: ${JSON.stringify(op)} is not an operation.`);
        const stretch = entry['stretch'] ?? false;
        if (typeof stretch !== 'boolean') problems.push(`${where}: stretch must be true or false.`);
        const note = entry['note'] === undefined ? undefined : text(`${where}.note`, entry['note']);
        // An entry can belong to a later phase than its file, as the method an Apex action of a flow calls.
        const ownPhase = entry['phase'] === undefined ? phase : count(`${where}.phase`, entry['phase']);
        if (ownPhase < phase) problems.push(`${where}: an entry cannot belong to an earlier phase than its file.`);
        // The list of what a grant gives is written in the order of ACCESS, and only on a grant.
        const access = entry['access'] === undefined ? [] : list(`${where}.access`, entry['access']);
        const known = access.filter((one): one is KeyAccess => isOneOf(ACCESS, one));
        if (known.length !== access.length) problems.push(`${where}: access must be some of ${ACCESS.join(', ')}.`);
        const ordered = [...known].sort((a, b) => ACCESS.indexOf(a) - ACCESS.indexOf(b));
        if (known.join() !== ordered.join() || new Set(known).size !== known.length) {
          problems.push(`${where}: access must be written once each, in the order ${ACCESS.join(', ')}.`);
        }
        const muted = entry['muted'] ?? false;
        if (typeof muted !== 'boolean') problems.push(`${where}: muted must be true or false.`);
        if (kind !== 'grants' && (access.length > 0 || muted === true)) {
          problems.push(`${where}: only a grant has access or is muted.`);
        }
        if (kind === undefined || via === undefined || !isConfidenceTier(tier) || typeof stretch !== 'boolean') return;
        const id = `${file}:${String(at.line)}:${String(at.column)}:${kind}:${to}`;
        if (ids.has(id)) problems.push(`${where}: the reference ${id} stands in the key twice.`);
        ids.add(id);
        references.push({
          ...at,
          id,
          from,
          to,
          kind,
          tier,
          via,
          op: isOneOf(DML_OPS, op) ? op : undefined,
          phase: ownPhase,
          stretch,
          note,
          access: known,
          muted: muted === true,
        });
      });
    }
  });

  const negatives = list('negatives', root['negatives']).map((value, index): KeyNegative => {
    const where = `negatives[${String(index)}]`;
    const entry = dict(where, value);
    onlyFields(where, entry, ['file', 'line', 'match', 'nth', 'not', 'until', 'why']);
    const file = filePath(`${where}.file`, entry['file']);
    return {
      ...place(where, file, entry),
      not: key(`${where}.not`, entry['not']),
      until: entry['until'] === undefined ? undefined : count(`${where}.until`, entry['until']),
      why: text(`${where}.why`, entry['why']),
    };
  });

  const unknowns = list('unknowns', root['unknowns']).map((value, index): KeyUnknown => {
    const where = `unknowns[${String(index)}]`;
    const entry = dict(where, value);
    onlyFields(where, entry, ['file', 'line', 'match', 'nth', 'from', 'why']);
    const file = filePath(`${where}.file`, entry['file']);
    return {
      ...place(where, file, entry),
      from: key(`${where}.from`, entry['from']),
      why: text(`${where}.why`, entry['why']),
    };
  });

  const sharing = list('sharing', root['sharing'] ?? []).map((value, index): KeySharing => {
    const where = `sharing[${String(index)}]`;
    const entry = dict(where, value);
    onlyFields(where, entry, ['file', 'line', 'match', 'nth', 'class', 'sharing']);
    const file = filePath(`${where}.file`, entry['file']);
    const keyword = entry['sharing'];
    if (!isOneOf(SHARINGS, keyword)) problems.push(`${where}: sharing must be one of ${SHARINGS.join(', ')}.`);
    return {
      ...place(where, file, entry),
      class: key(`${where}.class`, entry['class']),
      sharing: isOneOf(SHARINGS, keyword) ? keyword : 'none',
    };
  });
  // A class has one keyword, and a statement one way to run: a second entry for either would hide the first.
  sharing.forEach((entry, index) => {
    if (sharing.findIndex((other) => other.class === entry.class) !== index)
      problems.push(`sharing[${String(index)}]: the class ${entry.class} stands in the key twice.`);
  });

  const modes = list('modes', root['modes'] ?? []).map((value, index): KeyMode => {
    const where = `modes[${String(index)}]`;
    const entry = dict(where, value);
    onlyFields(where, entry, ['file', 'line', 'match', 'nth', 'from', 'runs', 'how', 'mark', 'why']);
    const file = filePath(`${where}.file`, entry['file']);
    const runs = entry['runs'];
    if (!isOneOf(RUNS, runs)) problems.push(`${where}: runs must be one of ${RUNS.join(', ')}.`);
    const how = entry['how'];
    if (how !== undefined && !isOneOf(HOWS, how)) problems.push(`${where}: how must be one of ${HOWS.join(', ')}.`);
    const mark = dict(`${where}.mark`, entry['mark']);
    onlyFields(`${where}.mark`, mark, ['line', 'match', 'nth']);
    const why = entry['why'] === undefined ? undefined : text(`${where}.why`, entry['why']);
    // A statement that runs as the user or after a check says by what. One that runs in system mode says why the
    // word at its mark makes it none of the two.
    if ((runs === 'system') !== (why !== undefined && (how === undefined || how === 'system-mode'))) {
      problems.push(`${where}: a statement in system mode has a reason and no other how, any other has a how.`);
    }
    if (runs !== 'system' && (how === undefined || how === 'system-mode')) {
      problems.push(`${where}: a statement that runs as the user or after a check says how.`);
    }
    return {
      ...place(where, file, entry),
      from: key(`${where}.from`, entry['from']),
      runs: isOneOf(RUNS, runs) ? runs : 'system',
      how: isOneOf(HOWS, how) ? how : undefined,
      mark: place(`${where}.mark`, file, mark),
      why,
    };
  });
  const statementOf = (one: KeyMode): string => `${one.file}:${String(one.line)}:${String(one.column)}`;
  modes.forEach((entry, index) => {
    if (modes.findIndex((other) => statementOf(other) === statementOf(entry)) !== index)
      problems.push(`modes[${String(index)}]: the statement ${statementOf(entry)} stands in the key twice.`);
  });

  const changes = list('changes', root['changes'] ?? []).map((value, index): KeyChange => {
    const where = `changes[${String(index)}]`;
    const entry = dict(where, value);
    onlyFields(where, entry, ['commit', 'added', 'removed', 'changed', 'same', 'verdicts']);
    const keys = (field: string): ComponentKey[] =>
      list(`${where}.${field}`, entry[field] ?? []).map((one, at) => key(`${where}.${field}[${String(at)}]`, one));
    const changed = list(`${where}.changed`, entry['changed'] ?? []).map((one, at): KeyChanged => {
      const place = `${where}.changed[${String(at)}]`;
      const fields = dict(place, one);
      onlyFields(place, fields, ['component', 'parts', 'removed', 'type', 'what']);
      const component = key(`${place}.component`, fields['component']);
      const parts = list(`${place}.parts`, fields['parts'] ?? []).map((part, nth) =>
        key(`${place}.parts[${String(nth)}]`, part),
      );
      for (const part of parts) {
        const { type, name, subs } = parseKey(part);
        if (subs.length === 0 || buildKey({ type, fullName: name }) !== component)
          problems.push(`${place}: ${part} is no member or element of ${component}.`);
      }
      const removed = list(`${place}.removed`, fields['removed'] ?? []).map((part, nth) =>
        key(`${place}.removed[${String(nth)}]`, part),
      );
      for (const part of removed)
        if (!parts.includes(part)) problems.push(`${place}: the removed ${part} is not one of its parts.`);
      let type: KeyChanged['type'];
      if (fields['type'] !== undefined) {
        const types = dict(`${place}.type`, fields['type']);
        onlyFields(`${place}.type`, types, ['from', 'to']);
        type = { from: text(`${place}.type.from`, types['from']), to: text(`${place}.type.to`, types['to']) };
        if (parseKey(component).type !== 'CustomField') problems.push(`${place}: only a field has a type.`);
      }
      return { component, parts, removed, type, what: text(`${place}.what`, fields['what']) };
    });
    const same = list(`${where}.same`, entry['same'] ?? []).map((one, at) => {
      const place = `${where}.same[${String(at)}]`;
      const fields = dict(place, one);
      onlyFields(place, fields, ['component', 'what']);
      return { component: key(`${place}.component`, fields['component']), what: text(`${place}.what`, fields['what']) };
    });
    const added = keys('added');
    const removed = keys('removed');
    const verdicts = list(`${where}.verdicts`, entry['verdicts'] ?? []).map((one, at): KeyVerdict => {
      const place = `${where}.verdicts[${String(at)}]`;
      const fields = dict(place, one);
      onlyFields(place, fields, ['of', 'from', 'verdict', 'alone', 'why']);
      const verdict = fields['verdict'];
      if (!isOneOf(VERDICTS, verdict)) problems.push(`${place}: verdict must be one of ${VERDICTS.join(', ')}.`);
      const alone = fields['alone'];
      if (alone !== undefined && !isOneOf(VERDICTS, alone))
        problems.push(`${place}: alone must be one of ${VERDICTS.join(', ')}.`);
      if (alone !== undefined && alone === verdict) problems.push(`${place}: alone is the verdict itself.`);
      return {
        of: key(`${place}.of`, fields['of']),
        from: key(`${place}.from`, fields['from']),
        verdict: isOneOf(VERDICTS, verdict) ? verdict : 'reached',
        alone: isOneOf(VERDICTS, alone) ? alone : undefined,
        why: text(`${place}.why`, fields['why']),
      };
    });
    // A component is added, removed, changed or the same once in a commit, and a verdict is of what the commit
    // removes, changes the type of or takes away from a component it changes, once for each component that refers to
    // it. Only a verdict of a part the commit takes away reads the second commit, and has a verdict alone.
    const listed = [...added, ...removed, ...changed.map((one) => one.component), ...same.map((one) => one.component)];
    for (const [at, component] of listed.entries())
      if (listed.indexOf(component) !== at) problems.push(`${where}: ${component} stands in the commit twice.`);
    const parts = new Set(changed.flatMap((one) => one.removed));
    const judged = new Set([
      ...removed,
      ...parts,
      ...changed.filter((one) => one.type !== undefined).map((one) => one.component),
    ]);
    for (const [at, { of, from, alone }] of verdicts.entries()) {
      if (!judged.has(of))
        problems.push(`${where}.verdicts[${String(at)}]: the commit neither removes ${of} nor changes its type.`);
      if (alone !== undefined && !parts.has(of))
        problems.push(`${where}.verdicts[${String(at)}]: ${of} is no part the commit takes away, so it has no alone.`);
      if (verdicts.findIndex((other) => other.of === of && other.from === from) !== at)
        problems.push(`${where}.verdicts[${String(at)}]: the verdict of ${from} on ${of} stands in the key twice.`);
    }
    return { commit: text(`${where}.commit`, entry['commit']), added, removed, changed, same, verdicts };
  });
  changes.forEach((change, index) => {
    if (changes.findIndex((other) => other.commit === change.commit) !== index)
      problems.push(`changes[${String(index)}]: the commit ${change.commit} stands in the key twice.`);
  });

  if (problems.length > 0) {
    throw new Error(`The answer key has ${String(problems.length)} problem(s):\n${problems.join('\n')}`);
  }
  return {
    version,
    project,
    components,
    standard,
    unreferenced,
    references,
    negatives,
    unknowns,
    sharing,
    modes,
    changes,
  };
}

/**
 * The tier an analysis of a repository gives a reference of the key (decision record 0087). The key keeps the tier
 * of the syntax. In the code of Apex, a field of Salesforce that no file of the project defines is checked in a
 * repository only by the model of the standard objects that the engine ships (decision record 0187): a field the model
 * holds, such as `Name` of the account, keeps its tier, and any other, such as `Name` of the invoice, which is of a custom
 * object, is `probable` there. A formula is checked by Salesforce when it is saved, and keeps its tier.
 */
export function tierInRepository(
  answers: AnswerKey,
): (reference: Pick<KeyReference, 'file' | 'to' | 'tier'>) => ConfidenceTier {
  const standard = new Set<string>(answers.standard);
  const ofModel = new Set(
    shippedStandardModel().objects.flatMap((object) =>
      object.fields.map((field) => buildKey({ type: 'CustomField', fullName: `${object.name}.${field.name}` })),
    ),
  );
  // Only `confirmed` is lowered: a reference at `possible` stays there.
  return (reference) =>
    reference.tier === 'confirmed' &&
    /\.(?:cls|trigger)$/.test(reference.file) &&
    reference.to.startsWith('CustomField:') &&
    standard.has(reference.to) &&
    !ofModel.has(reference.to)
      ? 'probable'
      : reference.tier;
}

/**
 * Whether a reference of the key is a name that a record of custom metadata or a field set holds, which the code of
 * Apex reads by the name of the record or of the field set (step 2 of decision record 0012, read as decision record
 * 0092 says).
 */
export const ofMetadata = (reference: Pick<KeyReference, 'file' | 'via' | 'match'>): boolean =>
  /\.(?:cls|trigger)$/.test(reference.file) &&
  reference.via === 'text' &&
  ['Invoice_Late_Fee', 'Field_Name__c', 'From_Object__c', 'Invoice_Summary'].includes(reference.match);
