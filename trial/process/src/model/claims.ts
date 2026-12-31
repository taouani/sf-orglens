/**
 * The draft that a language model wrote, and the check of what it claims (docs/plans/process-draft.md, "The test of a
 * language model"): every start, record and result needs a place in the files that shows it. What has none is dropped
 * and counted, and what is left becomes a report of the same form as that of a finder, so that both are judged and
 * counted alike.
 *
 * The check says that something stands where the model says it does. It does not say that it means what the model makes
 * of it: that is for the judge.
 */
import { posix } from 'node:path';
import { foldName, type ComponentKey } from '../../../../packages/engine/src/core/keys.ts';
import { checkedJson } from '../checked.ts';
import { keyOf, nameIn } from '../facts/model.ts';
import { START_KINDS, type ListedProcess, type Outcome, type ProcessReport, type StartKind } from '../report.ts';
import type { StoredSnapshot } from '../snapshot.ts';

const SCHEMA = 'process-model/0-trial';

/** Where the model says that something stands. */
interface Cited {
  readonly path: string;
  readonly line: number;
}

interface ClaimedStart extends Cited {
  readonly kind: StartKind;
  /** `<type>:<name>`, such as `Flow:Ask_For_A_Waiver`. */
  readonly component: string;
}

interface ClaimedRecord extends Cited {
  readonly object: string;
}

interface ClaimedResult extends Cited {
  readonly object: string;
  readonly field: string;
  readonly value: string;
}

export interface ClaimedEntry {
  readonly title: string;
  /** Whether the model is sure that it is work people do. */
  readonly first: boolean;
  readonly starts: readonly ClaimedStart[];
  readonly record: ClaimedRecord;
  /** What it writes beside its main record. */
  readonly writes: readonly ClaimedRecord[];
  readonly results: readonly ClaimedResult[];
}

export function readClaims(name: string, text: string): ClaimedEntry[] {
  const file = checkedJson(name, text);
  const root = file.fields(file.value, [], ['schema', 'entries']);
  file.oneOf(root['schema'], ['schema'], [SCHEMA]);
  type At = (string | number)[];
  const cited = (one: Readonly<Record<string, unknown>>, path: At): Cited => ({
    path: file.text(one['path'], [...path, 'path']),
    line: file.count(one['line'], [...path, 'line']),
  });
  const record = (item: unknown, path: At): ClaimedRecord => {
    const one = file.fields(item, path, ['object', 'path', 'line']);
    return { object: file.text(one['object'], [...path, 'object']), ...cited(one, path) };
  };
  const entries = file.list(root['entries'], ['entries'], (item, path): ClaimedEntry => {
    const entry = file.fields(item, path, ['title', 'first', 'starts', 'record', 'writes', 'results']);
    return {
      title: file.text(entry['title'], [...path, 'title']),
      first: file.boolean(entry['first'], [...path, 'first']),
      starts: file.list(entry['starts'], [...path, 'starts'], (one, place) => {
        const start = file.fields(one, place, ['kind', 'component', 'path', 'line']);
        return {
          kind: file.oneOf(start['kind'], [...place, 'kind'], START_KINDS),
          component: file.text(start['component'], [...place, 'component']),
          ...cited(start, [...place]),
        };
      }),
      record: record(entry['record'], [...path, 'record']),
      writes: file.list(entry['writes'], [...path, 'writes'], (one, place) => record(one, [...place])),
      results: file.list(entry['results'], [...path, 'results'], (one, place) => {
        const result = file.fields(one, place, ['object', 'field', 'value', 'path', 'line']);
        return {
          object: file.text(result['object'], [...place, 'object']),
          field: file.text(result['field'], [...place, 'field']),
          value: file.text(result['value'], [...place, 'value']),
          ...cited(result, [...place]),
        };
      }),
    };
  });
  file.finish();
  return entries;
}

/** Why a claim was dropped. */
type WhyDropped =
  | 'no such component'
  | 'not started that way'
  | 'no such object'
  | 'no such field'
  | 'no such place'
  | 'not at that place';

interface Tally {
  readonly claimed: number;
  readonly dropped: Readonly<Partial<Record<WhyDropped, number>>>;
}

export interface CheckedClaims {
  readonly report: ProcessReport;
  readonly starts: Tally;
  readonly records: Tally;
  readonly results: Tally;
  /**
   * How many of the results that were kept stand only where the field is defined. There the value exists, and nothing shows
   * that the process comes to it.
   */
  readonly resultsOnlyDefined: number;
  /** The entries that lost their record or every start, and so are gone. */
  readonly entriesDropped: number;
}

/** The lines around a cited one that count as the place: a field and its value stand on lines of their own in XML. */
const AROUND = 6;

/** What a component can be started as, by its type. A flow and a class say it in their files. */
const STARTED_AS: Readonly<Record<string, readonly StartKind[]>> = {
  ApexTrigger: ['record-change'],
  ApexPage: ['page'],
  ApexComponent: ['page'],
  LightningComponentBundle: ['component'],
  AuraDefinitionBundle: ['component'],
  QuickAction: ['button'],
  WebLink: ['button'],
  WorkflowRule: ['record-change'],
  ApprovalProcess: ['button', 'record-change'],
  // Work that people do on the standard pages of a record.
  CustomObject: ['page'],
  CustomTab: ['page'],
  Layout: ['page'],
  FlexiPage: ['page'],
};
/** What the file of a flow or of a class has to hold, by what starts it. */
const SAID_IN_FILE: Readonly<Record<string, Readonly<Partial<Record<StartKind, RegExp>>>>> = {
  Flow: {
    'screen-flow': /<screens>/,
    'record-change': /<triggerType>Record|<processType>(Workflow|InvocableProcess)</,
    schedule: /<triggerType>Scheduled/,
    // Other automation starts one that has no trigger of its own.
    api: /<triggerType>PlatformEvent|^(?![\s\S]*<triggerType>)[\s\S]*<processType>AutoLaunchedFlow</,
  },
  ApexClass: {
    api: /@(InvocableMethod|RestResource|HttpGet|HttpPost)\b|\b(webservice|InboundEmailHandler)\b/i,
    schedule: /\b(Schedulable|Batchable|Queueable)\b/i,
    component: /@AuraEnabled\b/i,
  },
};

/** Whether a result stands only where its field is defined, so that the value exists and nothing was seen to set it. */
export const isOnlyDefined = ({ at }: Pick<Outcome, 'at'>, evidence: ListedProcess['evidence']): boolean =>
  at.every((index) =>
    /\.(field|object|recordType|standardValueSet|globalValueSet)(-meta\.xml)?$/.test(evidence[index]?.path ?? ''),
  );

/** Whether a text holds a value as a whole, and not as a part of a longer one. Both are folded. */
function holds(text: string, value: string, before = '', after = ''): boolean {
  const word = value.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
  const whole = String.raw`(?<![\p{L}\p{N}_])${before}${word}${after}(?![\p{L}\p{N}_])`;
  return value !== '' && new RegExp(whole, 'u').test(text);
}
/** The same for a name, which may have the namespace of its package before it. */
const names = (text: string, name: string, after = ''): boolean =>
  holds(text, foldName(name), String.raw`(?:[a-z]\w*__)?`, after);
/** The same for an object, which a related list names in the plural (`Contacts`). */
const namesObject = (text: string, object: string): boolean => names(text, object, 's?');

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function checkClaims(claims: readonly ClaimedEntry[], snapshot: StoredSnapshot): CheckedClaims {
  const { components, described, files } = snapshot;
  const paths = new Map(files.files.map((path) => [foldName(path), path]));
  const texts = new Map<string, readonly string[]>();
  const linesOf = (path: string): readonly string[] => {
    let lines = texts.get(path);
    if (lines === undefined) {
      const text = new TextDecoder().decode(files.read(path));
      const plain = text.replaceAll(/&(amp|lt|gt|quot|apos);/g, (whole, name: string) => ENTITIES[name] ?? whole);
      texts.set(path, (lines = plain.split('\n')));
    }
    return lines;
  };
  /** The file that is meant, and the text around the cited line with the path before it. `null` where there is none. */
  const placeOf = ({ path, line }: Cited): { readonly path: string; readonly text: string } | null => {
    const known = paths.get(foldName(posix.normalize(path)));
    if (known === undefined) return null;
    const lines = linesOf(known);
    if (line < 1 || line > lines.length) return null;
    return {
      path: known,
      text: foldName([known, ...lines.slice(Math.max(0, line - 1 - AROUND), line + AROUND)].join('\n')),
    };
  };
  const objects = new Set(
    [...components.keys()].flatMap((key) =>
      key.startsWith('CustomObject:') || key.startsWith('CustomField:') ? [nameIn(key).split('.')[0] ?? ''] : [],
    ),
  );
  const isObject = (name: string): boolean => objects.has(foldName(name)) || described.has(foldName(name));
  const isField = (object: string, field: string): boolean =>
    components.has(`CustomField:${foldName(object)}.${foldName(field)}` as ComponentKey) ||
    (described.get(foldName(object))?.fields ?? []).some(({ name }) => foldName(name) === foldName(field)) ||
    foldName(field).startsWith('recordtype');

  const tally = (): { claimed: number; dropped: Partial<Record<WhyDropped, number>> } => ({ claimed: 0, dropped: {} });
  const [starts, records, results] = [tally(), tally(), tally()];
  const held = (into: ReturnType<typeof tally>, why: WhyDropped | null): boolean => {
    into.claimed += 1;
    if (why !== null) into.dropped[why] = (into.dropped[why] ?? 0) + 1;
    return why === null;
  };

  const startIsWrong = (start: ClaimedStart): WhyDropped | null => {
    const [type = '', name = ''] = start.component.split(/:(.*)/s);
    const key = keyOf(type, name);
    const component = key === null ? undefined : components.get(key);
    if (component === undefined) return 'no such component';
    const place = placeOf(start);
    if (place === null) return 'no such place';
    const own = component.path?.replace(/-meta\.xml$/, '');
    const said = SAID_IN_FILE[type];
    if (said === undefined) {
      if (STARTED_AS[type]?.includes(start.kind) !== true) return 'not started that way';
    } else {
      // The code of a class stands beside the file with its settings, and a flow is one file.
      const file = paths.get(foldName(own ?? '')) ?? component.path;
      const text = file === null ? '' : linesOf(file).join('\n');
      // A comment of a class says nothing of what starts it.
      const code = type === 'ApexClass' ? text.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*/g, ' ') : text;
      if (said[start.kind]?.test(code) !== true) return 'not started that way';
    }
    const isOwn = own !== undefined && (place.path.startsWith(own) || posix.dirname(place.path) === posix.dirname(own));
    const last = name.split('.').at(-1) ?? name;
    return names(place.text, last) || (isOwn && type.endsWith('Bundle')) ? null : 'not at that place';
  };
  const recordIsWrong = (record: ClaimedRecord): WhyDropped | null => {
    if (!isObject(record.object)) return 'no such object';
    const place = placeOf(record);
    if (place === null) return 'no such place';
    return namesObject(place.text, record.object) ? null : 'not at that place';
  };
  const resultIsWrong = (result: ClaimedResult): WhyDropped | null => {
    if (!isObject(result.object)) return 'no such object';
    if (!isField(result.object, result.field)) return 'no such field';
    const place = placeOf(result);
    if (place === null) return 'no such place';
    return names(place.text, result.field) && holds(place.text, foldName(result.value)) ? null : 'not at that place';
  };

  const processes = claims.flatMap((entry, index): ListedProcess[] => {
    const kept = {
      starts: entry.starts.filter((one) => held(starts, startIsWrong(one))),
      record: held(records, recordIsWrong(entry.record)),
      writes: entry.writes.filter((one) => held(records, recordIsWrong(one))),
      results: entry.results.filter((one) => held(results, resultIsWrong(one))),
    };
    if (kept.starts.length === 0 || !kept.record) return [];
    const evidence: ListedProcess['evidence'][number][] = [];
    const at = (component: string, { path, line }: Cited): number[] => [evidence.push({ component, path, line }) - 1];
    const tier = 'probable' as const;
    const fold = (component: string): string => {
      const [type = '', name = ''] = component.split(/:(.*)/s);
      return keyOf(type, name) ?? component;
    };
    return [
      {
        key: `model:${String(index + 1)}`,
        name: entry.title,
        nameFrom: 'label',
        first: entry.first,
        mainRecord: entry.record.object,
        starts: kept.starts.map((one) => {
          const component = fold(one.component);
          return { kind: one.kind, component, who: {}, at: at(component, one) };
        }),
        steps: kept.writes.map((one) => ({
          key: `CustomObject:${foldName(one.object)}`,
          kind: 'update',
          object: one.object,
          tier,
          at: at(`CustomObject:${foldName(one.object)}`, one),
        })),
        branches: [],
        outcomes: kept.results.map((one) => ({
          object: one.object,
          field: one.field,
          value: one.value,
          checkable: true,
          tier,
          at: at(`CustomField:${foldName(one.object)}.${foldName(one.field)}`, one),
        })),
        variants: [],
        tier,
        evidence,
        unknowns: [],
      },
    ];
  });
  return {
    report: { schema: 'process-report/0-trial', finder: 'model', apex: true, processes, housekeeping: [] },
    starts,
    records,
    results,
    resultsOnlyDefined: processes.reduce(
      (sum, { outcomes, evidence }) => sum + outcomes.filter((one) => isOnlyDefined(one, evidence)).length,
      0,
    ),
    entriesDropped: claims.length - processes.length,
  };
}
