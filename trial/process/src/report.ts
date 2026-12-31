/**
 * The process report (`process-report/0-trial`): its types, and the reader that checks one. Both finders write it, and
 * the scorer reads nothing else of a run. The section "The process report" of docs/plans/process-trial.md has the
 * format. What is added to it here may be left out, such as `labels`, `coverage` and `links`: the README lists each part
 * and says why.
 */
import { foldName } from '../../../packages/engine/src/core/keys.ts';
import { CONFIDENCE_TIERS, type ConfidenceTier } from '../../../packages/engine/src/core/references.ts';
import { checkedJson, type Checked } from './checked.ts';

const REPORT_SCHEMA = 'process-report/0-trial';

/** `model` is a language model whose draft was checked (`model/claims.ts`). */
const FINDERS = ['flows', 'lifecycles', 'model'] as const;
type Finder = (typeof FINDERS)[number];

export const START_KINDS = ['screen-flow', 'component', 'page', 'api', 'record-change', 'button', 'schedule'] as const;
export type StartKind = (typeof START_KINDS)[number];

const STEP_KINDS = ['screen', 'create', 'update', 'delete', 'submit', 'approve', 'send', 'call'] as const;

export const UNKNOWN_KINDS = [
  'apex-condition-not-read',
  'apex-value-no-literal',
  'page-script-not-read',
  'managed-package',
  'element-not-read',
] as const;

/** What carried a link of a chain. */
const LINK_KINDS = [
  'flow-to-flow',
  'flow-to-approval-process',
  'flow-to-apex',
  'trigger-to-apex',
  'apex-to-record',
  'step-left-to-a-user',
  'configuration-rows',
  'other',
] as const;

/**
 * Why a picklist with the signs of a state field is no process of its own for the finder from lifecycles: nothing that
 * is read moves it, its values say what kind a record is, its object only goes with other records, its moves belong to
 * another state field or to the record it is a detail of, or only programs keep the record, as a log. One that is told
 * with another field is in the entry of that one, since a record has one entry.
 */
const WHY_LEFT_APART = [
  'no-automation',
  'kind',
  'goes-with-a-record',
  'moves-with-another-field',
  'told-with-another-field',
  'part-of-its-master',
  'kept-by-programs',
] as const;
export type WhyLeftApart = (typeof WHY_LEFT_APART)[number];

/** The places of the list `evidence` that something rests on, by their number in it. */
type At = readonly number[];

export interface Start {
  readonly kind: StartKind;
  /** The key of the component where it starts. */
  readonly component: string;
  /** Of a class that other code makes by a name, which only data holds. `kind` is then how that code starts. */
  readonly byName?: true;
  /** How many profiles and permission sets let someone start it. */
  readonly who: { readonly profiles?: number; readonly permissionSets?: number };
  readonly at: At;
}

interface Step {
  readonly key: string;
  readonly kind: (typeof STEP_KINDS)[number];
  readonly label?: string;
  /** The object of the records it writes. */
  readonly object?: string;
  readonly fields?: readonly { readonly field: string; readonly label?: string; readonly required?: boolean }[];
  /** The fields it sets. `value` is `null` where the value is no literal. */
  readonly writes?: readonly { readonly field: string; readonly value: string | null }[];
  /** The roles, queues and fields that name who approves. A user is counted in `users` and not named. */
  readonly approvers?: readonly string[];
  readonly users?: number;
  /** Written where only something that the process sets off through a record comes to it, and not the start itself. */
  readonly setOff?: true;
  readonly tier: ConfidenceTier;
  readonly at: At;
}

interface Branch {
  readonly key: string;
  readonly when: string;
  readonly at: At;
}

export interface Outcome {
  readonly object: string;
  readonly field: string;
  /** `null` where the value is no literal. Such an outcome matches none of a key. */
  readonly value: string | null;
  readonly checkable: boolean;
  /** As for a step. */
  readonly setOff?: true;
  readonly tier: ConfidenceTier;
  readonly at: At;
}

export interface Variant {
  readonly key: string;
  /** The selecting fields and their values. An empty value stands for a blank cell, which holds for every value. */
  readonly selects: Readonly<Record<string, string>>;
  readonly path: readonly string[];
  readonly from: string;
  readonly at: At;
}

interface Place {
  readonly component: string;
  /** Empty where the facts do not say which file it is, as for a class of which nothing that was read has a place. */
  readonly path: string;
  readonly line: number;
}

/** Where the name of a process comes from: a label of its own, that of what opens it, or the name of a component. */
const NAMES_FROM = ['label', 'opener', 'component'] as const;

export interface ListedProcess {
  readonly key: string;
  readonly name: string;
  /** Only the finder from flows writes it. */
  readonly nameFrom?: (typeof NAMES_FROM)[number];
  readonly mainRecord: string;
  readonly starts: readonly Start[];
  readonly steps: readonly Step[];
  /** How many steps of its chain are not in `steps`, since the chain is too long to be listed as a whole. */
  readonly stepsLeftOut?: number;
  readonly branches: readonly Branch[];
  readonly outcomes: readonly Outcome[];
  /**
   * The picklists and checkboxes of the main record that the start itself sets, by their names. Only the finder from
   * flows writes it, and it is a sign of work and no result.
   */
  readonly sets?: readonly string[];
  /** Whether it stands in the first part. Only a draft of a model says it itself, and the signs decide elsewhere. */
  readonly first?: boolean;
  /**
   * How many of the outcomes something may lead on from, since a move does not say which state it leaves. Only the finder
   * from lifecycles writes it.
   */
  readonly outcomesInDoubt?: number;
  readonly variants: readonly Variant[];
  readonly tier: ConfidenceTier;
  readonly evidence: readonly Place[];
  /** The links of its chain, by what carried them and by tier. */
  readonly links?: readonly {
    readonly kind: (typeof LINK_KINDS)[number];
    readonly tier: ConfidenceTier;
    readonly count: number;
  }[];
  readonly unknowns: readonly { readonly kind: (typeof UNKNOWN_KINDS)[number]; readonly count: number }[];
}

/** How many of the things of one sort belong to a listed process. */
interface Covered {
  readonly listed: number;
  readonly of: number;
}

interface Coverage {
  readonly activeFlows: Covered;
  readonly triggers: Covered;
  /** Lightning components and Visualforce pages that call Apex. */
  readonly callersOfApex: Covered;
}

export interface ProcessReport {
  readonly schema: typeof REPORT_SCHEMA;
  readonly finder: Finder;
  readonly apex: boolean;
  readonly processes: readonly ListedProcess[];
  readonly housekeeping: readonly Place[];
  /** Starts that are no process, since nothing that is read of them says which record they are about. */
  readonly withoutRecord?: readonly Place[];
  /** Flows that could run and that nothing in the snapshot starts, as far as the finder follows it. */
  readonly notStarted?: readonly Place[];
  /** What would be a process if anybody could open it, and what nobody can open, by its own file. */
  readonly unreachable?: readonly Place[];
  /** The state fields that give no process, with the reason. Only the finder from lifecycles writes it. */
  readonly leftApart?: readonly (Place & { readonly why: WhyLeftApart })[];
  /** What was not read and belongs to no listed process, by kind and count. Listed, never dropped. */
  readonly unknowns?: ListedProcess['unknowns'];
  /** The labels of the components, objects, fields and values the report names, by `labelKey`. */
  readonly labels?: Readonly<Record<string, string>>;
  readonly coverage?: Coverage;
}

type At0 = (string | number)[];

/** The parts of a report that hold only values are checked by their form. The types above say what each one means. */
function readProcess(file: Checked, item: unknown, path: At0): ListedProcess {
  const entry = file.fields(
    item,
    path,
    [
      'key',
      'name',
      'mainRecord',
      'starts',
      'steps',
      'branches',
      'outcomes',
      'variants',
      'tier',
      'evidence',
      'unknowns',
    ],
    ['links', 'stepsLeftOut', 'outcomesInDoubt', 'nameFrom', 'sets', 'first'],
  );
  const evidence = file.list(entry['evidence'], [...path, 'evidence'], (one, place) => readPlace(file, one, place));
  const at = (value: unknown, place: readonly (string | number)[]): number[] =>
    file.list(value, [...place, 'at'], (one, where) => {
      const index = file.count(one, where);
      if (index >= evidence.length) file.problem(where, `The list "evidence" has no place ${String(index)}.`);
      return index;
    });
  const tier = (value: unknown, place: readonly (string | number)[]): ConfidenceTier =>
    file.oneOf(value, [...place, 'tier'], CONFIDENCE_TIERS);
  const valueOrNull = (value: unknown, place: readonly (string | number)[]): string | null =>
    // An empty text empties the field.
    value === null || value === '' ? value : file.text(value, place);
  const setOff = (value: unknown, place: readonly (string | number)[]): { setOff?: true } => {
    if (value === undefined) return {};
    if (value !== true) file.problem([...place, 'setOff'], 'Expected true, or nothing.');
    return { setOff: true };
  };
  const variantKeys = new Set<string>();
  return {
    key: file.text(entry['key'], [...path, 'key']),
    name: file.text(entry['name'], [...path, 'name']),
    ...(entry['nameFrom'] === undefined
      ? {}
      : { nameFrom: file.oneOf(entry['nameFrom'], [...path, 'nameFrom'], NAMES_FROM) }),
    mainRecord: file.text(entry['mainRecord'], [...path, 'mainRecord']),
    starts: file.list(entry['starts'], [...path, 'starts'], (one, place): Start => {
      const start = file.fields(one, place, ['kind', 'component', 'who', 'at'], ['byName']);
      if (![undefined, true].includes(start['byName'] as true | undefined))
        file.problem([...place, 'byName'], 'Expected true, or nothing.');
      const who = file.fields(start['who'] ?? {}, [...place, 'who'], [], ['profiles', 'permissionSets']);
      return {
        kind: file.oneOf(start['kind'], [...place, 'kind'], START_KINDS),
        component: file.text(start['component'], [...place, 'component']),
        ...(start['byName'] === undefined ? {} : { byName: true as const }),
        who: {
          ...(who['profiles'] === undefined
            ? {}
            : { profiles: file.count(who['profiles'], [...place, 'who', 'profiles']) }),
          ...(who['permissionSets'] === undefined
            ? {}
            : { permissionSets: file.count(who['permissionSets'], [...place, 'who', 'permissionSets']) }),
        },
        at: at(start['at'], place),
      };
    }),
    steps: file.list(entry['steps'], [...path, 'steps'], (one, place): Step => {
      const step = file.fields(
        one,
        place,
        ['key', 'kind', 'tier', 'at'],
        ['label', 'object', 'fields', 'writes', 'approvers', 'users', 'setOff'],
      );
      return {
        key: file.text(step['key'], [...place, 'key']),
        kind: file.oneOf(step['kind'], [...place, 'kind'], STEP_KINDS),
        ...(step['label'] === undefined ? {} : { label: file.text(step['label'], [...place, 'label']) }),
        ...(step['object'] === undefined ? {} : { object: file.text(step['object'], [...place, 'object']) }),
        ...(step['fields'] === undefined
          ? {}
          : {
              fields: file.list(step['fields'], [...place, 'fields'], (value, where) => {
                const field = file.fields(value, where, ['field'], ['label', 'required']);
                return {
                  field: file.text(field['field'], [...where, 'field']),
                  ...(field['label'] === undefined ? {} : { label: file.text(field['label'], [...where, 'label']) }),
                  ...(field['required'] === undefined
                    ? {}
                    : { required: file.boolean(field['required'], [...where, 'required']) }),
                };
              }),
            }),
        ...(step['writes'] === undefined
          ? {}
          : {
              writes: file.list(step['writes'], [...place, 'writes'], (value, where) => {
                const write = file.fields(value, where, ['field', 'value']);
                return {
                  field: file.text(write['field'], [...where, 'field']),
                  value: valueOrNull(write['value'], [...where, 'value']),
                };
              }),
            }),
        ...(step['approvers'] === undefined
          ? {}
          : {
              approvers: file.list(step['approvers'], [...place, 'approvers'], (value, where) =>
                file.text(value, where),
              ),
            }),
        ...(step['users'] === undefined ? {} : { users: file.count(step['users'], [...place, 'users']) }),
        ...setOff(step['setOff'], place),
        tier: tier(step['tier'], place),
        at: at(step['at'], place),
      };
    }),
    ...(entry['stepsLeftOut'] === undefined
      ? {}
      : { stepsLeftOut: file.count(entry['stepsLeftOut'], [...path, 'stepsLeftOut']) }),
    branches: file.list(entry['branches'], [...path, 'branches'], (one, place): Branch => {
      const branch = file.fields(one, place, ['key', 'when', 'at']);
      return {
        key: file.text(branch['key'], [...place, 'key']),
        when: file.text(branch['when'], [...place, 'when']),
        at: at(branch['at'], place),
      };
    }),
    outcomes: file.list(entry['outcomes'], [...path, 'outcomes'], (one, place): Outcome => {
      const outcome = file.fields(one, place, ['object', 'field', 'value', 'checkable', 'tier', 'at'], ['setOff']);
      return {
        object: file.text(outcome['object'], [...place, 'object']),
        field: file.text(outcome['field'], [...place, 'field']),
        value: valueOrNull(outcome['value'], [...place, 'value']),
        checkable: file.boolean(outcome['checkable'], [...place, 'checkable']),
        ...setOff(outcome['setOff'], place),
        tier: tier(outcome['tier'], place),
        at: at(outcome['at'], place),
      };
    }),
    ...(entry['sets'] === undefined
      ? {}
      : { sets: file.list(entry['sets'], [...path, 'sets'], (one, place) => file.text(one, place)) }),
    ...(entry['first'] === undefined ? {} : { first: file.boolean(entry['first'], [...path, 'first']) }),
    ...(entry['outcomesInDoubt'] === undefined
      ? {}
      : { outcomesInDoubt: file.count(entry['outcomesInDoubt'], [...path, 'outcomesInDoubt']) }),
    variants: file.list(entry['variants'], [...path, 'variants'], (one, place): Variant => {
      const variant = file.fields(one, place, ['key', 'selects', 'path', 'from', 'at']);
      const key = file.text(variant['key'], [...place, 'key']);
      if (variantKeys.has(foldName(key))) file.problem([...place, 'key'], `The variant "${key}" is given twice.`);
      variantKeys.add(foldName(key));
      return {
        key,
        selects: Object.fromEntries(file.selectingValues(variant['selects'] ?? {}, [...place, 'selects'])),
        path: file.list(variant['path'], [...place, 'path'], (role, where) => file.text(role, where)),
        from: file.text(variant['from'], [...place, 'from']),
        at: at(variant['at'], place),
      };
    }),
    tier: tier(entry['tier'], path),
    evidence,
    ...(entry['links'] === undefined
      ? {}
      : {
          links: file.list(entry['links'], [...path, 'links'], (one, place) => {
            const link = file.fields(one, place, ['kind', 'tier', 'count']);
            return {
              kind: file.oneOf(link['kind'], [...place, 'kind'], LINK_KINDS),
              tier: tier(link['tier'], place),
              count: file.count(link['count'], [...place, 'count']),
            };
          }),
        }),
    unknowns: readUnknowns(file, entry['unknowns'], [...path, 'unknowns']),
  };
}

function readUnknowns(file: Checked, list: unknown, path: At0): ListedProcess['unknowns'] {
  return file.list(list, path, (one, place) => {
    const unknown = file.fields(one, place, ['kind', 'count']);
    return {
      kind: file.oneOf(unknown['kind'], [...place, 'kind'], UNKNOWN_KINDS),
      count: file.count(unknown['count'], [...place, 'count']),
    };
  });
}

function readPlace(file: Checked, item: unknown, path: readonly (string | number)[]): Place {
  return placeOf(file, file.fields(item, path, ['component', 'path', 'line']), path);
}

function placeOf(file: Checked, place: Readonly<Record<string, unknown>>, path: readonly (string | number)[]): Place {
  return {
    component: file.text(place['component'], [...path, 'component']),
    path: place['path'] === '' ? '' : file.text(place['path'], [...path, 'path']),
    line: file.count(place['line'], [...path, 'line']),
  };
}

export function readReport(name: string, text: string): ProcessReport {
  const file = checkedJson(name, text);
  const root = file.fields(
    file.value,
    [],
    ['schema', 'finder', 'apex', 'processes', 'housekeeping'],
    ['labels', 'coverage', 'withoutRecord', 'notStarted', 'unreachable', 'leftApart', 'unknowns'],
  );
  const covered = (value: unknown, path: At0): Covered => {
    const one = file.fields(value, path, ['listed', 'of']);
    return { listed: file.count(one['listed'], [...path, 'listed']), of: file.count(one['of'], [...path, 'of']) };
  };
  const keys = new Set<string>();
  const report: ProcessReport = {
    schema: file.oneOf(root['schema'], ['schema'], [REPORT_SCHEMA]),
    finder: file.oneOf(root['finder'], ['finder'], FINDERS),
    apex: file.boolean(root['apex'], ['apex']),
    processes: file.list(root['processes'], ['processes'], (one, path) => {
      const process = readProcess(file, one, [...path]);
      if (keys.has(process.key)) file.problem([...path, 'key'], `The key "${process.key}" is given twice.`);
      keys.add(process.key);
      return process;
    }),
    housekeeping: file.list(root['housekeeping'], ['housekeeping'], (one, path) => readPlace(file, one, path)),
    ...(root['withoutRecord'] === undefined
      ? {}
      : {
          withoutRecord: file.list(root['withoutRecord'], ['withoutRecord'], (one, path) => readPlace(file, one, path)),
        }),
    ...(root['notStarted'] === undefined
      ? {}
      : { notStarted: file.list(root['notStarted'], ['notStarted'], (one, path) => readPlace(file, one, path)) }),
    ...(root['unreachable'] === undefined
      ? {}
      : { unreachable: file.list(root['unreachable'], ['unreachable'], (one, path) => readPlace(file, one, path)) }),
    ...(root['leftApart'] === undefined
      ? {}
      : {
          leftApart: file.list(root['leftApart'], ['leftApart'], (one, path) => {
            const place = file.fields(one, path, ['component', 'path', 'line', 'why']);
            return { ...placeOf(file, place, path), why: file.oneOf(place['why'], [...path, 'why'], WHY_LEFT_APART) };
          }),
        }),
    ...(root['unknowns'] === undefined ? {} : { unknowns: readUnknowns(file, root['unknowns'], ['unknowns']) }),
    ...(root['labels'] === undefined ? {} : { labels: Object.fromEntries(file.texts(root['labels'], ['labels'])) }),
    ...(root['coverage'] === undefined
      ? {}
      : {
          coverage: ((): Coverage => {
            const parts = file.fields(root['coverage'], ['coverage'], ['activeFlows', 'triggers', 'callersOfApex']);
            return {
              activeFlows: covered(parts['activeFlows'], ['coverage', 'activeFlows']),
              triggers: covered(parts['triggers'], ['coverage', 'triggers']),
              callersOfApex: covered(parts['callersOfApex'], ['coverage', 'callersOfApex']),
            };
          })(),
        }),
  };
  file.finish();
  return report;
}
