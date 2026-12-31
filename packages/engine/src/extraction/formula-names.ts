/**
 * What a name in a formula stands for, as far as the name itself says it: a path of fields from the object of
 * the formula, a field behind a global variable, a custom label, a custom permission, a record of a custom
 * metadata type, or nothing that can change. The name of a merge field is read the same way, with one
 * difference: its first name is something the text around it knows, and the caller says what.
 *
 * Nothing is resolved here. `names-in-text.ts` gives each part its place in the file, and the names are resolved
 * against the model when every file was read.
 */
import { GLOBAL_OBJECTS } from './model.ts';

/** One name of a path, and where it starts in the name of the formula it is a part of. */
export interface NamePart {
  readonly name: string;
  readonly from: number;
  /** For a relationship: the object the formula says it leads to, as `Owner:User` does. */
  readonly leadsTo?: string;
  /** For a field: the name it has in metadata, where the formula language has another. */
  readonly resolveAs?: string;
}

/** What a name stands for. */
export type NameUse =
  /**
   * A path from an object: relationships, and a field at the end. `ifObject` is the first name of the text, where
   * `start` is an object only if the model of the snapshot knows one of that name (`MergeStart.ifObject`).
   */
  | {
      readonly form: 'path';
      readonly start: string;
      readonly parts: readonly NamePart[];
      readonly ifObject?: NamePart;
    }
  /** A component that is no field, by its type and its full name. */
  | { readonly form: 'component'; readonly type: string; readonly fullName: string; readonly part: NamePart }
  /** An object. */
  | { readonly form: 'object'; readonly part: NamePart }
  /**
   * Names after a first name of which it is not known what record it holds. Nothing can be said of them: they
   * are counted and not followed. `oneOf` holds the objects the record can be of, where that is known.
   */
  | {
      readonly form: 'unfollowed';
      readonly after: NamePart;
      readonly parts: readonly NamePart[];
      readonly oneOf?: readonly string[];
    }
  /**
   * A result of an Apex action, `variable`, after the name of the action, `after`, and the names after the
   * result. Only the analysis of the class of the action knows what the result holds (decision record 0102).
   */
  | {
      readonly form: 'action-output';
      readonly action: ApexAction;
      readonly after: NamePart;
      readonly variable: NamePart;
      readonly parts: readonly NamePart[];
    };

/** An Apex action of a flow: the name of its class, and the objects of its generic types by folded name. */
interface ApexAction {
  readonly name: string;
  readonly objects: ReadonlyMap<string, string>;
}

/** One name between two dots: a name, and after a colon the kind of record a relationship is taken as. */
const SEGMENT = /^([A-Za-z][A-Za-z0-9_]*)(?::([A-Za-z][A-Za-z0-9_]*))?$/;

/** The global variables that name nothing that can change. */
const NOTHING: ReadonlySet<string> = new Set(['$api', '$system']);

/**
 * What stands behind `$User` and is no field of the user: which interface the user sees. By folded name.
 */
const NO_FIELD_OF_USER: ReadonlySet<string> = new Set(['uitheme', 'uithemedisplayed']);

/**
 * The objects that a formula names otherwise than metadata does: the owner of a record can be a queue, which is
 * a group, and the formula language calls the name of that group `QueueName`. No other name of a queue is known
 * here. By folded name, in maps: a name of a formula can be `constructor`.
 */
const TAKEN_AS: ReadonlyMap<string, { object: string; fields: ReadonlyMap<string, string> }> = new Map([
  ['queue', { object: 'Group', fields: new Map([['queuename', 'Name']]) }],
]);

/**
 * A relationship of a path, and the object it leads to where a colon says the kind of record it is taken as, as a
 * merge field reads it: `What:Account` leads to `Account`, and `Owner:Queue` to `Group` (issue 86). `null` where the
 * text is no such name.
 */
export function relationshipIn(text: string): { readonly name: string; readonly leadsTo?: string } | null {
  const [, name, kind] = SEGMENT.exec(text) ?? [];
  if (name === undefined) return null;
  if (kind === undefined) return { name };
  return { name, leadsTo: TAKEN_AS.get(kind.toLowerCase())?.object ?? kind };
}

/** The names a field at the end of a path is looked for under when the kind of record before it says so. */
export const namesTakenFor = (name: string): string[] =>
  [...TAKEN_AS.values()].flatMap(({ fields }) => fields.get(name.toLowerCase()) ?? []);

/** What a transform of a flow writes after a list for one item of it: `Get_Lines[$EachItem].Name`. */
const EACH_ITEM = '[$EachItem]';

/** The name of a list whose item a part of a path is, or the part as it is. */
export const listNamed = (part: string): string => (part.endsWith(EACH_ITEM) ? part.slice(0, -EACH_ITEM.length) : part);

/** A part of a name without the mark of an item of a list. */
const ofList = ({ text, from }: Segment): Segment => ({ text: listNamed(text), from });

/** One name between two dots, and where it starts in the whole name. */
interface Segment {
  readonly text: string;
  readonly from: number;
}

function segmentsOf(name: string): Segment[] {
  const segments: Segment[] = [];
  let from = 0;
  for (const text of name.split('.')) {
    segments.push({ text, from });
    from += text.length + 1;
  }
  return segments;
}

/**
 * A path of plain names from the object `start`. `null` if there is none, or if one of them is not a name.
 * `ifObject` is the first name of the text, where it is an object only if the model knows one of that name.
 */
function plain(start: string, path: readonly Segment[], ifObject?: Segment): NameUse[] | null {
  if (path.length === 0) return null;
  const parts: NamePart[] = [];
  let fields: ReadonlyMap<string, string> | undefined;
  for (const [index, { text, from: at }] of path.entries()) {
    const found = SEGMENT.exec(text);
    const [, word, kind] = found ?? [];
    if (word === undefined) return null;
    const last = index === path.length - 1;
    // The kind of record is said of a relationship, never of the field at the end.
    if (kind !== undefined && last) return null;
    const resolveAs = last ? fields?.get(word.toLowerCase()) : undefined;
    const taken = kind === undefined ? undefined : TAKEN_AS.get(kind.toLowerCase());
    fields = taken?.fields;
    parts.push({
      name: word,
      from: at,
      ...(kind === undefined ? {} : { leadsTo: taken?.object ?? kind }),
      ...(resolveAs === undefined ? {} : { resolveAs }),
    });
  }
  const first = ifObject === undefined ? {} : { ifObject: { name: ifObject.text, from: ifObject.from } };
  return [{ form: 'path', start, parts, ...first }];
}

/** One name that is the name of a component. */
const one = (segment: Segment | undefined): NamePart | null =>
  segment !== undefined && /^[A-Za-z][A-Za-z0-9_]*$/.test(segment.text)
    ? { name: segment.text, from: segment.from }
    : null;

/**
 * What stands behind a global variable. `variable` is its name in lower case, `rest` the names after it, and
 * `own` the object of the formula, or `null` where there is none, as for a merge field.
 */
function usesOfVariable(variable: string, rest: readonly Segment[], own: string | null): readonly NameUse[] | null {
  if (NOTHING.has(variable)) return [];

  if (variable === '$user' && rest.length === 1 && NO_FIELD_OF_USER.has(rest[0]?.text.toLowerCase() ?? '')) return [];
  const object = GLOBAL_OBJECTS.get(variable);
  if (object !== undefined) return plain(object, rest);
  if (variable === '$recordtype') return plain('RecordType', rest);
  // The record that holds a lookup, in its filter. A formula of a field has no such variable.
  if (variable === '$source') return own === null ? null : plain(own, rest);

  if (variable === '$label' || variable === '$permission') {
    const part = rest.length === 1 ? one(rest[0]) : null;
    if (part === null) return null;
    const type = variable === '$label' ? 'CustomLabel' : 'CustomPermission';
    return [{ form: 'component', type, fullName: part.name, part }];
  }

  if (variable === '$setup') {
    // `$Setup.Settings__c.Field__c`: a field of a custom setting. The setting is no reference.
    const setting = one(rest[0]);
    return setting === null ? null : plain(setting.name, rest.slice(1));
  }

  if (variable === '$custommetadata') {
    // `$CustomMetadata.Type__mdt.Record.Field__c`: the record, and a field of its type. A type that is written
    // without its ending is not guessed at.
    const [type, record] = [one(rest[0]), one(rest[1])];
    if (type === null || record === null || rest.length < 3 || !/__mdt$/i.test(type.name)) return null;
    const fields = plain(type.name, rest.slice(2));
    if (fields === null) return null;
    const fullName = `${type.name.slice(0, -'__mdt'.length)}.${record.name}`;
    return [{ form: 'component', type: 'CustomMetadata', fullName, part: record }, ...fields];
  }

  if (variable === '$objecttype') {
    // `$ObjectType.Object__c` is the object, and `$ObjectType.Object__c.Fields.Field__c` a field of it.
    const named = one(rest[0]);
    if (named === null) return null;
    if (rest.length === 1) return [{ form: 'object', part: named }];
    if (rest.length !== 3 || rest[1]?.text.toLowerCase() !== 'fields') return null;
    return plain(named.name, rest.slice(2));
  }
  return null;
}

/**
 * What the name of a formula stands for. `own` is the object the formula belongs to.
 *
 * Gives the uses of the name, which are none for a name that stands for nothing that can change, or `null` for
 * a name that is not read: one that is not built like a name, or one behind a global variable this reader does
 * not know.
 */
export function usesOfName(name: string, own: string): readonly NameUse[] | null {
  const segments = segmentsOf(name);
  const [first, ...rest] = segments;
  if (first === undefined) return null;
  if (!first.text.startsWith('$')) return plain(own, segments);
  return usesOfVariable(first.text.toLowerCase(), rest, own);
}

/**
 * What the first name of a merge field is, as the text around it knows it: a resource of a flow, or the object an
 * email template is written for.
 *
 * - `{ object: 'Invoice__c' }`: a record of that object. The names after it are a path from the object.
 * - `{ object: 'Invoice__c', ifObject: true }`: a record of that object, where the model of the snapshot knows an
 *   object of that name, which is said only once every file was read. Where it knows none, the names after it are
 *   not read, and a warning says so (decision record 0229).
 * - `{ object: null }`: something that holds no record and names nothing that can change, such as a number, a
 *   text or the time. The names after it give no reference. Anything after it that is no name is not read.
 * - `{ object: null, notKnown: 'record' }`: a record, and nothing says of which object. The names after it are
 *   not followed, and the reading says so. With `oneOf`, the record is of one of those objects, and nothing says
 *   which: a field alone after it is that of each of them that defines it (decision record 0167).
 * - `{ object: null, notKnown: 'outputs' }`: something that gives values back under names of its own, such as
 *   an action or a subflow of a flow. One name after it is such a value, and gives no reference. More names are
 *   a path from a record of which nothing says the object: they are not followed. An item of it (`[$EachItem]`) is such
 *   a record itself, and with `ofClass`, a value of a class, whose names are those of the class.
 * - `{ object: null, service: true }`: what an external service gives a flow or takes from it. The names after it are
 *   those of the service, also a code of a response such as `2XX`, and never a field (decision record 0256).
 * - `{ object: null, notKnown: 'outputs', action }`: an Apex action of a flow. The name after it is a result of
 *   the action, which the analysis of its class can know, and so can it know the object of the record it holds.
 * - `{ object: null, notKnown: 'outputs', holds }`: a component of a screen of a flow that gives back records of the
 *   object its generic type stands for. A name after it that `holds` has, folded, is a record or a list of records of
 *   that object, and the names after that are a path from the object. Any other name after it is as for `outputs`
 *   (decision record 0197).
 */
export interface MergeStart {
  readonly object: string | null;
  readonly ifObject?: true;
  readonly notKnown?: 'record' | 'outputs';
  readonly service?: true;
  readonly ofClass?: true;
  readonly action?: ApexAction;
  readonly holds?: ReadonlyMap<string, string>;
  readonly oneOf?: readonly string[];
}

/** A name after a dot, where nothing is known of what it names. */
const PLAIN_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
/** A name of an external service, which can start with a digit: `2XX` and `default` are its responses. */
const NAME_OF_SERVICE = /^[A-Za-z0-9_]+$/;

/**
 * What the name of a merge field stands for: what stands between `{!` and `}`. `startOf` says what the first
 * name is, and gives `undefined` for one it does not know. It gets the name as the text writes it: a caller for
 * whom capitals make no difference folds them itself. It is asked before anything else, so that `$Record` of a
 * flow is what the flow says. A first name it does not know is read as the global variable of a formula, if it
 * is one.
 *
 * Gives the uses of the name, as `usesOfName` does: none for a name that stands for nothing that can change,
 * and for a record that is named as a whole, and `null` for a name that is not read.
 */
export function usesOfMergeField(
  name: string,
  startOf: (first: string) => MergeStart | undefined,
): readonly NameUse[] | null {
  const [written, ...after] = segmentsOf(name);
  // An item of a list is of the object that the list is of (decision record 0256).
  const first = written === undefined ? undefined : ofList(written);
  // A first name that is not built like one is not asked about: nothing can be known of it.
  if (first === undefined || !/^\$?[A-Za-z][A-Za-z0-9_]*$/.test(first.text)) return null;
  const start = startOf(first.text);
  if (start === undefined)
    return first.text.startsWith('$') ? usesOfVariable(first.text.toLowerCase(), after, null) : null;
  if (after.length === 0) return [];
  if (start.object !== null) return plain(start.object, after, start.ifObject === true ? first : undefined);
  if (start.service === true) return after.every((one) => NAME_OF_SERVICE.test(ofList(one).text)) ? [] : null;
  // An item of what gives values back under names of its own is a record of which nothing says the object.
  const isItem = first !== written && first.text !== written?.text && start.ofClass !== true;
  // What gives values back so can also give a list under one of its names.
  return usesOfOutput(
    isItem && start.notKnown === 'outputs' ? { object: null, notKnown: 'record' } : start,
    first,
    after.map((one, index) => (index === 0 ? ofList(one) : one)),
  );
}

/** What the names after something of a flow that holds no record itself stand for: `rest`, after `first`. */
function usesOfOutput(start: MergeStart, first: Segment, rest: readonly Segment[]): readonly NameUse[] | null {
  const [variable, ...after] = rest;
  // A record that a component of a screen gives back is read as any record of a known object.
  const held =
    variable !== undefined && PLAIN_NAME.test(variable.text)
      ? start.holds?.get(variable.text.toLowerCase())
      : undefined;
  if (held !== undefined) return after.length === 0 ? [] : plain(held, after);
  // What stands after a name that holds no record gives no reference, as long as it is built like names.
  if (!rest.every((segment) => PLAIN_NAME.test(segment.text))) return null;
  if (start.action !== undefined && variable !== undefined) {
    const part = (segment: { text: string; from: number }): NamePart => ({ name: segment.text, from: segment.from });
    return [
      {
        form: 'action-output',
        action: start.action,
        after: part(first),
        variable: part(variable),
        parts: after.map(part),
      },
    ];
  }
  if (start.notKnown === undefined || (start.notKnown === 'outputs' && rest.length === 1)) return [];
  const parts = rest.map((segment): NamePart => ({ name: segment.text, from: segment.from }));
  const oneOf = start.oneOf === undefined ? {} : { oneOf: start.oneOf };
  return [{ form: 'unfollowed', after: { name: first.text, from: first.from }, parts, ...oneOf }];
}
